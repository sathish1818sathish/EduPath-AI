import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, Database, Users } from 'lucide-react';
import { collection, getDocs, limit, query } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { AppShell } from '../components/AppShell';
import { DEMO_STUDENTS, seedAdminDemoDirectory } from '../lib/demoData';
import type { StudentRecord } from '../types/edupath';

export function AdminDashboardPage() {
  const { isAdmin, authReady } = useAuth();
  const { toast } = useToast();

  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [aiCounts, setAiCounts] = useState({ resumes: 0, careers: 0, interviews: 0 });
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);

  const loadAdminMetrics = async () => {
    setLoading(true);
    try {
      const [stuSnap, resSnap, carSnap, intSnap] = await Promise.all([
        getDocs(query(collection(db, 'students'), limit(100))),
        getDocs(query(collection(db, 'resume_analyses'), limit(100))),
        getDocs(query(collection(db, 'career_recommendations'), limit(100))),
        getDocs(query(collection(db, 'interview_sessions'), limit(100))),
      ]);
      const loadedStudents = stuSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<StudentRecord, 'id'>),
      }));
      setStudents(loadedStudents);
      setAiCounts({
        resumes: resSnap.size,
        careers: carSnap.size,
        interviews: intSnap.size,
      });
    } catch {
      setStudents([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!authReady || !isAdmin) return;
    void loadAdminMetrics();
  }, [authReady, isAdmin]);

  const handleSeedDemo = async () => {
    setSeeding(true);
    try {
      await seedAdminDemoDirectory();
      await loadAdminMetrics();
      toast({
        title: 'Demo directory seeded',
        description: '12 demo students, departments, courses, subjects, and attendance logs added.',
        type: 'success',
      });
    } catch (err) {
      toast({
        title: 'Seed failed',
        description: err instanceof Error ? err.message : 'Unable to seed demo records.',
        type: 'error',
      });
    } finally {
      setSeeding(false);
    }
  };

  const displayStudents = useMemo(() => {
    if (students.length > 0) return students;
    return DEMO_STUDENTS.map((s, idx) => ({ id: `preview_${idx}`, ...s }));
  }, [students]);

  const isPreviewMode = !loading && students.length === 0;

  const stats = useMemo(() => {
    const total = displayStudents.length;
    const avgScore =
      total > 0
        ? (displayStudents.reduce((acc, s) => acc + (s.cgpa || 0), 0) / total).toFixed(1)
        : '0.0';
    const avgAttendance =
      total > 0
        ? (displayStudents.reduce((acc, s) => acc + (s.attendance || 0), 0) / total).toFixed(1)
        : '0.0';
    const supportNeeded = displayStudents.filter((s) => s.attendance < 75 || s.cgpa < 65);
    return { total, avgScore, avgAttendance, supportNeeded };
  }, [displayStudents]);

  const deptChartData = useMemo(() => {
    const map = new Map<string, { dept: string; count: number; avgScoreSum: number }>();
    for (const s of displayStudents) {
      const shortDept =
        s.department === 'Computer Science & Engineering'
          ? 'CSE'
          : s.department === 'Data Science & AI'
            ? 'DS & AI'
            : s.department === 'Electronics & Communication'
              ? 'ECE'
              : s.department === 'Mechanical Engineering'
                ? 'Mech'
                : 'Business';
      const entry = map.get(shortDept) || { dept: shortDept, count: 0, avgScoreSum: 0 };
      entry.count += 1;
      entry.avgScoreSum += s.cgpa || 0;
      map.set(shortDept, entry);
    }
    return Array.from(map.values()).map((e) => ({
      department: e.dept,
      students: e.count,
      avgScore: Number((e.avgScoreSum / e.count).toFixed(1)),
    }));
  }, [displayStudents]);

  return (
    <AppShell
      title="Administrator Analytics Console"
      subtitle="Institutional cohorts, attendance benchmarks, academic support flags, and AI usage"
    >
      {/* Seed Banner if empty */}
      {isPreviewMode && (
        <div className="mb-6 rounded-2xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="text-sm text-blue-900 dark:text-blue-200">
            <p className="font-semibold">Showing local Demo Preview data (Firestore directory is currently empty)</p>
            <p className="text-xs mt-0.5 text-blue-700 dark:text-blue-300">
              Click Seed Demo Directory to persist 12 sample students, 5 departments, courses, subjects, and attendance logs into Firestore.
            </p>
          </div>
          <button
            type="button"
            disabled={seeding}
            onClick={handleSeedDemo}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <Database className="w-4 h-4" />
            {seeding ? 'Seeding...' : 'Seed Demo Directory'}
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Total Students</p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {stats.total}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Active enrolled</p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Avg. Performance</p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-blue-600 dark:text-blue-400">
            {stats.avgScore}%
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Institution-wide</p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Avg. Attendance</p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
            {stats.avgAttendance}%
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Target threshold 75%</p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Support Flagged</p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-amber-600 dark:text-amber-400">
            {stats.supportNeeded.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">At-risk students</p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">AI Module Activity</p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-indigo-600 dark:text-indigo-400">
            {aiCounts.resumes + aiCounts.careers + aiCounts.interviews}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {aiCounts.resumes}R · {aiCounts.careers}C · {aiCounts.interviews}I
          </p>
        </div>
      </div>

      {/* Charts & At-Risk Queue */}
      <div className="mt-6 grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Department Cohort & Performance
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Average score (%) and enrolled student count by department
              </p>
            </div>
            <Link
              to="/students"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
            >
              <Users className="w-3.5 h-3.5" />
              Manage Records
            </Link>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={deptChartData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="department" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip />
                <Bar dataKey="avgScore" name="Avg Score %" fill="#2563EB" radius={[6, 6, 0, 0]} />
                <Bar dataKey="students" name="Students" fill="#6366F1" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Students Requiring Academic Support
            </h2>
            <AlertTriangle className="w-4 h-4 text-amber-600" />
          </div>
          {stats.supportNeeded.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              All enrolled students are currently above minimum attendance and performance thresholds.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {stats.supportNeeded.map((s) => (
                <div key={s.id} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {s.name}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {s.department} · Sem {s.semester}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono text-xs font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                      Att: {s.attendance}%
                    </p>
                    <p className="font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                      Score: {s.cgpa}%
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
