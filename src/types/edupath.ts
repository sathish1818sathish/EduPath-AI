export type UserRole = 'student' | 'admin';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  photoURL?: string;
  studentId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SubjectMark {
  subject: string;
  code?: string;
  internalMarks: number;
  externalMarks: number;
  maxMarks: number;
}

export interface StudentRecord {
  id: string;
  studentCode: string;
  uid?: string;
  name: string;
  email: string;
  phone?: string;
  department: string;
  course: string;
  semester: number;
  academicYear: string;
  dateOfJoining?: string;
  attendance: number;
  cgpa: number;
  assignmentCompletion?: number;
  studyHoursPerWeek?: number;
  subjectMarks?: SubjectMark[];
  skills?: string[];
  careerInterests?: string[];
  isDemo?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DepartmentRecord {
  id: string;
  name: string;
  code: string;
  head?: string;
  totalSeats?: number;
}

export interface CourseRecord {
  id: string;
  name: string;
  code: string;
  departmentId?: string;
  departmentName: string;
  durationSemesters: number;
  totalCredits?: number;
}

export interface SubjectRecord {
  id: string;
  name: string;
  code: string;
  courseName?: string;
  semester: number;
  credits: number;
  maxMarks: number;
}

export interface AttendanceRecord {
  id: string;
  studentId: string;
  uid?: string;
  studentName: string;
  subjectName: string;
  date: string;
  status: 'present' | 'absent' | 'late';
  semester: number;
}

export interface AcademicRecord {
  id: string;
  studentId: string;
  uid?: string;
  studentName: string;
  semester: number;
  academicYear: string;
  sgpa: number;
  internalAverage?: number;
  attendance?: number;
  assignmentCompletion?: number;
  studyHoursPerWeek?: number;
  subjects?: SubjectMark[];
}

export interface AdmissionAnalysis {
  eligibilityStatus: 'Likely Eligible' | 'Conditionally Eligible' | 'Needs Prerequisite Review';
  eligibilitySummary: string;
  criteriaComparison: {
    criterion: string;
    studentStanding: string;
    generalBenchmark: string;
    met: boolean;
  }[];
  eligibilityGaps: string[];
  requiredDocuments: string[];
  recommendedColleges: {
    institutionName: string;
    location: string;
    institutionType: 'Government' | 'Private' | 'Public-Private';
    availableCourses: string[];
    eligibilityRequirement: string;
    estimatedFeeGuidance: string;
    dataConfidenceNote: string;
    matchRationale: string;
  }[];
  disclaimer: string;
}

export interface ResumeAnalysisRecord {
  id: string;
  uid: string;
  fileName: string;
  storageUrl?: string;
  overallScore: number;
  technicalSkillScore: number;
  educationScore: number;
  projectExperienceScore: number;
  atsAssessment: string;
  technicalSkills: string[];
  softSkills: string[];
  missingSkills: string[];
  suggestions: string[];
  recommendedJobRoles: string[];
  improvedSummary: string;
  keywords: string[];
  isDemo?: boolean;
  createdAt?: unknown;
}

export interface CareerRecommendationItem {
  careerTitle: string;
  compatibilityScore: number;
  scoreCalculationBreakdown: string;
  whyItMatches: string;
  requiredTechnicalSkills: string[];
  requiredSoftSkills: string[];
  missingSkills: string[];
  suggestedProjects: string[];
  learningResources: string[];
  entryLevelOpportunities: string[];
  developmentRoadmap: string[];
}

export interface CareerRecommendationRecord {
  id: string;
  uid: string;
  targetIndustries?: string[];
  recommendations: CareerRecommendationItem[];
  savedCareers?: string[];
  isDemo?: boolean;
}

export interface RoadmapTopic {
  id: string;
  title: string;
  completed: boolean;
}

export interface RoadmapStage {
  stageNumber: number;
  title: string;
  estimatedDuration: string;
  objectives: string[];
  topics: RoadmapTopic[];
  recommendedResources: string[];
  practicalAssignment: string;
  miniProject: string;
}

export interface LearningRoadmapRecord {
  id: string;
  uid: string;
  targetCareer: string;
  qualification?: string;
  skillLevel?: 'Beginner' | 'Intermediate' | 'Advanced';
  hoursPerDay?: number;
  durationWeeks?: number;
  learningPreference?: string;
  stages: RoadmapStage[];
  streakDays?: number;
  completionPercentage: number;
  isDemo?: boolean;
}

export interface InterviewQuestion {
  questionNumber: number;
  question: string;
  focusArea: string;
  expectedKeyPoints: string[];
}

export interface InterviewEvaluation {
  questionNumber: number;
  question: string;
  answer: string;
  technicalScore: number;
  communicationScore: number;
  overallScore: number;
  strengths: string[];
  weaknesses: string[];
  improvedAnswer: string;
  feedbackSummary: string;
}

export interface InterviewSessionRecord {
  id: string;
  uid: string;
  jobRole: string;
  experienceLevel?: string;
  difficulty?: 'Easy' | 'Medium' | 'Hard';
  category: string;
  totalQuestions?: number;
  questions?: InterviewQuestion[];
  evaluations?: InterviewEvaluation[];
  overallScore?: number;
  summary?: {
    overallScore: number;
    technicalKnowledgeAssessment: string;
    communicationAssessment: string;
    areasForImprovement: string[];
    recommendedPreparationTopics: string[];
  };
  status: 'in_progress' | 'completed';
  isDemo?: boolean;
}

export interface NotificationItem {
  id: string;
  uid: string;
  title: string;
  message: string;
  category?: 'academic' | 'ai' | 'admission' | 'system';
  read: boolean;
  link?: string;
  createdAt?: unknown;
}
