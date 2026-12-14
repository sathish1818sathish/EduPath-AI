import { Type } from '@google/genai';
import { generateStructuredJson } from '../geminiClient.ts';

export interface InterviewSetupInput {
  jobRole: string;
  experienceLevel: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  category: 'Technical' | 'HR' | 'Aptitude' | 'Behavioral' | 'Domain-Specific';
  questionCount: number;
}

export interface InterviewQuestionItem {
  questionNumber: number;
  question: string;
  focusArea: string;
  expectedKeyPoints: string[];
}

export interface AnswerEvaluationResult {
  technicalScore: number;
  communicationScore: number;
  overallScore: number;
  strengths: string[];
  weaknesses: string[];
  improvedAnswer: string;
  feedbackSummary: string;
}

export interface InterviewFinalSummary {
  overallScore: number;
  technicalKnowledgeAssessment: string;
  communicationAssessment: string;
  areasForImprovement: string[];
  recommendedPreparationTopics: string[];
}

const questionsSchema = {
  type: Type.OBJECT,
  properties: {
    questions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          questionNumber: { type: Type.INTEGER },
          question: { type: Type.STRING },
          focusArea: { type: Type.STRING },
          expectedKeyPoints: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ['questionNumber', 'question', 'focusArea', 'expectedKeyPoints'],
      },
    },
  },
  required: ['questions'],
};

const evaluationSchema = {
  type: Type.OBJECT,
  properties: {
    technicalScore: { type: Type.NUMBER },
    communicationScore: { type: Type.NUMBER },
    overallScore: { type: Type.NUMBER },
    strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
    weaknesses: { type: Type.ARRAY, items: { type: Type.STRING } },
    improvedAnswer: { type: Type.STRING },
    feedbackSummary: { type: Type.STRING },
  },
  required: [
    'technicalScore',
    'communicationScore',
    'overallScore',
    'strengths',
    'weaknesses',
    'improvedAnswer',
    'feedbackSummary',
  ],
};

const summarySchema = {
  type: Type.OBJECT,
  properties: {
    overallScore: { type: Type.NUMBER },
    technicalKnowledgeAssessment: { type: Type.STRING },
    communicationAssessment: { type: Type.STRING },
    areasForImprovement: { type: Type.ARRAY, items: { type: Type.STRING } },
    recommendedPreparationTopics: { type: Type.ARRAY, items: { type: Type.STRING } },
  },
  required: [
    'overallScore',
    'technicalKnowledgeAssessment',
    'communicationAssessment',
    'areasForImprovement',
    'recommendedPreparationTopics',
  ],
};

export async function generateInterviewQuestions(
  input: InterviewSetupInput
): Promise<InterviewQuestionItem[]> {
  const count = Math.max(2, Math.min(10, Math.round(input.questionCount)));
  const data = await generateStructuredJson<{ questions: InterviewQuestionItem[] }>({
    contents: `Generate ${count} realistic ${input.difficulty} difficulty ${input.category} interview questions for a ${input.experienceLevel} candidate applying for "${input.jobRole}".`,
    systemInstruction: `You are a Principal Hiring Manager conducting structured interviews. Generate distinct, progressive questions appropriate to the exact role, category, and difficulty level.`,
    responseSchema: questionsSchema,
    operationName: 'interview-questions',
  });

  return data.questions.slice(0, count).map((q, idx) => ({
    ...q,
    questionNumber: idx + 1,
  }));
}

export async function evaluateInterviewAnswer(params: {
  jobRole: string;
  category: string;
  difficulty: string;
  question: string;
  expectedKeyPoints: string[];
  answer: string;
}): Promise<AnswerEvaluationResult> {
  const res = await generateStructuredJson<AnswerEvaluationResult>({
    contents: `Role: ${params.jobRole} (${params.category}, ${params.difficulty})
Question: ${params.question}
Expected Key Points: ${params.expectedKeyPoints.join('; ')}
Candidate's Answer: ${params.answer}

Evaluate technical correctness (0-100), communication clarity (0-100), overall score (0-100), specific strengths, specific weaknesses, and provide an exemplary improved answer.`,
    systemInstruction: `You are a fair, constructive Interview Evaluator. Score honestly based on substance, accuracy, structure, and clarity. If an answer is very brief or off-topic, score accordingly and provide helpful coaching.`,
    responseSchema: evaluationSchema,
    operationName: 'interview-evaluate',
  });

  return {
    ...res,
    technicalScore: Math.max(0, Math.min(100, Math.round(res.technicalScore))),
    communicationScore: Math.max(0, Math.min(100, Math.round(res.communicationScore))),
    overallScore: Math.max(0, Math.min(100, Math.round(res.overallScore))),
  };
}

export async function generateInterviewSummary(params: {
  jobRole: string;
  category: string;
  evaluations: { question: string; overallScore: number; strengths: string[]; weaknesses: string[] }[];
}): Promise<InterviewFinalSummary> {
  const avg = Math.round(
    params.evaluations.reduce((acc, e) => acc + (Number(e.overallScore) || 0), 0) /
      Math.max(1, params.evaluations.length)
  );

  const res = await generateStructuredJson<InterviewFinalSummary>({
    contents: `Summarize this completed ${params.category} mock interview for ${params.jobRole}:
Average Question Score: ${avg}/100
Question Evaluations: ${JSON.stringify(params.evaluations)}`,
    systemInstruction: `You are a Career Coach & Technical Interviewer. Synthesize an accurate overall score (matching the average score ${avg}), a technical knowledge assessment, a communication assessment, top areas for improvement, and targeted preparation topics.`,
    responseSchema: summarySchema,
    operationName: 'interview-summary',
  });

  return {
    ...res,
    overallScore: avg,
  };
}
