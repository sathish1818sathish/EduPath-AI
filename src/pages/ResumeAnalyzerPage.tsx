import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Award,
  Briefcase,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileImage,
  FileSpreadsheet,
  FileText,
  Info,
  Layers,
  Loader2,
  RefreshCw,
  Sparkles,
  Trash2,
  Upload,
  User,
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
  where,
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { db, handleFirestoreError, OperationType, storage } from '../lib/firebase';
import { ApiError, apiFetch } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { AppShell } from '../components/AppShell';
import { downloadResumeAnalysisPdf } from '../lib/pdfReport';
import {
  extractBrowserFileMetadata,
  formatExtensionLabel,
  formatFileSize,
  getSafeFileName,
  MAX_RESUME_FILE_BYTES,
  normalizeSupportedExtension,
  SUPPORTED_EXTENSIONS_LABEL,
  type ResumeFormatCategory,
  type ResumePreviewType,
} from '../../shared/fileMetadata';
import type { ResumeAnalysisRecord } from '../types/edupath';

interface ExtractApiResponse {
  fileName?: string;
  fileFormat?: string;
  category?: ResumeFormatCategory;
  detectedMimeType?: string;
  fileSizeBytes?: number;
  extractionMethod?: 'pdf-text' | 'pdf-ocr' | 'image-ocr' | 'docx' | 'doc' | 'txt' | 'rtf' | 'odt';
  extractedText?: string;
  warnings?: string[];
  fileMetadata?: {
    name?: string;
    extension?: string;
    formatLabel?: string;
    mimeType?: string;
    size?: number;
    lastModified?: number;
    category?: ResumeFormatCategory;
    previewType?: ResumePreviewType;
  };
  cached?: boolean;
}

interface ResumeApiResult {
  personalDetails?: {
    name: string;
    email: string;
    phone: string;
    locationOrLinks: string;
  };
  overallScore: number;
  technicalSkillScore: number;
  educationScore: number;
  projectExperienceScore: number;
  atsAssessment: string;
  qualificationsSummary: string;
  careerObjectives: string;
  technicalSkills: string[];
  softSkills: string[];
  workExperience: string[];
  certifications: string[];
  achievements: string[];
  projectsAndInternships: string[];
  strengths: string[];
  weaknesses: string[];
  weakSections: string[];
  missingSkills: string[];
  suggestions: string[];
  formattingRecommendations: string[];
  recommendedJobRoles: string[];
  improvedSummary: string;
  keywords: string[];
  jobDescriptionMatch?: {
    matchScore: number;
    matchedRequirements: string[];
    missingKeywords: string[];
    tailoringAdvice: string;
  } | null;
  cached?: boolean;
  modelUsed?: string;
}

interface QueuedResumeFile {
  id: string;
  file: File;
  fileName: string;
  extension: string;
  formatLabel: string;
  mimeType: string;
  category: ResumeFormatCategory;
  previewType: ResumePreviewType;
  sizeBytes: number;
  lastModified: number;
  previewUrl?: string;
  status: 'uploading' | 'extracting' | 'ready' | 'error';
  extractionMethod?: ExtractApiResponse['extractionMethod'];
  extractedText: string;
  warnings: string[];
  errorMessage?: string;
  retryableError?: boolean;
}

type NoticeTone = 'info' | 'warning' | 'quota' | 'error';

interface StatusNotice {
  tone: NoticeTone;
  message: string;
  retryable?: boolean;
  countdownSeconds?: number;
}

type ProcessingStage =
  | 'idle'
  | 'uploading'
  | 'extracting'
  | 'analyzing'
  | 'retrying'
  | 'preparing';

const STAGE_MESSAGES: Record<Exclude<ProcessingStage, 'idle'>, string> = {
  uploading: 'Uploading resume...',
  extracting: 'Extracting resume information...',
  analyzing: 'Analyzing resume using AI...',
  retrying:
    'Our AI service is currently busy. Your uploaded resume is safe. We are retrying your analysis automatically.',
  preparing: 'Preparing your analysis report...',
};

const ACCEPT_ATTR =
  '.pdf,.jpg,.jpeg,.png,.webp,.bmp,.tiff,.tif,.doc,.docx,.txt,.rtf,.odt,' +
  'application/pdf,image/jpeg,image/png,image/webp,image/bmp,image/tiff,' +
  'application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,' +
  'text/plain,application/rtf,text/rtf,application/vnd.oasis.opendocument.text';

const EXTRACTION_METHOD_LABELS: Record<string, string> = {
  'pdf-text': 'PDF Text Layer',
  'pdf-ocr': 'Scanned PDF (AI OCR)',
  'image-ocr': 'Image Vision OCR',
  docx: 'DOCX Parser',
  doc: 'Legacy DOC Parser',
  txt: 'Plain Text',
  rtf: 'RTF Converter',
  odt: 'OpenDocument Parser',
};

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

function getDraftStorageKey(uid?: string): string {
  return `edupath_resume_draft_${uid || 'anon'}`;
}

export function ResumeAnalyzerPage() {
  const { userProfile, authReady } = useAuth();
  const { toast, confirm } = useToast();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const replaceTargetIdRef = useRef<string | null>(null);
  const analyzeInFlightRef = useRef(false);
  const loadedHistoryUidRef = useRef<string | null>(null);
  const isMountedRef = useRef(true);
  const previewUrlsRef = useRef<Set<string>>(new Set());

  const [queuedFiles, setQueuedFiles] = useState<QueuedResumeFile[]>([]);
  const [selectedFileId, setSelectedFileId] = useState<string | null>(null);
  const [showFilePreview, setShowFilePreview] = useState(true);
  const [combineMultipleFiles, setCombineMultipleFiles] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const [fileName, setFileName] = useState('');
  const [fileFormat, setFileFormat] = useState('');
  const [fileSizeBytes, setFileSizeBytes] = useState<number | undefined>(undefined);
  const [extractionMethod, setExtractionMethod] = useState('');
  const [resumeText, setResumeText] = useState('');

  const [targetRole, setTargetRole] = useState('Software Developer / AI Engineer');
  const [targetJobDescription, setTargetJobDescription] = useState('');
  const [saveToHistory, setSaveToHistory] = useState(true);
  const [attachFileToStorage, setAttachFileToStorage] = useState(false);

  const [processingStage, setProcessingStage] = useState<ProcessingStage>('idle');
  const [analyzing, setAnalyzing] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [currentReport, setCurrentReport] = useState<ResumeAnalysisRecord | null>(null);
  const [history, setHistory] = useState<ResumeAnalysisRecord[]>([]);
  const [notice, setNotice] = useState<StatusNotice | null>(null);

  const registerPreviewUrl = (url?: string) => {
    if (url) previewUrlsRef.current.add(url);
  };

  const revokePreviewUrl = (url?: string) => {
    if (url) {
      URL.revokeObjectURL(url);
      previewUrlsRef.current.delete(url);
    }
  };

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      previewUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      previewUrlsRef.current.clear();
    };
  }, []);

  // Restore saved resume draft from sessionStorage if the page was refreshed
  useEffect(() => {
    if (!authReady) return;
    try {
      const raw = sessionStorage.getItem(getDraftStorageKey(userProfile?.uid));
      if (!raw) return;
      const draft = JSON.parse(raw) as {
        fileName?: string;
        fileFormat?: string;
        fileSizeBytes?: number;
        extractionMethod?: string;
        resumeText?: string;
        targetRole?: string;
        targetJobDescription?: string;
      };
      if (draft.resumeText && !resumeText) {
        setResumeText(draft.resumeText);
        if (draft.fileName) setFileName(draft.fileName);
        if (draft.fileFormat) setFileFormat(draft.fileFormat);
        if (draft.fileSizeBytes !== undefined) setFileSizeBytes(draft.fileSizeBytes);
        if (draft.extractionMethod) setExtractionMethod(draft.extractionMethod);
        if (draft.targetRole !== undefined) setTargetRole(draft.targetRole);
        if (draft.targetJobDescription !== undefined) {
          setTargetJobDescription(draft.targetJobDescription);
        }
        setNotice({
          tone: 'info',
          message: `Restored your extracted resume (${draft.fileName || 'draft'}) after page reload. Ready to analyze.`,
        });
      }
    } catch {
      // Ignore malformed draft
    }
  }, [authReady, userProfile?.uid]);

  // Persist current resume draft to sessionStorage so page refresh never loses extracted content
  useEffect(() => {
    if (!authReady) return;
    const key = getDraftStorageKey(userProfile?.uid);
    if (!resumeText.trim() && !fileName) {
      sessionStorage.removeItem(key);
      return;
    }
    try {
      sessionStorage.setItem(
        key,
        JSON.stringify({
          fileName,
          fileFormat,
          fileSizeBytes,
          extractionMethod,
          resumeText,
          targetRole,
          targetJobDescription,
        })
      );
    } catch {
      // Ignore storage quota issues
    }
  }, [
    authReady,
    userProfile?.uid,
    fileName,
    fileFormat,
    fileSizeBytes,
    extractionMethod,
    resumeText,
    targetRole,
    targetJobDescription,
  ]);

  const loadHistory = async (uid: string) => {
    try {
      const snap = await getDocs(
        query(collection(db, 'resume_analyses'), where('uid', '==', uid), limit(15))
      );
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<ResumeAnalysisRecord, 'id'>) }))
        .sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt));
      if (!isMountedRef.current) return;
      setHistory(list);
      if (list.length > 0 && !currentReport) {
        setCurrentReport(list[0]);
      }
    } catch {
      if (isMountedRef.current) setHistory([]);
    }
  };

  useEffect(() => {
    if (!authReady || !userProfile?.uid) return;
    if (loadedHistoryUidRef.current === userProfile.uid) return;
    loadedHistoryUidRef.current = userProfile.uid;
    void loadHistory(userProfile.uid);
  }, [authReady, userProfile?.uid]);

  // Synchronize active resume text/metadata whenever queue or combine toggle changes
  useEffect(() => {
    if (queuedFiles.length === 0) return;

    if (combineMultipleFiles && queuedFiles.length > 1) {
      const ready = queuedFiles.filter((f) => f.status === 'ready' && f.extractedText.trim());
      if (ready.length > 0) {
        const combined = ready
          .map((f, idx) => `--- Document ${idx + 1}: ${f.fileName} ---\n${f.extractedText}`)
          .join('\n\n');
        setResumeText(combined.slice(0, 20000));
        setFileName(
          ready.length === 1
            ? ready[0].fileName
            : `${ready[0].fileName} + ${ready.length - 1} more`
        );
        setFileFormat('multi');
        setFileSizeBytes(ready.reduce((acc, item) => acc + item.sizeBytes, 0));
        setExtractionMethod('combined');
      }
      return;
    }

    const active = queuedFiles.find((f) => f.id === selectedFileId) || queuedFiles[0];
    if (active) {
      setFileName(active.fileName);
      setFileFormat(active.extension);
      setFileSizeBytes(active.sizeBytes);
      setExtractionMethod(active.extractionMethod || '');
      if (active.status === 'ready') {
        setResumeText(active.extractedText);
      } else if (active.status === 'error') {
        setResumeText('');
      }
    }
  }, [queuedFiles, selectedFileId, combineMultipleFiles]);

  const isAnyExtracting = queuedFiles.some(
    (f) => f.status === 'uploading' || f.status === 'extracting'
  );
  const activeFile = queuedFiles.find((f) => f.id === selectedFileId) || queuedFiles[0] || null;
  const canAnalyze =
    !analyzing &&
    !isAnyExtracting &&
    resumeText.trim().length >= 40 &&
    (queuedFiles.length === 0 ||
      combineMultipleFiles ||
      activeFile?.status === 'ready' ||
      resumeText.trim().length >= 40);

  const mapApiErrorToNotice = (err: unknown, fallbackMsg: string): StatusNotice => {
    if (err instanceof ApiError) {
      if (err.errorType === 'QUOTA_EXHAUSTED' || err.code === 'GEMINI_QUOTA_EXHAUSTED') {
        return {
          tone: 'quota',
          message:
            'Resume analysis is temporarily unavailable because the AI usage limit has been reached. Please try again later.',
          retryable: false,
        };
      }
      if (
        err.errorType === 'RATE_LIMIT_TEMPORARY' ||
        err.errorType === 'SERVICE_UNAVAILABLE' ||
        err.errorType === 'TIMEOUT' ||
        err.errorType === 'NETWORK_ERROR' ||
        err.retryable
      ) {
        return {
          tone: 'warning',
          message: err.message,
          retryable: true,
        };
      }
      return {
        tone: 'error',
        message: err.message,
        retryable: false,
      };
    }

    if (err instanceof Error) {
      const msg = err.message || '';
      const looksInternal =
        err instanceof TypeError ||
        err instanceof SyntaxError ||
        /cannot read propert|undefined|is not a function|unexpected token|json/i.test(msg);
      if (looksInternal) {
        console.error('[ResumeAnalyzer] Unexpected processing error:', err);
        return {
          tone: 'error',
          message: fallbackMsg,
          retryable: false,
        };
      }
      return {
        tone: 'error',
        message: msg || fallbackMsg,
        retryable: false,
      };
    }

    return {
      tone: 'error',
      message: fallbackMsg,
      retryable: false,
    };
  };

    const extractSingleFile = async (
      queueId: string,
      file: File,
      fallbackMeta?: {
        fileName: string;
        extension: string;
        formatLabel: string;
        mimeType: string;
        sizeBytes: number;
        lastModified: number;
        category: ResumeFormatCategory;
        previewType: ResumePreviewType;
      }
    ) => {
      setProcessingStage('uploading');
      setQueuedFiles((prev) =>
        prev.map((item) => (item.id === queueId ? { ...item, status: 'uploading' } : item))
      );

      const safeFallbackName = getSafeFileName(fallbackMeta?.fileName ?? file?.name, 'resume');
      const safeFallbackExt = normalizeSupportedExtension(fallbackMeta?.extension) || 'txt';

      const runExtraction = async (): Promise<ExtractApiResponse> => {
        const formData = new FormData();
        formData.append('file', file, safeFallbackName);
        if (fallbackMeta?.lastModified) {
          formData.append('lastModified', String(fallbackMeta.lastModified));
        }
        setProcessingStage('extracting');
        setQueuedFiles((prev) =>
          prev.map((item) => (item.id === queueId ? { ...item, status: 'extracting' } : item))
        );
        return apiFetch<ExtractApiResponse>('/api/ai/resume/extract', {
          method: 'POST',
          body: formData,
          isFormData: true,
        });
      };

      try {
        let res: ExtractApiResponse;
        try {
          res = await runExtraction();
        } catch (firstErr) {
          if (
            firstErr instanceof ApiError &&
            firstErr.retryable &&
            firstErr.errorType !== 'QUOTA_EXHAUSTED'
          ) {
            const waitSec = Math.min(8, Math.max(2, firstErr.retryAfterSeconds ?? 3));
            setProcessingStage('retrying');
            setNotice({
              tone: 'warning',
              message:
                'Our AI service is currently busy. Your uploaded resume is safe. We are retrying your analysis automatically.',
              countdownSeconds: waitSec,
            });
            await new Promise((r) => setTimeout(r, waitSec * 1000));
            if (!isMountedRef.current) return;
            res = await runExtraction();
          } else {
            throw firstErr;
          }
        }

        if (!isMountedRef.current) return;

        const resolvedText = typeof res?.extractedText === 'string' ? res.extractedText : '';
        if (!resolvedText.trim()) {
          throw new Error(
            'Could not extract readable text from this resume file. Please try another file or paste the text directly.'
          );
        }

        const resolvedExt =
          normalizeSupportedExtension(res?.fileMetadata?.extension ?? res?.fileFormat) ||
          safeFallbackExt;
        const resolvedFormatLabel = formatExtensionLabel(
          res?.fileMetadata?.formatLabel ?? resolvedExt,
          'FILE'
        );
        const resolvedName = getSafeFileName(
          res?.fileMetadata?.name ?? res?.fileName,
          safeFallbackName
        );
        const resolvedMime =
          (typeof res?.fileMetadata?.mimeType === 'string' && res.fileMetadata.mimeType) ||
          (typeof res?.detectedMimeType === 'string' && res.detectedMimeType) ||
          fallbackMeta?.mimeType ||
          'application/octet-stream';
        const resolvedSize =
          typeof res?.fileMetadata?.size === 'number' && Number.isFinite(res.fileMetadata.size)
            ? res.fileMetadata.size
            : typeof res?.fileSizeBytes === 'number' && Number.isFinite(res.fileSizeBytes)
              ? res.fileSizeBytes
              : fallbackMeta?.sizeBytes ?? file.size ?? 0;

        setNotice(null);
        setQueuedFiles((prev) =>
          prev.map((item) =>
            item.id === queueId
              ? {
                  ...item,
                  status: 'ready',
                  fileName: resolvedName,
                  extension: resolvedExt,
                  formatLabel: resolvedFormatLabel,
                  mimeType: resolvedMime,
                  sizeBytes: resolvedSize,
                  category: res?.fileMetadata?.category || res?.category || item.category,
                  previewType: res?.fileMetadata?.previewType || item.previewType,
                  extractionMethod: res?.extractionMethod,
                  extractedText: resolvedText,
                  warnings: Array.isArray(res?.warnings) ? res.warnings : [],
                  errorMessage: undefined,
                  retryableError: false,
                }
              : item
          )
        );

        toast({
          title: res?.cached ? 'Resume loaded from cache' : 'Resume text extracted',
          description: `${resolvedName} (${resolvedFormatLabel}) is ready for analysis.`,
          type: 'success',
        });
      } catch (err) {
        if (!isMountedRef.current) return;
        const mapped = mapApiErrorToNotice(err, 'Failed to extract resume content.');
        setNotice(mapped);
        setQueuedFiles((prev) =>
          prev.map((item) =>
            item.id === queueId
              ? {
                  ...item,
                  status: 'error',
                  extractedText: '',
                  errorMessage: mapped.message,
                  retryableError: Boolean(mapped.retryable),
                }
              : item
          )
        );
        toast({
          title: mapped.tone === 'quota' ? 'AI usage limit reached' : 'Extraction paused',
          description: mapped.message,
          type: mapped.tone === 'error' ? 'error' : 'info',
        });
      } finally {
        if (isMountedRef.current) {
          setProcessingStage('idle');
        }
      }
    };

    const ingestFiles = async (incomingList: FileList | File[]) => {
      if (analyzing || isAnyExtracting) return;

      const files = Array.from(incomingList || []);
      if (files.length === 0) return;

      setNotice(null);
      const replaceId = replaceTargetIdRef.current;
      replaceTargetIdRef.current = null;

      const validToQueue: Array<{
        entry: QueuedResumeFile;
        file: File;
      }> = [];

      for (const file of files) {
        const meta = await extractBrowserFileMetadata(file);
        if (!isMountedRef.current) return;

        if (meta.isUnsafe) {
          const msg = `Unsafe file content detected in "${meta.name}". Executable and script files are not allowed.`;
          setNotice({ tone: 'error', message: msg });
          toast({ title: 'Unsafe file blocked', description: msg, type: 'error' });
          continue;
        }

        if (!meta.isSupported || !meta.extension) {
          const msg = `Unsupported file format "${meta.name}". Supported: ${SUPPORTED_EXTENSIONS_LABEL}.`;
          setNotice({ tone: 'error', message: msg });
          toast({ title: 'Unsupported file', description: msg, type: 'error' });
          continue;
        }

        if (meta.size <= 0) {
          const msg = `"${meta.name}" is empty (0 bytes). Please choose a valid resume file.`;
          setNotice({ tone: 'error', message: msg });
          toast({ title: 'Empty file', description: msg, type: 'error' });
          continue;
        }

        if (meta.size > MAX_RESUME_FILE_BYTES) {
          const msg = `"${meta.name}" (${formatFileSize(meta.size)}) exceeds the 10 MB limit. Please upload a smaller file.`;
          setNotice({ tone: 'error', message: msg });
          toast({ title: 'File too large', description: msg, type: 'error' });
          continue;
        }

        let previewUrl: string | undefined;
        if (meta.previewType === 'image' || meta.previewType === 'pdf') {
          try {
            previewUrl = URL.createObjectURL(file);
            registerPreviewUrl(previewUrl);
          } catch {
            previewUrl = undefined;
          }
        }

        const id = `rf_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

        validToQueue.push({
          file,
          entry: {
            id,
            file,
            fileName: meta.name,
            extension: meta.extension,
            formatLabel: meta.formatLabel,
            mimeType: meta.mimeType,
            category: meta.category,
            previewType: meta.previewType,
            sizeBytes: meta.size,
            lastModified: meta.lastModified,
            previewUrl,
            status: 'uploading',
            extractedText: '',
            warnings: [],
          },
        });
      }

      if (validToQueue.length === 0) return;

      if (replaceId) {
        const replacement = validToQueue[0];
        setQueuedFiles((prev) =>
          prev.map((item) => {
            if (item.id === replaceId) {
              revokePreviewUrl(item.previewUrl);
              return replacement.entry;
            }
            return item;
          })
        );
        setSelectedFileId(replacement.entry.id);
        setShowFilePreview(true);
        void extractSingleFile(replacement.entry.id, replacement.file, replacement.entry);
        return;
      }

      setQueuedFiles((prev) => [...prev, ...validToQueue.map((v) => v.entry)]);
      setSelectedFileId(validToQueue[0].entry.id);
      setShowFilePreview(true);
      if (validToQueue.length > 1) {
        toast({
          title: `${validToQueue.length} files added`,
          description: 'Select any file to analyze individually, or enable "Combine all into one resume".',
          type: 'info',
        });
      }

      for (const item of validToQueue) {
        void extractSingleFile(item.entry.id, item.file, item.entry);
      }
    };

    const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
      if (e.target.files) {
        void ingestFiles(e.target.files);
      }
      e.target.value = '';
    };

    const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      if (!analyzing && !isAnyExtracting) {
        setIsDragging(true);
      }
    };

    const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      setIsDragging(false);
    };

    const handleDrop = (e: DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      setIsDragging(false);
      if (!analyzing && !isAnyExtracting && e.dataTransfer.files?.length) {
        void ingestFiles(e.dataTransfer.files);
      }
    };

    const removeQueuedFile = (id: string) => {
      setQueuedFiles((prev) => {
        const target = prev.find((f) => f.id === id);
        revokePreviewUrl(target?.previewUrl);
        const remaining = prev.filter((f) => f.id !== id);
        if (selectedFileId === id) {
          setSelectedFileId(remaining[0]?.id || null);
        }
        if (remaining.length === 0) {
          setFileName('');
          setFileFormat('');
          setFileSizeBytes(undefined);
          setExtractionMethod('');
          setResumeText('');
          setCombineMultipleFiles(false);
          setNotice(null);
        }
        return remaining;
      });
    };

    const triggerReplaceFile = (id: string) => {
      if (analyzing || isAnyExtracting) return;
      replaceTargetIdRef.current = id;
      fileInputRef.current?.click();
    };

    const handleResetAnalyzer = () => {
      if (analyzing || isAnyExtracting) return;
      queuedFiles.forEach((qf) => revokePreviewUrl(qf.previewUrl));
      setQueuedFiles([]);
      setSelectedFileId(null);
      setCombineMultipleFiles(false);
      setFileName('');
      setFileFormat('');
      setFileSizeBytes(undefined);
      setExtractionMethod('');
      setResumeText('');
      setNotice(null);
      setProcessingStage('idle');
      sessionStorage.removeItem(getDraftStorageKey(userProfile?.uid));
    };

  const runAnalyzeWithControlledRetry = async (payload: {
    resumeText: string;
    targetRole?: string;
    targetJobDescription?: string;
    fileFormat?: string;
  }): Promise<ResumeApiResult> => {
    setProcessingStage('analyzing');
    try {
      return await apiFetch<ResumeApiResult>('/api/ai/resume/analyze', {
        body: payload,
      });
    } catch (firstErr) {
      // Only auto-retry temporary busy/rate-limit/network errors; NEVER auto-retry daily quota exhaustion
      if (
        firstErr instanceof ApiError &&
        firstErr.retryable &&
        firstErr.errorType !== 'QUOTA_EXHAUSTED'
      ) {
        const waitSec = Math.min(10, Math.max(2, firstErr.retryAfterSeconds ?? 4));
        setProcessingStage('retrying');
        for (let remaining = waitSec; remaining > 0; remaining--) {
          if (!isMountedRef.current) throw firstErr;
          setNotice({
            tone: 'warning',
            message:
              'Our AI service is currently busy. Your uploaded resume is safe. We are retrying your analysis automatically.',
            countdownSeconds: remaining,
          });
          await new Promise((r) => setTimeout(r, 1000));
        }
        if (!isMountedRef.current) throw firstErr;
        setProcessingStage('analyzing');
        return await apiFetch<ResumeApiResult>('/api/ai/resume/analyze', {
          body: payload,
        });
      }
      throw firstErr;
    }
  };

  const executeAnalyze = async () => {
    // Synchronous double-click lock prevents duplicate API calls
    if (analyzeInFlightRef.current || analyzing || isAnyExtracting) return;

    setNotice(null);
    if (resumeText.trim().length < 40) {
      setNotice({
        tone: 'error',
        message:
          'Please upload a valid supported resume file or paste at least 40 characters of resume text.',
      });
      return;
    }

    analyzeInFlightRef.current = true;
    setAnalyzing(true);
    try {
      const activeFormat = combineMultipleFiles
        ? 'multi'
        : normalizeSupportedExtension(fileFormat || activeFile?.extension) || 'text';

      const res = await runAnalyzeWithControlledRetry({
        resumeText,
        targetRole: targetRole.trim(),
        targetJobDescription: targetJobDescription.trim() || undefined,
        fileFormat: activeFormat,
      });

      if (!isMountedRef.current) return;

      if (
        !res ||
        typeof res !== 'object' ||
        typeof res.overallScore !== 'number' ||
        !Number.isFinite(res.overallScore) ||
        typeof res.atsAssessment !== 'string'
      ) {
        throw new Error('The AI service returned an incomplete resume analysis response. Please try again.');
      }

      setProcessingStage('preparing');

      let uploadedStorageUrl = '';
      if (attachFileToStorage && userProfile?.uid && activeFile?.file) {
        try {
          const safeStorageName = getSafeFileName(activeFile.fileName, 'resume').replace(
            /[^a-zA-Z0-9._-]/g,
            '_'
          );
          const storageRef = ref(
            storage,
            `resumes/${userProfile.uid}/${Date.now()}_${safeStorageName}`
          );
          await uploadBytes(storageRef, activeFile.file);
          uploadedStorageUrl = await getDownloadURL(storageRef);
        } catch {
          // Storage rules may restrict client write; analysis still succeeds
        }
      }

      const resolvedFileName = getSafeFileName(
        fileName || activeFile?.fileName,
        'Pasted_Resume.txt'
      ).slice(0, 200);

      const recordPayload: Omit<ResumeAnalysisRecord, 'id'> = {
        uid: userProfile?.uid || 'anon',
        fileName: resolvedFileName,
        ...(activeFormat ? { fileFormat: activeFormat.slice(0, 20) } : {}),
        ...(fileSizeBytes !== undefined ? { fileSizeBytes: Math.max(0, Math.round(fileSizeBytes)) } : {}),
        ...(extractionMethod ? { extractionMethod: extractionMethod.slice(0, 40) } : {}),
        ...(uploadedStorageUrl ? { storageUrl: uploadedStorageUrl.slice(0, 1000) } : {}),
        ...(targetRole.trim() ? { targetRole: targetRole.trim().slice(0, 120) } : {}),
        ...(res.personalDetails ? { personalDetails: res.personalDetails } : {}),
        overallScore: Number(res.overallScore) || 0,
        technicalSkillScore: Number(res.technicalSkillScore) || 0,
        educationScore: Number(res.educationScore) || 0,
        projectExperienceScore: Number(res.projectExperienceScore) || 0,
        atsAssessment: (res.atsAssessment || '').slice(0, 1800),
        qualificationsSummary: (res.qualificationsSummary || '').slice(0, 1800),
        ...(res.careerObjectives ? { careerObjectives: res.careerObjectives.slice(0, 1200) } : {}),
        technicalSkills: (res.technicalSkills || []).slice(0, 50),
        softSkills: (res.softSkills || []).slice(0, 30),
        ...(res.workExperience?.length ? { workExperience: res.workExperience.slice(0, 25) } : {}),
        certifications: (res.certifications || []).slice(0, 30),
        ...(res.achievements?.length ? { achievements: res.achievements.slice(0, 25) } : {}),
        projectsAndInternships: (res.projectsAndInternships || []).slice(0, 30),
        ...(res.strengths?.length ? { strengths: res.strengths.slice(0, 20) } : {}),
        ...(res.weaknesses?.length ? { weaknesses: res.weaknesses.slice(0, 20) } : {}),
        ...(res.weakSections?.length ? { weakSections: res.weakSections.slice(0, 20) } : {}),
        missingSkills: (res.missingSkills || []).slice(0, 30),
        suggestions: (res.suggestions || []).slice(0, 30),
        ...(res.formattingRecommendations?.length
          ? { formattingRecommendations: res.formattingRecommendations.slice(0, 20) }
          : {}),
        recommendedJobRoles: (res.recommendedJobRoles || []).slice(0, 20),
        improvedSummary: (res.improvedSummary || '').slice(0, 2500),
        keywords: (res.keywords || []).slice(0, 40),
        ...(res.jobDescriptionMatch ? { jobDescriptionMatch: res.jobDescriptionMatch } : {}),
        isDemo: false,
      };

      let savedId = `local_${Date.now()}`;
      if (saveToHistory && userProfile?.uid) {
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
      if (!isMountedRef.current) return;

      setNotice(null);
      setCurrentReport(fullRecord);
      if (saveToHistory) {
        setHistory((prev) => [fullRecord, ...prev]);
      }
      toast({
        title: res.cached ? 'Analysis retrieved from cache' : 'Resume analysis complete',
        description: `Readiness score: ${res.overallScore}/100`,
        type: 'success',
      });
    } catch (err) {
      if (!isMountedRef.current) return;
      const mapped = mapApiErrorToNotice(err, 'Resume analysis could not be completed.');
      setNotice(mapped);
    } finally {
      analyzeInFlightRef.current = false;
      if (isMountedRef.current) {
        setAnalyzing(false);
        setProcessingStage('idle');
      }
    }
  };

  const handleAnalyze = (e: FormEvent) => {
    e.preventDefault();
    void executeAnalyze();
  };

  const handleDeleteHistory = async (item: ResumeAnalysisRecord) => {
    const ok = await confirm({
      title: 'Delete resume analysis?',
      message: `Remove "${item.fileName}" (${item.overallScore}/100) from your analysis history?`,
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!ok) return;
    try {
      if (!item.id.startsWith('local_')) {
        await deleteDoc(doc(db, 'resume_analyses', item.id));
      }
      const next = history.filter((h) => h.id !== item.id);
      setHistory(next);
      if (currentReport?.id === item.id) {
        setCurrentReport(next[0] || null);
      }
      toast({ title: 'Analysis deleted', type: 'info' });
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `resume_analyses/${item.id}`);
    }
  };

  const handleCopySummary = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 2000);
    } catch {
      toast({
        title: 'Copy failed',
        description: 'Select and copy the summary manually.',
        type: 'info',
      });
    }
  };

  return (
    <AppShell
      title="AI Resume Analyzer"
      subtitle="Multi-format extraction (PDF, scanned PDF, images, DOCX, DOC, TXT, RTF, ODT) with structured AI intelligence"
    >
      <div className="mb-6 rounded-2xl border border-blue-200 dark:border-blue-900/50 bg-blue-50/70 dark:bg-blue-950/30 p-4 flex items-start gap-3">
        <Info className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
        <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
          <strong>Scoring Transparency:</strong> Resume scores evaluate formatting clarity, structured experience evidence, and keyword coverage against your target role or job description. They are advisory indicators and not an official or employer-specific Applicant Tracking System (ATS) score.
        </p>
      </div>

      {/* User-Friendly Status / Rate-Limit / Quota / Error Banner */}
      {notice && (
        <div
          role="status"
          className={`mb-6 rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm ${
            notice.tone === 'warning'
              ? 'border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200'
              : notice.tone === 'quota'
                ? 'border-indigo-200 dark:border-indigo-900/60 bg-indigo-50 dark:bg-indigo-950/30 text-indigo-900 dark:text-indigo-200'
                : notice.tone === 'info'
                  ? 'border-blue-200 dark:border-blue-900/60 bg-blue-50 dark:bg-blue-950/30 text-blue-900 dark:text-blue-200'
                  : 'border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 text-rose-800 dark:text-rose-200'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {notice.tone === 'warning' ? (
              <Clock className="w-5 h-5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
            ) : notice.tone === 'quota' ? (
              <Info className="w-5 h-5 shrink-0 mt-0.5 text-indigo-600 dark:text-indigo-400" />
            ) : notice.tone === 'info' ? (
              <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-blue-600 dark:text-blue-400" />
            ) : (
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
            )}
            <div>
              <p className="leading-relaxed">{notice.message}</p>
              {notice.countdownSeconds !== undefined && notice.countdownSeconds > 0 && (
                <p className="text-xs opacity-80 mt-1 font-mono">
                  Automatic retry in {notice.countdownSeconds}s...
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
            {notice.retryable && !analyzing && resumeText.trim().length >= 40 && (
              <button
                type="button"
                onClick={() => void executeAnalyze()}
                className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold hover:opacity-90"
              >
                Retry Analysis
              </button>
            )}
            {activeFile?.status === 'error' && activeFile.retryableError && !isAnyExtracting && (
              <button
                type="button"
                onClick={() => void extractSingleFile(activeFile.id, activeFile.file, activeFile)}
                className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold hover:opacity-90"
              >
                Retry Extraction
              </button>
            )}
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="p-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/10"
              aria-label="Dismiss notice"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-6">
        {/* Upload & Input Form */}
        <div className="lg:col-span-5 space-y-6">
          <form
            onSubmit={handleAnalyze}
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 shadow-sm"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold">Upload Resume & Target Role</h2>
              {(queuedFiles.length > 0 || resumeText.trim().length > 0) && (
                <button
                  type="button"
                  disabled={analyzing || isAnyExtracting}
                  onClick={handleResetAnalyzer}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-blue-600 disabled:opacity-40"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Analyze Another
                </button>
              )}
            </div>

            {/* Drag-and-drop Upload Zone */}
            <div
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              onClick={() => {
                if (analyzing || isAnyExtracting) return;
                replaceTargetIdRef.current = null;
                fileInputRef.current?.click();
              }}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  if (analyzing || isAnyExtracting) return;
                  replaceTargetIdRef.current = null;
                  fileInputRef.current?.click();
                }
              }}
              className={`rounded-2xl border-2 border-dashed p-5 text-center transition-all ${
                analyzing || isAnyExtracting
                  ? 'cursor-not-allowed opacity-70 border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/40'
                  : isDragging
                    ? 'cursor-pointer border-blue-600 bg-blue-50/80 dark:bg-blue-950/40'
                    : 'cursor-pointer border-slate-200 dark:border-slate-700 hover:border-blue-500 bg-slate-50/40 dark:bg-slate-950/40'
              }`}
            >
              {isAnyExtracting ? (
                <Loader2 className="w-7 h-7 text-blue-600 mx-auto mb-2 animate-spin" />
              ) : (
                <Upload className="w-7 h-7 text-blue-600 mx-auto mb-2" />
              )}
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                {processingStage !== 'idle' && (processingStage === 'uploading' || processingStage === 'extracting')
                  ? STAGE_MESSAGES[processingStage]
                  : 'Drag & drop or click to upload resume'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
                <strong>PDF:</strong> .pdf (selectable & scanned) ·{' '}
                <strong>Images:</strong> .jpg, .jpeg, .png, .webp, .bmp, .tiff ·{' '}
                <strong>Docs:</strong> .doc, .docx, .txt, .rtf, .odt
              </p>
              <p className="text-[11px] text-slate-400 mt-1">
                Maximum 10 MB per file · Select one file or multiple scanned pages
              </p>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                disabled={analyzing || isAnyExtracting}
                accept={ACCEPT_ATTR}
                onChange={handleFileInputChange}
                className="sr-only"
              />
            </div>

            {/* Queued Files List + Preview */}
            {queuedFiles.length > 0 && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    Uploaded File{queuedFiles.length > 1 ? `s (${queuedFiles.length})` : ''}
                  </span>
                  {queuedFiles.length > 1 && (
                    <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-600 dark:text-slate-300">
                      <input
                        type="checkbox"
                        checked={combineMultipleFiles}
                        onChange={(e) => setCombineMultipleFiles(e.target.checked)}
                        className="rounded border-slate-300 text-blue-600"
                      />
                      <Layers className="w-3.5 h-3.5 text-indigo-600" />
                      <span>Combine all into one resume</span>
                    </label>
                  )}
                </div>

                <div className="space-y-2">
                  {queuedFiles.map((qf) => {
                    const isActive = !combineMultipleFiles && activeFile?.id === qf.id;
                    return (
                      <div
                        key={qf.id}
                        onClick={() => {
                          if (!combineMultipleFiles) setSelectedFileId(qf.id);
                        }}
                        className={`rounded-xl border p-3 transition-colors ${
                          isActive
                            ? 'border-blue-500 bg-blue-50/50 dark:bg-blue-950/25'
                            : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50'
                        } ${!combineMultipleFiles ? 'cursor-pointer' : ''}`}
                      >
                        <div className="flex items-start gap-3">
                          {qf.previewUrl && qf.previewType === 'image' ? (
                            <img
                              src={qf.previewUrl}
                              alt={`Preview of ${qf.fileName}`}
                              className="w-12 h-14 object-cover rounded-lg border border-slate-200 dark:border-slate-700 shrink-0 bg-white"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-100 dark:border-indigo-900 flex items-center justify-center shrink-0">
                              {qf.category === 'pdf' ? (
                                <FileText className="w-5 h-5 text-blue-600" />
                              ) : qf.category === 'image' ? (
                                <FileImage className="w-5 h-5 text-indigo-600" />
                              ) : (
                                <FileSpreadsheet className="w-5 h-5 text-violet-600" />
                              )}
                            </div>
                          )}

                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                                {qf.fileName}
                              </p>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  disabled={analyzing || isAnyExtracting}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    triggerReplaceFile(qf.id);
                                  }}
                                  className="px-2 py-0.5 text-[11px] font-medium text-blue-600 hover:bg-blue-100/70 dark:hover:bg-blue-900/40 rounded disabled:opacity-40"
                                >
                                  Replace
                                </button>
                                <button
                                  type="button"
                                  disabled={analyzing || isAnyExtracting}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    removeQueuedFile(qf.id);
                                  }}
                                  className="p-1 text-slate-400 hover:text-rose-600 rounded disabled:opacity-40"
                                  title="Remove file"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 mt-0.5">
                              <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">
                                {qf.formatLabel || formatExtensionLabel(qf.extension, 'FILE')}
                              </span>
                              <span>·</span>
                              <span className="font-mono">{formatFileSize(qf.sizeBytes)}</span>
                              {qf.extractionMethod && (
                                <>
                                  <span>·</span>
                                  <span className="text-blue-600 dark:text-blue-400 font-medium">
                                    {EXTRACTION_METHOD_LABELS[qf.extractionMethod] || qf.extractionMethod}
                                  </span>
                                </>
                              )}
                            </div>

                            {qf.status === 'uploading' && (
                              <p className="text-[11px] text-blue-600 mt-1 flex items-center gap-1">
                                <Loader2 className="w-3 h-3 animate-spin" />
                                Uploading resume...
                              </p>
                            )}
                            {qf.status === 'extracting' && (
                              <p className="text-[11px] text-blue-600 mt-1 flex items-center gap-1">
                                <Loader2 className="w-3 h-3 animate-spin" />
                                Extracting resume information...
                              </p>
                            )}
                            {qf.status === 'ready' && qf.warnings.length > 0 && (
                              <p className="text-[11px] text-amber-700 dark:text-amber-400 mt-1">
                                {qf.warnings[0]}
                              </p>
                            )}
                            {qf.status === 'error' && qf.errorMessage && (
                              <div className="mt-1 flex items-center justify-between gap-2">
                                <p className="text-[11px] text-amber-700 dark:text-amber-400">
                                  {qf.errorMessage}
                                </p>
                                {qf.retryableError && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      void extractSingleFile(qf.id, qf.file, qf);
                                    }}
                                    className="text-[11px] font-semibold text-blue-600 hover:underline shrink-0"
                                  >
                                    Retry
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Uploaded File Preview */}
                {activeFile && !combineMultipleFiles && (activeFile.previewUrl || activeFile.extractedText) && (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60 p-3 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-700 dark:text-slate-300 truncate">
                        Preview: {activeFile.fileName} ({activeFile.formatLabel})
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowFilePreview((v) => !v)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 hover:underline shrink-0"
                      >
                        {showFilePreview ? (
                          <>
                            <EyeOff className="w-3.5 h-3.5" />
                            Hide
                          </>
                        ) : (
                          <>
                            <Eye className="w-3.5 h-3.5" />
                            Show
                          </>
                        )}
                      </button>
                    </div>
                    {showFilePreview && (
                      activeFile.previewType === 'image' && activeFile.previewUrl ? (
                        <img
                          src={activeFile.previewUrl}
                          alt={`Full preview of ${activeFile.fileName}`}
                          className="w-full max-h-56 object-contain rounded-lg border border-slate-200 dark:border-slate-800 bg-white"
                        />
                      ) : activeFile.previewType === 'pdf' && activeFile.previewUrl ? (
                        <iframe
                          title={`PDF Preview: ${activeFile.fileName}`}
                          src={activeFile.previewUrl}
                          className="w-full h-56 rounded-lg border border-slate-200 dark:border-slate-800 bg-white"
                        />
                      ) : activeFile.extractedText ? (
                        <pre className="max-h-40 overflow-y-auto text-[11px] font-mono text-slate-600 dark:text-slate-300 whitespace-pre-wrap rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5">
                          {activeFile.extractedText.slice(0, 1200)}
                        </pre>
                      ) : null
                    )}
                  </div>
                )}
              </div>
            )}

            <div>
              <label className="block text-xs font-medium mb-1">Target Job Role (Optional)</label>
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
                Target Job Description (Optional — enables JD Match Scoring)
              </label>
              <textarea
                rows={3}
                value={targetJobDescription}
                onChange={(e) => setTargetJobDescription(e.target.value)}
                placeholder="Paste key responsibilities or job posting text to benchmark keyword & skill alignment..."
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-medium">
                  Extracted / Pasted Resume Text
                </label>
                {resumeText.trim().length > 0 && (
                  <span className="text-[11px] font-mono text-slate-400">
                    {resumeText.trim().length.toLocaleString()} chars
                  </span>
                )}
              </div>
              <textarea
                rows={7}
                value={resumeText}
                onChange={(e) => setResumeText(e.target.value)}
                placeholder="Upload any supported PDF, image, or document above—or paste resume text directly..."
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono leading-relaxed"
              />
            </div>

            {/* Persistence & Privacy Controls */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3 space-y-2 text-xs">
              <label className="flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={saveToHistory}
                  onChange={(e) => setSaveToHistory(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600"
                />
                <span>Save analysis report to my history</span>
              </label>
              {activeFile && (
                <label className="flex items-center gap-2 cursor-pointer text-slate-600 dark:text-slate-400">
                  <input
                    type="checkbox"
                    checked={attachFileToStorage}
                    onChange={(e) => setAttachFileToStorage(e.target.checked)}
                    className="rounded border-slate-300 text-blue-600"
                  />
                  <span>Also keep a private copy of the original uploaded file</span>
                </label>
              )}
            </div>

            <button
              type="submit"
              disabled={!canAnalyze}
              className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 transition-colors"
            >
              {analyzing || isAnyExtracting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  {processingStage !== 'idle'
                    ? processingStage === 'retrying'
                      ? 'Retrying Resume Analysis...'
                      : STAGE_MESSAGES[processingStage]
                    : 'Processing Resume...'}
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  Analyze Resume
                </>
              )}
            </button>
          </form>

          {history.length > 0 && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
              <h3 className="font-display text-sm font-semibold mb-3">
                Saved Analysis History ({history.length})
              </h3>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {history.map((item) => (
                  <div key={item.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => setCurrentReport(item)}
                      className={`text-left flex-1 min-w-0 hover:text-blue-600 ${
                        currentReport?.id === item.id ? 'font-semibold text-blue-600' : ''
                      }`}
                    >
                      <p className="truncate">
                        {item.fileName}
                        {formatExtensionLabel(item.fileFormat, '')
                          ? ` (${formatExtensionLabel(item.fileFormat, '')})`
                          : ''}
                        {item.isDemo ? ' · Demo' : ''}
                      </p>
                      {item.targetRole && (
                        <p className="text-[11px] text-slate-400 truncate">{item.targetRole}</p>
                      )}
                    </button>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono tabular-nums font-semibold">
                        {item.overallScore}/100
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleDeleteHistory(item)}
                        className="p-1 text-slate-400 hover:text-rose-600"
                        title="Delete analysis"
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

        {/* Analysis Dashboard */}
        <div className="lg:col-span-7">
          {analyzing ? (
            <div className="rounded-2xl border border-blue-200 dark:border-blue-900/50 bg-white dark:bg-slate-900 p-10 shadow-sm space-y-5">
              <div className="text-center">
                <Loader2 className="w-10 h-10 text-blue-600 mx-auto mb-3 animate-spin" />
                <h3 className="font-display text-base font-semibold">
                  {processingStage !== 'idle'
                    ? processingStage === 'retrying'
                      ? 'Automatic Retry in Progress'
                      : STAGE_MESSAGES[processingStage]
                    : 'Analyzing resume using AI...'}
                </h3>
                <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
                  {processingStage === 'retrying'
                    ? 'Our AI service is currently busy. Your uploaded resume is safe. We are retrying your analysis automatically.'
                    : 'Evaluating qualifications, technical and soft skills, work impact, missing keywords, and role alignment.'}
                </p>
              </div>

              <div className="max-w-sm mx-auto space-y-2 text-xs">
                {(
                  [
                    { key: 'uploading', label: 'Uploading resume...' },
                    { key: 'extracting', label: 'Extracting resume information...' },
                    { key: 'analyzing', label: 'Analyzing resume using AI...' },
                    { key: 'preparing', label: 'Preparing your analysis report...' },
                  ] as const
                ).map((step, idx) => {
                  const stageOrder = ['uploading', 'extracting', 'analyzing', 'preparing'];
                  const currentIdx = stageOrder.indexOf(
                    processingStage === 'retrying' ? 'analyzing' : processingStage
                  );
                  const completed = idx < currentIdx;
                  const active = idx === currentIdx;
                  return (
                    <div
                      key={step.key}
                      className={`flex items-center gap-2.5 px-3 py-2 rounded-xl border ${
                        active
                          ? 'border-blue-300 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/30 text-blue-800 dark:text-blue-200 font-semibold'
                          : completed
                            ? 'border-emerald-200 dark:border-emerald-900/40 bg-emerald-50/50 dark:bg-emerald-950/20 text-emerald-700 dark:text-emerald-300'
                            : 'border-slate-100 dark:border-slate-800 text-slate-400'
                      }`}
                    >
                      {completed ? (
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                      ) : active ? (
                        <Loader2 className="w-4 h-4 shrink-0 animate-spin" />
                      ) : (
                        <Clock className="w-4 h-4 shrink-0" />
                      )}
                      <span>{step.label}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : !currentReport ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-12 text-center shadow-sm">
              <FileText className="w-10 h-10 text-slate-300 dark:text-slate-700 mx-auto mb-3" />
              <h3 className="font-display text-base font-semibold">No resume analysis selected</h3>
              <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
                Upload a PDF, scanned PDF, image (.jpg, .png, .webp, .bmp, .tiff), or document (.doc, .docx, .txt, .rtf, .odt) to generate a complete evaluation report.
              </p>
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-6 shadow-sm">
              {/* Report Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
                <div className="min-w-0">
                  <p className="text-xs text-slate-500 truncate">
                    {currentReport.fileName}
                    {formatExtensionLabel(currentReport.fileFormat, '')
                      ? ` (${formatExtensionLabel(currentReport.fileFormat, '')})`
                      : ''}
                    {currentReport.extractionMethod
                      ? ` · ${EXTRACTION_METHOD_LABELS[currentReport.extractionMethod] || currentReport.extractionMethod}`
                      : ''}
                    {currentReport.targetRole ? ` · ${currentReport.targetRole}` : ''}
                    {currentReport.isDemo ? ' · Sample Demo Report' : ''}
                  </p>
                  <div className="flex items-baseline gap-2 mt-1">
                    <span className="font-mono text-4xl font-bold text-blue-600 tabular-nums">
                      {currentReport.overallScore}
                    </span>
                    <span className="text-sm text-slate-500">/ 100 General Readiness Score</span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => downloadResumeAnalysisPdf(currentReport)}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold whitespace-nowrap"
                  >
                    <Download className="w-4 h-4" />
                    Download Report (PDF)
                  </button>
                </div>
              </div>

              {/* Subscores */}
              <div className="grid sm:grid-cols-3 gap-4">
                {[
                  { label: 'Technical Skills', val: currentReport.technicalSkillScore },
                  { label: 'Education', val: currentReport.educationScore },
                  { label: 'Projects & Experience', val: currentReport.projectExperienceScore },
                ].map((sub) => (
                  <div
                    key={sub.label}
                    className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800"
                  >
                    <div className="flex justify-between text-xs mb-2">
                      <span className="text-slate-600 dark:text-slate-400">{sub.label}</span>
                      <span className="font-mono font-semibold tabular-nums">{sub.val}/100</span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-blue-600 rounded-full transition-all"
                        style={{ width: `${Math.min(100, Math.max(0, sub.val))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              {/* Candidate Details, Career Objective & Education */}
              {(currentReport.personalDetails ||
                currentReport.qualificationsSummary ||
                currentReport.careerObjectives) && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 space-y-3 text-xs">
                  {currentReport.personalDetails && (
                    <div>
                      <h3 className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5 mb-1">
                        <User className="w-3.5 h-3.5 text-blue-600" />
                        Candidate Information
                      </h3>
                      <p className="text-slate-600 dark:text-slate-300">
                        <strong>{currentReport.personalDetails.name}</strong> ·{' '}
                        {currentReport.personalDetails.email} ·{' '}
                        {currentReport.personalDetails.phone} ·{' '}
                        {currentReport.personalDetails.locationOrLinks}
                      </p>
                    </div>
                  )}
                  {currentReport.careerObjectives && (
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-white">Career Objectives</p>
                      <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                        {currentReport.careerObjectives}
                      </p>
                    </div>
                  )}
                  {currentReport.qualificationsSummary && (
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-white">
                        Education & Qualifications Analysis
                      </p>
                      <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                        {currentReport.qualificationsSummary}
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* Job Description Match */}
              {currentReport.jobDescriptionMatch && (
                <div className="rounded-xl border border-indigo-200 dark:border-indigo-900/50 bg-indigo-50/60 dark:bg-indigo-950/20 p-4 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-indigo-900 dark:text-indigo-200 flex items-center gap-1.5">
                      <Briefcase className="w-3.5 h-3.5" />
                      Target Job Description Alignment
                    </span>
                    <span className="font-mono font-bold text-indigo-700 dark:text-indigo-300">
                      {currentReport.jobDescriptionMatch.matchScore}/100
                    </span>
                  </div>
                  <p className="text-slate-700 dark:text-slate-300">
                    <strong>Matched:</strong>{' '}
                    {currentReport.jobDescriptionMatch.matchedRequirements.join(' · ') || 'None noted'}
                  </p>
                  <p className="text-amber-800 dark:text-amber-300">
                    <strong>Missing Keywords:</strong>{' '}
                    {currentReport.jobDescriptionMatch.missingKeywords.join(' · ') || 'None'}
                  </p>
                  <p className="text-slate-600 dark:text-slate-400">
                    {currentReport.jobDescriptionMatch.tailoringAdvice}
                  </p>
                </div>
              )}

              {/* Structure & Readability */}
              <div>
                <h3 className="font-display text-sm font-semibold mb-1.5">
                  Resume Structure & Readability Assessment
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {currentReport.atsAssessment}
                </p>
              </div>

              {/* Technical, Soft, Missing, Roles */}
              <div className="grid sm:grid-cols-2 gap-5 text-xs">
                <div>
                  <h4 className="font-semibold text-slate-900 dark:text-white mb-1.5">
                    Technical Skill Analysis
                  </h4>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    {currentReport.technicalSkills.join(' · ') || 'None detected'}
                  </p>
                </div>
                <div>
                  <h4 className="font-semibold text-slate-900 dark:text-white mb-1.5">
                    Soft Skill Analysis
                  </h4>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    {currentReport.softSkills.join(' · ') || 'None detected'}
                  </p>
                </div>
                <div>
                  <h4 className="font-semibold text-amber-700 dark:text-amber-400 mb-1.5">
                    Missing Skills
                  </h4>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    {currentReport.missingSkills.join(' · ') || 'None flagged'}
                  </p>
                </div>
                <div>
                  <h4 className="font-semibold text-indigo-700 dark:text-indigo-400 mb-1.5">
                    Recommended Job Roles
                  </h4>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    {currentReport.recommendedJobRoles.join(' · ') || 'Not generated'}
                  </p>
                </div>
              </div>

              {/* Work Experience & Projects / Internships */}
              {((currentReport.workExperience?.length ?? 0) > 0 ||
                (currentReport.projectsAndInternships?.length ?? 0) > 0) && (
                <div className="grid sm:grid-cols-2 gap-5 text-xs">
                  {currentReport.workExperience && currentReport.workExperience.length > 0 && (
                    <div>
                      <h4 className="font-semibold text-slate-900 dark:text-white mb-1.5">
                        Work Experience
                      </h4>
                      <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-300">
                        {currentReport.workExperience.map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {currentReport.projectsAndInternships &&
                    currentReport.projectsAndInternships.length > 0 && (
                      <div>
                        <h4 className="font-semibold text-slate-900 dark:text-white mb-1.5">
                          Project & Internship Evaluation
                        </h4>
                        <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-300">
                          {currentReport.projectsAndInternships.map((p, i) => (
                            <li key={i}>{p}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                </div>
              )}

              {/* Certifications & Achievements */}
              {((currentReport.certifications?.length ?? 0) > 0 ||
                (currentReport.achievements?.length ?? 0) > 0) && (
                <div className="grid sm:grid-cols-2 gap-5 text-xs">
                  {currentReport.certifications && currentReport.certifications.length > 0 && (
                    <div>
                      <h4 className="font-semibold text-slate-900 dark:text-white mb-1.5">
                        Certifications
                      </h4>
                      <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-300">
                        {currentReport.certifications.map((c, i) => (
                          <li key={i}>{c}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {currentReport.achievements && currentReport.achievements.length > 0 && (
                    <div>
                      <h4 className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5 mb-1.5">
                        <Award className="w-3.5 h-3.5 text-indigo-600" />
                        Achievements & Honors
                      </h4>
                      <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-300">
                        {currentReport.achievements.map((a, i) => (
                          <li key={i}>{a}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              {/* Strengths, Weaknesses & Weak Sections */}
              {((currentReport.strengths?.length ?? 0) > 0 ||
                (currentReport.weaknesses?.length ?? 0) > 0 ||
                (currentReport.weakSections?.length ?? 0) > 0) && (
                <div className="grid sm:grid-cols-2 gap-5 text-xs">
                  {currentReport.strengths && currentReport.strengths.length > 0 && (
                    <div className="rounded-xl border border-emerald-200/80 dark:border-emerald-900/40 bg-emerald-50/40 dark:bg-emerald-950/15 p-3.5">
                      <h4 className="font-semibold text-emerald-800 dark:text-emerald-300 mb-1.5">
                        Key Strengths
                      </h4>
                      <ul className="space-y-1 text-slate-700 dark:text-slate-300 list-disc pl-4">
                        {currentReport.strengths.map((s, i) => (
                          <li key={i}>{s}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {((currentReport.weaknesses?.length ?? 0) > 0 ||
                    (currentReport.weakSections?.length ?? 0) > 0) && (
                    <div className="rounded-xl border border-amber-200/80 dark:border-amber-900/40 bg-amber-50/40 dark:bg-amber-950/15 p-3.5 space-y-2.5">
                      {currentReport.weaknesses && currentReport.weaknesses.length > 0 && (
                        <div>
                          <h4 className="font-semibold text-amber-800 dark:text-amber-300 mb-1">
                            Weaknesses & Content Gaps
                          </h4>
                          <ul className="space-y-1 text-slate-700 dark:text-slate-300 list-disc pl-4">
                            {currentReport.weaknesses.map((w, i) => (
                              <li key={i}>{w}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {currentReport.weakSections && currentReport.weakSections.length > 0 && (
                        <div>
                          <h4 className="font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1 mb-1">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Weak Sections
                          </h4>
                          <ul className="space-y-1 text-slate-700 dark:text-slate-300 list-disc pl-4">
                            {currentReport.weakSections.map((ws, i) => (
                              <li key={i}>{ws}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Improved Professional Summary */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <h4 className="text-xs font-semibold text-slate-900 dark:text-white">
                    Professional Resume Summary
                  </h4>
                  <button
                    type="button"
                    onClick={() => void handleCopySummary(currentReport.improvedSummary)}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 hover:text-blue-700"
                  >
                    {copiedSummary ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Copy Summary
                      </>
                    )}
                  </button>
                </div>
                <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800">
                  {currentReport.improvedSummary}
                </p>
              </div>

              {/* Job-Specific Keyword Suggestions */}
              <div>
                <h4 className="text-xs font-semibold text-slate-900 dark:text-white mb-1.5">
                  Job-Specific Keyword Suggestions
                </h4>
                <p className="text-xs font-mono text-slate-600 dark:text-slate-300 leading-relaxed">
                  {currentReport.keywords.join(' · ')}
                </p>
              </div>

              {/* Formatting Recommendations & Improvement Suggestions */}
              {currentReport.formattingRecommendations &&
                currentReport.formattingRecommendations.length > 0 && (
                  <div>
                    <h4 className="text-xs font-semibold text-slate-900 dark:text-white mb-2">
                      Resume Formatting Recommendations
                    </h4>
                    <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                      {currentReport.formattingRecommendations.map((rec, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <CheckCircle2 className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                          <span>{rec}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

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
