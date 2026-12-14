import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowUpRight,
  Briefcase,
  Compass,
  Database,
  FileText,
  GraduationCap,
  MessageSquareCode,
  TrendingUp,
} from 'lucide-react';
import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { AppShell } from '../components/AppShell';
import { seedPersonalDemoWorkspace } from '../lib/demoData';
import type {
  CareerRecommendationRecord,
  InterviewSessionRecord,
  LearningRoadmapRecord,
  ResumeAnalysisRecord,
} from '../types/edupath';

export function StudentDashboardPage() {
  const { userProfile, studentRecord, authReady } = useAuth();
  const { toast } = useToast();

  const [resumes, setResumes] = useState<ResumeAnalysisRecord[]>([]);
  const [careers, setCareers] = useState<CareerRecommendationRecord[]>([]);
  const [roadmaps, setRoadmaps] = useState<LearningRoadmapRecord[]>([]);
  const [interviews, setInterviews] = useState<InterviewSessionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);

  const loadDashboardData = async (uid: string) => {
    setLoading(true);
    try {
      const [resSnap, carSnap, roadSnap, intSnap] = await Promise.all([
        getDocs(query(collection(db, 'resume_analyses'), where('uid', '==', uid), limit(5))),
        getDocs(query(collection(db, 'career_recommendations'), where('uid', '==', uid), limit(5))),
        getDocs(query(collection(db, 'learning_roadmaps'), where('uid', '==', uid), limit(5))),
        getDocs(query(collection(db, 'interview_sessions'), where('uid', '==', uid), limit(5))),
      ]);
      setResumes(resSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ResumeAnalysisRecord, 'id'>) })));
      setCareers(carSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CareerRecommendationRecord, 'id'>) })));
      setRoadmaps(roadSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LearningRoadmapRecord, 'id'>) })));
      setInterviews(intSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<InterviewSessionRecord, 'id'>) })));
    } catch {
      // Non-fatal fallback to empty arrays
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!authReady || !userProfile?.uid) return;
    void loadDashboardData(userProfile.uid);
  }, [authReady, userProfile?.uid]);

  const handleLoadDemo = async () => {
    if (!userProfile?.uid) return;
    setSeeding(true);
    try {
      await seedPersonalDemoWorkspace(userProfile.uid);
      await loadDashboardData(userProfile.uid);
      toast({
        title: 'Demo workspace loaded',
        description: 'Sample resume, career match, roadmap, and interview history added.',
        type: 'success',
      });
    } catch (err) {
      toast({
        title: 'Could not load demo data',
        description: err instanceof Error ? err.message : 'Please try again.',
        type: 'error',
      });
    } finally {
      setSeeding(false);
    }
  };

  const latestResume = resumes[0];
  const latestCareer = careers[0];
  const latestRoadmap = roadmaps[0];
  const latestInterview = interviews[0];

  const attendancePct = studentRecord?.attendance ?? 88;
  const overallPerf = studentRecord?.cgpa ?? 82.5;
  const predictedPerf = useMemo(() => {
    const assign = studentRecord?.assignmentCompletion ?? 90;
    const study = Math.min(100, ((studentRecord?.studyHoursPerWeek ?? 18) / 28) * 100);
    return Number((overallPerf * 0.65 + attendancePct * 0.15 + assign * 0.15 + study * 0.05).toFixed(1));
  }, [overallPerf, attendancePct, studentRecord]);

  const careerReadiness = useMemo(() => {
    const rScore = latestResume?.overallScore ?? 0;
    const cScore = latestCareer?.recommendations?.[0]?.compatibilityScore ?? 0;
    const iScore = latestInterview?.overallScore ?? 0;
    const activeScores = [rScore, cScore, iScore].filter((s) => s > 0);
    if (activeScores.length === 0) return Math.round(overallPerf * 0.85);
    return Math.round(activeScores.reduce((a, b) => a + b, 0) / activeScores.length);
  }, [latestResume, latestCareer, latestInterview, overallPerf]);

  const subjectChartData = useMemo(() => {
    const marks = studentRecord?.subjectMarks || [];
    if (marks.length === 0) {
      return [
        { subject: 'DSA', internal: 26, external: 58, total: 84 },
        { subject: 'DBMS', internal: 25, external: 56, total: 81 },
        { subject: 'ML Foundations', internal: 27, external: 59, total: 86 },
      ];
    }
    return marks.map((m) => ({
      subject: m.subject.length > 16 ? `${m.subject.slice(0, 14)}…` : m.subject,
      internal: m.internalMarks,
      external: m.externalMarks,
      total: m.internalMarks + m.externalMarks,
    }));
  }, [studentRecord]);

  const trendData = [
    { month: 'Aug', attendance: Math.max(70, attendancePct - 4), performance: Math.max(60, overallPerf - 5) },
    { month: 'Sep', attendance: Math.max(72, attendancePct - 2), performance: Math.max(62, overallPerf - 3) },
    { month: 'Oct', attendance: Math.max(74, attendancePct - 1), performance: Math.max(65, overallPerf - 1) },
    { month: 'Nov', attendance: attendancePct, performance: overallPerf },
    { month: 'Dec (Est.)', attendance: attendancePct, performance: predictedPerf },
  ];

  const skillData = useMemo(() => {
    const skills = studentRecord?.skills?.length ? studentRecord.skills : ['Python', 'TypeScript', 'SQL', 'Problem Solving'];
    return skills.slice(0, 6).map((skill, idx) => ({
      skill,
      proficiency: Math.min(95, 68 + ((idx * 7 + Math.round(overallPerf)) % 26)),
    }));
  }, [studentRecord, overallPerf]);

  const upcomingTasks = useMemo(() => {
    if (latestRoadmap?.stages?.length) {
      return latestRoadmap.stages
        .flatMap((s) => s.topics.filter((t) => !t.completed).map((t) => ({ stage: s.title, title: t.title })))
        .slice(0, 4);
    }
    return [
      { stage: 'Academic Focus', title: 'Run Performance Prediction to review subject risk indicators' },
      { stage: 'Career Readiness', title: 'Upload your PDF resume for structured skill scoring' },
      { stage: 'Study Plan', title: 'Generate a personalized learning roadmap for your target role' },
    ];
  }, [latestRoadmap]);

  return (
    <AppShell
      title={`Welcome back, ${userProfile?.displayName || 'Student'}`}
      subtitle={`${studentRecord?.department || 'Computer Science & Engineering'} · ${studentRecord?.course || 'B.Tech'} · Semester ${studentRecord?.semester ?? 6} (${studentRecord?.academicYear || '2025-26'})`}
    >
      {/* Top Action Strip */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
          <span>ID: <strong className="font-mono text-slate-900 dark:text-white">{studentRecord?.studentCode || 'Pending'}</strong></span>
          <span aria-hidden="true">·</span>
          <span>Academic Year: <strong className="text-slate-900 dark:text-white">{studentRecord?.academicYear || '2025-26'}</strong></span>
          <span aria-hidden="true">·</span>
          <span>Study Hours: <strong className="font-mono tabular-nums text-slate-900 dark:text-white">{studentRecord?.studyHoursPerWeek ?? 18} hrs/wk</strong></span>
        </div>
        {!loading && resumes.length === 0 && roadmaps.length === 0 && (
          <button
            type="button"
            disabled={seeding}
            onClick={handleLoadDemo}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 text-xs font-semibold hover:bg-blue-100 dark:hover:bg-blue-900/50 transition-colors whitespace-nowrap shrink-0"
          >
            <Database className="w-4 h-4" />
            {seeding ? 'Loading Sample Data...' : 'Load Sample Demo Workspace'}
          </button>
        )}
      </div>

      {/* Primary KPI Grid */}
      <div className="mt-6 grid grid-cols-2 lg:grid-cols-6 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Attendance</p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {attendancePct}%
          </p>
          <p className="mt-1 text-xs text-emerald-600 dark:text-emerald-400">
            {attendancePct >= 75 ? 'Above 75% target' : 'Needs attention'}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Academic Score</p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {overallPerf}%
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Current semester</p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Baseline Forecast</p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-blue-600 dark:text-blue-400">
            {predictedPerf}%
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Weighted estimate</p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Resume Score</p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {latestResume ? `${latestResume.overallScore}/100` : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {latestResume ? (latestResume.isDemo ? 'Demo analysis' : 'Latest PDF') : 'Not analyzed'}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Career Readiness</p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-indigo-600 dark:text-indigo-400">
            {careerReadiness}%
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Composite readiness</p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Roadmap Progress</p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {latestRoadmap ? `${latestRoadmap.completionPercentage}%` : '0%'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {latestRoadmap ? `${latestRoadmap.streakDays ?? 0}d streak` : 'No active plan'}
          </p>
        </div>
      </div>

      {/* Charts Row */}
      <div className="mt-6 grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Subject-Wise Academic Performance
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Internal vs. external marks distribution across current subjects
              </p>
            </div>
            <Link to="/performance" className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline">
              Predict Trend
            </Link>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={subjectChartData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="subject" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} domain={[0, 100]} />
                <Tooltip />
                <Bar dataKey="internal" name="Internal" stackId="a" fill="#4F46E5" radius={[0, 0, 0, 0]} />
                <Bar dataKey="external" name="External" stackId="a" fill="#2563EB" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="mb-4">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Attendance & Performance Trend
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Monthly trajectory with baseline projected next point
            </p>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trendData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} domain={[50, 100]} />
                <Tooltip />
                <Area type="monotone" dataKey="attendance" name="Attendance %" stroke="#0284C7" fill="#0284C7" fillOpacity={0.12} strokeWidth={2} />
                <Area type="monotone" dataKey="performance" name="Score %" stroke="#4F46E5" fill="#4F46E5" fillOpacity={0.16} strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Bottom Workspace Grid: Skills, Tasks, Recent AI Activity, Quick Launch */}
      <div className="mt-6 grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Skill Development Overview
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Profile competencies aligned to your career targets
          </p>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={skillData} layout="vertical" margin={{ top: 0, right: 16, left: 10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis type="category" dataKey="skill" width={92} tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip />
                <Bar dataKey="proficiency" name="Readiness" fill="#6366F1" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Upcoming Learning Tasks
            </h2>
            <Link to="/learning" className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline">
              Open Roadmap
            </Link>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {upcomingTasks.map((task, i) => (
              <div key={i} className="py-3 first:pt-0 last:pb-0">
                <p className="text-xs text-slate-500 dark:text-slate-400">{task.stage}</p>
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100 mt-0.5">
                  {task.title}
                </p>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white mb-4">
            AI Modules & Recent Activity
          </h2>
          <div className="space-y-2.5">
            {[
              { label: 'Admission Assistant', to: '/admission', icon: GraduationCap, note: 'Eligibility & chatbot' },
              { label: 'Performance Predictor', to: '/performance', icon: TrendingUp, note: 'Forecast & risk check' },
              { label: 'Resume Analyzer', to: '/resume', icon: FileText, note: latestResume ? `Score ${latestResume.overallScore}/100` : 'Upload PDF' },
              { label: 'Career Engine', to: '/career', icon: Briefcase, note: latestCareer ? `${latestCareer.recommendations.length} roles matched` : 'Explore paths' },
              { label: 'Learning Roadmap', to: '/learning', icon: Compass, note: latestRoadmap ? `${latestRoadmap.completionPercentage}% complete` : 'Create plan' },
              { label: 'Mock Interview', to: '/interview', icon: MessageSquareCode, note: latestInterview ? `Last ${latestInterview.overallScore ?? '—'}/100` : 'Start session' },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className="flex items-center justify-between p-2.5 rounded-xl border border-slate-100 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Icon className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">{item.label}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{item.note}</p>
                    </div>
                  </div>
                  <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                </Link>
              );
            })}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
