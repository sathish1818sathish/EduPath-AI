import { Type } from '@google/genai';
import { generateStructuredJson } from '../geminiClient.ts';

export interface LearningPathInput {
  qualification: string;
  existingSkills: string[];
  targetCareer: string;
  skillLevel: 'Beginner' | 'Intermediate' | 'Advanced';
  hoursPerDay: number;
  durationWeeks: number;
  learningPreference: string;
}

export interface RoadmapTopic {
  id: string;
  title: string;
  completed: boolean;
}

export interface RoadmapStage {
  stageNumber: number;
  title: string;
  estimatedDuration: string;
  objectives: string[];
  topics: RoadmapTopic[];
  recommendedResources: string[];
  practicalAssignment: string;
  miniProject: string;
}

export interface LearningPathResult {
  overview: string;
  dailyStudyPlan: string;
  weeklyGoals: string[];
  stages: RoadmapStage[];
}

const learningPathSchema = {
  type: Type.OBJECT,
  properties: {
    overview: { type: Type.STRING },
    dailyStudyPlan: { type: Type.STRING },
    weeklyGoals: { type: Type.ARRAY, items: { type: Type.STRING } },
    stages: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          stageNumber: { type: Type.INTEGER },
          title: { type: Type.STRING },
          estimatedDuration: { type: Type.STRING },
          objectives: { type: Type.ARRAY, items: { type: Type.STRING } },
          topics: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                title: { type: Type.STRING },
                completed: { type: Type.BOOLEAN },
              },
              required: ['id', 'title', 'completed'],
            },
          },
          recommendedResources: { type: Type.ARRAY, items: { type: Type.STRING } },
          practicalAssignment: { type: Type.STRING },
          miniProject: { type: Type.STRING },
        },
        required: [
          'stageNumber',
          'title',
          'estimatedDuration',
          'objectives',
          'topics',
          'recommendedResources',
          'practicalAssignment',
          'miniProject',
        ],
      },
    },
  },
  required: ['overview', 'dailyStudyPlan', 'weeklyGoals', 'stages'],
};

export async function generateLearningRoadmap(
  input: LearningPathInput
): Promise<LearningPathResult> {
  const systemInstruction = `You are a Curriculum Architect building a practical, progressive learning roadmap.
Generate 8 to 10 structured stages tailored to the learner's target career, existing skills, daily time budget, and timeline.
Each stage must have 3-4 concrete topics (with unique short string IDs like "s1-t1" and completed set to false), learning objectives, reputable free/accessible resources (official docs, university courses, standard texts), a practical assignment, and a mini project.
Also provide a realistic daily study split and weekly milestones.`;

  const prompt = `Generate a personalized learning roadmap:
- Target Career: ${input.targetCareer}
- Current Qualification: ${input.qualification}
- Existing Skills: ${input.existingSkills.join(', ') || 'Foundational only'}
- Current Skill Level: ${input.skillLevel}
- Available Study Hours/Day: ${input.hoursPerDay}
- Preferred Total Duration: ${input.durationWeeks} weeks
- Learning Preferences: ${input.learningPreference || 'Hands-on projects and structured reading'}`;

  const result = await generateStructuredJson<LearningPathResult>({
    contents: prompt,
    systemInstruction,
    responseSchema: learningPathSchema,
  });

  // Normalize topic completion flags to false for a fresh roadmap
  result.stages = result.stages.map((stage, sIdx) => ({
    ...stage,
    stageNumber: sIdx + 1,
    topics: stage.topics.map((t, tIdx) => ({
      id: t.id || `s${sIdx + 1}-t${tIdx + 1}`,
      title: t.title,
      completed: false,
    })),
  }));

  return result;
}
