import { Type } from '@google/genai';
import { generateStructuredJson } from '../geminiClient.ts';

export interface CareerProfileInput {
  education: string;
  technicalSkills: string[];
  softSkills: string[];
  interests: string[];
  preferredIndustries: string[];
  academicPerformance: string;
  projects: string;
  certifications: string[];
  careerGoals: string;
}

export interface CareerRecommendationItem {
  careerTitle: string;
  compatibilityScore: number;
  scoreCalculationBreakdown: string;
  whyItMatches: string;
  requiredTechnicalSkills: string[];
  requiredSoftSkills: string[];
  missingSkills: string[];
  recommendedCertifications: string[];
  suggestedProjects: string[];
  learningResources: string[];
  entryLevelOpportunities: string[];
  developmentRoadmap: string[];
}

export interface CareerRecommendationResponse {
  recommendations: CareerRecommendationItem[];
}

const careerSchema = {
  type: Type.OBJECT,
  properties: {
    recommendations: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          careerTitle: { type: Type.STRING },
          compatibilityScore: { type: Type.NUMBER },
          scoreCalculationBreakdown: { type: Type.STRING },
          whyItMatches: { type: Type.STRING },
          requiredTechnicalSkills: { type: Type.ARRAY, items: { type: Type.STRING } },
          requiredSoftSkills: { type: Type.ARRAY, items: { type: Type.STRING } },
          missingSkills: { type: Type.ARRAY, items: { type: Type.STRING } },
          recommendedCertifications: { type: Type.ARRAY, items: { type: Type.STRING } },
          suggestedProjects: { type: Type.ARRAY, items: { type: Type.STRING } },
          learningResources: { type: Type.ARRAY, items: { type: Type.STRING } },
          entryLevelOpportunities: { type: Type.ARRAY, items: { type: Type.STRING } },
          developmentRoadmap: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: [
          'careerTitle',
          'compatibilityScore',
          'scoreCalculationBreakdown',
          'whyItMatches',
          'requiredTechnicalSkills',
          'requiredSoftSkills',
          'missingSkills',
          'recommendedCertifications',
          'suggestedProjects',
          'learningResources',
          'entryLevelOpportunities',
          'developmentRoadmap',
        ],
      },
    },
  },
  required: ['recommendations'],
};

export async function generateCareerRecommendations(
  input: CareerProfileInput
): Promise<CareerRecommendationResponse> {
  const systemInstruction = `You are a Career Intelligence Strategist for university students and early-career graduates.
Recommend 4 to 5 well-matched career paths tailored to the student's actual skills, projects, certifications, academic standing, and goals.
For every recommendation:
- Provide a transparent compatibility score (0-100) and explain in "scoreCalculationBreakdown" how technical skill overlap, project alignment, academic readiness, and stated interest contributed to the score.
- Include realistic recommendedCertifications, suggestedProjects, learningResources, and typical entry-level job role titles (without inventing live job postings or salaries).`;

  const prompt = `Analyze this student profile and recommend suitable careers:
- Educational Background: ${input.education}
- Academic Performance: ${input.academicPerformance}
- Technical Skills: ${input.technicalSkills.join(', ') || 'None specified'}
- Soft Skills: ${input.softSkills.join(', ') || 'None specified'}
- Interests: ${input.interests.join(', ') || 'None specified'}
- Preferred Industries: ${input.preferredIndustries.join(', ') || 'Open to all'}
- Projects: ${input.projects || 'None specified'}
- Certifications: ${input.certifications.join(', ') || 'None'}
- Career Goals: ${input.careerGoals || 'Seeking high-growth entry-level role'}`;

  return generateStructuredJson<CareerRecommendationResponse>({
    contents: prompt,
    systemInstruction,
    responseSchema: careerSchema,
    operationName: 'career-recommend',
  });
}
