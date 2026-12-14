import { useEffect, useRef, useState, type FormEvent } from 'react';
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
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Download,
  History,
  Info,
  Plus,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { apiFetch } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { AppShell } from '../components/AppShell';
import { downloadPerformanceReportPdf } from '../lib/pdfReport';
import type { PerformancePredictionRecord } from '../types/edupath';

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
}

function getTimestampMillis(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'object' && ts !== null && 'toMillis' in ts && typeof (ts as { toMillis: () => number }).toMillis === 'function') {
    return (ts as { toMillis: () => number }).toMillis();
  }
  return 0;
}

export function PerformancePredictionPage() {
  const { studentRecord, userProfile, authReady } = useAuth();
  const { toast, confirm } = useToast();

  const syncedStudentRef = useRef(false);

  const [previousSemesterScore, setPreviousSemesterScore] = useState(81);
  const [internalAssessmentScore, setInternalAssessmentScore] = useState(83);
  const [attendancePercentage, setAttendancePercentage] = useState(88);
  const [assignmentCompletion, setAssignmentCompletion] = useState(90);
  const [studyHoursPerWeek, setStudyHoursPerWeek] = useState(18);

  const [historicalSemesters, setHistoricalSemesters] = useState<
    { semesterLabel: string; score: number }[]
  >([
    { semesterLabel: 'Sem 3', score: 75 },
    { semesterLabel: 'Sem 4', score: 79 },
    { semesterLabel: 'Sem 5', score: 81 },
  ]);

  const [subjects, setSubjects] = useState([
    { subject: 'Data Structures & Algorithms', internalMarks: 86, previousMarks: 82, maxMarks: 100 },
    { subject: 'Database Management Systems', internalMarks: 80, previousMarks: 79, maxMarks: 100 },
    { subject: 'Machine Learning Foundations', internalMarks: 89, previousMarks: 85, maxMarks: 100 },
    { subject: 'Computer Networks', internalMarks: 68, previousMarks: 72, maxMarks: 100 },
  ]);

  const [loading, setLoading] = useState(false);
  const [formError, setFormError] = useState('');
  const [activeRecord, setActiveRecord] = useState<PerformancePredictionRecord | null>(null);
  const [history, setHistory] = useState<PerformancePredictionRecord[]>([]);

  useEffect(() => {
    if (!studentRecord || syncedStudentRef.current) return;
    syncedStudentRef.current = true;
    setPreviousSemesterScore(studentRecord.cgpa ?? 81);
    setAttendancePercentage(studentRecord.attendance ?? 88);
    setAssignmentCompletion(studentRecord.assignmentCompletion ?? 90);
    setStudyHoursPerWeek(studentRecord.studyHoursPerWeek ?? 18);
    if (studentRecord.subjectMarks?.length) {
      setSubjects(
        studentRecord.subjectMarks.map((s) => ({
          subject: s.subject,
          internalMarks: Math.min(100, Math.round((s.internalMarks / 30) * 100) || s.internalMarks),
          previousMarks: Math.min(100, Math.round(((s.internalMarks + s.externalMarks) / (s.maxMarks || 100)) * 100)),
          maxMarks: 100,
        }))
      );
      const internalAvg = Math.round(
        studentRecord.subjectMarks.reduce(
          (acc, s) => acc + Math.min(100, (s.internalMarks / 30) * 100 || s.internalMarks),
          0
        ) / studentRecord.subjectMarks.length
      );
      setInternalAssessmentScore(internalAvg);
    }
  }, [studentRecord]);

  const loadHistory = async (uid: string, applyLatest = false) => {
    try {
      const snap = await getDocs(
        query(collection(db, 'performance_predictions'), where('uid', '==', uid), limit(15))
      );
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<PerformancePredictionRecord, 'id'>) }))
        .sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt));
      setHistory(list);
      if (applyLatest && list.length > 0) {
        setActiveRecord(list[0]);
      }
    } catch {
      setHistory([]);
    }
  };

  useEffect(() => {
    if (!authReady || !userProfile?.uid) return;
    void loadHistory(userProfile.uid, true);
  }, [authReady, userProfile?.uid]);

  const handleLoadPrediction = (rec: PerformancePredictionRecord) => {
    setActiveRecord(rec);
    if (rec.previousSemesterScore !== undefined) setPreviousSemesterScore(rec.previousSemesterScore);
    if (rec.internalAssessmentScore !== undefined) setInternalAssessmentScore(rec.internalAssessmentScore);
    if (rec.attendancePercentage !== undefined) setAttendancePercentage(rec.attendancePercentage);
    if (rec.assignmentCompletion !== undefined) setAssignmentCompletion(rec.assignmentCompletion);
    if (rec.studyHoursPerWeek !== undefined) setStudyHoursPerWeek(rec.studyHoursPerWeek);
    if (rec.subjects?.length) setSubjects(rec.subjects);
    if (rec.historicalSemesters?.length) setHistoricalSemesters(rec.historicalSemesters);
  };

  const handleDeletePrediction = async (rec: PerformancePredictionRecord) => {
    const ok = await confirm({
      title: 'Delete prediction record?',
      message: `Remove forecast (${rec.baselinePredictedScore}% · ${rec.riskLevel}) from saved history?`,
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!ok) return;
    try {
      await deleteDoc(doc(db, 'performance_predictions', rec.id));
      const remaining = history.filter((h) => h.id !== rec.id);
      setHistory(remaining);
      if (activeRecord?.id === rec.id) {
        setActiveRecord(remaining[0] || null);
      }
      toast({ title: 'Forecast removed', type: 'info' });
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `performance_predictions/${rec.id}`);
    }
  };

  const handlePredict = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');

    const nums = [previousSemesterScore, internalAssessmentScore, attendancePercentage, assignmentCompletion];
    if (nums.some((n) => Number.isNaN(n) || n < 0 || n > 100)) {
      setFormError('Percentages (Prior Semester, Internals, Attendance, Assignments) must be between 0 and 100.');
      return;
    }
    if (Number.isNaN(studyHoursPerWeek) || studyHoursPerWeek < 0 || studyHoursPerWeek > 168) {
      setFormError('Weekly study hours must be between 0 and 168.');
      return;
    }
    const cleanSubjects = subjects
      .filter((s) => s.subject.trim().length > 0)
      .map((s) => ({
        subject: s.subject.trim().slice(0, 80),
        internalMarks: Math.min(100, Math.max(0, Number(s.internalMarks) || 0)),
        previousMarks: Math.min(100, Math.max(0, Number(s.previousMarks) || 0)),
        maxMarks: 100,
      }))
      .slice(0, 20);

    if (cleanSubjects.length === 0) {
      setFormError('Include at least one subject to calculate subject-level forecasts.');
      return;
    }

    const cleanHistorical = historicalSemesters
      .filter((h) => h.semesterLabel.trim().length > 0)
      .map((h) => ({
        semesterLabel: h.semesterLabel.trim().slice(0, 30),
        score: Math.min(100, Math.max(0, Number(h.score) || 0)),
      }))
      .slice(0, 12);

    setLoading(true);
    try {
      const studentName = (userProfile?.displayName || studentRecord?.name || 'Student').slice(0, 120);
      const data = await apiFetch<PredictionResponse>('/api/ai/performance/predict', {
        body: {
          studentName,
          previousSemesterScore,
          internalAssessmentScore,
          attendancePercentage,
          assignmentCompletion,
          studyHoursPerWeek,
          subjects: cleanSubjects,
          historicalSemesters: cleanHistorical,
        },
      });

      const payload: Omit<PerformancePredictionRecord, 'id'> = {
        uid: userProfile?.uid || 'anon',
        studentName,
        previousSemesterScore,
        internalAssessmentScore,
        attendancePercentage,
        assignmentCompletion,
        studyHoursPerWeek,
        baselinePredictedScore: data.baselinePredictedScore,
        expectedCategory: (data.expectedCategory || 'Target Band').slice(0, 60),
        riskLevel: data.riskLevel,
        methodologyNote: (data.methodologyNote || '').slice(0, 1000),
        riskIndicators: (data.riskIndicators || []).slice(0, 20),
        subjectStrengths: (data.subjectStrengths || []).slice(0, 20),
        weakSubjects: (data.weakSubjects || []).slice(0, 20),
        improvementSuggestions: (data.improvementSuggestions || []).slice(0, 20),
        subjectForecasts: (data.subjectForecasts || []).slice(0, 20),
        subjects: cleanSubjects,
        historicalSemesters: cleanHistorical,
      };

      let savedId = `local_${Date.now()}`;
      if (userProfile?.uid) {
        try {
          const docRef = await addDoc(collection(db, 'performance_predictions'), {
            ...payload,
            createdAt: serverTimestamp(),
          });
          savedId = docRef.id;
          await loadHistory(userProfile.uid, false);
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, 'performance_predictions');
        }
      }

      const fullRec: PerformancePredictionRecord = { id: savedId, ...payload };
      setActiveRecord(fullRec);
      toast({
        title: 'Performance forecast saved',
        description: `Baseline prediction: ${data.baselinePredictedScore}% (${data.riskLevel})`,
        type: 'success',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to generate forecast.';
      setFormError(msg);
      toast({ title: 'Prediction error', description: msg, type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  const trendSeries = [
    ...historicalSemesters.map((h) => ({
      label: h.semesterLabel,
      actual: h.score,
      predicted: null as number | null,
    })),
    {
      label: 'Current',
      actual: previousSemesterScore,
      predicted: previousSemesterScore,
    },
    {
      label: 'Next Est.',
      actual: null as number | null,
      predicted: activeRecord
        ? activeRecord.baselinePredictedScore
        : Number((previousSemesterScore * 0.65 + attendancePercentage * 0.35).toFixed(1)),
    },
  ];

  const attendanceCorrelation = [
    { attendance: '65%', expected: 58 },
    { attendance: '75%', expected: 69 },
    { attendance: '85%', expected: 79 },
    { attendance: '95%', expected: 88 },
    {
      attendance: `You (${attendancePercentage}%)`,
      expected: activeRecord ? activeRecord.baselinePredictedScore : previousSemesterScore,
    },
  ];

  const historyChartSeries = [...history]
    .reverse()
    .map((h, i) => ({
      run: `Run ${i + 1}`,
      predicted: h.baselinePredictedScore,
      attendance: h.attendancePercentage ?? 0,
    }));

  return (
    <AppShell
      title="Academic Performance Prediction"
      subtitle="Transparent baseline forecasting, historical semester comparison, risk alerts, and PDF reports"
    >
      <div className="mb-6 rounded-2xl border border-blue-200 dark:border-blue-900/50 bg-blue-50/70 dark:bg-blue-950/30 p-4 flex items-start gap-3">
        <Info className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
        <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
          <strong>Transparent Baseline Method:</strong> Forecasts combine a deterministic weighted composite (35% prior semester, 30% internals, 15% attendance, 15% assignments, 5% weekly study hours) with Gemini diagnostic coaching. Results are directional academic indicators, never guaranteed final exam scores.
        </p>
      </div>

      {formError && (
        <div className="mb-6 rounded-xl border border-rose-200 bg-rose-50 dark:bg-rose-950/30 p-4 flex items-start gap-2.5 text-sm text-rose-700 dark:text-rose-300">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <span>{formError}</span>
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 space-y-6">
          <form
            onSubmit={handlePredict}
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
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
                max={168}
                value={studyHoursPerWeek}
                onChange={(e) => setStudyHoursPerWeek(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>

            {/* Historical Semesters */}
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">Historical Semesters (%)</span>
                <button
                  type="button"
                  onClick={() =>
                    setHistoricalSemesters((prev) => [
                      ...prev,
                      { semesterLabel: `Sem ${prev.length + 1}`, score: 78 },
                    ])
                  }
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600"
                >
                  <Plus className="w-3.5 h-3.5" /> Add
                </button>
              </div>
              {historicalSemesters.map((hist, i) => (
                <div key={i} className="grid grid-cols-12 gap-2 items-center">
                  <input
                    value={hist.semesterLabel}
                    onChange={(e) =>
                      setHistoricalSemesters((prev) =>
                        prev.map((item, idx) => (idx === i ? { ...item, semesterLabel: e.target.value } : item))
                      )
                    }
                    className="col-span-7 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={hist.score}
                    onChange={(e) =>
                      setHistoricalSemesters((prev) =>
                        prev.map((item, idx) => (idx === i ? { ...item, score: Number(e.target.value) } : item))
                      )
                    }
                    className="col-span-3 px-2 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setHistoricalSemesters((prev) => prev.filter((_, idx) => idx !== i))}
                    className="col-span-2 flex justify-center text-slate-400 hover:text-rose-600"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            {/* Subject-wise Scores */}
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">Subject-Wise Scores (Internal % · Prior %)</span>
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
              {loading ? 'Calculating Forecast...' : 'Run & Save Performance Prediction'}
            </button>
          </form>

          {history.length > 0 && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <div className="flex items-center gap-2 mb-3">
                <History className="w-4 h-4 text-blue-600" />
                <h3 className="font-display text-sm font-semibold">Saved Forecast History ({history.length})</h3>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {history.map((item) => (
                  <div key={item.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => handleLoadPrediction(item)}
                      className={`text-left flex-1 hover:text-blue-600 ${
                        activeRecord?.id === item.id ? 'font-semibold text-blue-600' : ''
                      }`}
                    >
                      <p>{item.expectedCategory} · {item.riskLevel}</p>
                      <p className="text-[11px] text-slate-400">
                        Attendance {item.attendancePercentage ?? '—'}% · Prior {item.previousSemesterScore ?? '—'}%
                      </p>
                    </button>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono font-bold text-blue-600 tabular-nums">
                        {item.baselinePredictedScore}%
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleDeletePrediction(item)}
                        className="p-1 text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="lg:col-span-7 space-y-6">
          {activeRecord ? (
            <>
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs text-slate-500">Saved Forecast Summary · {activeRecord.studentName}</p>
                  <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    {activeRecord.expectedCategory} ({activeRecord.baselinePredictedScore}%)
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => downloadPerformanceReportPdf(activeRecord)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold"
                >
                  <Download className="w-4 h-4" />
                  Download Performance Report (PDF)
                </button>
              </div>

              <div className="grid sm:grid-cols-3 gap-4">
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                  <p className="text-xs text-slate-500">Baseline Predicted Score</p>
                  <p className="mt-1 font-mono text-3xl font-bold text-blue-600 tabular-nums">
                    {activeRecord.baselinePredictedScore}%
                  </p>
                  <p className="text-xs text-slate-500 mt-1">{activeRecord.expectedCategory}</p>
                </div>

                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                  <p className="text-xs text-slate-500">Support Risk Status</p>
                  <div className="mt-2 flex items-center gap-2">
                    {activeRecord.riskLevel === 'Low Risk' ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                    ) : (
                      <AlertTriangle className="w-5 h-5 text-amber-600" />
                    )}
                    <span className="font-display text-base font-bold">{activeRecord.riskLevel}</span>
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                  <p className="text-xs text-slate-500">Weak Subjects</p>
                  <p className="mt-1 font-mono text-3xl font-bold tabular-nums">
                    {activeRecord.weakSubjects?.length || 0}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">Flagged for focus</p>
                </div>
              </div>

              {activeRecord.subjectForecasts && activeRecord.subjectForecasts.length > 0 && (
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                  <h3 className="font-display text-base font-semibold mb-3">
                    Actual vs. Projected Subject Performance
                  </h3>
                  <div className="h-56">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={activeRecord.subjectForecasts}>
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
              )}

              <div className="grid sm:grid-cols-2 gap-6">
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                  <h3 className="font-display text-sm font-semibold">Strengths & Weak Subjects</h3>
                  <div className="text-xs space-y-2">
                    <p>
                      <strong className="text-emerald-700 dark:text-emerald-400">Strengths:</strong>{' '}
                      {activeRecord.subjectStrengths?.join(', ') || 'Balanced across subjects'}
                    </p>
                    <p>
                      <strong className="text-amber-700 dark:text-amber-400">Needs Focus:</strong>{' '}
                      {activeRecord.weakSubjects?.join(', ') || 'None flagged'}
                    </p>
                    {activeRecord.riskIndicators && activeRecord.riskIndicators.length > 0 && (
                      <ul className="list-disc pl-4 text-rose-600 dark:text-rose-400 space-y-1">
                        {activeRecord.riskIndicators.map((r, i) => (
                          <li key={i}>{r}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                  <h3 className="font-display text-sm font-semibold mb-2">Improvement Suggestions</h3>
                  <ul className="list-disc pl-4 text-xs text-slate-600 dark:text-slate-300 space-y-1.5">
                    {(activeRecord.improvementSuggestions || []).map((s, i) => (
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
              <p className="text-xs text-slate-500 mt-1">
                Adjust your academic metrics and historical semesters on the left, then click Run & Save Performance Prediction.
              </p>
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

          {historyChartSeries.length >= 2 && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <h3 className="font-display text-sm font-semibold mb-3">Saved Forecast Comparison Across Runs</h3>
              <div className="h-44">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={historyChartSeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="run" tick={{ fontSize: 11, fill: '#64748b' }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748b' }} />
                    <Tooltip />
                    <Line type="monotone" dataKey="predicted" name="Predicted Score" stroke="#2563EB" strokeWidth={2} />
                    <Line type="monotone" dataKey="attendance" name="Attendance %" stroke="#10B981" strokeWidth={2} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
