import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Download,
  LogOut,
  MessageSquareCode,
  Play,
  RotateCcw,
  Trash2,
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
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { apiFetch } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { AppShell } from '../components/AppShell';
import { downloadMockInterviewPdf } from '../lib/pdfReport';
import interviewBannerImg from '../assets/images/banner_interview_prep_1797138995046.jpg';
import type {
  InterviewEvaluation,
  InterviewQuestion,
  InterviewSessionRecord,
} from '../types/edupath';

function getTimestampMillis(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'object' && ts !== null && 'toMillis' in ts && typeof (ts as { toMillis: () => number }).toMillis === 'function') {
    return (ts as { toMillis: () => number }).toMillis();
  }
  return 0;
}

export function InterviewPreparationPage() {
  const { userProfile, authReady } = useAuth();
  const { toast, confirm } = useToast();

  // Setup state
  const [jobRole, setJobRole] = useState('Software Developer');
  const [experienceLevel, setExperienceLevel] = useState('Entry-Level / Fresher');
  const [difficulty, setDifficulty] = useState<'Easy' | 'Medium' | 'Hard'>('Medium');
  const [category, setCategory] = useState<'Technical' | 'HR' | 'Aptitude' | 'Behavioral' | 'Domain-Specific'>('Technical');
  const [questionCount, setQuestionCount] = useState(4);

  // Active session state
  const [phase, setPhase] = useState<'setup' | 'active' | 'summary'>('setup');
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [questions, setQuestions] = useState<InterviewQuestion[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answerText, setAnswerText] = useState('');
  const [evaluations, setEvaluations] = useState<InterviewEvaluation[]>([]);
  const [currentEval, setCurrentEval] = useState<InterviewEvaluation | null>(null);
  const [finalSummary, setFinalSummary] = useState<InterviewSessionRecord['summary'] | null>(null);
  const [history, setHistory] = useState<InterviewSessionRecord[]>([]);
  const [loading, setLoading] = useState(false);

  const loadHistory = async (uid: string) => {
    try {
      const snap = await getDocs(
        query(collection(db, 'interview_sessions'), where('uid', '==', uid), limit(15))
      );
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<InterviewSessionRecord, 'id'>) }))
        .sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt));
      setHistory(list);
    } catch {
      setHistory([]);
    }
  };

  useEffect(() => {
    if (!authReady || !userProfile?.uid) return;
    void loadHistory(userProfile.uid);
  }, [authReady, userProfile?.uid]);

  const handleStart = async (e: FormEvent) => {
    e.preventDefault();
    if (!jobRole.trim()) {
      toast({ title: 'Enter a target job role', type: 'error' });
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<{ questions: InterviewQuestion[] }>('/api/ai/interview/questions', {
        body: { jobRole: jobRole.trim(), experienceLevel, difficulty, category, questionCount },
      });

      setQuestions(res.questions);
      setCurrentIndex(0);
      setEvaluations([]);
      setCurrentEval(null);
      setFinalSummary(null);
      setAnswerText('');

      if (userProfile?.uid) {
        try {
          const docRef = await addDoc(collection(db, 'interview_sessions'), {
            uid: userProfile.uid,
            jobRole: jobRole.trim().slice(0, 120),
            experienceLevel,
            difficulty,
            category,
            totalQuestions: res.questions.length,
            questions: res.questions,
            evaluations: [],
            status: 'in_progress',
            isDemo: false,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          setSessionId(docRef.id);
          await loadHistory(userProfile.uid);
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, 'interview_sessions');
        }
      }

      setPhase('active');
      toast({ title: 'Mock interview started', type: 'success' });
    } catch (err) {
      toast({
        title: 'Could not start interview',
        description: err instanceof Error ? err.message : 'Unable to generate questions.',
        type: 'error',
      });
    } finally {
      setLoading(false);
    }
  };

  const handleSubmitAnswer = async (e: FormEvent) => {
    e.preventDefault();
    const q = questions[currentIndex];
    if (!q || !answerText.trim()) return;
    setLoading(true);
    try {
      const evalRes = await apiFetch<{
        technicalScore: number;
        communicationScore: number;
        overallScore: number;
        strengths: string[];
        weaknesses: string[];
        improvedAnswer: string;
        feedbackSummary: string;
      }>('/api/ai/interview/evaluate', {
        body: {
          jobRole,
          category,
          difficulty,
          question: q.question,
          expectedKeyPoints: q.expectedKeyPoints,
          answer: answerText.trim(),
        },
      });

      const record: InterviewEvaluation = {
        questionNumber: q.questionNumber,
        question: q.question,
        answer: answerText.trim(),
        ...evalRes,
      };

      const nextEvals = [...evaluations, record];
      setEvaluations(nextEvals);
      setCurrentEval(record);

      if (sessionId) {
        try {
          await updateDoc(doc(db, 'interview_sessions', sessionId), {
            evaluations: nextEvals,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `interview_sessions/${sessionId}`);
        }
      }
    } catch (err) {
      toast({
        title: 'Evaluation error',
        description: err instanceof Error ? err.message : 'Unable to score answer.',
        type: 'error',
      });
    } finally {
      setLoading(false);
    }
  };

  const handleNextOrFinish = async () => {
    if (currentIndex + 1 < questions.length) {
      setCurrentIndex((i) => i + 1);
      setAnswerText('');
      setCurrentEval(null);
      return;
    }

    setLoading(true);
    try {
      const summaryRes = await apiFetch<NonNullable<InterviewSessionRecord['summary']>>(
        '/api/ai/interview/summary',
        {
          body: {
            jobRole,
            category,
            evaluations: evaluations.map((ev) => ({
              question: ev.question,
              overallScore: ev.overallScore,
              strengths: ev.strengths,
              weaknesses: ev.weaknesses,
            })),
          },
        }
      );

      setFinalSummary(summaryRes);
      setPhase('summary');

      if (sessionId) {
        try {
          await updateDoc(doc(db, 'interview_sessions', sessionId), {
            overallScore: summaryRes.overallScore,
            summary: summaryRes,
            status: 'completed',
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `interview_sessions/${sessionId}`);
        }
      }

      if (userProfile?.uid) {
        await loadHistory(userProfile.uid);
      }
    } catch (err) {
      toast({
        title: 'Summary error',
        description: err instanceof Error ? err.message : 'Failed to summarize session.',
        type: 'error',
      });
    } finally {
      setLoading(false);
    }
  };

  const handleSaveAndExit = async () => {
    setPhase('setup');
    if (userProfile?.uid) {
      await loadHistory(userProfile.uid);
    }
    toast({
      title: 'Session paused',
      description: 'Your evaluated answers are saved. Resume anytime from Interview History.',
      type: 'info',
    });
  };

  const viewPastSession = (sess: InterviewSessionRecord) => {
    setSessionId(sess.id);
    setJobRole(sess.jobRole);
    setExperienceLevel(sess.experienceLevel || 'Entry-Level / Fresher');
    setDifficulty(sess.difficulty || 'Medium');
    setCategory((sess.category as typeof category) || 'Technical');
    setQuestions(sess.questions || []);
    setEvaluations(sess.evaluations || []);
    setFinalSummary(sess.summary || null);

    if (sess.status === 'in_progress' && sess.questions && sess.questions.length > 0) {
      const evalCount = sess.evaluations?.length || 0;
      if (evalCount < sess.questions.length) {
        setCurrentIndex(evalCount);
        setCurrentEval(null);
        setAnswerText('');
      } else {
        setCurrentIndex(sess.questions.length - 1);
        setCurrentEval(sess.evaluations?.[sess.evaluations.length - 1] || null);
        setAnswerText('');
      }
      setPhase('active');
      toast({ title: 'Resumed interview session', description: `${sess.jobRole}`, type: 'info' });
      return;
    }

    setPhase('summary');
  };

  const handleDeleteSession = async (sess: InterviewSessionRecord) => {
    const ok = await confirm({
      title: 'Delete interview session?',
      message: `Remove "${sess.jobRole}" (${sess.category}) from your interview history?`,
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!ok) return;
    try {
      await deleteDoc(doc(db, 'interview_sessions', sess.id));
      setHistory((prev) => prev.filter((s) => s.id !== sess.id));
      toast({ title: 'Interview session deleted', type: 'info' });
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `interview_sessions/${sess.id}`);
    }
  };

  const currentSummaryRecord: InterviewSessionRecord = {
    id: sessionId || 'report',
    uid: userProfile?.uid || '',
    jobRole,
    experienceLevel,
    difficulty,
    category,
    totalQuestions: questions.length || evaluations.length,
    questions,
    evaluations,
    overallScore: finalSummary?.overallScore,
    summary: finalSummary || undefined,
    status: 'completed',
  };

  return (
    <AppShell
      title="AI Interview Preparation Studio"
      subtitle="Interactive mock interviews with resumeable sessions, technical & communication scoring, and PDF exports"
    >
      {phase === 'setup' && (
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-6">
            <div className="h-44 sm:h-52 rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900">
              <img
                src={interviewBannerImg}
                alt="Clean interview preparation desk setup"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>

            <form
              onSubmit={handleStart}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
            >
              <h2 className="font-display text-lg font-semibold">Configure Mock Interview</h2>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium mb-1">Target Job Role</label>
                  <input
                    required
                    value={jobRole}
                    onChange={(e) => setJobRole(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Experience Level</label>
                  <select
                    value={experienceLevel}
                    onChange={(e) => setExperienceLevel(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option>Internship / Student</option>
                    <option>Entry-Level / Fresher</option>
                    <option>Junior (1–2 years)</option>
                  </select>
                </div>
              </div>

              <div className="grid sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium mb-1">Category</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as typeof category)}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="Technical">Technical</option>
                    <option value="HR">HR</option>
                    <option value="Aptitude">Aptitude</option>
                    <option value="Behavioral">Behavioral</option>
                    <option value="Domain-Specific">Domain-Specific</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Difficulty</label>
                  <select
                    value={difficulty}
                    onChange={(e) => setDifficulty(e.target.value as 'Easy' | 'Medium' | 'Hard')}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option>Easy</option>
                    <option>Medium</option>
                    <option>Hard</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Questions</label>
                  <select
                    value={questionCount}
                    onChange={(e) => setQuestionCount(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  >
                    {[3, 4, 5, 6, 8].map((n) => (
                      <option key={n} value={n}>{n} questions</option>
                    ))}
                  </select>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold disabled:opacity-60"
              >
                <Play className="w-4 h-4" />
                {loading ? 'Preparing Interview Questions...' : 'Start Mock Interview'}
              </button>
            </form>
          </div>

          <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <h3 className="font-display text-base font-semibold mb-4">Interview History ({history.length})</h3>
            {history.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500">
                <MessageSquareCode className="w-8 h-8 text-slate-300 dark:text-slate-700 mx-auto mb-2" />
                No mock interviews recorded yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {history.map((sess) => (
                  <div key={sess.id} className="py-3 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => viewPastSession(sess)}
                      className="flex-1 text-left hover:text-blue-600 min-w-0"
                    >
                      <p className="text-sm font-semibold truncate">
                        {sess.jobRole} {sess.isDemo && <span className="text-xs font-normal text-slate-400">· Demo</span>}
                      </p>
                      <p className="text-xs text-slate-500">
                        {sess.category} · {sess.difficulty || 'Medium'} ·{' '}
                        <span className={sess.status === 'in_progress' ? 'text-amber-600 font-semibold' : ''}>
                          {sess.status === 'in_progress' ? 'Resume in progress' : 'Completed'}
                        </span>
                      </p>
                    </button>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono text-sm font-bold text-blue-600 tabular-nums">
                        {sess.overallScore !== undefined ? `${sess.overallScore}/100` : '—'}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleDeleteSession(sess)}
                        className="p-1 text-slate-400 hover:text-rose-600"
                        title="Delete session"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {phase === 'active' && questions[currentIndex] && (
        <div className="max-w-3xl mx-auto space-y-6">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span>
                {jobRole} · {category} · {difficulty}
              </span>
              <div className="flex items-center gap-3">
                <span className="font-mono font-semibold tabular-nums">
                  Question {currentIndex + 1} of {questions.length}
                </span>
                <button
                  type="button"
                  onClick={() => void handleSaveAndExit()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Save & Exit
                </button>
              </div>
            </div>

            <p className="text-xs font-medium text-blue-600">
              Focus Area: {questions[currentIndex].focusArea}
            </p>
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white leading-snug">
              {questions[currentIndex].question}
            </h2>

            {!currentEval ? (
              <form onSubmit={handleSubmitAnswer} className="space-y-4 pt-2">
                <textarea
                  rows={6}
                  required
                  value={answerText}
                  onChange={(e) => setAnswerText(e.target.value)}
                  placeholder="Write your clear, structured response here..."
                  className="w-full px-4 py-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <button
                  type="submit"
                  disabled={loading || !answerText.trim()}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold disabled:opacity-60"
                >
                  {loading ? 'Evaluating Answer...' : 'Submit Answer for Evaluation'}
                </button>
              </form>
            ) : (
              <div className="space-y-4 pt-4 border-t border-slate-100 dark:border-slate-800">
                <div className="grid grid-cols-3 gap-3">
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950">
                    <p className="text-[11px] text-slate-500">Overall</p>
                    <p className="font-mono text-xl font-bold text-blue-600 tabular-nums">{currentEval.overallScore}/100</p>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950">
                    <p className="text-[11px] text-slate-500">Technical</p>
                    <p className="font-mono text-xl font-bold tabular-nums">{currentEval.technicalScore}/100</p>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950">
                    <p className="text-[11px] text-slate-500">Communication</p>
                    <p className="font-mono text-xl font-bold tabular-nums">{currentEval.communicationScore}/100</p>
                  </div>
                </div>

                <p className="text-sm text-slate-700 dark:text-slate-300">{currentEval.feedbackSummary}</p>

                <div className="grid sm:grid-cols-2 gap-4 text-xs">
                  <div>
                    <p className="font-semibold text-emerald-700 dark:text-emerald-400 mb-1">Strengths</p>
                    <ul className="list-disc pl-4 space-y-1">
                      {currentEval.strengths.map((s, i) => <li key={i}>{s}</li>)}
                    </ul>
                  </div>
                  <div>
                    <p className="font-semibold text-amber-700 dark:text-amber-400 mb-1">Areas to Strengthen</p>
                    <ul className="list-disc pl-4 space-y-1">
                      {currentEval.weaknesses.map((w, i) => <li key={i}>{w}</li>)}
                    </ul>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-100 dark:border-blue-900/50 text-xs">
                  <p className="font-semibold text-blue-900 dark:text-blue-200 mb-1">Suggested Improved Answer</p>
                  <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{currentEval.improvedAnswer}</p>
                </div>

                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void handleNextOrFinish()}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold"
                >
                  {currentIndex + 1 < questions.length ? 'Next Question' : 'Finish & View Final Report'}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {phase === 'summary' && (
        <div className="max-w-4xl mx-auto space-y-6">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
              <div>
                <p className="text-xs text-slate-500">{jobRole} · {category} Interview Report</p>
                <div className="flex items-baseline gap-2 mt-1">
                  <span className="font-mono text-4xl font-bold text-blue-600 tabular-nums">
                    {finalSummary?.overallScore ?? '—'}
                  </span>
                  <span className="text-sm text-slate-500">/ 100 Final Score</span>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => downloadMockInterviewPdf(currentSummaryRecord)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold"
                >
                  <Download className="w-4 h-4" />
                  Download Report (PDF)
                </button>
                <button
                  type="button"
                  onClick={() => setPhase('setup')}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                >
                  <RotateCcw className="w-4 h-4" />
                  Start New Interview
                </button>
              </div>
            </div>

            {finalSummary && (
              <div className="grid sm:grid-cols-2 gap-5 text-sm">
                <div>
                  <h3 className="font-display font-semibold mb-1">Technical Knowledge Assessment</h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {finalSummary.technicalKnowledgeAssessment}
                  </p>
                </div>
                <div>
                  <h3 className="font-display font-semibold mb-1">Communication Assessment</h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {finalSummary.communicationAssessment}
                  </p>
                </div>
                <div>
                  <h3 className="font-display font-semibold mb-1.5">Areas for Improvement</h3>
                  <ul className="list-disc pl-4 text-xs text-slate-600 dark:text-slate-300 space-y-1">
                    {finalSummary.areasForImprovement.map((a, i) => <li key={i}>{a}</li>)}
                  </ul>
                </div>
                <div>
                  <h3 className="font-display font-semibold mb-1.5">Recommended Preparation Topics</h3>
                  <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                    {finalSummary.recommendedPreparationTopics.map((t, i) => (
                      <li key={i} className="flex items-center gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                        <span>{t}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
          </div>

          <div className="space-y-3">
            {evaluations.map((ev) => (
              <div key={ev.questionNumber} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 text-xs space-y-2">
                <div className="flex justify-between font-semibold text-sm">
                  <span>Q{ev.questionNumber}. {ev.question}</span>
                  <span className="font-mono text-blue-600 shrink-0 ml-3">{ev.overallScore}/100</span>
                </div>
                <p className="text-slate-500">Your Answer: {ev.answer}</p>
                <p className="text-slate-700 dark:text-slate-300"><strong>Coach Feedback:</strong> {ev.feedbackSummary}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </AppShell>
  );
}
