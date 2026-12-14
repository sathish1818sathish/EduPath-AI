import { Type } from '@google/genai';
import { generateStructuredJson } from '../geminiClient.ts';

export interface SubjectMarkInput {
  subject: string;
  internalMarks: number;
  previousMarks: number;
  maxMarks: number;
}

export interface HistoricalSemesterInput {
  semesterLabel: string;
  score: number;
}

export interface PerformancePredictionInput {
  studentName: string;
  previousSemesterScore: number;
  internalAssessmentScore: number;
  attendancePercentage: number;
  assignmentCompletion: number;
  studyHoursPerWeek: number;
  subjects: SubjectMarkInput[];
  historicalSemesters?: HistoricalSemesterInput[];
}

export interface PerformancePredictionResult {
  baselinePredictedScore: number;
  methodologyNote: string;
  expectedCategory: 'Distinction' | 'First Class' | 'Second Class' | 'Needs Academic Support';
  riskLevel: 'Low Risk' | 'Moderate Risk' | 'Elevated Risk';
  riskIndicators: string[];
  subjectStrengths: string[];
  weakSubjects: string[];
  improvementSuggestions: string[];
  subjectForecasts: {
    subject: string;
    currentAverage: number;
    projectedScore: number;
    status: 'Strong' | 'On Track' | 'Needs Focus';
  }[];
}

const predictionInsightsSchema = {
  type: Type.OBJECT,
  properties: {
    riskIndicators: { type: Type.ARRAY, items: { type: Type.STRING } },
    subjectStrengths: { type: Type.ARRAY, items: { type: Type.STRING } },
    weakSubjects: { type: Type.ARRAY, items: { type: Type.STRING } },
    improvementSuggestions: { type: Type.ARRAY, items: { type: Type.STRING } },
  },
  required: ['riskIndicators', 'subjectStrengths', 'weakSubjects', 'improvementSuggestions'],
};

export function computeBaselinePrediction(input: PerformancePredictionInput): {
  predictedScore: number;
  category: PerformancePredictionResult['expectedCategory'];
  riskLevel: PerformancePredictionResult['riskLevel'];
  subjectForecasts: PerformancePredictionResult['subjectForecasts'];
} {
  const studyScore = Math.min(100, (input.studyHoursPerWeek / 28) * 100);
  const rawWeighted =
    input.previousSemesterScore * 0.35 +
    input.internalAssessmentScore * 0.3 +
    input.attendancePercentage * 0.15 +
    input.assignmentCompletion * 0.15 +
    studyScore * 0.05;

  const predictedScore = Number(Math.max(0, Math.min(100, rawWeighted)).toFixed(1));

  let category: PerformancePredictionResult['expectedCategory'] = 'Needs Academic Support';
  if (predictedScore >= 75) category = 'Distinction';
  else if (predictedScore >= 60) category = 'First Class';
  else if (predictedScore >= 50) category = 'Second Class';

  let riskLevel: PerformancePredictionResult['riskLevel'] = 'Low Risk';
  if (predictedScore < 55 || input.attendancePercentage < 75 || input.assignmentCompletion < 65) {
    riskLevel = 'Elevated Risk';
  } else if (predictedScore < 68 || input.attendancePercentage < 82) {
    riskLevel = 'Moderate Risk';
  }

  const engagementModifier =
    (input.attendancePercentage - 80) * 0.08 + (input.assignmentCompletion - 80) * 0.06;

  const subjectForecasts = input.subjects.map((sub) => {
    const maxM = sub.maxMarks > 0 ? sub.maxMarks : 100;
    const pctPrev = Math.max(0, Math.min(100, (sub.previousMarks / maxM) * 100));
    const pctInt = Math.max(0, Math.min(100, (sub.internalMarks / maxM) * 100));
    const currentAverage = Number(((pctPrev + pctInt) / 2).toFixed(1));
    const projected = Number(
      Math.max(0, Math.min(100, pctInt * 0.55 + pctPrev * 0.45 + engagementModifier)).toFixed(1)
    );
    const status: 'Strong' | 'On Track' | 'Needs Focus' =
      projected >= 78 ? 'Strong' : projected >= 62 ? 'On Track' : 'Needs Focus';
    return {
      subject: sub.subject,
      currentAverage,
      projectedScore: projected,
      status,
    };
  });

  return { predictedScore, category, riskLevel, subjectForecasts };
}

export async function generatePerformancePrediction(
  input: PerformancePredictionInput
): Promise<PerformancePredictionResult> {
  const baseline = computeBaselinePrediction(input);
  const historyContext = input.historicalSemesters?.length
    ? `\n- Historical Semester Trend: ${input.historicalSemesters.map((h) => `${h.semesterLabel}: ${h.score}%`).join(', ')}`
    : '';

  const aiInsights = await generateStructuredJson<{
    riskIndicators: string[];
    subjectStrengths: string[];
    weakSubjects: string[];
    improvementSuggestions: string[];
  }>({
    contents: `Analyze academic performance data for ${input.studentName}:
- Baseline Weighted Estimate: ${baseline.predictedScore}% (${baseline.category}, ${baseline.riskLevel})
- Previous Semester Score: ${input.previousSemesterScore}%
- Internal Assessment Average: ${input.internalAssessmentScore}%
- Attendance: ${input.attendancePercentage}%
- Assignment Completion: ${input.assignmentCompletion}%
- Weekly Study Hours: ${input.studyHoursPerWeek} hrs${historyContext}
- Subject Breakdown: ${JSON.stringify(baseline.subjectForecasts)}

Return concrete risk indicators (if any), top subject strengths, weak subjects requiring focus, and 5 practical study & improvement recommendations.`,
    systemInstruction: `You are an Academic Analytics Specialist. Provide grounded, constructive, data-driven academic recommendations based solely on the numbers provided. Never present estimates as guaranteed exam outcomes.`,
    responseSchema: predictionInsightsSchema,
    operationName: 'performance-predict',
  });

  return {
    baselinePredictedScore: baseline.predictedScore,
    methodologyNote:
      'Transparent Baseline Model: Weighted composite (35% prior semester, 30% internal assessments, 15% attendance, 15% assignment completion, 5% normalized weekly study hours). Estimates are directional indicators, not guaranteed final grades.',
    expectedCategory: baseline.category,
    riskLevel: baseline.riskLevel,
    riskIndicators: aiInsights.riskIndicators,
    subjectStrengths: aiInsights.subjectStrengths,
    weakSubjects: aiInsights.weakSubjects,
    improvementSuggestions: aiInsights.improvementSuggestions,
    subjectForecasts: baseline.subjectForecasts,
  };
}
