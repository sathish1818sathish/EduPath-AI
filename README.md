# EduPath AI — Education & Career Intelligence Platform

EduPath AI is a full-stack React, TypeScript, Express, Firebase, and Google Gemini platform uniting seven intelligent academic and career modules in a single role-aware workspace.

## Architecture Overview

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, React Router, Recharts, Lucide Icons, jsPDF.
- **Backend**: Express.js (`server.ts`) with Firebase ID token signature verification (`server/authMiddleware.ts`), PDF text extraction (`unpdf` + `multer`), and six dedicated server-side Gemini AI services (`server/services/`).
- **Database & Auth**: Firebase Authentication, Cloud Firestore (`firestore.rules`), and Firebase Storage.

## Integrated Modules

1. **AI Admission Assistant** (`/admission`) — Eligibility evaluation, college recommendations, side-by-side comparison, and conversational Gemini admission guidance.
2. **Smart Student Management** (`/students`) — Admin CRUD for students, departments, courses, subjects, and attendance logs; Student personal transcripts and PDF academic report downloads.
3. **Academic Performance Prediction** (`/performance`) — Transparent weighted baseline forecast model paired with Gemini risk indicators and improvement suggestions.
4. **AI Resume Analyzer** (`/resume`) — PDF upload & text extraction, section-by-section scoring, keyword coverage notes, improved summary, and downloadable PDF analysis report.
5. **Career Recommendation Engine** (`/career`) — Role compatibility scoring with explicit weight breakdowns, missing skill analysis, bookmarking, and side-by-side career comparison.
6. **Personalized Learning Path Generator** (`/learning`) — Multi-stage adaptive curriculum generator with topic completion tracking, daily study split, and streak tracking.
7. **AI Interview Preparation Studio** (`/interview`) — Question-by-question live mock interviews across Technical, HR, Aptitude, Behavioral, and Domain-Specific rounds with scoring and final coaching summaries.

## Setup & Installation

1. Install dependencies:
   ```bash
   npm install
   ```

2. Configure environment variables:
   - Set `GEMINI_API_KEY` in `.env` or via **Settings > Secrets**.
   - Ensure `firebase-applet-config.json` is present in the project root.

3. Enable Authentication Providers in Firebase Console:
   - **Google Sign-In** is ready out of the box.
   - To use Email/Password student registration & login, enable **Email/Password** in Firebase Console → Authentication → Sign-in method.

4. Run locally in development:
   ```bash
   npm run dev
   ```

5. Build and run in production:
   ```bash
   npm run build
   npm start
   ```
