import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Briefcase,
  Compass,
  FileText,
  GraduationCap,
  MessageSquareCode,
  TrendingUp,
  Users,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { EduPathLogo } from '../components/Logo';
import heroCampusImg from '../assets/images/hero_edupath_campus_1797138994034.jpg';
import featureCareerImg from '../assets/images/feature_career_studio_1797138995378.jpg';

const MODULES = [
  {
    num: '01',
    title: 'AI Admission Assistant',
    description:
      'Compare academic standing against transparent eligibility benchmarks, inspect college matches, and chat with an AI advisor that never invents deadlines or cutoffs.',
    icon: GraduationCap,
  },
  {
    num: '02',
    title: 'Smart Student Management',
    description:
      'Manage departments, courses, semesters, attendance logs, and internal assessment marks with role-based permissions and downloadable PDF transcripts.',
    icon: Users,
  },
  {
    num: '03',
    title: 'Performance Prediction',
    description:
      'Combine a transparent weighted baseline forecast with subject-level risk indicators and actionable study recommendations.',
    icon: TrendingUp,
  },
  {
    num: '04',
    title: 'AI Resume Analyzer',
    description:
      'Upload PDF resumes for automatic text extraction, structured skill scoring, keyword coverage notes, improved summaries, and downloadable PDF reports.',
    icon: FileText,
  },
  {
    num: '05',
    title: 'Career Recommendation Engine',
    description:
      'Match skills, projects, and academic standing against target industries with transparent compatibility breakdowns and role roadmaps.',
    icon: Briefcase,
  },
  {
    num: '06',
    title: 'Personalized Learning Roadmap',
    description:
      'Build stage-by-stage study plans calibrated to your available daily hours, complete with topic checklists, mini-projects, and streak tracking.',
    icon: Compass,
  },
  {
    num: '07',
    title: 'AI Mock Interview Studio',
    description:
      'Practice technical, HR, aptitude, and behavioral rounds one question at a time with instant scoring, strengths, and model answers.',
    icon: MessageSquareCode,
  },
];

export function LandingPage() {
  const { firebaseUser, isAdmin } = useAuth();
  const workspaceRoute = firebaseUser ? (isAdmin ? '/admin' : '/dashboard') : '/login';

  return (
    <div className="min-h-screen bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-40 bg-white/95 dark:bg-slate-950/95 backdrop-blur-xs border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto h-16 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-8">
          <Link to="/" className="whitespace-nowrap shrink-0">
            <EduPathLogo size={32} />
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-300">
            <a href="#modules" className="hover:text-blue-600 dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0">
              Modules
            </a>
            <a href="#architecture" className="hover:text-blue-600 dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0">
              Workflow
            </a>
            <a href="#roles" className="hover:text-blue-600 dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0">
              Roles
            </a>
            <Link to="/login" className="hover:text-blue-600 dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0">
              Sign In
            </Link>
          </nav>

          <Link
            to={firebaseUser ? workspaceRoute : '/register'}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold whitespace-nowrap shrink-0 transition-colors"
          >
            {firebaseUser ? 'Open Workspace' : 'Get Started'}
          </Link>
        </div>
      </header>

      {/* Hero Split */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 pb-16 lg:pt-20 lg:pb-24">
        <div className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-xs font-medium text-blue-600 dark:text-blue-400 mb-3">
              Academic & Career Intelligence Platform
            </p>
            <h1 className="font-display font-bold tracking-tight text-slate-900 dark:text-white text-balance leading-[1.1] text-[clamp(2.25rem,4vw,3.5rem)]">
              Guide every student from college admission to career readiness.
            </h1>
            <p className="mt-5 text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
              EduPath AI unifies student academic records, transparent performance forecasting, PDF resume evaluation, career matching, adaptive study roadmaps, and mock interviews in one workspace.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-5">
              <Link
                to={firebaseUser ? workspaceRoute : '/register'}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                {firebaseUser ? 'Go to Dashboard' : 'Create Student Account'}
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/login"
                className="text-sm font-semibold text-slate-700 dark:text-slate-200 hover:text-blue-600 dark:hover:text-blue-400 underline underline-offset-4 whitespace-nowrap shrink-0"
              >
                Sign in with Google or Email
              </Link>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="h-full min-h-[300px] lg:min-h-[420px] rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-gradient-to-br from-blue-50 via-indigo-50 to-slate-100 dark:from-slate-900 dark:to-slate-800">
              <img
                src={heroCampusImg}
                alt="University students collaborating in a bright modern campus atrium"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        </div>

        {/* Full-Width Key Outcome Strip */}
        <div className="mt-14 grid grid-cols-2 lg:grid-cols-4 gap-6 pt-10 border-t border-slate-200 dark:border-slate-800">
          <div>
            <p className="font-mono text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tabular-nums">
              7 Modules
            </p>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Admission, records, prediction, resume, career, learning, and interviews
            </p>
          </div>
          <div>
            <p className="font-mono text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tabular-nums">
              100% Real
            </p>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Server-side Gemini structured JSON & Firestore cloud persistence
            </p>
          </div>
          <div>
            <p className="font-mono text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tabular-nums">
              2 Roles
            </p>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Dedicated Student Intelligence Portal and Institutional Admin Console
            </p>
          </div>
          <div>
            <p className="font-mono text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tabular-nums">
              PDF Export
            </p>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Instant academic transcripts and AI resume evaluation reports
            </p>
          </div>
        </div>
      </section>

      {/* Seven Modules Bento Grid */}
      <section id="modules" className="bg-slate-50 dark:bg-slate-900/50 border-y border-slate-200 dark:border-slate-800 py-16 lg:py-24">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white text-balance">
              Seven integrated modules built around the complete student lifecycle.
            </h2>
            <p className="mt-3 text-base text-slate-600 dark:text-slate-300">
              Every module reads and writes structured records so insights from coursework directly inform career and interview preparation.
            </p>
          </div>

          <div className="mt-12 grid md:grid-cols-2 lg:grid-cols-3 gap-6">
            {MODULES.map((mod, idx) => {
              const Icon = mod.icon;
              return (
                <div
                  key={mod.num}
                  className={`rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col justify-between ${
                    idx === 0 ? 'lg:col-span-2' : ''
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between mb-4">
                      <span className="text-xs font-mono font-semibold text-blue-600 dark:text-blue-400">
                        {mod.num}. Module
                      </span>
                      <Icon className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                    </div>
                    <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                      {mod.title}
                    </h3>
                    <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      {mod.description}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Mechanism & Architecture */}
      <section id="architecture" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-24">
        <div className="grid lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-6">
            <div className="h-full min-h-[280px] rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900">
              <img
                src={featureCareerImg}
                alt="Study desk displaying academic analytics and progress trends"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
          </div>

          <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white text-balance">
              Transparent analytics backed by verified academic records.
            </h2>
            <div className="space-y-4">
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  Explainable Baseline Forecasts
                </h3>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                  Performance predictions explicitly display weights across prior semesters, internals, attendance, and study hours rather than opaque black-box guesses.
                </p>
              </div>
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  Honest Admission & Resume Guidance
                </h3>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                  College suggestions clearly separate general guidance from official university fee schedules and deadlines, and resume scoring never fabricates proprietary employer ATS claims.
                </p>
              </div>
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  Role-Enforced Cloud Persistence
                </h3>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                  Students own their private career, resume, roadmap, and interview records while administrators manage institutional cohorts, attendance, and marks securely.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Role Workflows */}
      <section id="roles" className="bg-slate-50 dark:bg-slate-900/50 border-t border-slate-200 dark:border-slate-800 py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid md:grid-cols-2 gap-8">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8">
            <p className="text-xs font-medium text-blue-600 dark:text-blue-400">For Students</p>
            <h3 className="mt-2 font-display text-xl font-bold text-slate-900 dark:text-white">
              Personal Academic & Career Copilot
            </h3>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Track semester attendance and marks, upload PDF resumes, explore matching career tracks, follow weekly study checklists, and practice live AI mock interviews.
            </p>
            <Link
              to="/register"
              className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-blue-600 dark:text-blue-400 hover:underline"
            >
              Register as a student
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8">
            <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400">For Administrators</p>
            <h3 className="mt-2 font-display text-xl font-bold text-slate-900 dark:text-white">
              Department & Student Intelligence Console
            </h3>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Manage student rosters, departments, courses, subjects, daily attendance, internal examination marks, and early-warning support flags across cohorts.
            </p>
            <Link
              to="/login"
              className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
            >
              Sign in to Admin Console
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800 py-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-3">
            <EduPathLogo size={26} />
            <span aria-hidden="true">·</span>
            <span>Education & Career Intelligence</span>
          </div>
          <div className="flex items-center gap-6">
            <Link to="/login" className="hover:text-slate-900 dark:hover:text-white">Login</Link>
            <Link to="/register" className="hover:text-slate-900 dark:hover:text-white">Register</Link>
            <Link to="/forgot-password" className="hover:text-slate-900 dark:hover:text-white">Reset Password</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
