import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Info,
  MessageCircle,
  Scale,
  Send,
  ShieldAlert,
} from 'lucide-react';
import { addDoc, collection, getDocs, limit, orderBy, query, serverTimestamp, where } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { apiFetch } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { AppShell } from '../components/AppShell';
import type { AdmissionAnalysis } from '../types/edupath';

interface ChatMessage {
  role: 'user' | 'model';
  text: string;
}

export function AdmissionAssistantPage() {
  const { userProfile, authReady } = useAuth();
  const { toast } = useToast();

  const [activeTab, setActiveTab] = useState<'form' | 'colleges' | 'chat'>('form');
  const [name, setName] = useState(userProfile?.displayName || '');
  const [age, setAge] = useState(18);
  const [qualification, setQualification] = useState('12th Grade / Higher Secondary (Science - PCM)');
  const [previousMarks, setPreviousMarks] = useState('Physics 88, Chemistry 84, Mathematics 92');
  const [percentageOrCgpa, setPercentageOrCgpa] = useState('88%');
  const [preferredCourse, setPreferredCourse] = useState('B.Tech Computer Science & Engineering');
  const [preferredLocation, setPreferredLocation] = useState('Bengaluru / Pune / Hyderabad');
  const [budget, setBudget] = useState('₹1.5L – ₹3.5L per year');
  const [collegePreference, setCollegePreference] = useState<'government' | 'private' | 'either'>('either');
  const [entranceExamDetails, setEntranceExamDetails] = useState('JEE Main Percentile: 92.4');

  const [analyzing, setAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState<AdmissionAnalysis | null>(null);
  const [compareList, setCompareList] = useState<string[]>([]);
  const [apiError, setApiError] = useState('');

  // Chatbot state
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([
    {
      role: 'model',
      text: 'Hello! I am your EduPath AI Admission Assistant. Ask me about eligibility requirements, entrance exam pathways, required documents, scholarship options, or how to compare degree programs. Note: I provide general guidance and will remind you to verify official deadlines and fees on each university portal.',
    },
  ]);
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);

  useEffect(() => {
    if (!authReady || !userProfile?.uid) return;
    setName((prev) => prev || userProfile.displayName);
    const loadSaved = async () => {
      try {
        const snap = await getDocs(
          query(
            collection(db, 'admission_profiles'),
            where('uid', '==', userProfile.uid),
            orderBy('createdAt', 'desc'),
            limit(1)
          )
        );
        if (!snap.empty) {
          const data = snap.docs[0].data() as {
            name?: string;
            age?: number;
            qualification?: string;
            percentageOrCgpa?: string;
            preferredCourse?: string;
            preferredLocation?: string;
            budget?: string;
            collegePreference?: 'government' | 'private' | 'either';
            entranceExamDetails?: string;
            analysis?: AdmissionAnalysis;
          };
          if (data.analysis) setAnalysis(data.analysis);
          if (data.qualification) setQualification(data.qualification);
          if (data.preferredCourse) setPreferredCourse(data.preferredCourse);
          if (data.preferredLocation) setPreferredLocation(data.preferredLocation);
          if (data.percentageOrCgpa) setPercentageOrCgpa(data.percentageOrCgpa);
        }
      } catch {
        // index or empty state fallback
      }
    };
    void loadSaved();
  }, [authReady, userProfile?.uid, userProfile?.displayName]);

  const handleAnalyze = async (e: FormEvent) => {
    e.preventDefault();
    setApiError('');
    setAnalyzing(true);
    try {
      const result = await apiFetch<AdmissionAnalysis>('/api/ai/admission/analyze', {
        body: {
          name,
          age,
          qualification,
          previousMarks,
          percentageOrCgpa,
          preferredCourse,
          preferredLocation,
          budget,
          collegePreference,
          entranceExamDetails,
        },
      });
      setAnalysis(result);
      setCompareList([]);

      if (userProfile?.uid) {
        try {
          await addDoc(collection(db, 'admission_profiles'), {
            uid: userProfile.uid,
            name: name.trim().slice(0, 120),
            age: Math.round(Number(age)) || 18,
            qualification,
            percentageOrCgpa,
            preferredCourse,
            preferredLocation,
            budget,
            collegePreference,
            entranceExamDetails,
            analysis: result,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, 'admission_profiles');
        }
      }

      toast({ title: 'Eligibility analysis ready', description: 'Saved to your admission profile.', type: 'success' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to run admission analysis.';
      setApiError(msg);
      toast({ title: 'Analysis error', description: msg, type: 'error' });
    } finally {
      setAnalyzing(false);
    }
  };

  const toggleCompare = (instName: string) => {
    setCompareList((prev) => {
      if (prev.includes(instName)) return prev.filter((x) => x !== instName);
      if (prev.length >= 3) {
        toast({ title: 'Compare limit reached', description: 'Select up to 3 colleges to compare.', type: 'info' });
        return prev;
      }
      return [...prev, instName];
    });
  };

  const handleSendChat = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = chatInput.trim();
    if (!trimmed) return;
    const nextHistory: ChatMessage[] = [...chatHistory, { role: 'user', text: trimmed }];
    setChatHistory(nextHistory);
    setChatInput('');
    setChatLoading(true);
    try {
      const res = await apiFetch<{ reply: string }>('/api/ai/admission/chat', {
        body: {
          message: trimmed,
          history: nextHistory,
          studentContext: {
            qualification,
            percentageOrCgpa,
            preferredCourse,
            preferredLocation,
            collegePreference,
          },
        },
      });
      setChatHistory((prev) => [...prev, { role: 'model', text: res.reply }]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Chat request failed.';
      setChatHistory((prev) => [...prev, { role: 'model', text: `Error: ${msg}` }]);
    } finally {
      setChatLoading(false);
    }
  };

  const comparedColleges =
    analysis?.recommendedColleges.filter((c) => compareList.includes(c.institutionName)) || [];

  return (
    <AppShell
      title="AI Admission Assistant"
      subtitle="Eligibility benchmarking, college program matching, comparison, and conversational guidance"
    >
      {/* Integrity Notice */}
      <div className="mb-6 rounded-2xl border border-blue-200 dark:border-blue-900/50 bg-blue-50/70 dark:bg-blue-950/30 p-4 flex items-start gap-3">
        <Info className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
        <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
          <strong>Transparency Note:</strong> EduPath AI distinguishes general academic eligibility guidance from official institutional policies. Exact application deadlines, seat cutoffs, and tuition schedules are never invented—always verify final figures on each university&apos;s official admissions portal.
        </p>
      </div>

      {/* Tabs */}
      <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 mb-6">
        {[
          { id: 'form', label: 'Eligibility Checker' },
          { id: 'colleges', label: `College Matches (${analysis?.recommendedColleges.length || 0})` },
          { id: 'chat', label: 'Admission Chatbot' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id as 'form' | 'colleges' | 'chat')}
            className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              activeTab === t.id
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {apiError && (
        <div className="mb-6 rounded-xl border border-rose-200 bg-rose-50 dark:bg-rose-950/30 p-4 flex items-start gap-3 text-sm text-rose-700 dark:text-rose-300">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <span>{apiError}</span>
        </div>
      )}

      {activeTab === 'form' && (
        <div className="grid lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleAnalyze}
            className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
          >
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
              Student Admission Profile
            </h2>
            <div className="grid sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Student Name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Age
                </label>
                <input
                  type="number"
                  min={14}
                  max={80}
                  value={age}
                  onChange={(e) => setAge(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Educational Qualification
                </label>
                <input
                  type="text"
                  required
                  value={qualification}
                  onChange={(e) => setQualification(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Percentage or CGPA
                </label>
                <input
                  type="text"
                  required
                  value={percentageOrCgpa}
                  onChange={(e) => setPercentageOrCgpa(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Previous Academic Marks Breakdown
              </label>
              <input
                type="text"
                value={previousMarks}
                onChange={(e) => setPreviousMarks(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Preferred Course
                </label>
                <input
                  type="text"
                  required
                  value={preferredCourse}
                  onChange={(e) => setPreferredCourse(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Preferred Location
                </label>
                <input
                  type="text"
                  value={preferredLocation}
                  onChange={(e) => setPreferredLocation(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Budget Range
                </label>
                <input
                  type="text"
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  College Preference
                </label>
                <select
                  value={collegePreference}
                  onChange={(e) =>
                    setCollegePreference(e.target.value as 'government' | 'private' | 'either')
                  }
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="either">Government or Private</option>
                  <option value="government">Government / Public</option>
                  <option value="private">Private University</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Entrance Examination Details
              </label>
              <input
                type="text"
                value={entranceExamDetails}
                onChange={(e) => setEntranceExamDetails(e.target.value)}
                placeholder="e.g. JEE Main 92 percentile, SAT 1380, or Not taken"
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <button
              type="submit"
              disabled={analyzing}
              className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors disabled:opacity-60"
            >
              {analyzing ? 'Evaluating Eligibility & Matching Colleges...' : 'Check Eligibility & Recommend Colleges'}
            </button>
          </form>

          <div className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            {!analysis ? (
              <div className="h-full flex flex-col items-center justify-center text-center py-12">
                <Building2 className="w-10 h-10 text-slate-300 dark:text-slate-700 mb-3" />
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  No eligibility evaluation yet
                </h3>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400 max-w-sm">
                  Submit your academic qualifications and preferences on the left to inspect eligibility benchmarks, gaps, and matching colleges.
                </p>
              </div>
            ) : (
              <div className="space-y-6">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">Eligibility Assessment</p>
                    <h3 className="font-display text-xl font-bold text-slate-900 dark:text-white mt-0.5">
                      {analysis.eligibilityStatus}
                    </h3>
                  </div>
                  {analysis.eligibilityStatus === 'Likely Eligible' ? (
                    <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0" />
                  ) : (
                    <ShieldAlert className="w-6 h-6 text-amber-600 shrink-0" />
                  )}
                </div>

                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {analysis.eligibilitySummary}
                </p>

                <div>
                  <h4 className="text-xs font-semibold text-slate-900 dark:text-white mb-2">
                    Criteria Comparison
                  </h4>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                    {analysis.criteriaComparison.map((c, idx) => (
                      <div key={idx} className="p-3 text-xs flex items-start justify-between gap-3">
                        <div>
                          <p className="font-semibold text-slate-900 dark:text-white">{c.criterion}</p>
                          <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                            Your Standing: {c.studentStanding} · Benchmark: {c.generalBenchmark}
                          </p>
                        </div>
                        <span className={`font-semibold shrink-0 ${c.met ? 'text-emerald-600' : 'text-amber-600'}`}>
                          {c.met ? 'Met' : 'Review'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {analysis.eligibilityGaps.length > 0 && (
                  <div>
                    <h4 className="text-xs font-semibold text-slate-900 dark:text-white mb-1.5">
                      Eligibility Gaps & Actions
                    </h4>
                    <ul className="list-disc pl-5 space-y-1 text-xs text-slate-600 dark:text-slate-300">
                      {analysis.eligibilityGaps.map((g, i) => (
                        <li key={i}>{g}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <div>
                  <h4 className="text-xs font-semibold text-slate-900 dark:text-white mb-1.5">
                    Required Documents Checklist
                  </h4>
                  <ul className="list-disc pl-5 space-y-1 text-xs text-slate-600 dark:text-slate-300">
                    {analysis.requiredDocuments.map((d, i) => (
                      <li key={i}>{d}</li>
                    ))}
                  </ul>
                </div>

                <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-3 border-t border-slate-100 dark:border-slate-800">
                  {analysis.disclaimer}
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'colleges' && (
        <div className="space-y-6">
          {!analysis ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center">
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Run the Eligibility Checker first to populate tailored college recommendations.
              </p>
            </div>
          ) : (
            <>
              <div className="grid md:grid-cols-2 gap-6">
                {analysis.recommendedColleges.map((college) => {
                  const selected = compareList.includes(college.institutionName);
                  return (
                    <div
                      key={college.institutionName}
                      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col justify-between"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {college.institutionType} · {college.location}
                            </p>
                            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white mt-0.5">
                              {college.institutionName}
                            </h3>
                          </div>
                          <button
                            type="button"
                            onClick={() => toggleCompare(college.institutionName)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                              selected
                                ? 'bg-blue-600 border-blue-600 text-white'
                                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                            }`}
                          >
                            <Scale className="w-3.5 h-3.5" />
                            {selected ? 'Comparing' : 'Compare'}
                          </button>
                        </div>

                        <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">
                          {college.matchRationale}
                        </p>

                        <div className="mt-4 space-y-2 text-xs">
                          <p>
                            <strong className="text-slate-900 dark:text-white">Courses:</strong>{' '}
                            <span className="text-slate-600 dark:text-slate-300">
                              {college.availableCourses.join(', ')}
                            </span>
                          </p>
                          <p>
                            <strong className="text-slate-900 dark:text-white">Eligibility:</strong>{' '}
                            <span className="text-slate-600 dark:text-slate-300">
                              {college.eligibilityRequirement}
                            </span>
                          </p>
                          <p>
                            <strong className="text-slate-900 dark:text-white">Fee Guidance:</strong>{' '}
                            <span className="text-slate-600 dark:text-slate-300">
                              {college.estimatedFeeGuidance}
                            </span>
                          </p>
                          <p className="text-[11px] text-amber-700 dark:text-amber-400">
                            {college.dataConfidenceNote}
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {comparedColleges.length >= 2 && (
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 overflow-x-auto">
                  <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white mb-4">
                    Side-by-Side College Comparison
                  </h3>
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                        <th className="py-2 pr-4 font-medium">Attribute</th>
                        {comparedColleges.map((c) => (
                          <th key={c.institutionName} className="py-2 px-4 font-semibold text-slate-900 dark:text-white">
                            {c.institutionName}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      <tr>
                        <td className="py-2.5 pr-4 font-medium text-slate-500">Type</td>
                        {comparedColleges.map((c) => (
                          <td key={c.institutionName} className="py-2.5 px-4">{c.institutionType}</td>
                        ))}
                      </tr>
                      <tr>
                        <td className="py-2.5 pr-4 font-medium text-slate-500">Location</td>
                        {comparedColleges.map((c) => (
                          <td key={c.institutionName} className="py-2.5 px-4">{c.location}</td>
                        ))}
                      </tr>
                      <tr>
                        <td className="py-2.5 pr-4 font-medium text-slate-500">Fee Guidance</td>
                        {comparedColleges.map((c) => (
                          <td key={c.institutionName} className="py-2.5 px-4">{c.estimatedFeeGuidance}</td>
                        ))}
                      </tr>
                      <tr>
                        <td className="py-2.5 pr-4 font-medium text-slate-500">Eligibility</td>
                        {comparedColleges.map((c) => (
                          <td key={c.institutionName} className="py-2.5 px-4">{c.eligibilityRequirement}</td>
                        ))}
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {activeTab === 'chat' && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col h-[560px]">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2.5">
            <MessageCircle className="w-5 h-5 text-blue-600" />
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Conversational Admission Advisor
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Ask about documents, scholarships, entrance exams, and course trade-offs
              </p>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-6 space-y-4">
            {chatHistory.map((msg, i) => (
              <div
                key={i}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-2xl rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                    msg.role === 'user'
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100'
                  }`}
                >
                  {msg.text}
                </div>
              </div>
            ))}
            {chatLoading && (
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Drafting admission guidance...
              </div>
            )}
          </div>

          <form
            onSubmit={handleSendChat}
            className="p-4 border-t border-slate-200 dark:border-slate-800 flex items-center gap-3"
          >
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Ask about scholarships, entrance exams, required certificates..."
              className="flex-1 px-4 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <button
              type="submit"
              disabled={chatLoading || !chatInput.trim()}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold disabled:opacity-60"
            >
              <Send className="w-4 h-4" />
              Send
            </button>
          </form>
        </div>
      )}
    </AppShell>
  );
}
