import { useEffect, useState, type FormEvent } from 'react';
import { Bookmark, BookmarkCheck, Briefcase, Scale } from 'lucide-react';
import { addDoc, collection, doc, getDocs, limit, query, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { apiFetch } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { AppShell } from '../components/AppShell';
import type { CareerRecommendationItem, CareerRecommendationRecord } from '../types/edupath';

export function CareerRecommendationPage() {
  const { userProfile, studentRecord, authReady } = useAuth();
  const { toast } = useToast();

  const [education, setEducation] = useState(
    studentRecord ? `${studentRecord.course} (Semester ${studentRecord.semester})` : 'B.Tech Computer Science'
  );
  const [academicPerformance, setAcademicPerformance] = useState(
    studentRecord ? `${studentRecord.cgpa}% aggregate` : '82.5% / 8.2 CGPA'
  );
  const [technicalSkills, setTechnicalSkills] = useState(
    (studentRecord?.skills || ['Python', 'TypeScript', 'React', 'SQL']).join(', ')
  );
  const [softSkills, setSoftSkills] = useState('Analytical Thinking, Communication, Teamwork');
  const [interests, setInterests] = useState(
    (studentRecord?.careerInterests || ['Artificial Intelligence', 'Web Platforms', 'Data Systems']).join(', ')
  );
  const [preferredIndustries, setPreferredIndustries] = useState('Software SaaS, AI & Analytics, FinTech');
  const [projects, setProjects] = useState(
    'Built a student analytics dashboard with React and REST APIs; trained a scikit-learn classification model.'
  );
  const [certifications, setCertifications] = useState('AWS Cloud Practitioner, Python Data Analysis');
  const [careerGoals, setCareerGoals] = useState('Secure a high-impact entry-level engineering or applied AI role.');

  const [loading, setLoading] = useState(false);
  const [recordId, setRecordId] = useState<string | null>(null);
  const [recommendations, setRecommendations] = useState<CareerRecommendationItem[]>([]);
  const [savedCareers, setSavedCareers] = useState<string[]>([]);
  const [compareTitles, setCompareTitles] = useState<string[]>([]);

  useEffect(() => {
    if (!authReady || !userProfile?.uid) return;
    const loadSaved = async () => {
      try {
        const snap = await getDocs(
          query(collection(db, 'career_recommendations'), where('uid', '==', userProfile.uid), limit(1))
        );
        if (!snap.empty) {
          const d = snap.docs[0];
          const data = d.data() as Omit<CareerRecommendationRecord, 'id'>;
          setRecordId(d.id);
          setRecommendations(data.recommendations || []);
          setSavedCareers(data.savedCareers || []);
        }
      } catch {
        // ignore
      }
    };
    void loadSaved();
  }, [authReady, userProfile?.uid]);

  const handleGenerate = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await apiFetch<{ recommendations: CareerRecommendationItem[] }>('/api/ai/career/recommend', {
        body: {
          education,
          academicPerformance,
          technicalSkills: technicalSkills.split(',').map((s) => s.trim()).filter(Boolean),
          softSkills: softSkills.split(',').map((s) => s.trim()).filter(Boolean),
          interests: interests.split(',').map((s) => s.trim()).filter(Boolean),
          preferredIndustries: preferredIndustries.split(',').map((s) => s.trim()).filter(Boolean),
          projects,
          certifications: certifications.split(',').map((s) => s.trim()).filter(Boolean),
          careerGoals,
        },
      });
      setRecommendations(res.recommendations);
      setCompareTitles([]);

      if (userProfile?.uid) {
        try {
          const docRef = await addDoc(collection(db, 'career_recommendations'), {
            uid: userProfile.uid,
            targetIndustries: preferredIndustries.split(',').map((s) => s.trim()).filter(Boolean),
            recommendations: res.recommendations,
            savedCareers,
            isDemo: false,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          setRecordId(docRef.id);
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, 'career_recommendations');
        }
      }
      toast({ title: 'Career matches generated', type: 'success' });
    } catch (err) {
      toast({
        title: 'Recommendation failed',
        description: err instanceof Error ? err.message : 'Unable to generate recommendations.',
        type: 'error',
      });
    } finally {
      setLoading(false);
    }
  };

  const toggleSaveCareer = async (title: string) => {
    const next = savedCareers.includes(title)
      ? savedCareers.filter((c) => c !== title)
      : [...savedCareers, title];
    setSavedCareers(next);
    if (recordId) {
      try {
        await updateDoc(doc(db, 'career_recommendations', recordId), {
          savedCareers: next,
          updatedAt: serverTimestamp(),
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

  const comparedItems = recommendations.filter((r) => compareTitles.includes(r.careerTitle));

  return (
    <AppShell
      title="Career Recommendation Engine"
      subtitle="Compatibility scoring with transparent weight breakdowns, missing skill gaps, and career roadmaps"
    >
      <div className="grid lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleGenerate}
          className="lg:col-span-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3.5"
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
            <label className="block text-xs font-medium mb-1">Certifications</label>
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

        <div className="lg:col-span-8 space-y-6">
          {recommendations.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-12 text-center">
              <Briefcase className="w-10 h-10 text-slate-300 dark:text-slate-700 mx-auto mb-3" />
              <h3 className="font-display text-base font-semibold">No career recommendations generated yet</h3>
              <p className="text-sm text-slate-500 mt-1">
                Submit your profile details on the left to compute role compatibility scores, skill gaps, and project paths.
              </p>
            </div>
          ) : (
            <>
              {comparedItems.length >= 2 && (
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 overflow-x-auto">
                  <h3 className="font-display text-base font-semibold mb-4">Career Comparison</h3>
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
                        <td className="py-2.5 pr-4 text-slate-500">Entry Roles</td>
                        {comparedItems.map((c) => (
                          <td key={c.careerTitle} className="py-2.5 px-3">{c.entryLevelOpportunities.join(', ')}</td>
                        ))}
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}

              {recommendations.map((rec) => {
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
                          onClick={() => toggleSaveCareer(rec.careerTitle)}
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
                        <p className="font-semibold text-amber-700 dark:text-amber-400 mb-1">Skills to Build</p>
                        <p className="text-slate-600 dark:text-slate-300">{rec.missingSkills.join(' · ')}</p>
                      </div>
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-white mb-1">Entry-Level Roles</p>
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
                        <p className="font-semibold mb-1.5">Development Roadmap & Resources</p>
                        <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-300">
                          {rec.developmentRoadmap.map((step, idx) => <li key={idx}>{step}</li>)}
                        </ul>
                      </div>
                    </div>
                  </div>
                );
              })}
            </>
          )}
        </div>
      </div>
    </AppShell>
  );
}
