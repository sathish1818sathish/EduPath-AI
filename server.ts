import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { extractText } from 'unpdf';
import { createServer as createViteServer } from 'vite';
import { verifyFirebaseToken, type AuthenticatedRequest } from './server/authMiddleware.ts';
import { formatGeminiError } from './server/geminiClient.ts';
import {
  analyzeAdmissionProfile,
  chatAdmissionAssistant,
  type AdmissionInput,
} from './server/services/admissionAssistantService.ts';
import {
  computeBaselinePrediction,
  generatePerformancePrediction,
  type PerformancePredictionInput,
} from './server/services/performancePredictionService.ts';
import { analyzeResumeText } from './server/services/resumeAnalyzerService.ts';
import {
  generateCareerRecommendations,
  type CareerProfileInput,
} from './server/services/careerRecommendationService.ts';
import {
  generateLearningRoadmap,
  type LearningPathInput,
} from './server/services/learningPathService.ts';
import {
  evaluateInterviewAnswer,
  generateInterviewQuestions,
  generateInterviewSummary,
  type InterviewSetupInput,
} from './server/services/interviewPreparationService.ts';

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.set('trust proxy', 1);
app.use(express.json({ limit: '2mb' }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

// Public health check (no secrets returned)
app.get('/api/health', (_req, res) => {
  const hasGeminiKey = Boolean(
    process.env.GEMINI_API_KEY?.trim() && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
  );
  res.json({
    ok: true,
    geminiConfigured: hasGeminiKey,
  });
});

// --- Module 1: AI Admission Assistant ---
app.post('/api/ai/admission/analyze', verifyFirebaseToken, async (req: AuthenticatedRequest, res) => {
  try {
    const body = req.body as Partial<AdmissionInput>;
    if (!body?.name || !body?.qualification || !body?.preferredCourse) {
      res.status(400).json({
        error: 'VALIDATION_ERROR',
        message: 'Name, current qualification, and preferred course are required.',
      });
      return;
    }

    const result = await analyzeAdmissionProfile({
      name: String(body.name).slice(0, 120),
      age: Number(body.age) || 18,
      qualification: String(body.qualification).slice(0, 150),
      previousMarks: String(body.previousMarks || '').slice(0, 200),
      percentageOrCgpa: String(body.percentageOrCgpa || '').slice(0, 32),
      preferredCourse: String(body.preferredCourse).slice(0, 150),
      preferredLocation: String(body.preferredLocation || 'Any').slice(0, 150),
      budget: String(body.budget || 'Flexible').slice(0, 100),
      collegePreference:
        body.collegePreference === 'government' || body.collegePreference === 'private'
          ? body.collegePreference
          : 'either',
      entranceExamDetails: String(body.entranceExamDetails || '').slice(0, 400),
    });
    res.json(result);
  } catch (error) {
    const formatted = formatGeminiError(error);
    res.status(formatted.status).json(formatted);
  }
});

app.post('/api/ai/admission/chat', verifyFirebaseToken, async (req: AuthenticatedRequest, res) => {
  try {
    const body = req.body as {
      message?: string;
      history?: { role: 'user' | 'model'; text: string }[];
      studentContext?: Partial<AdmissionInput>;
    };
    if (!body?.message || typeof body.message !== 'string' || !body.message.trim()) {
      res.status(400).json({ error: 'VALIDATION_ERROR', message: 'A question message is required.' });
      return;
    }

    const result = await chatAdmissionAssistant({
      message: body.message.trim().slice(0, 1500),
      history: Array.isArray(body.history) ? body.history : [],
      studentContext: body.studentContext,
    });
    res.json(result);
  } catch (error) {
    const formatted = formatGeminiError(error);
    res.status(formatted.status).json(formatted);
  }
});

// --- Module 3: Student Performance Prediction ---
app.post('/api/ai/performance/predict', verifyFirebaseToken, async (req: AuthenticatedRequest, res) => {
  try {
    const body = req.body as Partial<PerformancePredictionInput>;
    if (!body?.studentName || !Array.isArray(body?.subjects) || body.subjects.length === 0) {
      res.status(400).json({
        error: 'VALIDATION_ERROR',
        message: 'Student name and at least one subject mark record are required.',
      });
      return;
    }

    const sanitizedInput: PerformancePredictionInput = {
      studentName: String(body.studentName).slice(0, 120),
      previousSemesterScore: Math.max(0, Math.min(100, Number(body.previousSemesterScore) || 0)),
      internalAssessmentScore: Math.max(0, Math.min(100, Number(body.internalAssessmentScore) || 0)),
      attendancePercentage: Math.max(0, Math.min(100, Number(body.attendancePercentage) || 0)),
      assignmentCompletion: Math.max(0, Math.min(100, Number(body.assignmentCompletion) || 0)),
      studyHoursPerWeek: Math.max(0, Math.min(168, Number(body.studyHoursPerWeek) || 0)),
      subjects: body.subjects.slice(0, 20).map((s) => ({
        subject: String(s.subject || 'Subject').slice(0, 120),
        internalMarks: Number(s.internalMarks) || 0,
        previousMarks: Number(s.previousMarks) || 0,
        maxMarks: Number(s.maxMarks) || 100,
      })),
    };

    try {
      const result = await generatePerformancePrediction(sanitizedInput);
      res.json(result);
    } catch (geminiErr) {
      const formatted = formatGeminiError(geminiErr);
      if (formatted.code === 'GEMINI_KEY_MISSING') {
        const baseline = computeBaselinePrediction(sanitizedInput);
        res.status(200).json({
          baselinePredictedScore: baseline.predictedScore,
          methodologyNote:
            'Transparent Baseline Mathematical Model Only (Gemini API key not configured for narrative coaching).',
          expectedCategory: baseline.category,
          riskLevel: baseline.riskLevel,
          riskIndicators:
            baseline.riskLevel !== 'Low Risk'
              ? ['Attendance or internal assessment metrics fell below optimal thresholds.']
              : [],
          subjectStrengths: baseline.subjectForecasts
            .filter((s) => s.status === 'Strong')
            .map((s) => s.subject),
          weakSubjects: baseline.subjectForecasts
            .filter((s) => s.status === 'Needs Focus')
            .map((s) => s.subject),
          improvementSuggestions: [
            'Configure GEMINI_API_KEY in Settings > Secrets for personalized AI study recommendations.',
          ],
          subjectForecasts: baseline.subjectForecasts,
          aiNarrativeUnavailable: true,
        });
        return;
      }
      res.status(formatted.status).json(formatted);
    }
  } catch (error) {
    const formatted = formatGeminiError(error);
    res.status(formatted.status).json(formatted);
  }
});

// --- Module 4: AI Resume Analyzer (PDF Extract + Gemini Analysis) ---
app.post(
  '/api/ai/resume/extract-pdf',
  verifyFirebaseToken,
  upload.single('file'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'NO_FILE', message: 'Please attach a PDF resume file.' });
        return;
      }

      const isPdfMime = file.mimetype === 'application/pdf';
      const hasPdfMagic = file.buffer.subarray(0, 5).toString('ascii') === '%PDF-';

      if (!isPdfMime && !hasPdfMagic) {
        res.status(400).json({
          error: 'INVALID_FILE_TYPE',
          message: 'Only valid PDF files are supported for extraction.',
        });
        return;
      }

      const { text } = await extractText(new Uint8Array(file.buffer), { mergePages: true });
      const cleanedText = (typeof text === 'string' ? text : String(text || '')).trim();
      if (!cleanedText) {
        res.status(422).json({
          error: 'EMPTY_PDF_TEXT',
          message:
            'No selectable text was found in this PDF (it may be a scanned image). Please paste your resume text below.',
        });
        return;
      }

      res.json({
        fileName: file.originalname,
        extractedText: cleanedText.slice(0, 20000),
      });
    } catch (error) {
      res.status(500).json({
        error: 'PDF_PARSE_ERROR',
        message: error instanceof Error ? error.message : 'Failed to parse PDF file.',
      });
    }
  }
);

app.post('/api/ai/resume/analyze', verifyFirebaseToken, async (req: AuthenticatedRequest, res) => {
  try {
    const body = req.body as { resumeText?: string; targetRole?: string };
    if (!body?.resumeText || typeof body.resumeText !== 'string' || body.resumeText.trim().length < 40) {
      res.status(400).json({
        error: 'VALIDATION_ERROR',
        message: 'Please provide resume text (at least 40 characters) for analysis.',
      });
      return;
    }

    const result = await analyzeResumeText({
      resumeText: body.resumeText.trim(),
      targetRole: body.targetRole,
    });
    res.json(result);
  } catch (error) {
    const formatted = formatGeminiError(error);
    res.status(formatted.status).json(formatted);
  }
});

// --- Module 5: Career Recommendation Engine ---
app.post('/api/ai/career/recommend', verifyFirebaseToken, async (req: AuthenticatedRequest, res) => {
  try {
    const body = req.body as Partial<CareerProfileInput>;
    if (!body?.education) {
      res.status(400).json({
        error: 'VALIDATION_ERROR',
        message: 'Educational background is required for career recommendations.',
      });
      return;
    }

    const result = await generateCareerRecommendations({
      education: String(body.education).slice(0, 300),
      technicalSkills: Array.isArray(body.technicalSkills) ? body.technicalSkills.slice(0, 30) : [],
      softSkills: Array.isArray(body.softSkills) ? body.softSkills.slice(0, 20) : [],
      interests: Array.isArray(body.interests) ? body.interests.slice(0, 20) : [],
      preferredIndustries: Array.isArray(body.preferredIndustries)
        ? body.preferredIndustries.slice(0, 15)
        : [],
      academicPerformance: String(body.academicPerformance || 'Not specified').slice(0, 120),
      projects: String(body.projects || '').slice(0, 1500),
      certifications: Array.isArray(body.certifications) ? body.certifications.slice(0, 20) : [],
      careerGoals: String(body.careerGoals || '').slice(0, 600),
    });
    res.json(result);
  } catch (error) {
    const formatted = formatGeminiError(error);
    res.status(formatted.status).json(formatted);
  }
});

// --- Module 6: Personalized Learning Path Generator ---
app.post('/api/ai/learning/roadmap', verifyFirebaseToken, async (req: AuthenticatedRequest, res) => {
  try {
    const body = req.body as Partial<LearningPathInput>;
    if (!body?.targetCareer || !body?.qualification) {
      res.status(400).json({
        error: 'VALIDATION_ERROR',
        message: 'Target career and current educational qualification are required.',
      });
      return;
    }

    const skillLevel =
      body.skillLevel === 'Intermediate' || body.skillLevel === 'Advanced'
        ? body.skillLevel
        : 'Beginner';

    const result = await generateLearningRoadmap({
      qualification: String(body.qualification).slice(0, 150),
      existingSkills: Array.isArray(body.existingSkills) ? body.existingSkills.slice(0, 30) : [],
      targetCareer: String(body.targetCareer).slice(0, 120),
      skillLevel,
      hoursPerDay: Math.max(0.5, Math.min(16, Number(body.hoursPerDay) || 2)),
      durationWeeks: Math.max(1, Math.min(104, Math.round(Number(body.durationWeeks) || 12))),
      learningPreference: String(body.learningPreference || 'Hands-on projects').slice(0, 150),
    });
    res.json(result);
  } catch (error) {
    const formatted = formatGeminiError(error);
    res.status(formatted.status).json(formatted);
  }
});

// --- Module 7: AI Interview Preparation Assistant ---
app.post('/api/ai/interview/questions', verifyFirebaseToken, async (req: AuthenticatedRequest, res) => {
  try {
    const body = req.body as Partial<InterviewSetupInput>;
    if (!body?.jobRole) {
      res.status(400).json({ error: 'VALIDATION_ERROR', message: 'Target job role is required.' });
      return;
    }

    const difficulty =
      body.difficulty === 'Easy' || body.difficulty === 'Hard' ? body.difficulty : 'Medium';
    const validCategories = ['Technical', 'HR', 'Aptitude', 'Behavioral', 'Domain-Specific'] as const;
    const category = validCategories.includes(body.category as (typeof validCategories)[number])
      ? (body.category as (typeof validCategories)[number])
      : 'Technical';

    const questions = await generateInterviewQuestions({
      jobRole: String(body.jobRole).slice(0, 120),
      experienceLevel: String(body.experienceLevel || 'Entry-Level / Fresher').slice(0, 60),
      difficulty,
      category,
      questionCount: Number(body.questionCount) || 5,
    });

    res.json({ questions });
  } catch (error) {
    const formatted = formatGeminiError(error);
    res.status(formatted.status).json(formatted);
  }
});

app.post('/api/ai/interview/evaluate', verifyFirebaseToken, async (req: AuthenticatedRequest, res) => {
  try {
    const body = req.body as {
      jobRole?: string;
      category?: string;
      difficulty?: string;
      question?: string;
      expectedKeyPoints?: string[];
      answer?: string;
    };

    if (!body?.question || !body?.answer || !body.answer.trim()) {
      res.status(400).json({
        error: 'VALIDATION_ERROR',
        message: 'Question and candidate answer are required.',
      });
      return;
    }

    const result = await evaluateInterviewAnswer({
      jobRole: String(body.jobRole || 'Software Engineer').slice(0, 120),
      category: String(body.category || 'Technical').slice(0, 60),
      difficulty: String(body.difficulty || 'Medium').slice(0, 30),
      question: String(body.question).slice(0, 1000),
      expectedKeyPoints: Array.isArray(body.expectedKeyPoints) ? body.expectedKeyPoints : [],
      answer: String(body.answer).slice(0, 5000),
    });

    res.json(result);
  } catch (error) {
    const formatted = formatGeminiError(error);
    res.status(formatted.status).json(formatted);
  }
});

app.post('/api/ai/interview/summary', verifyFirebaseToken, async (req: AuthenticatedRequest, res) => {
  try {
    const body = req.body as {
      jobRole?: string;
      category?: string;
      evaluations?: { question: string; overallScore: number; strengths: string[]; weaknesses: string[] }[];
    };

    if (!Array.isArray(body?.evaluations) || body.evaluations.length === 0) {
      res.status(400).json({
        error: 'VALIDATION_ERROR',
        message: 'At least one evaluated question is required for summary generation.',
      });
      return;
    }

    const result = await generateInterviewSummary({
      jobRole: String(body.jobRole || 'Software Engineer').slice(0, 120),
      category: String(body.category || 'Technical').slice(0, 60),
      evaluations: body.evaluations,
    });

    res.json(result);
  } catch (error) {
    const formatted = formatGeminiError(error);
    res.status(formatted.status).json(formatted);
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');

  if (!isProd || !fs.existsSync(distDir)) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`EduPath AI server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
