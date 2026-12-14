import { Type } from '@google/genai';
import { generateStructuredJson } from '../geminiClient.ts';

export interface ResumeAnalysisResult {
  overallScore: number;
  technicalSkillScore: number;
  educationScore: number;
  projectExperienceScore: number;
  atsAssessment: string;
  qualificationsSummary: string;
  technicalSkills: string[];
  softSkills: string[];
  certifications: string[];
  projectsAndInternships: string[];
  missingSkills: string[];
  suggestions: string[];
  recommendedJobRoles: string[];
  improvedSummary: string;
  keywords: string[];
}

const resumeSchema = {
  type: Type.OBJECT,
  properties: {
    overallScore: { type: Type.NUMBER },
    technicalSkillScore: { type: Type.NUMBER },
    educationScore: { type: Type.NUMBER },
    projectExperienceScore: { type: Type.NUMBER },
    atsAssessment: { type: Type.STRING },
    qualificationsSummary: { type: Type.STRING },
    technicalSkills: { type: Type.ARRAY, items: { type: Type.STRING } },
    softSkills: { type: Type.ARRAY, items: { type: Type.STRING } },
    certifications: { type: Type.ARRAY, items: { type: Type.STRING } },
    projectsAndInternships: { type: Type.ARRAY, items: { type: Type.STRING } },
    missingSkills: { type: Type.ARRAY, items: { type: Type.STRING } },
    suggestions: { type: Type.ARRAY, items: { type: Type.STRING } },
    recommendedJobRoles: { type: Type.ARRAY, items: { type: Type.STRING } },
    improvedSummary: { type: Type.STRING },
    keywords: { type: Type.ARRAY, items: { type: Type.STRING } },
  },
  required: [
    'overallScore',
    'technicalSkillScore',
    'educationScore',
    'projectExperienceScore',
    'atsAssessment',
    'qualificationsSummary',
    'technicalSkills',
    'softSkills',
    'certifications',
    'projectsAndInternships',
    'missingSkills',
    'suggestions',
    'recommendedJobRoles',
    'improvedSummary',
    'keywords',
  ],
};

export async function analyzeResumeText(params: {
  resumeText: string;
  targetRole?: string;
}): Promise<ResumeAnalysisResult> {
  const truncatedText = params.resumeText.slice(0, 18000);
  const roleContext = params.targetRole?.trim()
    ? `Target Role specified by student: ${params.targetRole.trim()}`
    : 'No specific target role provided; infer best-fit entry/early-career roles.';

  const systemInstruction = `You are a Senior Technical Recruiter and Resume Strategist.
Analyze the provided resume text accurately and return structured scores (0 to 100) and feedback.
CRITICAL RULE FOR ATS ASSESSMENT:
- Never claim that the score comes from a specific employer's proprietary Applicant Tracking System.
- Frame "atsAssessment" clearly as a general formatting, readability, and keyword-coverage readiness evaluation.`;

  const prompt = `${roleContext}

Resume Content:
"""
${truncatedText}
"""`;

  return generateStructuredJson<ResumeAnalysisResult>({
    contents: prompt,
    systemInstruction,
    responseSchema: resumeSchema,
  });
}
