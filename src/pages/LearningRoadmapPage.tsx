import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  CalendarClock,
  CheckCircle2,
  Circle,
  ClipboardCheck,
  Compass,
  Edit3,
  Flame,
  History,
  RefreshCw,
  Save,
  Trash2,
  X,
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
import type {
  DailyLearningTask,
  LearningRoadmapRecord,
  RoadmapStage,
  WeeklyAssessmentItem,
  WeeklyLearningPlan,
} from '../types/edupath';

interface RoadmapApiResponse {
  overview: string;
  dailyStudyPlan: string;
  dailyTasks?: DailyLearningTask[];
  weeklyPlans?: WeeklyLearningPlan[];
  weeklyGoals: string[];
  weeklyAssessments?: WeeklyAssessmentItem[];
  stages: RoadmapStage[];
}

function getTimestampMillis(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'object' && ts !== null && 'toMillis' in ts && typeof (ts as { toMillis: () => number }).toMillis === 'function') {
    return (ts as { toMillis: () => number }).toMillis();
  }
  return 0;
}

export function LearningRoadmapPage() {
  const { userProfile, studentRecord, authReady } = useAuth();
  const { toast, confirm } = useToast();
  const syncedStudentRef = useRef(false);

  const [targetCareer, setTargetCareer] = useState('Data Scientist');
  const [qualification, setQualification] = useState('B.Tech Computer Science');
  const [existingSkills, setExistingSkills] = useState('Python, SQL');
  const [skillLevel, setSkillLevel] = useState<'Beginner' | 'Intermediate' | 'Advanced'>('Intermediate');
  const [hoursPerDay, setHoursPerDay] = useState(2);
  const [durationWeeks, setDurationWeeks] = useState(12);
  const [learningPreference, setLearningPreference] = useState('Hands-on projects and interactive coding');

  const [generating, setGenerating] = useState(false);
  const [roadmap, setRoadmap] = useState<LearningRoadmapRecord | null>(null);
  const [savedRoadmaps, setSavedRoadmaps] = useState<LearningRoadmapRecord[]>([]);
  const [viewTab, setViewTab] = useState<'stages' | 'schedule' | 'assessments'>('stages');

  // Edit goals modal/panel
  const [editingGoals, setEditingGoals] = useState(false);
  const [editGoalCareer, setEditGoalCareer] = useState('');
  const [editGoalHours, setEditGoalHours] = useState(2);
  const [editGoalWeeks, setEditGoalWeeks] = useState(12);
  const [editGoalPref, setEditGoalPref] = useState('');
  const [editWeeklyGoalsText, setEditWeeklyGoalsText] = useState('');
  const [savingGoals, setSavingGoals] = useState(false);

  useEffect(() => {
    if (!studentRecord || syncedStudentRef.current) return;
    syncedStudentRef.current = true;
    setQualification(`${studentRecord.course} (Sem ${studentRecord.semester})`);
    if (studentRecord.skills?.length) {
      setExistingSkills(studentRecord.skills.join(', '));
    }
    if (studentRecord.careerInterests?.length) {
      setTargetCareer(studentRecord.careerInterests[0]);
    }
  }, [studentRecord]);

  const loadRoadmaps = async (uid: string, applyLatest = false) => {
    try {
      const snap = await getDocs(
        query(collection(db, 'learning_roadmaps'), where('uid', '==', uid), limit(10))
      );
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<LearningRoadmapRecord, 'id'>) }))
        .sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt));
      setSavedRoadmaps(list);
      if (applyLatest && list.length > 0) {
        setRoadmap(list[0]);
      }
    } catch {
      setSavedRoadmaps([]);
    }
  };

  useEffect(() => {
    if (!authReady || !userProfile?.uid) return;
    void loadRoadmaps(userProfile.uid, true);
  }, [authReady, userProfile?.uid]);

  const runGeneration = async (careerOverride?: string) => {
    const careerVal = (careerOverride ?? targetCareer).trim();
    if (!careerVal || !qualification.trim()) {
      toast({ title: 'Missing fields', description: 'Provide target career and qualification.', type: 'error' });
      return;
    }

    setGenerating(true);
    try {
      const hrs = Math.min(16, Math.max(0.5, Number(hoursPerDay) || 2));
      const wks = Math.min(104, Math.max(1, Math.round(Number(durationWeeks)) || 12));

      const res = await apiFetch<RoadmapApiResponse>('/api/ai/learning/roadmap', {
        body: {
          qualification: qualification.trim(),
          existingSkills: existingSkills.split(',').map((s) => s.trim()).filter(Boolean),
          targetCareer: careerVal,
          skillLevel,
          hoursPerDay: hrs,
          durationWeeks: wks,
          learningPreference: learningPreference.trim(),
        },
      });

      const payload: Omit<LearningRoadmapRecord, 'id'> = {
        uid: userProfile?.uid || 'anon',
        targetCareer: careerVal.slice(0, 120),
        qualification: qualification.trim().slice(0, 120),
        skillLevel,
        hoursPerDay: hrs,
        durationWeeks: wks,
        learningPreference: learningPreference.trim().slice(0, 150),
        overview: (res.overview || '').slice(0, 2000),
        dailyStudyPlan: (res.dailyStudyPlan || '').slice(0, 1500),
        dailyTasks: (res.dailyTasks || []).slice(0, 20),
        weeklyPlans: (res.weeklyPlans || []).slice(0, 20),
        weeklyGoals: (res.weeklyGoals || []).slice(0, 25),
        weeklyAssessments: (res.weeklyAssessments || []).slice(0, 20),
        stages: (res.stages || []).slice(0, 20),
        streakDays: 1,
        completionPercentage: 0,
        isDemo: false,
      };

      let savedId = `local_${Date.now()}`;
      if (userProfile?.uid) {
        try {
          const docRef = await addDoc(collection(db, 'learning_roadmaps'), {
            ...payload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          savedId = docRef.id;
          await loadRoadmaps(userProfile.uid, false);
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, 'learning_roadmaps');
        }
      }

      setRoadmap({ id: savedId, ...payload });
      setViewTab('stages');
      toast({ title: 'Learning roadmap created', description: `Tailored plan for ${careerVal}`, type: 'success' });
    } catch (err) {
      toast({
        title: 'Roadmap generation failed',
        description: err instanceof Error ? err.message : 'Unable to generate roadmap.',
        type: 'error',
      });
    } finally {
      setGenerating(false);
    }
  };

  const handleGenerate = async (e: FormEvent) => {
    e.preventDefault();
    await runGeneration();
  };

  const toggleTopic = async (stageNum: number, topicId: string) => {
    if (!roadmap) return;

    const updatedStages = roadmap.stages.map((stage) => {
      if (stage.stageNumber !== stageNum) return stage;
      return {
        ...stage,
        topics: stage.topics.map((t) =>
          t.id === topicId ? { ...t, completed: !t.completed } : t
        ),
      };
    });

    const totalTopics = updatedStages.reduce((acc, s) => acc + s.topics.length, 0);
    const doneTopics = updatedStages.reduce(
      (acc, s) => acc + s.topics.filter((t) => t.completed).length,
      0
    );
    const pct = totalTopics > 0 ? Math.round((doneTopics / totalTopics) * 100) : 0;
    const nextStreak = (roadmap.streakDays ?? 0) + (pct > roadmap.completionPercentage ? 1 : 0);

    const updatedRoadmap = {
      ...roadmap,
      stages: updatedStages,
      completionPercentage: pct,
      streakDays: nextStreak,
    };
    setRoadmap(updatedRoadmap);
    setSavedRoadmaps((prev) => prev.map((r) => (r.id === roadmap.id ? updatedRoadmap : r)));

    if (userProfile?.uid && !roadmap.id.startsWith('local_')) {
      try {
        await updateDoc(doc(db, 'learning_roadmaps', roadmap.id), {
          stages: updatedStages,
          completionPercentage: pct,
          streakDays: nextStreak,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `learning_roadmaps/${roadmap.id}`);
      }
    }
  };

  const openEditGoals = () => {
    if (!roadmap) return;
    setEditGoalCareer(roadmap.targetCareer);
    setEditGoalHours(roadmap.hoursPerDay || 2);
    setEditGoalWeeks(roadmap.durationWeeks || 12);
    setEditGoalPref(roadmap.learningPreference || '');
    setEditWeeklyGoalsText((roadmap.weeklyGoals || []).join('\n'));
    setEditingGoals(true);
  };

  const handleSaveGoals = async (e: FormEvent) => {
    e.preventDefault();
    if (!roadmap) return;
    setSavingGoals(true);
    const nextCareer = editGoalCareer.trim().slice(0, 120) || roadmap.targetCareer;
    const nextHrs = Math.min(16, Math.max(0.5, Number(editGoalHours) || 2));
    const nextWks = Math.min(104, Math.max(1, Math.round(Number(editGoalWeeks)) || 12));
    const nextPref = editGoalPref.trim().slice(0, 150);
    const nextWeeklyGoals = editWeeklyGoalsText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(0, 25);

    try {
      if (userProfile?.uid && !roadmap.id.startsWith('local_')) {
        await updateDoc(doc(db, 'learning_roadmaps', roadmap.id), {
          targetCareer: nextCareer,
          hoursPerDay: nextHrs,
          durationWeeks: nextWks,
          learningPreference: nextPref,
          weeklyGoals: nextWeeklyGoals,
          updatedAt: serverTimestamp(),
        });
      }
      const nextRoadmap: LearningRoadmapRecord = {
        ...roadmap,
        targetCareer: nextCareer,
        hoursPerDay: nextHrs,
        durationWeeks: nextWks,
        learningPreference: nextPref,
        weeklyGoals: nextWeeklyGoals,
      };
      setRoadmap(nextRoadmap);
      setSavedRoadmaps((prev) => prev.map((r) => (r.id === roadmap.id ? nextRoadmap : r)));
      setTargetCareer(nextCareer);
      setHoursPerDay(nextHrs);
      setDurationWeeks(nextWks);
      setLearningPreference(nextPref);
      setEditingGoals(false);
      toast({ title: 'Learning goals updated', type: 'success' });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `learning_roadmaps/${roadmap.id}`);
    } finally {
      setSavingGoals(false);
    }
  };

  const handleDeleteRoadmap = async (item: LearningRoadmapRecord) => {
    const ok = await confirm({
      title: 'Delete learning roadmap?',
      message: `Remove "${item.targetCareer}" roadmap and its topic completion progress?`,
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!ok) return;
    try {
      if (!item.id.startsWith('local_')) {
        await deleteDoc(doc(db, 'learning_roadmaps', item.id));
      }
      const remaining = savedRoadmaps.filter((r) => r.id !== item.id);
      setSavedRoadmaps(remaining);
      if (roadmap?.id === item.id) {
        setRoadmap(remaining[0] || null);
      }
      toast({ title: 'Roadmap deleted', type: 'info' });
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `learning_roadmaps/${item.id}`);
    }
  };

  const stageChartData = (roadmap?.stages || []).map((s) => {
    const total = s.topics.length || 1;
    const done = s.topics.filter((t) => t.completed).length;
    return {
      stage: `S${s.stageNumber}`,
      completion: Math.round((done / total) * 100),
      completedTopics: done,
      totalTopics: s.topics.length,
    };
  });

  return (
    <AppShell
      title="Personalized Learning Roadmap"
      subtitle="Structured stages, daily study blocks, weekly plans, self-assessments, and live progress analytics"
    >
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 space-y-6">
          <form
            onSubmit={handleGenerate}
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
          >
            <h2 className="font-display text-base font-semibold">Generate Roadmap</h2>

            <div>
              <label className="block text-xs font-medium mb-1">Target Career</label>
              <input
                required
                value={targetCareer}
                onChange={(e) => setTargetCareer(e.target.value)}
                placeholder="e.g. Data Scientist, Cloud Engineer"
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Current Qualification</label>
              <input
                required
                value={qualification}
                onChange={(e) => setQualification(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Existing Skills</label>
              <input
                value={existingSkills}
                onChange={(e) => setExistingSkills(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-xs font-medium mb-1">Level</label>
                <select
                  value={skillLevel}
                  onChange={(e) => setSkillLevel(e.target.value as 'Beginner' | 'Intermediate' | 'Advanced')}
                  className="w-full px-2 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option>Beginner</option>
                  <option>Intermediate</option>
                  <option>Advanced</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Hrs / Day</label>
                <input
                  type="number"
                  step="0.5"
                  min={0.5}
                  max={16}
                  value={hoursPerDay}
                  onChange={(e) => setHoursPerDay(Number(e.target.value))}
                  className="w-full px-2.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Weeks</label>
                <input
                  type="number"
                  min={1}
                  max={104}
                  value={durationWeeks}
                  onChange={(e) => setDurationWeeks(Number(e.target.value))}
                  className="w-full px-2.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Learning Preferences</label>
              <input
                value={learningPreference}
                onChange={(e) => setLearningPreference(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <button
              type="submit"
              disabled={generating}
              className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold disabled:opacity-60"
            >
              {generating ? 'Building Roadmap...' : 'Generate New Roadmap'}
            </button>
          </form>

          {savedRoadmaps.length > 0 && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <div className="flex items-center gap-2 mb-3">
                <History className="w-4 h-4 text-blue-600" />
                <h3 className="font-display text-sm font-semibold">Saved Roadmaps ({savedRoadmaps.length})</h3>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {savedRoadmaps.map((rm) => (
                  <div key={rm.id} className="py-2.5 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setRoadmap(rm)}
                      className={`text-left flex-1 min-w-0 hover:text-blue-600 ${
                        roadmap?.id === rm.id ? 'font-semibold text-blue-600' : ''
                      }`}
                    >
                      <p className="truncate">
                        {rm.targetCareer} {rm.isDemo && '· Demo'}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {rm.completionPercentage}% complete · {rm.durationWeeks || 12}w
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteRoadmap(rm)}
                      className="p-1 text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="lg:col-span-8 space-y-6">
          {!roadmap ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-12 text-center">
              <Compass className="w-10 h-10 text-slate-300 dark:text-slate-700 mx-auto mb-3" />
              <h3 className="font-display text-base font-semibold">No active learning roadmap</h3>
              <p className="text-sm text-slate-500 mt-1">
                Specify your target career and study schedule on the left to generate a structured multi-stage roadmap.
              </p>
            </div>
          ) : (
            <>
              {/* Progress Header & Actions */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div>
                    <p className="text-xs text-slate-500">
                      {roadmap.skillLevel} · {roadmap.hoursPerDay} hrs/day · {roadmap.durationWeeks} weeks{' '}
                      {roadmap.isDemo && '· Demo'}
                    </p>
                    <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white mt-0.5">
                      {roadmap.targetCareer} Learning Path
                    </h2>
                    {roadmap.overview && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                        {roadmap.overview}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-col sm:items-end gap-2 shrink-0">
                    <div className="flex items-center gap-4">
                      <div className="flex items-center gap-1.5 text-sm font-semibold text-amber-600">
                        <Flame className="w-4 h-4" />
                        <span className="font-mono tabular-nums">{roadmap.streakDays ?? 0}d streak</span>
                      </div>
                      <span className="font-mono text-2xl font-bold text-blue-600 tabular-nums">
                        {roadmap.completionPercentage}%
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={openEditGoals}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Edit Goals
                      </button>
                      <button
                        type="button"
                        disabled={generating}
                        onClick={() => void runGeneration(roadmap.targetCareer)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 text-xs font-semibold disabled:opacity-50"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${generating ? 'animate-spin' : ''}`} />
                        Regenerate
                      </button>
                    </div>
                  </div>
                </div>

                <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-blue-600 rounded-full transition-all duration-300"
                    style={{ width: `${roadmap.completionPercentage}%` }}
                  />
                </div>

                {/* Stage-by-stage completion chart */}
                {stageChartData.length > 0 && (
                  <div className="pt-2">
                    <p className="text-xs font-semibold text-slate-600 dark:text-slate-400 mb-2">
                      Stage Completion Progress (%)
                    </p>
                    <div className="h-36">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={stageChartData}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                          <XAxis dataKey="stage" tick={{ fontSize: 11, fill: '#64748b' }} />
                          <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748b' }} />
                          <Tooltip />
                          <Bar dataKey="completion" name="Completion %" fill="#2563EB" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}
              </div>

              {/* Section Switcher */}
              <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                {[
                  { id: 'stages', label: `Curriculum Stages (${roadmap.stages.length})` },
                  { id: 'schedule', label: 'Daily Tasks & Weekly Plan' },
                  { id: 'assessments', label: `Weekly Assessments (${roadmap.weeklyAssessments?.length || 0})` },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setViewTab(t.id as 'stages' | 'schedule' | 'assessments')}
                    className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                      viewTab === t.id
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {viewTab === 'stages' && (
                <div className="space-y-4">
                  {roadmap.stages.map((stage) => {
                    const done = stage.topics.filter((t) => t.completed).length;
                    return (
                      <div
                        key={stage.stageNumber}
                        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <p className="text-xs font-mono text-blue-600">
                              Stage {String(stage.stageNumber).padStart(2, '0')} · {stage.estimatedDuration}
                            </p>
                            <h3 className="font-display text-lg font-bold mt-0.5">{stage.title}</h3>
                          </div>
                          <span className="font-mono text-xs text-slate-500 tabular-nums">
                            {done}/{stage.topics.length} topics
                          </span>
                        </div>

                        {stage.objectives?.length > 0 && (
                          <ul className="list-disc pl-4 text-xs text-slate-600 dark:text-slate-300 space-y-0.5">
                            {stage.objectives.map((obj, idx) => (
                              <li key={idx}>{obj}</li>
                            ))}
                          </ul>
                        )}

                        <div className="space-y-2">
                          {stage.topics.map((topic) => (
                            <button
                              key={topic.id}
                              type="button"
                              onClick={() => void toggleTopic(stage.stageNumber, topic.id)}
                              className="w-full flex items-center gap-3 p-2.5 rounded-xl border border-slate-100 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60 text-left transition-colors"
                            >
                              {topic.completed ? (
                                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                              ) : (
                                <Circle className="w-4 h-4 text-slate-400 shrink-0" />
                              )}
                              <span
                                className={`text-sm ${
                                  topic.completed ? 'line-through text-slate-400' : 'text-slate-800 dark:text-slate-100'
                                }`}
                              >
                                {topic.title}
                              </span>
                            </button>
                          ))}
                        </div>

                        <div className="grid sm:grid-cols-2 gap-4 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
                          <div>
                            <p className="font-semibold text-slate-900 dark:text-white mb-1">Practical Assignment</p>
                            <p>{stage.practicalAssignment}</p>
                          </div>
                          <div>
                            <p className="font-semibold text-slate-900 dark:text-white mb-1">Mini Project & Resources</p>
                            <p>{stage.miniProject}</p>
                            <p className="text-slate-400 mt-1">{stage.recommendedResources.join(' · ')}</p>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {viewTab === 'schedule' && (
                <div className="space-y-6">
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
                    <div className="flex items-center gap-2">
                      <CalendarClock className="w-4 h-4 text-blue-600" />
                      <h3 className="font-display text-base font-semibold">Daily Study Schedule</h3>
                    </div>
                    {roadmap.dailyStudyPlan && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {roadmap.dailyStudyPlan}
                      </p>
                    )}
                    {roadmap.dailyTasks && roadmap.dailyTasks.length > 0 ? (
                      <div className="grid sm:grid-cols-2 gap-3">
                        {roadmap.dailyTasks.map((task, idx) => (
                          <div key={idx} className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 text-xs">
                            <div className="flex items-center justify-between font-semibold mb-1">
                              <span className="text-blue-600">{task.dayBlock} · {task.focus}</span>
                              <span className="font-mono text-slate-500">{task.durationMinutes} min</span>
                            </div>
                            <p className="text-slate-700 dark:text-slate-300">{task.task}</p>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-slate-500">
                        Click Regenerate to populate itemized daily study blocks for this roadmap.
                      </p>
                    )}
                  </div>

                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
                    <h3 className="font-display text-base font-semibold">Weekly Milestones & Focus Blocks</h3>
                    {roadmap.weeklyGoals && roadmap.weeklyGoals.length > 0 && (
                      <ul className="list-disc pl-5 text-xs text-slate-700 dark:text-slate-300 space-y-1">
                        {roadmap.weeklyGoals.map((g, i) => (
                          <li key={i}>{g}</li>
                        ))}
                      </ul>
                    )}
                    {roadmap.weeklyPlans && roadmap.weeklyPlans.length > 0 && (
                      <div className="grid sm:grid-cols-2 gap-3 pt-2">
                        {roadmap.weeklyPlans.map((wp, idx) => (
                          <div key={idx} className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 text-xs">
                            <p className="font-semibold text-indigo-600">{wp.weekRange} — {wp.focusTheme}</p>
                            <ul className="list-disc pl-4 mt-1.5 space-y-0.5 text-slate-600 dark:text-slate-300">
                              {wp.targets.map((t, j) => (
                                <li key={j}>{t}</li>
                              ))}
                            </ul>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {viewTab === 'assessments' && (
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
                  <div className="flex items-center gap-2">
                    <ClipboardCheck className="w-4 h-4 text-emerald-600" />
                    <h3 className="font-display text-base font-semibold">Weekly Checkpoint Assessments</h3>
                  </div>
                  {!roadmap.weeklyAssessments || roadmap.weeklyAssessments.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      Click Regenerate to generate structured weekly checkpoint criteria for this roadmap.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {roadmap.weeklyAssessments.map((ass, idx) => (
                        <div key={idx} className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 text-xs space-y-1">
                          <p className="font-semibold text-slate-900 dark:text-white">{ass.weekLabel}</p>
                          <p className="text-slate-700 dark:text-slate-300">{ass.assessmentTask}</p>
                          <p className="text-emerald-700 dark:text-emerald-400">
                            <strong>Passing Criteria:</strong> {ass.passingCriteria}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Edit Learning Goals Modal */}
      {editingGoals && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="max-w-lg w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-lg font-bold">Edit Learning Goals</h2>
              <button type="button" onClick={() => setEditingGoals(false)} className="p-1 text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveGoals} className="space-y-4 text-sm">
              <div>
                <label className="block text-xs font-medium mb-1">Target Career Goal</label>
                <input
                  required
                  value={editGoalCareer}
                  onChange={(e) => setEditGoalCareer(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Daily Study Hours</label>
                  <input
                    type="number"
                    step="0.5"
                    min={0.5}
                    max={16}
                    value={editGoalHours}
                    onChange={(e) => setEditGoalHours(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Target Duration (Weeks)</label>
                  <input
                    type="number"
                    min={1}
                    max={104}
                    value={editGoalWeeks}
                    onChange={(e) => setEditGoalWeeks(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Learning Preference</label>
                <input
                  value={editGoalPref}
                  onChange={(e) => setEditGoalPref(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Weekly Goals (one per line)</label>
                <textarea
                  rows={4}
                  value={editWeeklyGoalsText}
                  onChange={(e) => setEditWeeklyGoalsText(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingGoals(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingGoals}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold"
                >
                  <Save className="w-3.5 h-3.5" />
                  {savingGoals ? 'Saving...' : 'Save Goals'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
