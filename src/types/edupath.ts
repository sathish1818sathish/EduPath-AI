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
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AdmissionCourseMatch {
  courseName: string;
  degreeLevel: string;
  durationGuidance: string;
  fitReason: string;
  typicalPrerequisites: string;
}

export interface AdmissionCollegeMatch {
  institutionName: string;
  location: string;
  institutionType: 'Government' | 'Private' | 'Public-Private';
  availableCourses: string[];
  eligibilityRequirement: string;
  estimatedFeeGuidance: string;
  dataConfidenceNote: string;
  matchRationale: string;
}

export interface AdmissionScholarshipItem {
  programName: string;
  category: 'Merit-Based' | 'Need-Based' | 'Government Scheme' | 'Institutional Aid';
  eligibilityGuidance: string;
  verificationNote: string;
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
  missingInformation?: string[];
  requiredDocuments: string[];
  recommendedCourses?: AdmissionCourseMatch[];
  recommendedColleges: AdmissionCollegeMatch[];
  scholarshipGuidance?: AdmissionScholarshipItem[];
  applicationPreparationSteps?: string[];
  disclaimer: string;
  cached?: boolean;
  analysisTimeMs?: number;
}

export interface AdmissionProfileRecord {
  id: string;
  uid: string;
  name: string;
  age?: number;
  qualification: string;
  previousMarks?: string;
  percentageOrCgpa?: string;
  preferredCourse: string;
  preferredLocation?: string;
  budget?: string;
  collegePreference?: 'government' | 'private' | 'either';
  entranceExamDetails?: string;
  analysis?: AdmissionAnalysis;
  savedColleges?: string[];
  savedCourses?: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PerformancePredictionRecord {
  id: string;
  uid: string;
  studentName: string;
  previousSemesterScore?: number;
  internalAssessmentScore?: number;
  attendancePercentage?: number;
  assignmentCompletion?: number;
  studyHoursPerWeek?: number;
  baselinePredictedScore: number;
  expectedCategory: string;
  riskLevel: 'Low Risk' | 'Moderate Risk' | 'Elevated Risk';
  methodologyNote?: string;
  riskIndicators?: string[];
  subjectStrengths?: string[];
  weakSubjects?: string[];
  improvementSuggestions?: string[];
  subjectForecasts?: {
    subject: string;
    currentAverage: number;
    projectedScore: number;
    status: string;
  }[];
  subjects?: {
    subject: string;
    internalMarks: number;
    previousMarks: number;
    maxMarks: number;
  }[];
  historicalSemesters?: { semesterLabel: string; score: number }[];
  createdAt?: unknown;
}

export interface ResumeAnalysisRecord {
  id: string;
  uid: string;
  fileName: string;
  fileFormat?: string;
  fileSizeBytes?: number;
  extractionMethod?: string;
  storageUrl?: string;
  targetRole?: string;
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
  qualificationsSummary?: string;
  careerObjectives?: string;
  technicalSkills: string[];
  softSkills: string[];
  workExperience?: string[];
  certifications?: string[];
  achievements?: string[];
  projectsAndInternships?: string[];
  strengths?: string[];
  weaknesses?: string[];
  weakSections?: string[];
  missingSkills: string[];
  suggestions: string[];
  formattingRecommendations?: string[];
  recommendedJobRoles: string[];
  improvedSummary: string;
  keywords: string[];
  jobDescriptionMatch?: {
    matchScore: number;
    matchedRequirements: string[];
    missingKeywords: string[];
    tailoringAdvice: string;
  };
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
  recommendedCertifications?: string[];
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
  createdAt?: unknown;
  updatedAt?: unknown;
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

export interface DailyLearningTask {
  dayBlock: string;
  focus: string;
  task: string;
  durationMinutes: number;
}

export interface WeeklyLearningPlan {
  weekRange: string;
  focusTheme: string;
  targets: string[];
}

export interface WeeklyAssessmentItem {
  weekLabel: string;
  assessmentTask: string;
  passingCriteria: string;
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
  overview?: string;
  dailyStudyPlan?: string;
  dailyTasks?: DailyLearningTask[];
  weeklyPlans?: WeeklyLearningPlan[];
  weeklyGoals?: string[];
  weeklyAssessments?: WeeklyAssessmentItem[];
  stages: RoadmapStage[];
  streakDays?: number;
  completionPercentage: number;
  isDemo?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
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
  createdAt?: unknown;
  updatedAt?: unknown;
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
