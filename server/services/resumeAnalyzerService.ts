import { Type } from '@google/genai';
import { generateStructuredJsonWithMeta } from '../geminiClient.ts';
import {
  buildResumeAnalysisCacheKey,
  getCachedResumeAnalysis,
  setCachedResumeAnalysis,
} from './resumeAnalysisCache.ts';
import { formatExtensionLabel } from '../../shared/fileMetadata.ts';

export interface ResumeAnalysisResult {
  personalDetails: {
    name: string;
    email: string;
    phone: string;
    locationOrLinks: string;
  };
  overallScore: number;
  technicalSkillScore: number;
  educationScore: number;
  projectExperienceScore: number;
  atsAssessment: string;
  qualificationsSummary: string;
  careerObjectives: string;
  technicalSkills: string[];
  softSkills: string[];
  workExperience: string[];
  certifications: string[];
  achievements: string[];
  projectsAndInternships: string[];
  strengths: string[];
  weaknesses: string[];
  weakSections: string[];
  missingSkills: string[];
  suggestions: string[];
  formattingRecommendations: string[];
  recommendedJobRoles: string[];
  improvedSummary: string;
  keywords: string[];
  jobDescriptionMatch?: {
    matchScore: number;
    matchedRequirements: string[];
    missingKeywords: string[];
    tailoringAdvice: string;
  };
  cached?: boolean;
  modelUsed?: string;
}

const resumeSchema = {
  type: Type.OBJECT,
  properties: {
    personalDetails: {
      type: Type.OBJECT,
      properties: {
        name: { type: Type.STRING },
        email: { type: Type.STRING },
        phone: { type: Type.STRING },
        locationOrLinks: { type: Type.STRING },
      },
      required: ['name', 'email', 'phone', 'locationOrLinks'],
    },
    overallScore: { type: Type.NUMBER },
    technicalSkillScore: { type: Type.NUMBER },
    educationScore: { type: Type.NUMBER },
    projectExperienceScore: { type: Type.NUMBER },
    atsAssessment: { type: Type.STRING },
    qualificationsSummary: { type: Type.STRING },
    careerObjectives: { type: Type.STRING },
    technicalSkills: { type: Type.ARRAY, items: { type: Type.STRING } },
    softSkills: { type: Type.ARRAY, items: { type: Type.STRING } },
    workExperience: { type: Type.ARRAY, items: { type: Type.STRING } },
    certifications: { type: Type.ARRAY, items: { type: Type.STRING } },
    achievements: { type: Type.ARRAY, items: { type: Type.STRING } },
    projectsAndInternships: { type: Type.ARRAY, items: { type: Type.STRING } },
    strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
    weaknesses: { type: Type.ARRAY, items: { type: Type.STRING } },
    weakSections: { type: Type.ARRAY, items: { type: Type.STRING } },
    missingSkills: { type: Type.ARRAY, items: { type: Type.STRING } },
    suggestions: { type: Type.ARRAY, items: { type: Type.STRING } },
    formattingRecommendations: { type: Type.ARRAY, items: { type: Type.STRING } },
    recommendedJobRoles: { type: Type.ARRAY, items: { type: Type.STRING } },
    improvedSummary: { type: Type.STRING },
    keywords: { type: Type.ARRAY, items: { type: Type.STRING } },
    jobDescriptionMatch: {
      type: Type.OBJECT,
      properties: {
        matchScore: { type: Type.NUMBER },
        matchedRequirements: { type: Type.ARRAY, items: { type: Type.STRING } },
        missingKeywords: { type: Type.ARRAY, items: { type: Type.STRING } },
        tailoringAdvice: { type: Type.STRING },
      },
      required: ['matchScore', 'matchedRequirements', 'missingKeywords', 'tailoringAdvice'],
    },
  },
  required: [
    'personalDetails',
    'overallScore',
    'technicalSkillScore',
    'educationScore',
    'projectExperienceScore',
    'atsAssessment',
    'qualificationsSummary',
    'careerObjectives',
    'technicalSkills',
    'softSkills',
    'workExperience',
    'certifications',
    'achievements',
    'projectsAndInternships',
    'strengths',
    'weaknesses',
    'weakSections',
    'missingSkills',
    'suggestions',
    'formattingRecommendations',
    'recommendedJobRoles',
    'improvedSummary',
    'keywords',
  ],
};

function clampScore(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(100, Math.round(n)));
}

function cleanStringArray(arr: unknown, limitCount = 40): string[] {
  if (!Array.isArray(arr)) return [];
  return arr
    .map((item) => String(item ?? '').trim())
    .filter(Boolean)
    .slice(0, limitCount);
}

export async function analyzeResumeText(params: {
  resumeText: string;
  targetRole?: string;
  targetJobDescription?: string;
  fileFormat?: string;
  uid?: string;
  bypassCache?: boolean;
}): Promise<ResumeAnalysisResult> {
  const truncatedText = params.resumeText.slice(0, 18000);
  const truncatedJd = params.targetJobDescription?.trim().slice(0, 6000) || '';

  const cacheKey = buildResumeAnalysisCacheKey({
    uid: params.uid || 'anon',
    resumeText: truncatedText,
    targetRole: params.targetRole,
    targetJobDescription: truncatedJd,
    fileFormat: params.fileFormat,
  });

  if (!params.bypassCache) {
    const cached = getCachedResumeAnalysis(cacheKey);
    if (cached) {
      console.info(`[ResumeAnalyzer] Cache hit (key=${cacheKey.slice(0, 10)})`);
      return {
        ...cached,
        cached: true,
      };
    }
  }

  const roleContext = params.targetRole?.trim()
    ? `Target Role specified by candidate: ${params.targetRole.trim().slice(0, 120)}`
    : 'No specific target role provided; infer best-fit entry/early-career or mid-level roles from the resume.';

  const safeFormatLabel = formatExtensionLabel(params.fileFormat, '');
  const formatContext = safeFormatLabel
    ? `\nSource document format: ${safeFormatLabel} (note: OCR/conversion spacing artifacts should not unfairly penalize content quality unless structural hierarchy is unclear).`
    : '';

  const jdContext = truncatedJd
    ? `\nTarget Job Description to compare against:\n"""\n${truncatedJd}\n"""\nPopulate "jobDescriptionMatch" with an objective matchScore (0-100), matchedRequirements, missingKeywords, and tailoringAdvice.`
    : `\nNo Target Job Description was provided. Set jobDescriptionMatch.matchScore to 0, matchedRequirements and missingKeywords to [], and tailoringAdvice to "".`;

  const systemInstruction = `You are a Senior Technical Recruiter, Career Coach, and Resume Strategist.
Analyze the extracted resume text thoroughly and return structured scores (0 to 100), parsed candidate details, section evaluations, and actionable improvements.

REQUIRED ANALYSIS DIMENSIONS:
1. personalDetails: Extract genuine name, email, phone, locationOrLinks (use "Not listed" if absent).
2. Scores (0-100): overallScore, technicalSkillScore, educationScore, projectExperienceScore.
3. qualificationsSummary: Concise evaluation of educational qualifications, degrees, GPA/grades, and coursework relevance.
4. careerObjectives: Summary/evaluation of stated career objective or professional positioning.
5. technicalSkills & softSkills: Identified skills from the resume (clearly separated).
6. workExperience: Roles, companies, durations, and impact highlights found (empty array if fresher with none).
7. projectsAndInternships: Evaluation of projects and internships with impact/stack notes.
8. certifications & achievements: Extracted certifications, awards, hackathons, publications, or honors.
9. strengths & weaknesses: Clear bullet lists of strongest elements and key content weaknesses.
10. weakSections: Specific resume sections that are missing, thin, vague, or lack measurable outcomes (e.g. "Work Experience lacks quantified impact metrics").
11. missingSkills: Target-role skills absent from the resume.
12. suggestions & formattingRecommendations: Concrete content rewrites/improvements and structural formatting/readability tips.
13. recommendedJobRoles: Best-fit job titles.
14. improvedSummary: A polished, tailored 3-4 sentence professional resume summary ready to copy.
15. keywords: High-value domain/role keywords to include.

CRITICAL ACCURACY RULES:
- Never claim any generated score is an official or proprietary employer Applicant Tracking System (ATS) score.
- Frame "atsAssessment" as a general structure, readability, section clarity, and keyword-coverage review.
- Do not fabricate experience, degrees, employers, or contact information absent from the resume.`;

  const prompt = `${roleContext}${formatContext}${jdContext}

Extracted Resume Content:
"""
${truncatedText}
"""`;

  const { data: raw, modelUsed } = await generateStructuredJsonWithMeta<ResumeAnalysisResult>({
    contents: prompt,
    systemInstruction,
    responseSchema: resumeSchema,
    timeoutMs: 60000,
    operationName: 'resume-analyze',
    dedupeKey: `resume-analyze:${cacheKey}`,
    lowLatency: true,
  });

  const normalized: ResumeAnalysisResult = {
    personalDetails: {
      name: String(raw.personalDetails?.name || 'Not listed').slice(0, 120),
      email: String(raw.personalDetails?.email || 'Not listed').slice(0, 160),
      phone: String(raw.personalDetails?.phone || 'Not listed').slice(0, 60),
      locationOrLinks: String(raw.personalDetails?.locationOrLinks || 'Not listed').slice(0, 240),
    },
    overallScore: clampScore(raw.overallScore),
    technicalSkillScore: clampScore(raw.technicalSkillScore),
    educationScore: clampScore(raw.educationScore),
    projectExperienceScore: clampScore(raw.projectExperienceScore),
    atsAssessment: String(raw.atsAssessment || '').trim().slice(0, 1800),
    qualificationsSummary: String(raw.qualificationsSummary || '').trim().slice(0, 1800),
    careerObjectives: String(raw.careerObjectives || 'No explicit career objective stated.').trim().slice(0, 1200),
    technicalSkills: cleanStringArray(raw.technicalSkills, 50),
    softSkills: cleanStringArray(raw.softSkills, 30),
    workExperience: cleanStringArray(raw.workExperience, 25),
    certifications: cleanStringArray(raw.certifications, 30),
    achievements: cleanStringArray(raw.achievements, 25),
    projectsAndInternships: cleanStringArray(raw.projectsAndInternships, 30),
    strengths: cleanStringArray(raw.strengths, 20),
    weaknesses: cleanStringArray(raw.weaknesses, 20),
    weakSections: cleanStringArray(raw.weakSections, 20),
    missingSkills: cleanStringArray(raw.missingSkills, 30),
    suggestions: cleanStringArray(raw.suggestions, 30),
    formattingRecommendations: cleanStringArray(raw.formattingRecommendations, 20),
    recommendedJobRoles: cleanStringArray(raw.recommendedJobRoles, 20),
    improvedSummary: String(raw.improvedSummary || '').trim().slice(0, 2500),
    keywords: cleanStringArray(raw.keywords, 40),
    modelUsed,
    cached: false,
  };

  if (truncatedJd && raw.jobDescriptionMatch) {
    normalized.jobDescriptionMatch = {
      matchScore: clampScore(raw.jobDescriptionMatch.matchScore),
      matchedRequirements: cleanStringArray(raw.jobDescriptionMatch.matchedRequirements, 25),
      missingKeywords: cleanStringArray(raw.jobDescriptionMatch.missingKeywords, 25),
      tailoringAdvice: String(raw.jobDescriptionMatch.tailoringAdvice || '').trim().slice(0, 1500),
    };
  }

  setCachedResumeAnalysis(cacheKey, normalized);
  return normalized;
}
