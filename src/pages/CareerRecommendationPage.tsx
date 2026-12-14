import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Award,
  Bookmark,
  BookmarkCheck,
  BookOpen,
  Briefcase,
  History,
  Scale,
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
import type { CareerRecommendationItem, CareerRecommendationRecord } from '../types/edupath';

function getTimestampMillis(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'object' && ts !== null && 'toMillis' in ts && typeof (ts as { toMillis: () => number }).toMillis === 'function') {
    return (ts as { toMillis: () => number }).toMillis();
  }
  return 0;
}

export function CareerRecommendationPage() {
  const { userProfile, studentRecord, authReady } = useAuth();
  const { toast, confirm } = useToast();
  const syncedStudentRef = useRef(false);

  const [education, setEducation] = useState('B.Tech Computer Science');
  const [academicPerformance, setAcademicPerformance] = useState('82.5% / 8.2 CGPA');
  const [technicalSkills, setTechnicalSkills] = useState('Python, TypeScript, React, SQL');
  const [softSkills, setSoftSkills] = useState('Analytical Thinking, Communication, Teamwork');
  const [interests, setInterests] = useState('Artificial Intelligence, Web Platforms, Data Systems');
  const [preferredIndustries, setPreferredIndustries] = useState('Software SaaS, AI & Analytics, FinTech');
  const [projects, setProjects] = useState(
    'Built a student analytics dashboard with React and REST APIs; trained a scikit-learn classification model.'
  );
  const [certifications, setCertifications] = useState('AWS Cloud Practitioner, Python Data Analysis');
  const [careerGoals, setCareerGoals] = useState('Secure a high-impact entry-level engineering or applied AI role.');

  const [loading, setLoading] = useState(false);
  const [formError, setFormError] = useState('');
  const [history, setHistory] = useState<CareerRecommendationRecord[]>([]);
  const [recordId, setRecordId] = useState<string | null>(null);
  const [recommendations, setRecommendations] = useState<CareerRecommendationItem[]>([]);
  const [savedCareers, setSavedCareers] = useState<string[]>([]);
  const [compareTitles, setCompareTitles] = useState<string[]>([]);
  const [savedOnly, setSavedOnly] = useState(false);

  useEffect(() => {
    if (!studentRecord || syncedStudentRef.current) return;
    syncedStudentRef.current = true;
    setEducation(`${studentRecord.course} (Semester ${studentRecord.semester})`);
    setAcademicPerformance(`${studentRecord.cgpa}% aggregate`);
    if (studentRecord.skills?.length) {
      setTechnicalSkills(studentRecord.skills.join(', '));
    }
    if (studentRecord.careerInterests?.length) {
      setInterests(studentRecord.careerInterests.join(', '));
    }
  }, [studentRecord]);

  const loadSaved = async (uid: string, applyLatest = false) => {
    try {
      const snap = await getDocs(
        query(collection(db, 'career_recommendations'), where('uid', '==', uid), limit(10))
      );
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<CareerRecommendationRecord, 'id'>) }))
        .sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt));
      setHistory(list);
      if (applyLatest && list.length > 0) {
        setRecordId(list[0].id);
        setRecommendations(list[0].recommendations || []);
        setSavedCareers(list[0].savedCareers || []);
      }
    } catch {
      setHistory([]);
    }
  };

  useEffect(() => {
    if (!authReady || !userProfile?.uid) return;
    void loadSaved(userProfile.uid, true);
  }, [authReady, userProfile?.uid]);

  const handleLoadRun = (rec: CareerRecommendationRecord) => {
    setRecordId(rec.id);
    setRecommendations(rec.recommendations || []);
    setSavedCareers(rec.savedCareers || []);
    setCompareTitles([]);
  };

  const handleDeleteRun = async (rec: CareerRecommendationRecord) => {
    const ok = await confirm({
      title: 'Delete career analysis run?',
      message: 'Remove this saved career recommendation snapshot from history?',
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!ok) return;
    try {
      await deleteDoc(doc(db, 'career_recommendations', rec.id));
      const remaining = history.filter((h) => h.id !== rec.id);
      setHistory(remaining);
      if (recordId === rec.id) {
        if (remaining.length > 0) {
          handleLoadRun(remaining[0]);
        } else {
          setRecordId(null);
          setRecommendations([]);
          setSavedCareers([]);
        }
      }
      toast({ title: 'Career analysis removed', type: 'info' });
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `career_recommendations/${rec.id}`);
    }
  };

  const handleGenerate = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!education.trim() || !technicalSkills.trim()) {
      setFormError('Please provide your educational background and at least one technical skill.');
      return;
    }

    setLoading(true);
    try {
      const res = await apiFetch<{ recommendations: CareerRecommendationItem[] }>('/api/ai/career/recommend', {
        body: {
          education: education.trim(),
          academicPerformance: academicPerformance.trim(),
          technicalSkills: technicalSkills.split(',').map((s) => s.trim()).filter(Boolean),
          softSkills: softSkills.split(',').map((s) => s.trim()).filter(Boolean),
          interests: interests.split(',').map((s) => s.trim()).filter(Boolean),
          preferredIndustries: preferredIndustries.split(',').map((s) => s.trim()).filter(Boolean),
          projects: projects.trim(),
          certifications: certifications.split(',').map((s) => s.trim()).filter(Boolean),
          careerGoals: careerGoals.trim(),
        },
      });
      setRecommendations(res.recommendations);
      setCompareTitles([]);

      if (userProfile?.uid) {
        try {
          const docRef = await addDoc(collection(db, 'career_recommendations'), {
            uid: userProfile.uid,
            targetIndustries: preferredIndustries.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 20),
            recommendations: res.recommendations.slice(0, 15),
            savedCareers: savedCareers.slice(0, 20),
            isDemo: false,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          setRecordId(docRef.id);
          await loadSaved(userProfile.uid, false);
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, 'career_recommendations');
        }
      }
      toast({ title: 'Career matches generated', type: 'success' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to generate recommendations.';
      setFormError(msg);
      toast({ title: 'Recommendation failed', description: msg, type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  const toggleSaveCareer = async (title: string) => {
    const next = savedCareers.includes(title)
      ? savedCareers.filter((c) => c !== title)
      : [...savedCareers, title].slice(0, 20);
    setSavedCareers(next);
    if (recordId) {
      try {
        await updateDoc(doc(db, 'career_recommendations', recordId), {
          savedCareers: next,
          updatedAt: serverTimestamp(),
        });
        setHistory((prev) =>
          prev.map((h) => (h.id === recordId ? { ...h, savedCareers: next } : h))
        );
        toast({
          title: savedCareers.includes(title) ? 'Career removed from saved' : 'Career saved',
          description: title,
          type: 'info',
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `career_recommendations/${recordId}`);
      }
    }
  };

  const toggleCompare = (title: string) => {
    setCompareTitles((prev) => {
      if (prev.includes(title)) return prev.filter((t) => t !== title);
      if (prev.length >= 3) {
        toast({ title: 'Compare limit', description: 'Select up to 3 careers to compare.', type: 'info' });
        return prev;
      }
      return [...prev, title];
    });
  };

  const visibleRecommendations = useMemo(() => {
    if (!savedOnly) return recommendations;
    return recommendations.filter((r) => savedCareers.includes(r.careerTitle));
  }, [recommendations, savedOnly, savedCareers]);

  const comparedItems = recommendations.filter((r) => compareTitles.includes(r.careerTitle));

  return (
    <AppShell
      title="Career Recommendation Engine"
      subtitle="Compatibility scoring, skill gap analysis, recommended certifications, projects, and career comparison"
    >
      {formError && (
        <div className="mb-6 rounded-xl border border-rose-200 bg-rose-50 dark:bg-rose-950/30 p-4 flex items-start gap-2.5 text-sm text-rose-700 dark:text-rose-300">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <span>{formError}</span>
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 space-y-6">
          <form
            onSubmit={handleGenerate}
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3.5"
          >
            <h2 className="font-display text-base font-semibold">Student Career Profile</h2>
            <div>
              <label className="block text-xs font-medium mb-1">Educational Background</label>
              <input
                required
                value={education}
                onChange={(e) => setEducation(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Academic Performance</label>
              <input
                value={academicPerformance}
                onChange={(e) => setAcademicPerformance(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Technical Skills</label>
              <input
                required
                value={technicalSkills}
                onChange={(e) => setTechnicalSkills(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Soft Skills</label>
              <input
                value={softSkills}
                onChange={(e) => setSoftSkills(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Interests & Domains</label>
              <input
                value={interests}
                onChange={(e) => setInterests(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Preferred Industries</label>
              <input
                value={preferredIndustries}
                onChange={(e) => setPreferredIndustries(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Projects Summary</label>
              <textarea
                rows={3}
                value={projects}
                onChange={(e) => setProjects(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Completed Certifications</label>
              <input
                value={certifications}
                onChange={(e) => setCertifications(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Career Goals</label>
              <textarea
                rows={2}
                value={careerGoals}
                onChange={(e) => setCareerGoals(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold disabled:opacity-60"
            >
              {loading ? 'Analyzing Career Matches...' : 'Recommend Career Paths'}
            </button>
          </form>

          {history.length > 0 && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <div className="flex items-center gap-2 mb-3">
                <History className="w-4 h-4 text-blue-600" />
                <h3 className="font-display text-sm font-semibold">Saved Career Runs ({history.length})</h3>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {history.map((run, idx) => (
                  <div key={run.id} className="py-2.5 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => handleLoadRun(run)}
                      className={`text-left flex-1 min-w-0 hover:text-blue-600 ${
                        recordId === run.id ? 'font-semibold text-blue-600' : ''
                      }`}
                    >
                      <p className="truncate">
                        {run.recommendations[0]?.careerTitle || `Analysis #${idx + 1}`}
                        {run.isDemo && ' · Demo'}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {run.recommendations.length} paths · {(run.savedCareers || []).length} saved
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteRun(run)}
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
          {recommendations.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-3">
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Showing <strong>{visibleRecommendations.length}</strong> of {recommendations.length} recommended paths ·{' '}
                <strong className="text-blue-600">{savedCareers.length}</strong> saved
              </p>
              <button
                type="button"
                onClick={() => setSavedOnly((p) => !p)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  savedOnly
                    ? 'bg-blue-600 border-blue-600 text-white'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                }`}
              >
                {savedOnly ? 'Showing Saved Careers' : `View Saved Careers (${savedCareers.length})`}
              </button>
            </div>
          )}

          {recommendations.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-12 text-center">
              <Briefcase className="w-10 h-10 text-slate-300 dark:text-slate-700 mx-auto mb-3" />
              <h3 className="font-display text-base font-semibold">No career recommendations generated yet</h3>
              <p className="text-sm text-slate-500 mt-1">
                Submit your profile details on the left to compute role compatibility scores, skill gaps, certifications, and project paths.
              </p>
            </div>
          ) : (
            <>
              {comparedItems.length >= 2 && (
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 overflow-x-auto">
                  <h3 className="font-display text-base font-semibold mb-4">Side-by-Side Career Comparison</h3>
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                        <th className="py-2 pr-4">Dimension</th>
                        {comparedItems.map((c) => (
                          <th key={c.careerTitle} className="py-2 px-3 font-semibold text-slate-900 dark:text-white">
                            {c.careerTitle}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      <tr>
                        <td className="py-2.5 pr-4 text-slate-500">Compatibility</td>
                        {comparedItems.map((c) => (
                          <td key={c.careerTitle} className="py-2.5 px-3 font-mono font-bold text-blue-600">
                            {c.compatibilityScore}%
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="py-2.5 pr-4 text-slate-500">Missing Skills</td>
                        {comparedItems.map((c) => (
                          <td key={c.careerTitle} className="py-2.5 px-3">{c.missingSkills.join(', ')}</td>
                        ))}
                      </tr>
                      <tr>
                        <td className="py-2.5 pr-4 text-slate-500">Certifications</td>
                        {comparedItems.map((c) => (
                          <td key={c.careerTitle} className="py-2.5 px-3">
                            {(c.recommendedCertifications || []).join(', ') || '—'}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="py-2.5 pr-4 text-slate-500">Entry Roles</td>
                        {comparedItems.map((c) => (
                          <td key={c.careerTitle} className="py-2.5 px-3">{c.entryLevelOpportunities.join(', ')}</td>
                        ))}
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}

              {visibleRecommendations.length === 0 ? (
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500">
                  No careers saved yet. Click Save on any career card to bookmark it.
                </div>
              ) : (
                visibleRecommendations.map((rec) => {
                  const isSaved = savedCareers.includes(rec.careerTitle);
                  const isComparing = compareTitles.includes(rec.careerTitle);
                  return (
                    <div
                      key={rec.careerTitle}
                      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                        <div>
                          <p className="text-xs font-mono font-semibold text-blue-600">
                            Compatibility Score: {rec.compatibilityScore}%
                          </p>
                          <h3 className="font-display text-xl font-bold text-slate-900 dark:text-white mt-0.5">
                            {rec.careerTitle}
                          </h3>
                          <p className="text-xs text-slate-500 mt-1">{rec.scoreCalculationBreakdown}</p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => toggleCompare(rec.careerTitle)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                              isComparing
                                ? 'bg-indigo-600 border-indigo-600 text-white'
                                : 'border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            <Scale className="w-3.5 h-3.5" />
                            {isComparing ? 'Comparing' : 'Compare'}
                          </button>
                          <button
                            type="button"
                            onClick={() => void toggleSaveCareer(rec.careerTitle)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                              isSaved
                                ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300'
                                : 'border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            {isSaved ? <BookmarkCheck className="w-3.5 h-3.5" /> : <Bookmark className="w-3.5 h-3.5" />}
                            {isSaved ? 'Saved' : 'Save'}
                          </button>
                        </div>
                      </div>

                      <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                        {rec.whyItMatches}
                      </p>

                      <div className="grid sm:grid-cols-2 gap-4 text-xs">
                        <div>
                          <p className="font-semibold text-slate-900 dark:text-white mb-1">Required Technical Skills</p>
                          <p className="text-slate-600 dark:text-slate-300">{rec.requiredTechnicalSkills.join(' · ')}</p>
                        </div>
                        <div>
                          <p className="font-semibold text-slate-900 dark:text-white mb-1">Required Soft Skills</p>
                          <p className="text-slate-600 dark:text-slate-300">{rec.requiredSoftSkills.join(' · ')}</p>
                        </div>
                        <div>
                          <p className="font-semibold text-amber-700 dark:text-amber-400 mb-1">Missing Skills to Build</p>
                          <p className="text-slate-600 dark:text-slate-300">{rec.missingSkills.join(' · ')}</p>
                        </div>
                        <div>
                          <p className="font-semibold text-slate-900 dark:text-white mb-1">Entry-Level Opportunities</p>
                          <p className="text-slate-600 dark:text-slate-300">{rec.entryLevelOpportunities.join(' · ')}</p>
                        </div>
                      </div>

                      <div className="grid sm:grid-cols-2 gap-4 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
                        <div>
                          <p className="font-semibold mb-1.5">Suggested Portfolio Projects</p>
                          <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-300">
                            {rec.suggestedProjects.map((p, idx) => <li key={idx}>{p}</li>)}
                          </ul>
                        </div>
                        <div>
                          <p className="font-semibold mb-1.5">Step-by-Step Development Path</p>
                          <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-300">
                            {rec.developmentRoadmap.map((step, idx) => <li key={idx}>{step}</li>)}
                          </ul>
                        </div>
                      </div>

                      {((rec.recommendedCertifications?.length ?? 0) > 0 || rec.learningResources.length > 0) && (
                        <div className="grid sm:grid-cols-2 gap-4 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
                          {rec.recommendedCertifications && rec.recommendedCertifications.length > 0 && (
                            <div>
                              <p className="font-semibold mb-1.5 flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                                <Award className="w-3.5 h-3.5" />
                                Recommended Certifications
                              </p>
                              <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-300">
                                {rec.recommendedCertifications.map((cert, idx) => <li key={idx}>{cert}</li>)}
                              </ul>
                            </div>
                          )}
                          {rec.learningResources.length > 0 && (
                            <div>
                              <p className="font-semibold mb-1.5 flex items-center gap-1.5 text-indigo-700 dark:text-indigo-400">
                                <BookOpen className="w-3.5 h-3.5" />
                                Recommended Courses & Resources
                              </p>
                              <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-300">
                                {rec.learningResources.map((res, idx) => <li key={idx}>{res}</li>)}
                              </ul>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </>
          )}
        </div>
      </div>
    </AppShell>
  );
}
