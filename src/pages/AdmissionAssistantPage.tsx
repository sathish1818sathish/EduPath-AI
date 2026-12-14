import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Award,
  Bookmark,
  BookmarkCheck,
  BookOpen,
  Building2,
  CheckCircle2,
  ClipboardList,
  Clock,
  History,
  Info,
  Loader2,
  MapPin,
  MessageCircle,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Scale,
  Search,
  Send,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import {
  addDoc,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { ApiError, apiFetch } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { AppShell } from '../components/AppShell';
import type { AdmissionAnalysis, AdmissionProfileRecord } from '../types/edupath';
import {
  BUDGET_RANGE_OPTIONS,
  COURSE_OPTIONS,
  INITIAL_ADMISSION_PROFILE,
  POPULAR_LOCATIONS,
  QUALIFICATION_OPTIONS,
  buildAdmissionProfileFingerprint,
  combinePreferredLocations,
  computeDeterministicEligibilitySnapshot,
  parseLocationsFromString,
  validateAdmissionForm,
  type AdmissionFieldErrors,
  type AdmissionFormState,
  type CollegePreferenceValue,
  type DeterministicEligibilitySnapshot,
} from '../../shared/admissionValidation';

interface ChatMessage {
  role: 'user' | 'model';
  text: string;
}

type ProcessingStage =
  | 'idle'
  | 'validating'
  | 'checking_requirements'
  | 'ai_analyzing'
  | 'preparing_report';

function getTimestampMillis(ts: unknown): number {
  if (!ts) return 0;
  if (
    typeof ts === 'object' &&
    ts !== null &&
    'toMillis' in ts &&
    typeof (ts as { toMillis: () => number }).toMillis === 'function'
  ) {
    return (ts as { toMillis: () => number }).toMillis();
  }
  return 0;
}

function mapRecordToFormState(record: AdmissionProfileRecord): {
  form: AdmissionFormState;
  customQual: boolean;
  customCourse: boolean;
} {
  const qual = record.qualification || '';
  const course = record.preferredCourse || '';
  const isKnownQual = QUALIFICATION_OPTIONS.some((opt) => opt !== 'Other' && opt === qual);
  const isKnownCourse = COURSE_OPTIONS.some((opt) => opt !== 'Other' && opt === course);
  const locs = parseLocationsFromString(record.preferredLocation || '');

  return {
    form: {
      studentName: record.name || '',
      age: typeof record.age === 'number' && Number.isFinite(record.age) ? String(record.age) : '',
      educationalQualification: qual,
      percentageOrCGPA: record.percentageOrCgpa || '',
      previousAcademicMarks: record.previousMarks || '',
      preferredCourse: course,
      preferredLocation: '',
      preferredLocations: locs,
      budgetRange: record.budget || '',
      collegePreference: record.collegePreference || '',
      entranceExaminationDetails: record.entranceExamDetails || '',
    },
    customQual: Boolean(qual) && !isKnownQual,
    customCourse: Boolean(course) && !isKnownCourse,
  };
}

export function AdmissionAssistantPage() {
  const { userProfile, authReady } = useAuth();
  const { toast, confirm } = useToast();

  const [activeTab, setActiveTab] = useState<'form' | 'courses' | 'colleges' | 'chat'>('form');
  const [form, setForm] = useState<AdmissionFormState>(INITIAL_ADMISSION_PROFILE);
  const [useCustomQualification, setUseCustomQualification] = useState(false);
  const [useCustomCourse, setUseCustomCourse] = useState(false);
  const [customLocationInput, setCustomLocationInput] = useState('');

  const [fieldErrors, setFieldErrors] = useState<AdmissionFieldErrors>({});
  const [apiError, setApiError] = useState('');
  const [retryableError, setRetryableError] = useState(false);

  const [processingStage, setProcessingStage] = useState<ProcessingStage>('idle');
  const [slowWaitNotice, setSlowWaitNotice] = useState(false);
  const [deterministicPreview, setDeterministicPreview] =
    useState<DeterministicEligibilitySnapshot | null>(null);

  const [analysis, setAnalysis] = useState<AdmissionAnalysis | null>(null);
  const [lastAnalyzedFingerprint, setLastAnalyzedFingerprint] = useState<string | null>(null);

  const [savedQueries, setSavedQueries] = useState<AdmissionProfileRecord[]>([]);
  const [loadingSaved, setLoadingSaved] = useState(false);
  const [savingProfileOnly, setSavingProfileOnly] = useState(false);
  const [activeProfileId, setActiveProfileId] = useState<string | null>(null);
  const [savedColleges, setSavedColleges] = useState<string[]>([]);
  const [savedCourses, setSavedCourses] = useState<string[]>([]);

  // Search & filter states
  const [courseSearch, setCourseSearch] = useState('');
  const [courseLevelFilter, setCourseLevelFilter] = useState('all');
  const [collegeSearch, setCollegeSearch] = useState('');
  const [collegeTypeFilter, setCollegeTypeFilter] = useState('all');
  const [savedOnlyColleges, setSavedOnlyColleges] = useState(false);
  const [compareList, setCompareList] = useState<string[]>([]);

  // Chatbot state
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([
    {
      role: 'model',
      text: 'Hello! I am your EduPath AI Admission Assistant. Ask me about eligibility requirements, entrance exam pathways, required documents, scholarship options, or how to compare degree programs. Note: I provide general guidance and will remind you to verify official deadlines and fees on each university portal.',
    },
  ]);
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);

  // Refs for double-submit protection, cancellation, and mount safety
  const analyzeInFlightRef = useRef(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const isMountedRef = useRef(true);

  const analyzing = processingStage !== 'idle';

  const currentFingerprint = useMemo(() => {
    const parsedAge = form.age.trim() ? Number(form.age.trim()) : undefined;
    const validAge =
      typeof parsedAge === 'number' && Number.isInteger(parsedAge) && parsedAge >= 14 && parsedAge <= 100
        ? parsedAge
        : undefined;
    const combinedLocation = combinePreferredLocations(
      form.preferredLocations,
      customLocationInput
    );
    return buildAdmissionProfileFingerprint({
      age: validAge,
      qualification: form.educationalQualification,
      previousMarks: form.previousAcademicMarks,
      percentageOrCgpa: form.percentageOrCGPA,
      preferredCourse: form.preferredCourse,
      preferredLocation: combinedLocation,
      budget: form.budgetRange,
      collegePreference: form.collegePreference,
      entranceExamDetails: form.entranceExaminationDetails,
    });
  }, [form, customLocationInput]);

  const isProfileDirty = Boolean(
    analysis && lastAnalyzedFingerprint && currentFingerprint !== lastAnalyzedFingerprint
  );

  const resetFormToEmpty = useCallback((clearActiveRecord = true) => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    analyzeInFlightRef.current = false;
    setForm(INITIAL_ADMISSION_PROFILE);
    setUseCustomQualification(false);
    setUseCustomCourse(false);
    setCustomLocationInput('');
    setFieldErrors({});
    setApiError('');
    setRetryableError(false);
    setProcessingStage('idle');
    setSlowWaitNotice(false);
    setDeterministicPreview(null);
    if (clearActiveRecord) {
      setActiveProfileId(null);
      setAnalysis(null);
      setLastAnalyzedFingerprint(null);
      setSavedColleges([]);
      setSavedCourses([]);
      setCompareList([]);
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, []);

  // Show helpful slow-wait feedback only if AI call genuinely runs > 5 seconds
  useEffect(() => {
    if (processingStage !== 'ai_analyzing') {
      setSlowWaitNotice(false);
      return;
    }
    const timer = setTimeout(() => {
      if (isMountedRef.current) {
        setSlowWaitNotice(true);
      }
    }, 5000);
    return () => clearTimeout(timer);
  }, [processingStage]);

  const loadUserSavedProfiles = useCallback(async (uid: string) => {
    setLoadingSaved(true);
    try {
      const snap = await getDocs(
        query(collection(db, 'admission_profiles'), where('uid', '==', uid), limit(20))
      );
      if (!isMountedRef.current) return;

      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<AdmissionProfileRecord, 'id'>) }))
        // Ensure strict isolation: only records belonging to this uid
        .filter((rec) => rec.uid === uid)
        .sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt));

      setSavedQueries(list);

      if (list.length > 0) {
        const latest = list[0];
        const mapped = mapRecordToFormState(latest);
        setActiveProfileId(latest.id);
        setForm(mapped.form);
        setUseCustomQualification(mapped.customQual);
        setUseCustomCourse(mapped.customCourse);
        setCustomLocationInput('');
        setAnalysis(latest.analysis || null);
        setLastAnalyzedFingerprint(
          latest.analysis
            ? buildAdmissionProfileFingerprint({
                age: latest.age,
                qualification: latest.qualification || '',
                previousMarks: latest.previousMarks || '',
                percentageOrCgpa: latest.percentageOrCgpa || '',
                preferredCourse: latest.preferredCourse || '',
                preferredLocation: latest.preferredLocation || '',
                budget: latest.budget || '',
                collegePreference: latest.collegePreference || '',
                entranceExamDetails: latest.entranceExamDetails || '',
              })
            : null
        );
        setSavedColleges(latest.savedColleges || []);
        setSavedCourses(latest.savedCourses || []);
      } else {
        // First-time student: completely empty form
        resetFormToEmpty(true);
      }
    } catch {
      if (!isMountedRef.current) return;
      setSavedQueries([]);
      resetFormToEmpty(true);
    } finally {
      if (isMountedRef.current) {
        setLoadingSaved(false);
      }
    }
  }, [resetFormToEmpty]);

  // Reset & reload strictly per signed-in uid (never mix users or leak previous user state)
  useEffect(() => {
    if (!authReady) return;
    resetFormToEmpty(true);
    setSavedQueries([]);
    if (userProfile?.uid) {
      void loadUserSavedProfiles(userProfile.uid);
    }
  }, [authReady, userProfile?.uid, loadUserSavedProfiles, resetFormToEmpty]);

  const updateField = <K extends keyof AdmissionFormState>(key: K, value: AdmissionFormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setFieldErrors((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key as keyof AdmissionFieldErrors];
      return next;
    });
    if (apiError) {
      setApiError('');
      setRetryableError(false);
    }
  };

  const toggleLocationChip = (loc: string) => {
    setForm((prev) => {
      const exists = prev.preferredLocations.some((l) => l.toLowerCase() === loc.toLowerCase());
      const next = exists
        ? prev.preferredLocations.filter((l) => l.toLowerCase() !== loc.toLowerCase())
        : [...prev.preferredLocations, loc];
      return { ...prev, preferredLocations: next };
    });
  };

  const addCustomLocation = () => {
    const clean = customLocationInput.trim();
    if (!clean) return;
    setForm((prev) => {
      if (prev.preferredLocations.some((l) => l.toLowerCase() === clean.toLowerCase())) {
        return prev;
      }
      return { ...prev, preferredLocations: [...prev.preferredLocations, clean] };
    });
    setCustomLocationInput('');
  };

  const handleLoadQuery = (record: AdmissionProfileRecord) => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    const mapped = mapRecordToFormState(record);
    setActiveProfileId(record.id);
    setForm(mapped.form);
    setUseCustomQualification(mapped.customQual);
    setUseCustomCourse(mapped.customCourse);
    setCustomLocationInput('');
    setFieldErrors({});
    setApiError('');
    setRetryableError(false);
    setDeterministicPreview(null);
    setAnalysis(record.analysis || null);
    setLastAnalyzedFingerprint(
      record.analysis
        ? buildAdmissionProfileFingerprint({
            age: record.age,
            qualification: record.qualification || '',
            previousMarks: record.previousMarks || '',
            percentageOrCgpa: record.percentageOrCgpa || '',
            preferredCourse: record.preferredCourse || '',
            preferredLocation: record.preferredLocation || '',
            budget: record.budget || '',
            collegePreference: record.collegePreference || '',
            entranceExamDetails: record.entranceExamDetails || '',
          })
        : null
    );
    setSavedColleges(record.savedColleges || []);
    setSavedCourses(record.savedCourses || []);
    setCompareList([]);
    toast({
      title: 'Loaded saved profile',
      description: record.preferredCourse || 'Admission profile loaded',
      type: 'info',
    });
  };

  const handleDeleteQuery = async (record: AdmissionProfileRecord) => {
    const ok = await confirm({
      title: 'Delete admission query?',
      message: `Remove "${record.preferredCourse}" (${record.qualification}) from your saved admission history?`,
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!ok) return;
    try {
      await deleteDoc(doc(db, 'admission_profiles', record.id));
      const remaining = savedQueries.filter((q) => q.id !== record.id);
      setSavedQueries(remaining);
      if (activeProfileId === record.id) {
        if (remaining.length > 0) {
          handleLoadQuery(remaining[0]);
        } else {
          resetFormToEmpty(true);
        }
      }
      toast({ title: 'Admission query deleted', type: 'info' });
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `admission_profiles/${record.id}`);
    }
  };

  const persistProfileRecord = async (params: {
    parsedAge: number | undefined;
    combinedLocation: string;
    resultAnalysis?: AdmissionAnalysis | null;
    updateExisting: boolean;
  }): Promise<string | null> => {
    if (!userProfile?.uid) return null;
    const cleanName = form.studentName.trim().slice(0, 120);
    const cleanQual = form.educationalQualification.trim().slice(0, 150);
    const cleanMarks = form.previousAcademicMarks.trim().slice(0, 200);
    const cleanScore = form.percentageOrCGPA.trim().slice(0, 32);
    const cleanCourse = form.preferredCourse.trim().slice(0, 150);
    const cleanLoc = params.combinedLocation.slice(0, 150);
    const cleanBudget = form.budgetRange.trim().slice(0, 100);
    const cleanExam = form.entranceExaminationDetails.trim().slice(0, 400);

    try {
      if (params.updateExisting && activeProfileId) {
        const updatePayload: Record<string, unknown> = {
          name: cleanName,
          age: params.parsedAge !== undefined ? params.parsedAge : deleteField(),
          qualification: cleanQual,
          previousMarks: cleanMarks,
          percentageOrCgpa: cleanScore,
          preferredCourse: cleanCourse,
          preferredLocation: cleanLoc,
          budget: cleanBudget,
          collegePreference: form.collegePreference ? form.collegePreference : deleteField(),
          entranceExamDetails: cleanExam,
          updatedAt: serverTimestamp(),
        };
        if (params.resultAnalysis) {
          updatePayload.analysis = params.resultAnalysis;
        }
        await updateDoc(doc(db, 'admission_profiles', activeProfileId), updatePayload);

        setSavedQueries((prev) =>
          prev.map((q) =>
            q.id === activeProfileId
              ? {
                  ...q,
                  name: cleanName,
                  age: params.parsedAge,
                  qualification: cleanQual,
                  previousMarks: cleanMarks,
                  percentageOrCgpa: cleanScore,
                  preferredCourse: cleanCourse,
                  preferredLocation: cleanLoc,
                  budget: cleanBudget,
                  collegePreference: form.collegePreference || undefined,
                  entranceExamDetails: cleanExam,
                  ...(params.resultAnalysis ? { analysis: params.resultAnalysis } : {}),
                }
              : q
          )
        );
        return activeProfileId;
      }

      const createPayload: Record<string, unknown> = {
        uid: userProfile.uid,
        name: cleanName,
        ...(params.parsedAge !== undefined ? { age: params.parsedAge } : {}),
        qualification: cleanQual,
        ...(cleanMarks ? { previousMarks: cleanMarks } : {}),
        ...(cleanScore ? { percentageOrCgpa: cleanScore } : {}),
        preferredCourse: cleanCourse,
        ...(cleanLoc ? { preferredLocation: cleanLoc } : {}),
        ...(cleanBudget ? { budget: cleanBudget } : {}),
        ...(form.collegePreference ? { collegePreference: form.collegePreference } : {}),
        ...(cleanExam ? { entranceExamDetails: cleanExam } : {}),
        ...(params.resultAnalysis ? { analysis: params.resultAnalysis } : {}),
        savedColleges: [],
        savedCourses: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      const docRef = await addDoc(collection(db, 'admission_profiles'), createPayload);
      const localRecord: AdmissionProfileRecord = {
        id: docRef.id,
        uid: userProfile.uid,
        name: cleanName,
        age: params.parsedAge,
        qualification: cleanQual,
        previousMarks: cleanMarks,
        percentageOrCgpa: cleanScore,
        preferredCourse: cleanCourse,
        preferredLocation: cleanLoc,
        budget: cleanBudget,
        collegePreference: form.collegePreference || undefined,
        entranceExamDetails: cleanExam,
        analysis: params.resultAnalysis || undefined,
        savedColleges: [],
        savedCourses: [],
      };
      setActiveProfileId(docRef.id);
      setSavedColleges([]);
      setSavedCourses([]);
      setSavedQueries((prev) => [localRecord, ...prev]);
      return docRef.id;
    } catch (err) {
      handleFirestoreError(
        err,
        params.updateExisting && activeProfileId ? OperationType.UPDATE : OperationType.CREATE,
        params.updateExisting && activeProfileId
          ? `admission_profiles/${activeProfileId}`
          : 'admission_profiles'
      );
      return null;
    }
  };

  const handleSaveProfileOnly = async () => {
    if (!userProfile?.uid || savingProfileOnly || analyzing) return;
    const validation = validateAdmissionForm(form);
    if (!validation.isValid) {
      setFieldErrors(validation.errors);
      setApiError('Please resolve the highlighted profile fields before saving.');
      return;
    }
    setSavingProfileOnly(true);
    try {
      await persistProfileRecord({
        parsedAge: validation.parsedAge,
        combinedLocation: validation.combinedLocation,
        updateExisting: Boolean(activeProfileId),
      });
      toast({
        title: activeProfileId ? 'Profile updated' : 'Profile saved',
        description: 'Your admission details are saved under your account.',
        type: 'success',
      });
    } finally {
      if (isMountedRef.current) {
        setSavingProfileOnly(false);
      }
    }
  };

  const executeAnalyze = async (options?: { forceRefresh?: boolean }) => {
    if (analyzeInFlightRef.current || analyzing) return;

    setApiError('');
    setRetryableError(false);

    // STEP 1 & 2: Validate student form
    setProcessingStage('validating');
    const formWithPendingLoc = customLocationInput.trim()
      ? {
          ...form,
          preferredLocations: form.preferredLocations.some(
            (l) => l.toLowerCase() === customLocationInput.trim().toLowerCase()
          )
            ? form.preferredLocations
            : [...form.preferredLocations, customLocationInput.trim()],
        }
      : form;
    if (customLocationInput.trim()) {
      setForm(formWithPendingLoc);
      setCustomLocationInput('');
    }

    const validation = validateAdmissionForm(formWithPendingLoc);
    if (!validation.isValid) {
      setFieldErrors(validation.errors);
      setProcessingStage('idle');
      setApiError('Please correct the highlighted fields before running admission analysis.');
      return;
    }
    setFieldErrors({});

    // Check if an identical profile was already analyzed (reuse without duplicate AI call)
    const targetFingerprint = buildAdmissionProfileFingerprint({
      age: validation.parsedAge,
      qualification: formWithPendingLoc.educationalQualification,
      previousMarks: formWithPendingLoc.previousAcademicMarks,
      percentageOrCgpa: formWithPendingLoc.percentageOrCGPA,
      preferredCourse: formWithPendingLoc.preferredCourse,
      preferredLocation: validation.combinedLocation,
      budget: formWithPendingLoc.budgetRange,
      collegePreference: formWithPendingLoc.collegePreference,
      entranceExamDetails: formWithPendingLoc.entranceExaminationDetails,
    });

    if (!options?.forceRefresh) {
      if (analysis && lastAnalyzedFingerprint === targetFingerprint) {
        setProcessingStage('idle');
        toast({
          title: 'Using up-to-date recommendations',
          description: 'Profile has not changed since the last analysis.',
          type: 'info',
        });
        return;
      }

      const matchingSaved = savedQueries.find(
        (rec) =>
          rec.analysis &&
          buildAdmissionProfileFingerprint({
            age: rec.age,
            qualification: rec.qualification || '',
            previousMarks: rec.previousMarks || '',
            percentageOrCgpa: rec.percentageOrCgpa || '',
            preferredCourse: rec.preferredCourse || '',
            preferredLocation: rec.preferredLocation || '',
            budget: rec.budget || '',
            collegePreference: rec.collegePreference || '',
            entranceExamDetails: rec.entranceExamDetails || '',
          }) === targetFingerprint
      );
      if (matchingSaved?.analysis) {
        setActiveProfileId(matchingSaved.id);
        setAnalysis(matchingSaved.analysis);
        setLastAnalyzedFingerprint(targetFingerprint);
        setSavedColleges(matchingSaved.savedColleges || []);
        setSavedCourses(matchingSaved.savedCourses || []);
        setProcessingStage('idle');
        toast({
          title: 'Loaded matching saved analysis',
          description: 'Reused your previously saved analysis for this exact profile.',
          type: 'info',
        });
        return;
      }
    }

    // STEP 3 & 4: Deterministic eligibility check (progressive display!)
    setProcessingStage('checking_requirements');
    const detSnapshot = computeDeterministicEligibilitySnapshot({
      age: validation.parsedAge,
      qualification: formWithPendingLoc.educationalQualification,
      previousMarks: formWithPendingLoc.previousAcademicMarks,
      percentageOrCgpa: formWithPendingLoc.percentageOrCGPA,
      preferredCourse: formWithPendingLoc.preferredCourse,
      preferredLocation: validation.combinedLocation,
      budget: formWithPendingLoc.budgetRange,
      collegePreference: formWithPendingLoc.collegePreference,
      entranceExamDetails: formWithPendingLoc.entranceExaminationDetails,
    });
    setDeterministicPreview(detSnapshot);

    // Cancel any previous outdated request & lock in-flight submissions
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;
    analyzeInFlightRef.current = true;

    try {
      // STEP 5: Single optimized structured Gemini request (send only relevant profile data)
      setProcessingStage('ai_analyzing');
      const result = await apiFetch<AdmissionAnalysis>('/api/ai/admission/analyze', {
        signal: controller.signal,
        timeoutMs: 60000,
        body: {
          ...(validation.parsedAge !== undefined ? { age: validation.parsedAge } : {}),
          qualification: formWithPendingLoc.educationalQualification.trim(),
          previousMarks: formWithPendingLoc.previousAcademicMarks.trim(),
          percentageOrCgpa: validation.parsedScore.normalizedLabel || formWithPendingLoc.percentageOrCGPA.trim(),
          preferredCourse: formWithPendingLoc.preferredCourse.trim(),
          preferredLocation: validation.combinedLocation,
          budget: formWithPendingLoc.budgetRange.trim(),
          collegePreference: formWithPendingLoc.collegePreference,
          entranceExamDetails: formWithPendingLoc.entranceExaminationDetails.trim(),
          bypassCache: Boolean(options?.forceRefresh),
        },
      });

      if (!isMountedRef.current || controller.signal.aborted) return;

      // STEP 6 & 7: Display results immediately without blocking on Firestore save
      setProcessingStage('preparing_report');
      setAnalysis(result);
      setLastAnalyzedFingerprint(targetFingerprint);
      setCompareList([]);

      // STEP 8: Save completed analysis to Firebase (updating local history state directly)
      if (userProfile?.uid) {
        void persistProfileRecord({
          parsedAge: validation.parsedAge,
          combinedLocation: validation.combinedLocation,
          resultAnalysis: result,
          updateExisting: false,
        });
      }

      toast({
        title: result.cached ? 'Analysis loaded from cache' : 'Admission report ready',
        description: result.analysisTimeMs
          ? `Completed in ${(result.analysisTimeMs / 1000).toFixed(1)}s.`
          : 'Courses, colleges, scholarships, and checklist are ready.',
        type: 'success',
      });
    } catch (err) {
      if (!isMountedRef.current) return;
      if (err instanceof ApiError && err.code === 'CANCELLED') {
        return;
      }
      const msg =
        err instanceof Error
          ? err.message
          : 'Unable to run admission analysis right now. Please try again.';
      const canRetry = err instanceof ApiError ? err.retryable || err.status >= 500 || err.status === 429 : true;
      setApiError(msg);
      setRetryableError(canRetry);
      toast({ title: 'Analysis paused', description: msg, type: 'error' });
    } finally {
      analyzeInFlightRef.current = false;
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      if (isMountedRef.current) {
        setProcessingStage('idle');
      }
    }
  };

  const handleAnalyzeSubmit = (e: FormEvent) => {
    e.preventDefault();
    void executeAnalyze();
  };

  const toggleSaveCollege = async (institutionName: string) => {
    const next = savedColleges.includes(institutionName)
      ? savedColleges.filter((c) => c !== institutionName)
      : [...savedColleges, institutionName].slice(0, 20);
    setSavedColleges(next);

    if (activeProfileId && userProfile?.uid) {
      try {
        await updateDoc(doc(db, 'admission_profiles', activeProfileId), {
          savedColleges: next,
          updatedAt: serverTimestamp(),
        });
        setSavedQueries((prev) =>
          prev.map((q) => (q.id === activeProfileId ? { ...q, savedColleges: next } : q))
        );
        toast({
          title: savedColleges.includes(institutionName) ? 'College removed from saved' : 'College saved',
          description: institutionName,
          type: 'info',
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `admission_profiles/${activeProfileId}`);
      }
    }
  };

  const toggleSaveCourse = async (courseName: string) => {
    const next = savedCourses.includes(courseName)
      ? savedCourses.filter((c) => c !== courseName)
      : [...savedCourses, courseName].slice(0, 20);
    setSavedCourses(next);

    if (activeProfileId && userProfile?.uid) {
      try {
        await updateDoc(doc(db, 'admission_profiles', activeProfileId), {
          savedCourses: next,
          updatedAt: serverTimestamp(),
        });
        setSavedQueries((prev) =>
          prev.map((q) => (q.id === activeProfileId ? { ...q, savedCourses: next } : q))
        );
        toast({
          title: savedCourses.includes(courseName) ? 'Course removed from saved' : 'Course saved',
          description: courseName,
          type: 'info',
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `admission_profiles/${activeProfileId}`);
      }
    }
  };

  const toggleCompare = (instName: string) => {
    setCompareList((prev) => {
      if (prev.includes(instName)) return prev.filter((x) => x !== instName);
      if (prev.length >= 3) {
        toast({
          title: 'Compare limit reached',
          description: 'Select up to 3 colleges to compare.',
          type: 'info',
        });
        return prev;
      }
      return [...prev, instName];
    });
  };

  const sendChatMessage = async (textToSend: string) => {
    const trimmed = textToSend.trim();
    if (!trimmed || chatLoading) return;
    const nextHistory: ChatMessage[] = [...chatHistory, { role: 'user', text: trimmed }];
    setChatHistory(nextHistory);
    setChatInput('');
    setChatLoading(true);
    try {
      const combinedLocation = combinePreferredLocations(
        form.preferredLocations,
        customLocationInput
      );
      const res = await apiFetch<{ reply: string }>('/api/ai/admission/chat', {
        body: {
          message: trimmed,
          history: nextHistory,
          studentContext: {
            qualification: form.educationalQualification,
            previousMarks: form.previousAcademicMarks,
            percentageOrCgpa: form.percentageOrCGPA,
            preferredCourse: form.preferredCourse,
            preferredLocation: combinedLocation,
            budget: form.budgetRange,
            collegePreference: form.collegePreference,
            entranceExamDetails: form.entranceExaminationDetails,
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

  const handleSendChat = async (e: FormEvent) => {
    e.preventDefault();
    await sendChatMessage(chatInput);
  };

  const filteredCourses = useMemo(() => {
    const list = analysis?.recommendedCourses || [];
    const q = courseSearch.trim().toLowerCase();
    return list.filter((c) => {
      const matchesQ =
        !q ||
        c.courseName.toLowerCase().includes(q) ||
        c.fitReason.toLowerCase().includes(q) ||
        c.typicalPrerequisites.toLowerCase().includes(q);
      const matchesLevel =
        courseLevelFilter === 'all' ||
        c.degreeLevel.toLowerCase().includes(courseLevelFilter.toLowerCase());
      return matchesQ && matchesLevel;
    });
  }, [analysis?.recommendedCourses, courseSearch, courseLevelFilter]);

  const filteredColleges = useMemo(() => {
    const list = analysis?.recommendedColleges || [];
    const q = collegeSearch.trim().toLowerCase();
    return list.filter((c) => {
      const matchesQ =
        !q ||
        c.institutionName.toLowerCase().includes(q) ||
        c.location.toLowerCase().includes(q) ||
        c.availableCourses.some((course) => course.toLowerCase().includes(q));
      const matchesType =
        collegeTypeFilter === 'all' || c.institutionType === collegeTypeFilter;
      const matchesSaved = !savedOnlyColleges || savedColleges.includes(c.institutionName);
      return matchesQ && matchesType && matchesSaved;
    });
  }, [
    analysis?.recommendedColleges,
    collegeSearch,
    collegeTypeFilter,
    savedOnlyColleges,
    savedColleges,
  ]);

  const comparedColleges =
    analysis?.recommendedColleges.filter((c) => compareList.includes(c.institutionName)) || [];

  const stageSteps: { key: ProcessingStage; label: string }[] = [
    { key: 'validating', label: 'Validating student profile...' },
    { key: 'checking_requirements', label: 'Checking admission requirements...' },
    { key: 'ai_analyzing', label: 'Finding suitable courses & generating college recommendations...' },
    { key: 'preparing_report', label: 'Preparing admission report...' },
  ];
  const currentStageIndex = stageSteps.findIndex((s) => s.key === processingStage);

  const chatContextLabel =
    [form.educationalQualification, form.preferredCourse].filter(Boolean).join(' · ') ||
    'Fill in your admission profile for personalized guidance';

  return (
    <AppShell
      title="AI Admission Assistant"
      subtitle="Personalized eligibility verification, course & college matching, scholarships, checklists, and guidance"
    >
      {/* Integrity Notice */}
      <div className="mb-6 rounded-2xl border border-blue-200 dark:border-blue-900/50 bg-blue-50/70 dark:bg-blue-950/30 p-4 flex items-start gap-3">
        <Info className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
        <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
          <strong>Verified Criteria vs. AI Guidance:</strong> Deterministic checks evaluate your submitted academic credentials first, and EduPath AI generates tailored college, course, and scholarship guidance. Exact cutoffs, seat availability, official fees, and deadlines are never invented—always verify final figures on each institution&apos;s official admissions portal.
        </p>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          {[
            { id: 'form', label: 'Eligibility & Checklist' },
            {
              id: 'courses',
              label: `Courses & Scholarships (${analysis?.recommendedCourses?.length || 0})`,
            },
            { id: 'colleges', label: `Colleges (${analysis?.recommendedColleges?.length || 0})` },
            { id: 'chat', label: 'Admission Chatbot' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id as 'form' | 'courses' | 'colleges' | 'chat')}
              className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                activeTab === t.id
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {(savedCourses.length > 0 || savedColleges.length > 0) && (
          <div className="text-xs text-slate-600 dark:text-slate-300 flex items-center gap-3">
            <span className="inline-flex items-center gap-1 font-medium">
              <BookmarkCheck className="w-4 h-4 text-blue-600" />
              Saved: {savedCourses.length} courses · {savedColleges.length} colleges
            </span>
          </div>
        )}
      </div>

      {apiError && (
        <div className="mb-6 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm text-rose-700 dark:text-rose-300">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            <span>{apiError}</span>
          </div>
          {retryableError && (
            <button
              type="button"
              disabled={analyzing}
              onClick={() => void executeAnalyze({ forceRefresh: true })}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shrink-0 disabled:opacity-60"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Retry Analysis
            </button>
          )}
        </div>
      )}

      {activeTab === 'form' && (
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 space-y-6">
            <form
              noValidate
              onSubmit={handleAnalyzeSubmit}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                    Student Admission Profile
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Fields marked with <span className="text-rose-500 font-semibold">*</span> are required
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => resetFormToEmpty(true)}
                  disabled={analyzing}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Clear Form
                </button>
              </div>

              {loadingSaved && (
                <div className="flex items-center gap-2 text-xs text-slate-500 py-1">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
                  Loading your saved admission profile...
                </div>
              )}

              <div className="grid sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Student Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={form.studentName}
                    onChange={(e) => updateField('studentName', e.target.value)}
                    placeholder="Enter your full name."
                    aria-invalid={Boolean(fieldErrors.studentName)}
                    className={`w-full px-3 py-2 text-sm rounded-xl border bg-white dark:bg-slate-950 ${
                      fieldErrors.studentName
                        ? 'border-rose-400 focus:ring-rose-500'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  />
                  {fieldErrors.studentName && (
                    <p className="mt-1 text-[11px] text-rose-600 dark:text-rose-400">
                      {fieldErrors.studentName}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Age
                  </label>
                  <input
                    type="number"
                    min={14}
                    max={100}
                    step={1}
                    value={form.age}
                    onChange={(e) => updateField('age', e.target.value)}
                    placeholder="Enter your age."
                    aria-invalid={Boolean(fieldErrors.age)}
                    className={`w-full px-3 py-2 text-sm rounded-xl border bg-white dark:bg-slate-950 font-mono ${
                      fieldErrors.age
                        ? 'border-rose-400 focus:ring-rose-500'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  />
                  {fieldErrors.age && (
                    <p className="mt-1 text-[11px] text-rose-600 dark:text-rose-400">
                      {fieldErrors.age}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Educational Qualification <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={
                      useCustomQualification
                        ? 'Other'
                        : QUALIFICATION_OPTIONS.includes(
                              form.educationalQualification as (typeof QUALIFICATION_OPTIONS)[number]
                            )
                          ? form.educationalQualification
                          : ''
                    }
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === 'Other') {
                        setUseCustomQualification(true);
                        updateField('educationalQualification', '');
                      } else {
                        setUseCustomQualification(false);
                        updateField('educationalQualification', val);
                      }
                    }}
                    aria-invalid={Boolean(fieldErrors.educationalQualification)}
                    className={`w-full px-3 py-2 text-sm rounded-xl border bg-white dark:bg-slate-950 ${
                      fieldErrors.educationalQualification
                        ? 'border-rose-400'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <option value="">Select your qualification</option>
                    {QUALIFICATION_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                  {useCustomQualification && (
                    <input
                      type="text"
                      value={form.educationalQualification}
                      onChange={(e) => updateField('educationalQualification', e.target.value)}
                      placeholder="Specify your educational qualification"
                      className="mt-2 w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  )}
                  {fieldErrors.educationalQualification && (
                    <p className="mt-1 text-[11px] text-rose-600 dark:text-rose-400">
                      {fieldErrors.educationalQualification}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Percentage or CGPA <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={form.percentageOrCGPA}
                    onChange={(e) => updateField('percentageOrCGPA', e.target.value)}
                    placeholder="Enter your academic score (e.g., 85% or 8.4 CGPA)."
                    aria-invalid={Boolean(fieldErrors.percentageOrCGPA)}
                    className={`w-full px-3 py-2 text-sm rounded-xl border bg-white dark:bg-slate-950 ${
                      fieldErrors.percentageOrCGPA
                        ? 'border-rose-400'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  />
                  {fieldErrors.percentageOrCGPA && (
                    <p className="mt-1 text-[11px] text-rose-600 dark:text-rose-400">
                      {fieldErrors.percentageOrCGPA}
                    </p>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Previous Academic Marks
                </label>
                <input
                  type="text"
                  value={form.previousAcademicMarks}
                  onChange={(e) => updateField('previousAcademicMarks', e.target.value)}
                  placeholder="Enter your subject-wise marks (optional)."
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Preferred Course <span className="text-rose-500">*</span>
                </label>
                <select
                  value={
                    useCustomCourse
                      ? 'Other'
                      : COURSE_OPTIONS.includes(
                            form.preferredCourse as (typeof COURSE_OPTIONS)[number]
                          )
                        ? form.preferredCourse
                        : ''
                  }
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === 'Other') {
                      setUseCustomCourse(true);
                      updateField('preferredCourse', '');
                    } else {
                      setUseCustomCourse(false);
                      updateField('preferredCourse', val);
                    }
                  }}
                  aria-invalid={Boolean(fieldErrors.preferredCourse)}
                  className={`w-full px-3 py-2 text-sm rounded-xl border bg-white dark:bg-slate-950 ${
                    fieldErrors.preferredCourse
                      ? 'border-rose-400'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <option value="">Select or enter your desired course</option>
                  {COURSE_OPTIONS.map((course) => (
                    <option key={course} value={course}>
                      {course}
                    </option>
                  ))}
                </select>
                {useCustomCourse && (
                  <input
                    type="text"
                    value={form.preferredCourse}
                    onChange={(e) => updateField('preferredCourse', e.target.value)}
                    placeholder="Enter your desired course or program name"
                    className="mt-2 w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                )}
                {fieldErrors.preferredCourse && (
                  <p className="mt-1 text-[11px] text-rose-600 dark:text-rose-400">
                    {fieldErrors.preferredCourse}
                  </p>
                )}
              </div>

              {/* Multi-Location Selection */}
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Preferred Locations (select one or more)
                </label>
                {form.preferredLocations.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {form.preferredLocations.map((loc) => (
                      <span
                        key={loc}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 text-xs font-medium text-blue-700 dark:text-blue-300"
                      >
                        <MapPin className="w-3 h-3" />
                        {loc}
                        <button
                          type="button"
                          onClick={() => toggleLocationChip(loc)}
                          aria-label={`Remove ${loc}`}
                          className="ml-0.5 hover:text-rose-600"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={customLocationInput}
                    onChange={(e) => setCustomLocationInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addCustomLocation();
                      }
                    }}
                    placeholder="Enter your preferred city or state."
                    className="flex-1 px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <button
                    type="button"
                    onClick={addCustomLocation}
                    disabled={!customLocationInput.trim()}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add
                  </button>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {POPULAR_LOCATIONS.map((loc) => {
                    const active = form.preferredLocations.some(
                      (l) => l.toLowerCase() === loc.toLowerCase()
                    );
                    return (
                      <button
                        key={loc}
                        type="button"
                        onClick={() => toggleLocationChip(loc)}
                        className={`px-2 py-1 rounded-md text-[11px] font-medium border transition-colors ${
                          active
                            ? 'bg-blue-600 border-blue-600 text-white'
                            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        {loc}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Budget Range
                  </label>
                  <select
                    value={form.budgetRange}
                    onChange={(e) => updateField('budgetRange', e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="">Select your annual education budget</option>
                    {BUDGET_RANGE_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    College Preference
                  </label>
                  <select
                    value={form.collegePreference}
                    onChange={(e) =>
                      updateField('collegePreference', e.target.value as CollegePreferenceValue)
                    }
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="">Select Government, Private, or Both</option>
                    <option value="government">Government / Public</option>
                    <option value="private">Private University</option>
                    <option value="either">Government or Private (Both)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Entrance Examination Details{' '}
                  <span className="text-slate-400 font-normal">(Optional)</span>
                </label>
                <input
                  type="text"
                  value={form.entranceExaminationDetails}
                  onChange={(e) => updateField('entranceExaminationDetails', e.target.value)}
                  placeholder="Enter examination name and score, if applicable."
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  Leave blank if you have not taken an entrance exam yet.
                </p>
              </div>

              {isProfileDirty && (
                <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
                  Profile details changed. Run Evaluate to generate updated recommendations for your new criteria.
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                <button
                  type="submit"
                  disabled={analyzing}
                  className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors disabled:opacity-60"
                >
                  {analyzing ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Analyzing Profile...
                    </>
                  ) : isProfileDirty ? (
                    'Re-Evaluate Updated Profile'
                  ) : (
                    'Evaluate Eligibility & Recommendations'
                  )}
                </button>
                {userProfile?.uid && (
                  <button
                    type="button"
                    disabled={savingProfileOnly || analyzing}
                    onClick={() => void handleSaveProfileOnly()}
                    title="Save current form details to your account"
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {savingProfileOnly ? 'Saving...' : 'Save Profile'}
                  </button>
                )}
              </div>
            </form>

            {/* Previous Admission Queries */}
            {savedQueries.length > 0 && (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                <div className="flex items-center gap-2 mb-3">
                  <History className="w-4 h-4 text-blue-600" />
                  <h3 className="font-display text-sm font-semibold">
                    Your Saved Admission History ({savedQueries.length})
                  </h3>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {savedQueries.map((item) => (
                    <div
                      key={item.id}
                      className="py-2.5 flex items-center justify-between gap-2 text-xs"
                    >
                      <button
                        type="button"
                        onClick={() => handleLoadQuery(item)}
                        className={`text-left flex-1 min-w-0 hover:text-blue-600 ${
                          activeProfileId === item.id
                            ? 'font-semibold text-blue-600'
                            : 'text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <p className="truncate">{item.preferredCourse}</p>
                        <p className="text-[11px] text-slate-400 truncate">
                          {item.qualification} · {item.percentageOrCgpa || 'Score N/A'} ·{' '}
                          {item.analysis?.eligibilityStatus || 'Profile Saved'}
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteQuery(item)}
                        title="Delete saved query"
                        className="p-1.5 text-slate-400 hover:text-rose-600 shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            {analyzing ? (
              <div className="space-y-6 py-4">
                <div className="flex items-center gap-3">
                  <Loader2 className="w-6 h-6 text-blue-600 animate-spin shrink-0" />
                  <div>
                    <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                      Running Personalized Admission Analysis
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Checking verified criteria first, then generating tailored course, college, and scholarship guidance.
                    </p>
                  </div>
                </div>

                <div className="space-y-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-4">
                  {stageSteps.map((step, idx) => {
                    const done = currentStageIndex > idx;
                    const active = currentStageIndex === idx;
                    return (
                      <div key={step.key} className="flex items-center gap-2.5 text-xs">
                        {done ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        ) : active ? (
                          <Loader2 className="w-4 h-4 text-blue-600 animate-spin shrink-0" />
                        ) : (
                          <Clock className="w-4 h-4 text-slate-300 dark:text-slate-700 shrink-0" />
                        )}
                        <span
                          className={
                            done
                              ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                              : active
                                ? 'text-slate-900 dark:text-white font-semibold'
                                : 'text-slate-400 dark:text-slate-500'
                          }
                        >
                          {step.label}
                        </span>
                      </div>
                    );
                  })}
                </div>

                {slowWaitNotice && (
                  <div className="rounded-xl border border-blue-200 dark:border-blue-900/50 bg-blue-50/70 dark:bg-blue-950/30 px-4 py-3 text-xs text-blue-800 dark:text-blue-300">
                    Evaluating college matches, eligibility benchmarks, and scholarship categories. This is taking slightly longer than usual—thank you for waiting.
                  </div>
                )}

                {deterministicPreview && (
                  <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900 dark:text-white">
                        Preliminary Criteria Check (Instant)
                      </span>
                      <span className="text-xs font-semibold text-blue-600">
                        {deterministicPreview.preliminaryStatus}
                      </span>
                    </div>
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                      {deterministicPreview.criteriaComparison.map((c, idx) => (
                        <div key={idx} className="p-2.5 text-xs flex items-start justify-between gap-3">
                          <div>
                            <p className="font-semibold text-slate-900 dark:text-white">{c.criterion}</p>
                            <p className="text-slate-500 dark:text-slate-400">
                              Standing: {c.studentStanding}
                            </p>
                          </div>
                          <span
                            className={`font-semibold shrink-0 ${
                              c.met ? 'text-emerald-600' : 'text-amber-600'
                            }`}
                          >
                            {c.met ? 'Met' : 'Review'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : !analysis ? (
              <div className="h-full flex flex-col items-center justify-center text-center py-12">
                <Building2 className="w-10 h-10 text-slate-300 dark:text-slate-700 mb-3" />
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  No eligibility evaluation yet
                </h3>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400 max-w-sm">
                  Enter your own academic qualifications and admission preferences on the left to inspect eligibility benchmarks, recommended degrees, scholarships, and document checklists.
                </p>
              </div>
            ) : (
              <div className="space-y-6">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Eligibility Assessment
                      </p>
                      {analysis.cached && (
                        <span className="text-[11px] font-medium text-blue-600 dark:text-blue-400">
                          · Cached Match
                        </span>
                      )}
                      {typeof analysis.analysisTimeMs === 'number' && (
                        <span className="text-[11px] text-slate-400">
                          · {(analysis.analysisTimeMs / 1000).toFixed(1)}s
                        </span>
                      )}
                    </div>
                    <h3 className="font-display text-xl font-bold text-slate-900 dark:text-white mt-0.5">
                      {analysis.eligibilityStatus}
                    </h3>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={analyzing}
                      onClick={() => void executeAnalyze({ forceRefresh: true })}
                      title="Generate a fresh AI analysis"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Refresh
                    </button>
                    {analysis.eligibilityStatus === 'Likely Eligible' ? (
                      <CheckCircle2 className="w-6 h-6 text-emerald-600" />
                    ) : (
                      <ShieldAlert className="w-6 h-6 text-amber-600" />
                    )}
                  </div>
                </div>

                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {analysis.eligibilitySummary}
                </p>

                {analysis.missingInformation && analysis.missingInformation.length > 0 && (
                  <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 p-3.5 space-y-1.5">
                    <h4 className="text-xs font-semibold text-amber-900 dark:text-amber-300">
                      Missing Details Affecting Exact Eligibility
                    </h4>
                    <ul className="list-disc pl-5 space-y-1 text-xs text-amber-800 dark:text-amber-200">
                      {analysis.missingInformation.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <div>
                  <h4 className="text-xs font-semibold text-slate-900 dark:text-white mb-2">
                    Criteria Comparison (Why Eligible / Review Needed)
                  </h4>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                    {analysis.criteriaComparison.map((c, idx) => (
                      <div key={idx} className="p-3 text-xs flex items-start justify-between gap-3">
                        <div>
                          <p className="font-semibold text-slate-900 dark:text-white">
                            {c.criterion}
                          </p>
                          <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                            Your Standing: {c.studentStanding} · General Benchmark:{' '}
                            {c.generalBenchmark}
                          </p>
                        </div>
                        <span
                          className={`font-semibold shrink-0 ${
                            c.met ? 'text-emerald-600' : 'text-amber-600'
                          }`}
                        >
                          {c.met ? 'Met' : 'Review'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {analysis.eligibilityGaps.length > 0 && (
                  <div>
                    <h4 className="text-xs font-semibold text-slate-900 dark:text-white mb-1.5">
                      Eligibility Gaps & Recommended Actions
                    </h4>
                    <ul className="list-disc pl-5 space-y-1 text-xs text-slate-600 dark:text-slate-300">
                      {analysis.eligibilityGaps.map((g, i) => (
                        <li key={i}>{g}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="grid sm:grid-cols-2 gap-5">
                  <div>
                    <h4 className="text-xs font-semibold text-slate-900 dark:text-white mb-1.5 flex items-center gap-1.5">
                      <ClipboardList className="w-3.5 h-3.5 text-blue-600" />
                      Required Documents Checklist
                    </h4>
                    <ul className="list-disc pl-5 space-y-1 text-xs text-slate-600 dark:text-slate-300">
                      {analysis.requiredDocuments.map((d, i) => (
                        <li key={i}>{d}</li>
                      ))}
                    </ul>
                  </div>

                  {analysis.applicationPreparationSteps &&
                    analysis.applicationPreparationSteps.length > 0 && (
                      <div>
                        <h4 className="text-xs font-semibold text-slate-900 dark:text-white mb-1.5">
                          Application Preparation Guidance
                        </h4>
                        <ol className="list-decimal pl-5 space-y-1 text-xs text-slate-600 dark:text-slate-300">
                          {analysis.applicationPreparationSteps.map((step, i) => (
                            <li key={i}>{step}</li>
                          ))}
                        </ol>
                      </div>
                    )}
                </div>

                <div className="flex flex-wrap gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setActiveTab('courses')}
                    className="px-3.5 py-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 text-xs font-semibold"
                  >
                    Explore Courses & Scholarships →
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('colleges')}
                    className="px-3.5 py-2 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 text-xs font-semibold"
                  >
                    Compare Recommended Colleges →
                  </button>
                </div>

                <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <strong>AI Guidance Notice:</strong> {analysis.disclaimer}
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'courses' && (
        <div className="space-y-6">
          {!analysis ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center">
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Submit your Student Admission Profile first to generate tailored degree, course, and scholarship guidance.
              </p>
            </div>
          ) : (
            <>
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <BookOpen className="w-5 h-5 text-blue-600" />
                    <h2 className="font-display text-base font-semibold">
                      Recommended Courses & Degree Pathways
                    </h2>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="search"
                        value={courseSearch}
                        onChange={(e) => setCourseSearch(e.target.value)}
                        placeholder="Search courses or prerequisites..."
                        className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                      />
                    </div>
                    <select
                      value={courseLevelFilter}
                      onChange={(e) => setCourseLevelFilter(e.target.value)}
                      className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    >
                      <option value="all">All Degree Levels</option>
                      <option value="undergraduate">Undergraduate</option>
                      <option value="postgraduate">Postgraduate</option>
                      <option value="diploma">Diploma / Integrated</option>
                    </select>
                  </div>
                </div>

                {filteredCourses.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4">
                    No recommended courses match your search filter.
                  </p>
                ) : (
                  <div className="grid md:grid-cols-2 gap-4">
                    {filteredCourses.map((course) => {
                      const isSaved = savedCourses.includes(course.courseName);
                      return (
                        <div
                          key={course.courseName}
                          className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col justify-between gap-3 bg-slate-50/50 dark:bg-slate-950/40"
                        >
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                                  {course.degreeLevel} · {course.durationGuidance}
                                </p>
                                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white mt-0.5">
                                  {course.courseName}
                                </h3>
                              </div>
                              <button
                                type="button"
                                onClick={() => void toggleSaveCourse(course.courseName)}
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors shrink-0 ${
                                  isSaved
                                    ? 'bg-blue-600 border-blue-600 text-white'
                                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                                }`}
                              >
                                {isSaved ? (
                                  <BookmarkCheck className="w-3.5 h-3.5" />
                                ) : (
                                  <Bookmark className="w-3.5 h-3.5" />
                                )}
                                {isSaved ? 'Saved' : 'Save'}
                              </button>
                            </div>
                            <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                              {course.fitReason}
                            </p>
                            <p className="text-[11px] text-slate-500 mt-2">
                              <strong>Prerequisites:</strong> {course.typicalPrerequisites}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Scholarship Guidance */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                <div className="flex items-center gap-2">
                  <Award className="w-5 h-5 text-emerald-600" />
                  <h2 className="font-display text-base font-semibold">
                    Scholarship & Financial Aid Guidance
                  </h2>
                </div>
                {!analysis.scholarshipGuidance || analysis.scholarshipGuidance.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Re-run the Eligibility Checker to generate scholarship guidance for your updated profile.
                  </p>
                ) : (
                  <div className="grid md:grid-cols-2 gap-4">
                    {analysis.scholarshipGuidance.map((sch, idx) => (
                      <div
                        key={idx}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                            {sch.programName}
                          </h3>
                          <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
                            {sch.category}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                          {sch.eligibilityGuidance}
                        </p>
                        <p className="text-[11px] text-amber-700 dark:text-amber-400">
                          {sch.verificationNote}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {activeTab === 'colleges' && (
        <div className="space-y-6">
          {!analysis ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center">
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Submit your Student Admission Profile first to populate tailored college recommendations.
              </p>
            </div>
          ) : (
            <>
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={collegeSearch}
                    onChange={(e) => setCollegeSearch(e.target.value)}
                    placeholder="Filter recommended colleges by name, city, or course..."
                    className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={collegeTypeFilter}
                    onChange={(e) => setCollegeTypeFilter(e.target.value)}
                    className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="all">All Institution Types</option>
                    <option value="Government">Government</option>
                    <option value="Private">Private</option>
                    <option value="Public-Private">Public-Private</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => setSavedOnlyColleges((p) => !p)}
                    className={`px-3 py-2 rounded-xl text-xs font-semibold border transition-colors ${
                      savedOnlyColleges
                        ? 'bg-blue-600 border-blue-600 text-white'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    Saved Only ({savedColleges.length})
                  </button>
                </div>
              </div>

              {filteredColleges.length === 0 ? (
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500">
                  No college matches found for the current filter.
                </div>
              ) : (
                <div className="grid md:grid-cols-2 gap-6">
                  {filteredColleges.map((college) => {
                    const selected = compareList.includes(college.institutionName);
                    const isSaved = savedColleges.includes(college.institutionName);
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
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => void toggleSaveCollege(college.institutionName)}
                                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                                  isSaved
                                    ? 'bg-emerald-600 border-emerald-600 text-white'
                                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                                }`}
                              >
                                {isSaved ? (
                                  <BookmarkCheck className="w-3.5 h-3.5" />
                                ) : (
                                  <Bookmark className="w-3.5 h-3.5" />
                                )}
                                {isSaved ? 'Saved' : 'Save'}
                              </button>
                              <button
                                type="button"
                                onClick={() => toggleCompare(college.institutionName)}
                                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                                  selected
                                    ? 'bg-blue-600 border-blue-600 text-white'
                                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                                }`}
                              >
                                <Scale className="w-3.5 h-3.5" />
                                {selected ? 'Comparing' : 'Compare'}
                              </button>
                            </div>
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
              )}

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
                          <th
                            key={c.institutionName}
                            className="py-2 px-4 font-semibold text-slate-900 dark:text-white"
                          >
                            {c.institutionName}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      <tr>
                        <td className="py-2.5 pr-4 font-medium text-slate-500">Type</td>
                        {comparedColleges.map((c) => (
                          <td key={c.institutionName} className="py-2.5 px-4">
                            {c.institutionType}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="py-2.5 pr-4 font-medium text-slate-500">Location</td>
                        {comparedColleges.map((c) => (
                          <td key={c.institutionName} className="py-2.5 px-4">
                            {c.location}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="py-2.5 pr-4 font-medium text-slate-500">Available Courses</td>
                        {comparedColleges.map((c) => (
                          <td key={c.institutionName} className="py-2.5 px-4">
                            {c.availableCourses.join(', ')}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="py-2.5 pr-4 font-medium text-slate-500">Fee Guidance</td>
                        {comparedColleges.map((c) => (
                          <td key={c.institutionName} className="py-2.5 px-4">
                            {c.estimatedFeeGuidance}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="py-2.5 pr-4 font-medium text-slate-500">Eligibility</td>
                        {comparedColleges.map((c) => (
                          <td key={c.institutionName} className="py-2.5 px-4">
                            {c.eligibilityRequirement}
                          </td>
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
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col h-[600px]">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5">
              <MessageCircle className="w-5 h-5 text-blue-600" />
              <div>
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                  Conversational Admission Advisor
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">{chatContextLabel}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setChatHistory(chatHistory.slice(0, 1))}
              className="text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
            >
              Reset Chat
            </button>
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

          <div className="px-4 pt-2 flex flex-wrap gap-2">
            {[
              'What documents should I verify before applying?',
              'Which scholarship categories fit my profile?',
              'How should I evaluate government vs private college options?',
            ].map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={chatLoading}
                onClick={() => void sendChatMessage(prompt)}
                className="text-[11px] px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-blue-50 dark:hover:bg-blue-950/40"
              >
                {prompt}
              </button>
            ))}
          </div>

          <form
            onSubmit={handleSendChat}
            className="p-4 border-t border-slate-200 dark:border-slate-800 flex items-center gap-3 mt-2"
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
