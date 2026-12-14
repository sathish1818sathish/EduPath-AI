import crypto from 'node:crypto';
import { ThinkingLevel, Type } from '@google/genai';
import { generateStructuredJsonWithMeta, getGeminiClient } from '../geminiClient.ts';
import { supportsThinkingLevel } from './geminiModelService.ts';
import { executeWithGeminiRetry } from './geminiRetryService.ts';
import {
  buildAdmissionProfileFingerprint,
  computeDeterministicEligibilitySnapshot,
  type CollegePreferenceValue,
} from '../../shared/admissionValidation.ts';

export interface AdmissionInput {
  uid?: string;
  name?: string;
  age?: number;
  qualification: string;
  previousMarks: string;
  percentageOrCgpa: string;
  preferredCourse: string;
  preferredLocation: string;
  budget: string;
  collegePreference: CollegePreferenceValue;
  entranceExamDetails: string;
  bypassCache?: boolean;
}

export interface AdmissionCourseMatch {
  courseName: string;
  degreeLevel: string;
  durationGuidance: string;
  fitReason: string;
  typicalPrerequisites: string;
}

export interface AdmissionCollegeMatch {
  institutionName: string;
  location: string;
  institutionType: 'Government' | 'Private' | 'Public-Private';
  availableCourses: string[];
  eligibilityRequirement: string;
  estimatedFeeGuidance: string;
  dataConfidenceNote: string;
  matchRationale: string;
}

export interface AdmissionScholarshipItem {
  programName: string;
  category: 'Merit-Based' | 'Need-Based' | 'Government Scheme' | 'Institutional Aid';
  eligibilityGuidance: string;
  verificationNote: string;
}

export interface AdmissionAnalysisResult {
  eligibilityStatus: 'Likely Eligible' | 'Conditionally Eligible' | 'Needs Prerequisite Review';
  eligibilitySummary: string;
  criteriaComparison: {
    criterion: string;
    studentStanding: string;
    generalBenchmark: string;
    met: boolean;
  }[];
  eligibilityGaps: string[];
  missingInformation: string[];
  requiredDocuments: string[];
  recommendedCourses: AdmissionCourseMatch[];
  recommendedColleges: AdmissionCollegeMatch[];
  scholarshipGuidance: AdmissionScholarshipItem[];
  applicationPreparationSteps: string[];
  disclaimer: string;
  cached?: boolean;
  analysisTimeMs?: number;
}

interface CacheEntry {
  value: AdmissionAnalysisResult;
  expiresAtMs: number;
}

const ADMISSION_CACHE_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
const MAX_ADMISSION_CACHE_ENTRIES = 200;
const admissionCache = new Map<string, CacheEntry>();

function buildCacheKey(uid: string, input: AdmissionInput): string {
  const fingerprint = buildAdmissionProfileFingerprint({
    age: input.age,
    qualification: input.qualification,
    previousMarks: input.previousMarks,
    percentageOrCgpa: input.percentageOrCgpa,
    preferredCourse: input.preferredCourse,
    preferredLocation: input.preferredLocation,
    budget: input.budget,
    collegePreference: input.collegePreference,
    entranceExamDetails: input.entranceExamDetails,
  });
  return crypto
    .createHash('sha256')
    .update(`${uid || 'anon'}:${fingerprint}`)
    .digest('hex');
}

function getCachedAdmission(key: string): AdmissionAnalysisResult | null {
  const entry = admissionCache.get(key);
  if (!entry) return null;
  if (Date.now() >= entry.expiresAtMs) {
    admissionCache.delete(key);
    return null;
  }
  // Refresh LRU order
  admissionCache.delete(key);
  admissionCache.set(key, entry);
  return entry.value;
}

function setCachedAdmission(key: string, value: AdmissionAnalysisResult): void {
  const now = Date.now();
  for (const [k, entry] of admissionCache.entries()) {
    if (now >= entry.expiresAtMs) {
      admissionCache.delete(k);
    }
  }
  while (admissionCache.size >= MAX_ADMISSION_CACHE_ENTRIES) {
    const oldest = admissionCache.keys().next().value;
    if (!oldest) break;
    admissionCache.delete(oldest);
  }
  admissionCache.set(key, { value, expiresAtMs: now + ADMISSION_CACHE_TTL_MS });
}

export function clearAdmissionCacheForTest(): void {
  admissionCache.clear();
}

const admissionSchema = {
  type: Type.OBJECT,
  properties: {
    eligibilityStatus: {
      type: Type.STRING,
      enum: ['Likely Eligible', 'Conditionally Eligible', 'Needs Prerequisite Review'],
    },
    eligibilitySummary: { type: Type.STRING },
    criteriaComparison: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          criterion: { type: Type.STRING },
          studentStanding: { type: Type.STRING },
          generalBenchmark: { type: Type.STRING },
          met: { type: Type.BOOLEAN },
        },
        required: ['criterion', 'studentStanding', 'generalBenchmark', 'met'],
      },
    },
    eligibilityGaps: { type: Type.ARRAY, items: { type: Type.STRING } },
    requiredDocuments: { type: Type.ARRAY, items: { type: Type.STRING } },
    recommendedCourses: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          courseName: { type: Type.STRING },
          degreeLevel: { type: Type.STRING },
          durationGuidance: { type: Type.STRING },
          fitReason: { type: Type.STRING },
          typicalPrerequisites: { type: Type.STRING },
        },
        required: [
          'courseName',
          'degreeLevel',
          'durationGuidance',
          'fitReason',
          'typicalPrerequisites',
        ],
      },
    },
    recommendedColleges: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          institutionName: { type: Type.STRING },
          location: { type: Type.STRING },
          institutionType: { type: Type.STRING, enum: ['Government', 'Private', 'Public-Private'] },
          availableCourses: { type: Type.ARRAY, items: { type: Type.STRING } },
          eligibilityRequirement: { type: Type.STRING },
          estimatedFeeGuidance: { type: Type.STRING },
          dataConfidenceNote: { type: Type.STRING },
          matchRationale: { type: Type.STRING },
        },
        required: [
          'institutionName',
          'location',
          'institutionType',
          'availableCourses',
          'eligibilityRequirement',
          'estimatedFeeGuidance',
          'dataConfidenceNote',
          'matchRationale',
        ],
      },
    },
    scholarshipGuidance: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          programName: { type: Type.STRING },
          category: {
            type: Type.STRING,
            enum: ['Merit-Based', 'Need-Based', 'Government Scheme', 'Institutional Aid'],
          },
          eligibilityGuidance: { type: Type.STRING },
          verificationNote: { type: Type.STRING },
        },
        required: ['programName', 'category', 'eligibilityGuidance', 'verificationNote'],
      },
    },
    applicationPreparationSteps: { type: Type.ARRAY, items: { type: Type.STRING } },
    disclaimer: { type: Type.STRING },
  },
  required: [
    'eligibilityStatus',
    'eligibilitySummary',
    'criteriaComparison',
    'eligibilityGaps',
    'requiredDocuments',
    'recommendedCourses',
    'recommendedColleges',
    'scholarshipGuidance',
    'applicationPreparationSteps',
    'disclaimer',
  ],
};

export async function analyzeAdmissionProfile(
  input: AdmissionInput
): Promise<AdmissionAnalysisResult> {
  const startedAt = Date.now();
  const uid = input.uid || 'anon';
  const cacheKey = buildCacheKey(uid, input);

  if (!input.bypassCache) {
    const cached = getCachedAdmission(cacheKey);
    if (cached) {
      return {
        ...cached,
        cached: true,
        analysisTimeMs: Date.now() - startedAt,
      };
    }
  }

  // Step 1: Deterministic eligibility & missing-criteria pre-check (<1ms)
  const deterministic = computeDeterministicEligibilitySnapshot({
    age: input.age,
    qualification: input.qualification,
    previousMarks: input.previousMarks,
    percentageOrCgpa: input.percentageOrCgpa,
    preferredCourse: input.preferredCourse,
    preferredLocation: input.preferredLocation,
    budget: input.budget,
    collegePreference: input.collegePreference,
    entranceExamDetails: input.entranceExamDetails,
  });

  // Step 2: Compact prompt sending only relevant academic & preference data
  const profileLines = [
    `Qualification: ${input.qualification}`,
    `Aggregate Score: ${input.percentageOrCgpa}`,
    `Preferred Course: ${input.preferredCourse}`,
    input.age !== undefined ? `Age: ${input.age}` : null,
    input.previousMarks.trim() ? `Subject Marks: ${input.previousMarks.trim()}` : null,
    input.preferredLocation.trim() ? `Preferred Locations: ${input.preferredLocation.trim()}` : null,
    input.budget.trim() ? `Annual Budget: ${input.budget.trim()}` : null,
    input.collegePreference ? `Institution Type Preference: ${input.collegePreference}` : null,
    input.entranceExamDetails.trim()
      ? `Entrance Exam: ${input.entranceExamDetails.trim()}`
      : 'Entrance Exam: Not provided / Not taken',
  ]
    .filter(Boolean)
    .join('\n');

  const deterministicSummaryText = deterministic.criteriaComparison
    .map((c) => `- ${c.criterion}: [${c.met ? 'MET' : 'REVIEW'}] ${c.studentStanding}`)
    .join('\n');

  const systemInstruction = `You are an ethical, accurate Academic Admission Advisor.
STRICT ACCURACY & TRANSPARENCY RULES:
1. NEVER invent college names, exact application deadlines, cutoff ranks, seat counts, or exact official fees/scholarship amounts. Recommend ONLY real, well-known accredited institutions matching the student's preferences.
2. Mark fees, cutoffs, and deadlines as general AI guidance only and instruct the student to verify official figures on each institution's admissions portal.
3. Never claim full eligibility without checking relevant criteria; if required data (such as subject marks or entrance scores) is missing, surface it in eligibilityGaps.
4. Explain WHY each course and institution matches the student's submitted profile.
5. Be concise and high-signal for fast generation:
   - criteriaComparison: 3–4 items
   - eligibilityGaps: 1–3 concise items
   - requiredDocuments: 5–6 items
   - recommendedCourses: 3–4 tailored pathways
   - recommendedColleges: 4 well-known accredited institutions
   - scholarshipGuidance: 3 relevant categories/schemes
   - applicationPreparationSteps: 4–5 actionable steps`;

  const prompt = `Student Academic & Admission Profile:
${profileLines}

Deterministic Pre-Check Findings (${deterministic.preliminaryStatus}):
${deterministicSummaryText}
Missing Info: ${deterministic.missingInformation.length > 0 ? deterministic.missingInformation.join(' | ') : 'None'}

Generate the complete structured admission recommendation JSON.`;

  const { data: aiResult } = await generateStructuredJsonWithMeta<
    Omit<AdmissionAnalysisResult, 'missingInformation' | 'cached' | 'analysisTimeMs'>
  >({
    contents: prompt,
    systemInstruction,
    responseSchema: admissionSchema,
    operationName: 'admission-analyze',
    dedupeKey: `admission-analyze:${cacheKey}`,
    lowLatency: true,
    timeoutMs: 20000,
    maxRetries: 1,
  });

  // Merge deterministic criteria if AI returned fewer items, and attach transparent missingInformation
  const mergedCriteria =
    Array.isArray(aiResult.criteriaComparison) && aiResult.criteriaComparison.length > 0
      ? aiResult.criteriaComparison
      : deterministic.criteriaComparison;

  const finalResult: AdmissionAnalysisResult = {
    ...aiResult,
    criteriaComparison: mergedCriteria,
    missingInformation: deterministic.missingInformation,
    cached: false,
    analysisTimeMs: Date.now() - startedAt,
  };

  setCachedAdmission(cacheKey, finalResult);
  return finalResult;
}

export async function chatAdmissionAssistant(params: {
  message: string;
  history: { role: 'user' | 'model'; text: string }[];
  studentContext?: Partial<AdmissionInput>;
}): Promise<{ reply: string }> {
  const ai = getGeminiClient();
  const ctx = params.studentContext;
  const ctxParts = ctx
    ? [
        ctx.qualification ? `Qualification=${ctx.qualification}` : null,
        ctx.percentageOrCgpa ? `Score=${ctx.percentageOrCgpa}` : null,
        ctx.preferredCourse ? `Preferred Course=${ctx.preferredCourse}` : null,
        ctx.preferredLocation ? `Locations=${ctx.preferredLocation}` : null,
        ctx.budget ? `Budget=${ctx.budget}` : null,
        ctx.collegePreference ? `Preference=${ctx.collegePreference}` : null,
        ctx.entranceExamDetails ? `Exams=${ctx.entranceExamDetails}` : null,
      ].filter(Boolean)
    : [];

  const contextText =
    ctxParts.length > 0
      ? `Student Profile Context: ${ctxParts.join(', ')}.`
      : 'Student Profile Context: Not filled yet.';

  const conversationLog = params.history
    .slice(-6)
    .map((m) => `${m.role === 'user' ? 'Student' : 'Advisor'}: ${m.text}`)
    .join('\n');

  const { data } = await executeWithGeminiRetry(
    async (model) => {
      const config: Record<string, unknown> = {
        systemInstruction: `You are EduPath AI's Admission Assistant. Answer questions about college admissions, course selection, eligibility, required documents, scholarships, application steps, and entrance exams.
STRICT RULES:
- Never fabricate specific admission dates, cutoffs, or exact official fees.
- Explicitly note when advice is general AI guidance vs. official institutional criteria, and remind the student to verify official dates, cutoffs, and fee schedules on the institution's official portal.
- Keep answers structured, concise, and helpful.`,
      };

      if (supportsThinkingLevel(model)) {
        config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
      }

      const response = await ai.models.generateContent({
        model,
        contents: `${contextText}\n\nConversation History:\n${conversationLog}\n\nStudent Question: ${params.message}`,
        config: config as never,
      });

      return {
        reply:
          response.text?.trim() ||
          'I could not generate a response right now. Please rephrase your admission question.',
      };
    },
    {
      operationName: 'admission-chat',
      maxRetriesPerModel: 1,
      timeoutMs: 18000,
    }
  );

  return data;
}
