import { Type } from '@google/genai';
import { GEMINI_MODEL, generateStructuredJson, getGeminiClient } from '../geminiClient.ts';

export interface AdmissionInput {
  name: string;
  age: number;
  qualification: string;
  previousMarks: string;
  percentageOrCgpa: string;
  preferredCourse: string;
  preferredLocation: string;
  budget: string;
  collegePreference: 'government' | 'private' | 'either';
  entranceExamDetails: string;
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
  requiredDocuments: string[];
  recommendedColleges: AdmissionCollegeMatch[];
  disclaimer: string;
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
    disclaimer: { type: Type.STRING },
  },
  required: [
    'eligibilityStatus',
    'eligibilitySummary',
    'criteriaComparison',
    'eligibilityGaps',
    'requiredDocuments',
    'recommendedColleges',
    'disclaimer',
  ],
};

export async function analyzeAdmissionProfile(
  input: AdmissionInput
): Promise<AdmissionAnalysisResult> {
  const systemInstruction = `You are an ethical, accurate Academic Admission Advisor.
CRITICAL INTEGRITY RULES:
1. NEVER invent exact admission application deadlines, cutoff ranks, seat counts, or exact verified tuition figures.
2. When referencing fees or cutoffs, explicitly label them as "Estimated general range — verify on official college website" or state "Verify current official fee schedule with admissions office".
3. Recommend 4 realistic, well-known accredited institutions matching the student's preferred location, course, and government/private preference.
4. Clearly distinguish general academic eligibility benchmarks from official institution-specific rules.
5. Keep all text concise, clear, and actionable.`;

  const prompt = `Evaluate this student's admission profile and recommend suitable programs:
- Name: ${input.name}
- Age: ${input.age}
- Current Qualification: ${input.qualification}
- Previous Academic Marks: ${input.previousMarks}
- Percentage / CGPA: ${input.percentageOrCgpa}
- Preferred Course: ${input.preferredCourse}
- Preferred Location: ${input.preferredLocation}
- Annual Budget: ${input.budget}
- College Preference: ${input.collegePreference}
- Entrance Examination Details: ${input.entranceExamDetails || 'Not yet taken / None specified'}`;

  return generateStructuredJson<AdmissionAnalysisResult>({
    contents: prompt,
    systemInstruction,
    responseSchema: admissionSchema,
  });
}

export async function chatAdmissionAssistant(params: {
  message: string;
  history: { role: 'user' | 'model'; text: string }[];
  studentContext?: Partial<AdmissionInput>;
}): Promise<{ reply: string }> {
  const ai = getGeminiClient();
  const contextText = params.studentContext
    ? `Student Profile Context: Qualification=${params.studentContext.qualification || 'N/A'}, Score=${params.studentContext.percentageOrCgpa || 'N/A'}, Preferred Course=${params.studentContext.preferredCourse || 'N/A'}, Location=${params.studentContext.preferredLocation || 'N/A'}, Preference=${params.studentContext.collegePreference || 'either'}.`
    : '';

  const conversationLog = params.history
    .slice(-8)
    .map((m) => `${m.role === 'user' ? 'Student' : 'Advisor'}: ${m.text}`)
    .join('\n');

  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: `${contextText}\n\nConversation History:\n${conversationLog}\n\nStudent Question: ${params.message}`,
    config: {
      systemInstruction: `You are EduPath AI's Admission Assistant. Answer questions about college admissions, course selection, eligibility, required documents, scholarships, application steps, and entrance exams.
STRICT RULES:
- Never fabricate specific admission dates, cutoffs, or exact official fees.
- Explicitly note when advice is general guidance and remind the student to verify official dates and fee schedules on the institution's official portal.
- Keep answers structured, concise, and helpful.`,
    },
  });

  return {
    reply:
      response.text?.trim() ||
      'I could not generate a response right now. Please rephrase your admission question.',
  };
}
