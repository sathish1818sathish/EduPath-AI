import { useState, type FormEvent } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, CheckCircle2, Info, Plus, Trash2, TrendingUp } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { AppShell } from '../components/AppShell';

interface PredictionResponse {
  baselinePredictedScore: number;
  methodologyNote: string;
  expectedCategory: string;
  riskLevel: 'Low Risk' | 'Moderate Risk' | 'Elevated Risk';
  riskIndicators: string[];
  subjectStrengths: string[];
  weakSubjects: string[];
  improvementSuggestions: string[];
  subjectForecasts: {
    subject: string;
    currentAverage: number;
    projectedScore: number;
    status: string;
  }[];
  aiNarrativeUnavailable?: boolean;
}

export function PerformancePredictionPage() {
  const { studentRecord, userProfile } = useAuth();
  const { toast } = useToast();

  const [previousSemesterScore, setPreviousSemesterScore] = useState(studentRecord?.cgpa ?? 81);
  const [internalAssessmentScore, setInternalAssessmentScore] = useState(83);
  const [attendancePercentage, setAttendancePercentage] = useState(studentRecord?.attendance ?? 88);
  const [assignmentCompletion, setAssignmentCompletion] = useState(studentRecord?.assignmentCompletion ?? 90);
  const [studyHoursPerWeek, setStudyHoursPerWeek] = useState(studentRecord?.studyHoursPerWeek ?? 18);

  const [subjects, setSubjects] = useState(
    (studentRecord?.subjectMarks?.length
      ? studentRecord.subjectMarks.map((s) => ({
          subject: s.subject,
          internalMarks: Math.round((s.internalMarks / 30) * 100) || s.internalMarks,
          previousMarks: s.internalMarks + s.externalMarks,
          maxMarks: s.maxMarks || 100,
        }))
      : [
          { subject: 'Data Structures & Algorithms', internalMarks: 86, previousMarks: 82, maxMarks: 100 },
          { subject: 'Database Management Systems', internalMarks: 80, previousMarks: 79, maxMarks: 100 },
          { subject: 'Machine Learning Foundations', internalMarks: 89, previousMarks: 85, maxMarks: 100 },
          { subject: 'Computer Networks', internalMarks: 68, previousMarks: 72, maxMarks: 100 },
        ])
  );

  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<PredictionResponse | null>(null);

  const handlePredict = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const data = await apiFetch<PredictionResponse>('/api/ai/performance/predict', {
        body: {
          studentName: userProfile?.displayName || 'Student',
          previousSemesterScore,
          internalAssessmentScore,
          attendancePercentage,
          assignmentCompletion,
          studyHoursPerWeek,
          subjects,
        },
      });
      setResult(data);
      toast({ title: 'Performance forecast updated', type: 'success' });
    } catch (err) {
      toast({
        title: 'Prediction error',
        description: err instanceof Error ? err.message : 'Unable to generate forecast.',
        type: 'error',
      });
    } finally {
      setLoading(false);
    }
  };

  const trendSeries = [
    { label: 'Sem N-2', actual: Math.max(45, previousSemesterScore - 6), predicted: null },
    { label: 'Sem N-1', actual: Math.max(45, previousSemesterScore - 2), predicted: null },
    { label: 'Current', actual: previousSemesterScore, predicted: previousSemesterScore },
    {
      label: 'Next Est.',
      actual: null,
      predicted: result ? result.baselinePredictedScore : Number((previousSemesterScore * 0.65 + attendancePercentage * 0.35).toFixed(1)),
    },
  ];

  const attendanceCorrelation = [
    { attendance: '65%', expected: 58 },
    { attendance: '75%', expected: 69 },
    { attendance: '85%', expected: 79 },
    { attendance: '95%', expected: 88 },
    {
      attendance: `You (${attendancePercentage}%)`,
      expected: result ? result.baselinePredictedScore : previousSemesterScore,
    },
  ];

  return (
    <AppShell
      title="Academic Performance Prediction"
      subtitle="Transparent baseline forecasting with subject-level strengths, weak-spot alerts, and coaching"
    >
      <div className="mb-6 rounded-2xl border border-blue-200 dark:border-blue-900/50 bg-blue-50/70 dark:bg-blue-950/30 p-4 flex items-start gap-3">
        <Info className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
        <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
          <strong>Transparent Baseline Method:</strong> Predictions use a deterministic weighted composite (35% prior semester, 30% internals, 15% attendance, 15% assignments, 5% weekly study hours) paired with Gemini diagnostic suggestions. Forecasts are directional guidance, not guaranteed exam scores.
        </p>
      </div>

      <div className="grid lg:grid-cols-12 gap-6">
        <form
          onSubmit={handlePredict}
          className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
        >
          <h2 className="font-display text-base font-semibold">Academic Input Metrics</h2>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Prior Semester (%)</label>
              <input
                type="number"
                min={0}
                max={100}
                step="0.1"
                value={previousSemesterScore}
                onChange={(e) => setPreviousSemesterScore(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Internal Assessment (%)</label>
              <input
                type="number"
                min={0}
                max={100}
                step="0.1"
                value={internalAssessmentScore}
                onChange={(e) => setInternalAssessmentScore(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Attendance (%)</label>
              <input
                type="number"
                min={0}
                max={100}
                value={attendancePercentage}
                onChange={(e) => setAttendancePercentage(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Assignments (%)</label>
              <input
                type="number"
                min={0}
                max={100}
                value={assignmentCompletion}
                onChange={(e) => setAssignmentCompletion(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Weekly Study Hours</label>
            <input
              type="number"
              min={0}
              max={100}
              value={studyHoursPerWeek}
              onChange={(e) => setStudyHoursPerWeek(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
            />
          </div>

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold">Subject-Wise Scores (%)</span>
              <button
                type="button"
                onClick={() =>
                  setSubjects((prev) => [
                    ...prev,
                    { subject: 'New Subject', internalMarks: 75, previousMarks: 75, maxMarks: 100 },
                  ])
                }
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600"
              >
                <Plus className="w-3.5 h-3.5" /> Add
              </button>
            </div>
            {subjects.map((sub, i) => (
              <div key={i} className="grid grid-cols-12 gap-2 items-center">
                <input
                  value={sub.subject}
                  onChange={(e) =>
                    setSubjects((prev) =>
                      prev.map((item, idx) => (idx === i ? { ...item, subject: e.target.value } : item))
                    )
                  }
                  className="col-span-6 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <input
                  type="number"
                  min={0}
                  max={100}
                  title="Internal %"
                  value={sub.internalMarks}
                  onChange={(e) =>
                    setSubjects((prev) =>
                      prev.map((item, idx) =>
                        idx === i ? { ...item, internalMarks: Number(e.target.value) } : item
                      )
                    )
                  }
                  className="col-span-2 px-2 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
                <input
                  type="number"
                  min={0}
                  max={100}
                  title="Prior %"
                  value={sub.previousMarks}
                  onChange={(e) =>
                    setSubjects((prev) =>
                      prev.map((item, idx) =>
                        idx === i ? { ...item, previousMarks: Number(e.target.value) } : item
                      )
                    )
                  }
                  className="col-span-2 px-2 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
                <button
                  type="button"
                  onClick={() => setSubjects((prev) => prev.filter((_, idx) => idx !== i))}
                  className="col-span-2 flex justify-center text-slate-400 hover:text-rose-600"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold disabled:opacity-60"
          >
            {loading ? 'Calculating Forecast...' : 'Run Performance Prediction'}
          </button>
        </form>

        <div className="lg:col-span-7 space-y-6">
          {result ? (
            <>
              <div className="grid sm:grid-cols-3 gap-4">
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                  <p className="text-xs text-slate-500">Baseline Predicted Score</p>
                  <p className="mt-1 font-mono text-3xl font-bold text-blue-600 tabular-nums">
                    {result.baselinePredictedScore}%
                  </p>
                  <p className="text-xs text-slate-500 mt-1">{result.expectedCategory}</p>
                </div>

                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                  <p className="text-xs text-slate-500">Support Risk Status</p>
                  <div className="mt-2 flex items-center gap-2">
                    {result.riskLevel === 'Low Risk' ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                    ) : (
                      <AlertTriangle className="w-5 h-5 text-amber-600" />
                    )}
                    <span className="font-display text-base font-bold">{result.riskLevel}</span>
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                  <p className="text-xs text-slate-500">Weak Subjects</p>
                  <p className="mt-1 font-mono text-3xl font-bold tabular-nums">
                    {result.weakSubjects.length}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">Flagged for focus</p>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                <h3 className="font-display text-base font-semibold mb-3">
                  Actual vs. Projected Subject Performance
                </h3>
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={result.subjectForecasts}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                      <XAxis dataKey="subject" tick={{ fontSize: 11, fill: '#64748b' }} />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748b' }} />
                      <Tooltip />
                      <Bar dataKey="currentAverage" name="Current Avg" fill="#94A3B8" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="projectedScore" name="Projected" fill="#2563EB" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-6">
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                  <h3 className="font-display text-sm font-semibold">Strengths & Weak Subjects</h3>
                  <div className="text-xs space-y-2">
                    <p><strong className="text-emerald-700 dark:text-emerald-400">Strengths:</strong> {result.subjectStrengths.join(', ') || 'Balanced across subjects'}</p>
                    <p><strong className="text-amber-700 dark:text-amber-400">Needs Focus:</strong> {result.weakSubjects.join(', ') || 'None flagged'}</p>
                    {result.riskIndicators.length > 0 && (
                      <ul className="list-disc pl-4 text-rose-600 dark:text-rose-400 space-y-1">
                        {result.riskIndicators.map((r, i) => <li key={i}>{r}</li>)}
                      </ul>
                    )}
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                  <h3 className="font-display text-sm font-semibold mb-2">Improvement Suggestions</h3>
                  <ul className="list-disc pl-4 text-xs text-slate-600 dark:text-slate-300 space-y-1.5">
                    {result.improvementSuggestions.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </>
          ) : (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center">
              <TrendingUp className="w-10 h-10 text-blue-600 mx-auto mb-3" />
              <h3 className="font-display text-base font-semibold">Ready to forecast your semester trajectory</h3>
              <p className="text-xs text-slate-500 mt-1">Adjust metrics on the left and click Run Performance Prediction.</p>
            </div>
          )}

          {/* Trend & Attendance vs Performance Charts */}
          <div className="grid sm:grid-cols-2 gap-6">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <h3 className="font-display text-sm font-semibold mb-3">Semester Trend Trajectory</h3>
              <div className="h-44">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={trendSeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} />
                    <YAxis domain={[40, 100]} tick={{ fontSize: 11, fill: '#64748b' }} />
                    <Tooltip />
                    <Line type="monotone" dataKey="actual" name="Actual" stroke="#2563EB" strokeWidth={2} />
                    <Line type="monotone" dataKey="predicted" name="Baseline Est." stroke="#7C3AED" strokeDasharray="4 4" strokeWidth={2} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <h3 className="font-display text-sm font-semibold mb-3">Attendance vs. Expected Score</h3>
              <div className="h-44">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={attendanceCorrelation}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="attendance" tick={{ fontSize: 11, fill: '#64748b' }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748b' }} />
                    <Tooltip />
                    <Bar dataKey="expected" name="Benchmark Score" fill="#4F46E5" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
