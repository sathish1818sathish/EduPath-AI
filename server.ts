import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import { verifyFirebaseToken, type AuthenticatedRequest } from './server/authMiddleware.ts';
import { formatGeminiError } from './server/geminiClient.ts';
import { getGeminiModelStatusSnapshot } from './server/services/geminiModelService.ts';
import {
  analyzeAdmissionProfile,
  chatAdmissionAssistant,
  type AdmissionInput,
} from './server/services/admissionAssistantService.ts';
import {
  generatePerformancePrediction,
  type PerformancePredictionInput,
} from './server/services/performancePredictionService.ts';
import { analyzeResumeText } from './server/services/resumeAnalyzerService.ts';
import { processUploadedResumeFile } from './server/services/resumeExtractionOrchestrator.ts';
import {
  MAX_RESUME_FILE_BYTES,
  ResumeFileValidationError,
} from './server/services/resumeFileValidationService.ts';
import { ResumeExtractionError } from './server/services/pdfExtractionService.ts';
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
} from './server/services/mockInterviewService.ts';

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.set('trust proxy', 1);
app.use(express.json({ limit: '2mb' }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_RESUME_FILE_BYTES },
});

// Public health check (no secrets returned)
app.get('/api/health', (_req, res) => {
  const hasGeminiKey = Boolean(
    process.env.GEMINI_API_KEY?.trim() && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
  );
  res.json({
    ok: true,
    geminiConfigured: hasGeminiKey,
    modelConfig: getGeminiModelStatusSnapshot(),
  });
});

function sendFormattedGeminiError(res: express.Response, error: unknown) {
  const formatted = formatGeminiError(error);
  if (formatted.retryAfterSeconds) {
    res.setHeader('Retry-After', String(formatted.retryAfterSeconds));
  }
  res.status(formatted.status).json(formatted);
}

// --- Module 1: AI Admission Assistant ---
app.post('/api/ai/admission/analyze', verifyFirebaseToken, async (req: AuthenticatedRequest, res) => {
  try {
    const body = req.body as Partial<AdmissionInput> & { bypassCache?: boolean };
    const qualification = typeof body?.qualification === 'string' ? body.qualification.trim() : '';
    const preferredCourse = typeof body?.preferredCourse === 'string' ? body.preferredCourse.trim() : '';
    const percentageOrCgpa = typeof body?.percentageOrCgpa === 'string' ? body.percentageOrCgpa.trim() : '';

    if (!qualification || !preferredCourse || !percentageOrCgpa) {
      res.status(400).json({
        error: 'VALIDATION_ERROR',
        message: 'Educational qualification, percentage/CGPA, and preferred course are required.',
      });
      return;
    }

    let validAge: number | undefined;
    if (body.age !== undefined && body.age !== null && String(body.age).trim() !== '') {
      const parsed = Number(body.age);
      if (!Number.isFinite(parsed) || !Number.isInteger(parsed) || parsed < 14 || parsed > 100) {
        res.status(400).json({
          error: 'VALIDATION_ERROR',
          message: 'Age must be a whole number between 14 and 100.',
        });
        return;
      }
      validAge = parsed;
    }

    const result = await analyzeAdmissionProfile({
      uid: req.authUser?.uid,
      age: validAge,
      qualification: qualification.slice(0, 150),
      previousMarks: String(body.previousMarks || '').trim().slice(0, 200),
      percentageOrCgpa: percentageOrCgpa.slice(0, 32),
      preferredCourse: preferredCourse.slice(0, 150),
      preferredLocation: String(body.preferredLocation || '').trim().slice(0, 150),
      budget: String(body.budget || '').trim().slice(0, 100),
      collegePreference:
        body.collegePreference === 'government' ||
        body.collegePreference === 'private' ||
        body.collegePreference === 'either'
          ? body.collegePreference
          : '',
      entranceExamDetails: String(body.entranceExamDetails || '').trim().slice(0, 400),
      bypassCache: Boolean(body.bypassCache),
    });
    res.json(result);
  } catch (error) {
    sendFormattedGeminiError(res, error);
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
    sendFormattedGeminiError(res, error);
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
        internalMarks: Math.max(0, Number(s.internalMarks) || 0),
        previousMarks: Math.max(0, Number(s.previousMarks) || 0),
        maxMarks: Math.max(1, Number(s.maxMarks) || 100),
      })),
      historicalSemesters: Array.isArray(body.historicalSemesters)
        ? body.historicalSemesters.slice(0, 12).map((h) => ({
            semesterLabel: String(h.semesterLabel || 'Term').slice(0, 32),
            score: Math.max(0, Math.min(100, Number(h.score) || 0)),
          }))
        : undefined,
    };

    const result = await generatePerformancePrediction(sanitizedInput);
    res.json(result);
  } catch (error) {
    sendFormattedGeminiError(res, error);
  }
});

// --- Module 4: AI Resume Analyzer (Multi-Format Extract + Gemini Analysis) ---
async function handleResumeExtractRequest(req: AuthenticatedRequest, res: express.Response) {
  try {
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'NO_FILE', message: 'Please attach a resume file.' });
      return;
    }

    const bodyMeta = (req.body || {}) as { lastModified?: unknown };
    const result = await processUploadedResumeFile({
      originalName: typeof file.originalname === 'string' ? file.originalname : 'resume',
      mimeType: typeof file.mimetype === 'string' ? file.mimetype : '',
      buffer: file.buffer,
      lastModified: Number(bodyMeta.lastModified) || Date.now(),
      uid: req.authUser?.uid,
    });

    res.json(result);
  } catch (error) {
    if (error instanceof ResumeFileValidationError || error instanceof ResumeExtractionError) {
      res.status(error.status).json({
        error: error.code,
        code: error.code,
        retryable: false,
        message: error.message,
      });
      return;
    }
    sendFormattedGeminiError(res, error);
  }
}

app.post(
  '/api/ai/resume/extract',
  verifyFirebaseToken,
  upload.single('file'),
  handleResumeExtractRequest
);

// Preserve backwards-compatible route alias
app.post(
  '/api/ai/resume/extract-pdf',
  verifyFirebaseToken,
  upload.single('file'),
  handleResumeExtractRequest
);

app.post('/api/ai/resume/analyze', verifyFirebaseToken, async (req: AuthenticatedRequest, res) => {
  try {
    const body = req.body as {
      resumeText?: string;
      targetRole?: string;
      targetJobDescription?: string;
      fileFormat?: string;
      bypassCache?: boolean;
    };
    if (!body?.resumeText || typeof body.resumeText !== 'string' || body.resumeText.trim().length < 40) {
      res.status(400).json({
        error: 'VALIDATION_ERROR',
        code: 'VALIDATION_ERROR',
        retryable: false,
        message: 'Please provide extracted or pasted resume text (at least 40 characters) for analysis.',
      });
      return;
    }

    const result = await analyzeResumeText({
      resumeText: body.resumeText.trim(),
      targetRole: body.targetRole,
      targetJobDescription: body.targetJobDescription,
      fileFormat: body.fileFormat,
      uid: req.authUser?.uid,
      bypassCache: Boolean(body.bypassCache),
    });
    res.json(result);
  } catch (error) {
    sendFormattedGeminiError(res, error);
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
    sendFormattedGeminiError(res, error);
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
    sendFormattedGeminiError(res, error);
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
    sendFormattedGeminiError(res, error);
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
    sendFormattedGeminiError(res, error);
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
    sendFormattedGeminiError(res, error);
  }
});

app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      res.status(400).json({
        error: 'FILE_TOO_LARGE',
        code: 'FILE_TOO_LARGE',
        retryable: false,
        message: 'Uploaded file exceeds the 10 MB size limit.',
      });
      return;
    }
    res.status(400).json({
      error: 'UPLOAD_ERROR',
      code: 'UPLOAD_ERROR',
      retryable: false,
      message: err.message,
    });
    return;
  }
  if (err instanceof SyntaxError && 'body' in err) {
    res.status(400).json({
      error: 'INVALID_JSON',
      code: 'INVALID_JSON',
      retryable: false,
      message: 'Malformed JSON request payload.',
    });
    return;
  }
  next(err);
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
