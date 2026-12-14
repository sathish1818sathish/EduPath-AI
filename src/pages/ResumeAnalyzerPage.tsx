import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileText,
  Info,
  Upload,
} from 'lucide-react';
import { addDoc, collection, getDocs, limit, orderBy, query, serverTimestamp, where } from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { db, handleFirestoreError, OperationType, storage } from '../lib/firebase';
import { apiFetch } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { AppShell } from '../components/AppShell';
import { downloadResumeAnalysisPdf } from '../lib/pdfReport';
import type { ResumeAnalysisRecord } from '../types/edupath';

interface ResumeApiResult {
  overallScore: number;
  technicalSkillScore: number;
  educationScore: number;
  projectExperienceScore: number;
  atsAssessment: string;
  qualificationsSummary: string;
  technicalSkills: string[];
  softSkills: string[];
  certifications: string[];
  projectsAndInternships: string[];
  missingSkills: string[];
  suggestions: string[];
  recommendedJobRoles: string[];
  improvedSummary: string;
  keywords: string[];
}

export function ResumeAnalyzerPage() {
  const { userProfile, authReady } = useAuth();
  const { toast } = useToast();

  const [fileName, setFileName] = useState('Resume.pdf');
  const [storageUrl, setStorageUrl] = useState('');
  const [resumeText, setResumeText] = useState('');
  const [targetRole, setTargetRole] = useState('Software Developer / AI Engineer');
  const [extracting, setExtracting] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [currentReport, setCurrentReport] = useState<ResumeAnalysisRecord | null>(null);
  const [history, setHistory] = useState<ResumeAnalysisRecord[]>([]);
  const [error, setError] = useState('');

  const loadHistory = async (uid: string) => {
    try {
      const snap = await getDocs(
        query(
          collection(db, 'resume_analyses'),
          where('uid', '==', uid),
          orderBy('createdAt', 'desc'),
          limit(10)
        )
      );
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<ResumeAnalysisRecord, 'id'>),
      }));
      setHistory(list);
      if (list.length > 0 && !currentReport) {
        setCurrentReport(list[0]);
      }
    } catch {
      // Fallback without orderBy if composite index isn't built yet
      try {
        const snap = await getDocs(
          query(collection(db, 'resume_analyses'), where('uid', '==', uid), limit(10))
        );
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ResumeAnalysisRecord, 'id'>),
        }));
        setHistory(list);
        if (list.length > 0 && !currentReport) {
          setCurrentReport(list[0]);
        }
      } catch {
        setHistory([]);
      }
    }
  };

  useEffect(() => {
    if (!authReady || !userProfile?.uid) return;
    void loadHistory(userProfile.uid);
  }, [authReady, userProfile?.uid]);

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setFileName(file.name);

    if (file.type === 'text/plain' || file.name.endsWith('.txt')) {
      const txt = await file.text();
      setResumeText(txt);
      toast({ title: 'Text resume loaded', type: 'info' });
      return;
    }

    setExtracting(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await apiFetch<{ fileName: string; extractedText: string }>(
        '/api/ai/resume/extract-pdf',
        { method: 'POST', body: formData, isFormData: true }
      );
      setResumeText(res.extractedText);
      toast({ title: 'PDF text extracted', description: `${res.fileName} ready for analysis.`, type: 'success' });

      // Best-effort Firebase Storage upload
      if (userProfile?.uid) {
        try {
          const storageRef = ref(storage, `resumes/${userProfile.uid}/${Date.now()}_${file.name}`);
          await uploadBytes(storageRef, file);
          const url = await getDownloadURL(storageRef);
          setStorageUrl(url);
        } catch {
          // Storage rules may restrict direct client upload; proceed cleanly with extracted text
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'PDF extraction failed.';
      setError(msg);
      toast({ title: 'PDF error', description: msg, type: 'error' });
    } finally {
      setExtracting(false);
    }
  };

  const handleAnalyze = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (resumeText.trim().length < 40) {
      setError('Please upload a PDF resume or paste at least 40 characters of resume text.');
      return;
    }
    setAnalyzing(true);
    try {
      const res = await apiFetch<ResumeApiResult>('/api/ai/resume/analyze', {
        body: { resumeText, targetRole },
      });

      const recordPayload = {
        uid: userProfile?.uid || 'anon',
        fileName: fileName || 'Resume.pdf',
        storageUrl,
        overallScore: res.overallScore,
        technicalSkillScore: res.technicalSkillScore,
        educationScore: res.educationScore,
        projectExperienceScore: res.projectExperienceScore,
        atsAssessment: res.atsAssessment,
        technicalSkills: res.technicalSkills,
        softSkills: res.softSkills,
        missingSkills: res.missingSkills,
        suggestions: res.suggestions,
        recommendedJobRoles: res.recommendedJobRoles,
        improvedSummary: res.improvedSummary,
        keywords: res.keywords,
        isDemo: false,
      };

      let savedId = `local_${Date.now()}`;
      if (userProfile?.uid) {
        try {
          const docRef = await addDoc(collection(db, 'resume_analyses'), {
            ...recordPayload,
            createdAt: serverTimestamp(),
          });
          savedId = docRef.id;
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, 'resume_analyses');
        }
      }

      const fullRecord: ResumeAnalysisRecord = { id: savedId, ...recordPayload };
      setCurrentReport(fullRecord);
      setHistory((prev) => [fullRecord, ...prev]);
      toast({ title: 'Resume scored', description: `Overall score: ${res.overallScore}/100`, type: 'success' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Resume analysis failed.';
      setError(msg);
      toast({ title: 'Analysis failed', description: msg, type: 'error' });
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <AppShell
      title="AI Resume Analyzer"
      subtitle="Upload a PDF resume for text extraction, skill scoring, keyword guidance, and PDF report export"
    >
      <div className="mb-6 rounded-2xl border border-blue-200 dark:border-blue-900/50 bg-blue-50/70 dark:bg-blue-950/30 p-4 flex items-start gap-3">
        <Info className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
        <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
          <strong>Scoring Transparency:</strong> Resume scores and ATS readiness assessments evaluate formatting, clarity, and general keyword coverage. They do not represent a proprietary score from any specific employer&apos;s Applicant Tracking System.
        </p>
      </div>

      {error && (
        <div className="mb-6 rounded-xl border border-rose-200 bg-rose-50 dark:bg-rose-950/30 p-4 flex items-start gap-2.5 text-sm text-rose-700 dark:text-rose-300">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-6">
        {/* Upload & Input Form */}
        <div className="lg:col-span-5 space-y-6">
          <form
            onSubmit={handleAnalyze}
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
          >
            <h2 className="font-display text-base font-semibold">Upload PDF or Paste Resume</h2>

            <label className="block cursor-pointer rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-700 hover:border-blue-500 p-6 text-center transition-colors">
              <Upload className="w-7 h-7 text-blue-600 mx-auto mb-2" />
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                {extracting ? 'Extracting PDF text...' : 'Click to upload PDF resume'}
              </p>
              <p className="text-xs text-slate-500 mt-1">PDF up to 5 MB · Automatic text extraction</p>
              <input
                type="file"
                accept=".pdf,.txt,application/pdf"
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>

            <div>
              <label className="block text-xs font-medium mb-1">Target Role (Optional)</label>
              <input
                type="text"
                value={targetRole}
                onChange={(e) => setTargetRole(e.target.value)}
                placeholder="e.g. Data Scientist, Full-Stack Developer"
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">
                Extracted / Pasted Resume Text
              </label>
              <textarea
                rows={9}
                value={resumeText}
                onChange={(e) => setResumeText(e.target.value)}
                placeholder="Upload a PDF above or paste your resume content here..."
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono leading-relaxed"
              />
            </div>

            <button
              type="submit"
              disabled={analyzing || extracting}
              className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold disabled:opacity-60"
            >
              {analyzing ? 'Analyzing Resume with AI...' : 'Analyze Resume'}
            </button>
          </form>

          {history.length > 0 && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <h3 className="font-display text-sm font-semibold mb-3">Saved Analysis History</h3>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {history.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setCurrentReport(item)}
                    className={`w-full py-2.5 text-left flex items-center justify-between text-xs hover:text-blue-600 ${
                      currentReport?.id === item.id ? 'font-semibold text-blue-600' : ''
                    }`}
                  >
                    <span className="truncate pr-3">
                      {item.fileName} {item.isDemo && '· Demo'}
                    </span>
                    <span className="font-mono tabular-nums shrink-0">{item.overallScore}/100</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Analysis Dashboard */}
        <div className="lg:col-span-7">
          {!currentReport ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-12 text-center">
              <FileText className="w-10 h-10 text-slate-300 dark:text-slate-700 mx-auto mb-3" />
              <h3 className="font-display text-base font-semibold">No resume analysis selected</h3>
              <p className="text-sm text-slate-500 mt-1">
                Upload a PDF or paste your resume text to see section scores, missing skills, and an improved summary.
              </p>
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <p className="text-xs text-slate-500">
                    {currentReport.fileName} {currentReport.isDemo && '· Sample Demo Report'}
                  </p>
                  <div className="flex items-baseline gap-2 mt-1">
                    <span className="font-mono text-4xl font-bold text-blue-600 tabular-nums">
                      {currentReport.overallScore}
                    </span>
                    <span className="text-sm text-slate-500">/ 100 Overall Score</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => downloadResumeAnalysisPdf(currentReport)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  <Download className="w-4 h-4" />
                  Download Report (PDF)
                </button>
              </div>

              {/* Subscores */}
              <div className="grid sm:grid-cols-3 gap-4">
                {[
                  { label: 'Technical Skills', val: currentReport.technicalSkillScore },
                  { label: 'Education', val: currentReport.educationScore },
                  { label: 'Projects & Experience', val: currentReport.projectExperienceScore },
                ].map((sub) => (
                  <div key={sub.label} className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800">
                    <div className="flex justify-between text-xs mb-2">
                      <span className="text-slate-600 dark:text-slate-400">{sub.label}</span>
                      <span className="font-mono font-semibold tabular-nums">{sub.val}/100</span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-blue-600 rounded-full"
                        style={{ width: `${Math.min(100, Math.max(0, sub.val))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div>
                <h3 className="font-display text-sm font-semibold mb-1.5">General ATS Compatibility Assessment</h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {currentReport.atsAssessment}
                </p>
              </div>

              <div className="grid sm:grid-cols-2 gap-5 text-xs">
                <div>
                  <h4 className="font-semibold text-slate-900 dark:text-white mb-1.5">Detected Technical Skills</h4>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    {currentReport.technicalSkills.join(' · ') || 'None detected'}
                  </p>
                </div>
                <div>
                  <h4 className="font-semibold text-slate-900 dark:text-white mb-1.5">Soft Skills</h4>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    {currentReport.softSkills.join(' · ') || 'None detected'}
                  </p>
                </div>
                <div>
                  <h4 className="font-semibold text-amber-700 dark:text-amber-400 mb-1.5">Missing / Target Skills</h4>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    {currentReport.missingSkills.join(' · ') || 'None flagged'}
                  </p>
                </div>
                <div>
                  <h4 className="font-semibold text-indigo-700 dark:text-indigo-400 mb-1.5">Recommended Job Roles</h4>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    {currentReport.recommendedJobRoles.join(' · ')}
                  </p>
                </div>
              </div>

              <div>
                <h4 className="text-xs font-semibold text-slate-900 dark:text-white mb-1.5">
                  Suggested Improved Professional Summary
                </h4>
                <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800">
                  {currentReport.improvedSummary}
                </p>
              </div>

              <div>
                <h4 className="text-xs font-semibold text-slate-900 dark:text-white mb-1.5">
                  Suggested Resume Keywords
                </h4>
                <p className="text-xs font-mono text-slate-600 dark:text-slate-300">
                  {currentReport.keywords.join(' · ')}
                </p>
              </div>

              <div>
                <h4 className="text-xs font-semibold text-slate-900 dark:text-white mb-2">
                  Actionable Improvement Suggestions
                </h4>
                <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                  {currentReport.suggestions.map((s, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                      <span>{s}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
