import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Circle, Compass, Flame } from 'lucide-react';
import { addDoc, collection, doc, getDocs, limit, query, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { apiFetch } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { AppShell } from '../components/AppShell';
import type { LearningRoadmapRecord, RoadmapStage } from '../types/edupath';

interface RoadmapApiResponse {
  overview: string;
  dailyStudyPlan: string;
  weeklyGoals: string[];
  stages: RoadmapStage[];
}

export function LearningRoadmapPage() {
  const { userProfile, studentRecord, authReady } = useAuth();
  const { toast } = useToast();

  const [targetCareer, setTargetCareer] = useState('Data Scientist');
  const [qualification, setQualification] = useState(
    studentRecord ? `${studentRecord.course} (Sem ${studentRecord.semester})` : 'B.Tech Computer Science'
  );
  const [existingSkills, setExistingSkills] = useState(
    (studentRecord?.skills || ['Python', 'SQL']).join(', ')
  );
  const [skillLevel, setSkillLevel] = useState<'Beginner' | 'Intermediate' | 'Advanced'>('Intermediate');
  const [hoursPerDay, setHoursPerDay] = useState(2);
  const [durationWeeks, setDurationWeeks] = useState(12);
  const [learningPreference, setLearningPreference] = useState('Hands-on projects and interactive coding');

  const [generating, setGenerating] = useState(false);
  const [roadmap, setRoadmap] = useState<LearningRoadmapRecord | null>(null);
  const [dailyPlanNote, setDailyPlanNote] = useState('');
  const [weeklyGoals, setWeeklyGoals] = useState<string[]>([]);

  useEffect(() => {
    if (!authReady || !userProfile?.uid) return;
    const load = async () => {
      try {
        const snap = await getDocs(
          query(collection(db, 'learning_roadmaps'), where('uid', '==', userProfile.uid), limit(1))
        );
        if (!snap.empty) {
          const d = snap.docs[0];
          setRoadmap({ id: d.id, ...(d.data() as Omit<LearningRoadmapRecord, 'id'>) });
        }
      } catch {
        // ignore
      }
    };
    void load();
  }, [authReady, userProfile?.uid]);

  const handleGenerate = async (e: FormEvent) => {
    e.preventDefault();
    setGenerating(true);
    try {
      const res = await apiFetch<RoadmapApiResponse>('/api/ai/learning/roadmap', {
        body: {
          qualification,
          existingSkills: existingSkills.split(',').map((s) => s.trim()).filter(Boolean),
          targetCareer,
          skillLevel,
          hoursPerDay,
          durationWeeks,
          learningPreference,
        },
      });

      setDailyPlanNote(res.dailyStudyPlan);
      setWeeklyGoals(res.weeklyGoals || []);

      const payload: Omit<LearningRoadmapRecord, 'id'> = {
        uid: userProfile?.uid || 'anon',
        targetCareer,
        qualification,
        skillLevel,
        hoursPerDay: Number(hoursPerDay) || 2,
        durationWeeks: Math.round(Number(durationWeeks)) || 12,
        learningPreference,
        stages: res.stages,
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
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, 'learning_roadmaps');
        }
      }

      setRoadmap({ id: savedId, ...payload });
      toast({ title: 'Learning roadmap created', description: `Tailored plan for ${targetCareer}`, type: 'success' });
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

    setRoadmap({
      ...roadmap,
      stages: updatedStages,
      completionPercentage: pct,
      streakDays: nextStreak,
    });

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

  return (
    <AppShell
      title="Personalized Learning Roadmap"
      subtitle="Stage-by-stage curriculum tailored to your career goal, schedule, and skill level"
    >
      <div className="grid lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleGenerate}
          className="lg:col-span-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 h-fit"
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
                max={12}
                value={hoursPerDay}
                onChange={(e) => setHoursPerDay(Number(e.target.value))}
                className="w-full px-2.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Weeks</label>
              <input
                type="number"
                min={2}
                max={52}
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

        <div className="lg:col-span-8 space-y-6">
          {!roadmap ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-12 text-center">
              <Compass className="w-10 h-10 text-slate-300 dark:text-slate-700 mx-auto mb-3" />
              <h3 className="font-display text-base font-semibold">No active learning roadmap</h3>
              <p className="text-sm text-slate-500 mt-1">
                Specify your target career and study hours on the left to generate a structured roadmap.
              </p>
            </div>
          ) : (
            <>
              {/* Progress Header */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <p className="text-xs text-slate-500">
                      {roadmap.skillLevel} · {roadmap.hoursPerDay} hrs/day · {roadmap.durationWeeks} weeks {roadmap.isDemo && '· Demo'}
                    </p>
                    <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white mt-0.5">
                      {roadmap.targetCareer} Learning Path
                    </h2>
                  </div>
                  <div className="flex items-center gap-5 shrink-0">
                    <div className="flex items-center gap-1.5 text-sm font-semibold text-amber-600">
                      <Flame className="w-4 h-4" />
                      <span className="font-mono tabular-nums">{roadmap.streakDays ?? 0}d streak</span>
                    </div>
                    <div className="text-right">
                      <span className="font-mono text-2xl font-bold text-blue-600 tabular-nums">
                        {roadmap.completionPercentage}%
                      </span>
                    </div>
                  </div>
                </div>
                <div className="mt-4 h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-blue-600 rounded-full transition-all duration-300"
                    style={{ width: `${roadmap.completionPercentage}%` }}
                  />
                </div>
                {dailyPlanNote && (
                  <p className="mt-4 text-xs text-slate-600 dark:text-slate-300">
                    <strong>Daily Study Split:</strong> {dailyPlanNote}
                  </p>
                )}
                {weeklyGoals.length > 0 && (
                  <p className="mt-1 text-xs text-slate-500">
                    <strong>Weekly Milestones:</strong> {weeklyGoals.slice(0, 3).join(' · ')}
                  </p>
                )}
              </div>

              {/* Stages */}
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

                      <div className="space-y-2">
                        {stage.topics.map((topic) => (
                          <button
                            key={topic.id}
                            type="button"
                            onClick={() => toggleTopic(stage.stageNumber, topic.id)}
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
            </>
          )}
        </div>
      </div>
    </AppShell>
  );
}
