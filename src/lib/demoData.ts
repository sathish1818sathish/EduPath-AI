import { doc, getDoc, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type {
  AcademicRecord,
  AttendanceRecord,
  CareerRecommendationRecord,
  CourseRecord,
  DepartmentRecord,
  InterviewSessionRecord,
  LearningRoadmapRecord,
  ResumeAnalysisRecord,
  StudentRecord,
  SubjectRecord,
} from '../types/edupath';

export const DEMO_DEPARTMENTS: Omit<DepartmentRecord, 'id'>[] = [
  { name: 'Computer Science & Engineering', code: 'CSE', head: 'Dr. Kavita Nair', totalSeats: 180 },
  { name: 'Data Science & AI', code: 'DSAI', head: 'Dr. Rohan Kulkarni', totalSeats: 120 },
  { name: 'Electronics & Communication', code: 'ECE', head: 'Dr. Meera Iyer', totalSeats: 120 },
  { name: 'Mechanical Engineering', code: 'MECH', head: 'Prof. Arvind Menon', totalSeats: 90 },
  { name: 'Business & Management Analytics', code: 'BMA', head: 'Dr. Priya Deshmukh', totalSeats: 90 },
];

export const DEMO_COURSES: Omit<CourseRecord, 'id'>[] = [
  { name: 'B.Tech Computer Science', code: 'BT-CS', departmentName: 'Computer Science & Engineering', durationSemesters: 8, totalCredits: 160 },
  { name: 'B.Tech Artificial Intelligence & Data Science', code: 'BT-AIDS', departmentName: 'Data Science & AI', durationSemesters: 8, totalCredits: 160 },
  { name: 'B.Tech Electronics & VLSI', code: 'BT-ECE', departmentName: 'Electronics & Communication', durationSemesters: 8, totalCredits: 160 },
  { name: 'B.Tech Robotics & Automation', code: 'BT-MECH', departmentName: 'Mechanical Engineering', durationSemesters: 8, totalCredits: 158 },
  { name: 'BBA Business Analytics', code: 'BBA-BA', departmentName: 'Business & Management Analytics', durationSemesters: 6, totalCredits: 120 },
];

export const DEMO_SUBJECTS: Omit<SubjectRecord, 'id'>[] = [
  { name: 'Data Structures & Algorithms', code: 'CS301', courseName: 'B.Tech Computer Science', semester: 5, credits: 4, maxMarks: 100 },
  { name: 'Database Management Systems', code: 'CS302', courseName: 'B.Tech Computer Science', semester: 5, credits: 4, maxMarks: 100 },
  { name: 'Machine Learning Foundations', code: 'AI304', courseName: 'B.Tech Artificial Intelligence & Data Science', semester: 5, credits: 4, maxMarks: 100 },
  { name: 'Cloud & Distributed Systems', code: 'CS305', courseName: 'B.Tech Computer Science', semester: 6, credits: 3, maxMarks: 100 },
  { name: 'Computer Networks', code: 'CS303', courseName: 'B.Tech Computer Science', semester: 5, credits: 4, maxMarks: 100 },
  { name: 'Statistical Inference', code: 'DS202', courseName: 'B.Tech Artificial Intelligence & Data Science', semester: 4, credits: 4, maxMarks: 100 },
];

export const DEMO_STUDENTS: Omit<StudentRecord, 'id'>[] = [
  {
    studentCode: 'EDU-2026-001',
    name: 'Aarav Sharma',
    email: 'aarav.sharma@edupath.demo',
    phone: '+91 98201 11402',
    department: 'Computer Science & Engineering',
    course: 'B.Tech Computer Science',
    semester: 6,
    academicYear: '2025-26',
    dateOfJoining: '2023-08-14',
    attendance: 91,
    cgpa: 86.4,
    assignmentCompletion: 94,
    studyHoursPerWeek: 22,
    subjectMarks: [
      { subject: 'Data Structures & Algorithms', code: 'CS301', internalMarks: 27, externalMarks: 62, maxMarks: 100 },
      { subject: 'Database Management Systems', code: 'CS302', internalMarks: 26, externalMarks: 59, maxMarks: 100 },
      { subject: 'Machine Learning Foundations', code: 'AI304', internalMarks: 28, externalMarks: 61, maxMarks: 100 },
      { subject: 'Cloud & Distributed Systems', code: 'CS305', internalMarks: 25, externalMarks: 56, maxMarks: 100 },
      { subject: 'Computer Networks', code: 'CS303', internalMarks: 24, externalMarks: 57, maxMarks: 100 },
    ],
    skills: ['Python', 'TypeScript', 'React', 'SQL', 'Machine Learning', 'Docker'],
    careerInterests: ['AI Engineer', 'Full-Stack Developer'],
    isDemo: true,
  },
  {
    studentCode: 'EDU-2026-002',
    name: 'Diya Nair',
    email: 'diya.nair@edupath.demo',
    phone: '+91 98450 22319',
    department: 'Data Science & AI',
    course: 'B.Tech Artificial Intelligence & Data Science',
    semester: 6,
    academicYear: '2025-26',
    dateOfJoining: '2023-08-14',
    attendance: 94,
    cgpa: 89.2,
    assignmentCompletion: 96,
    studyHoursPerWeek: 26,
    subjectMarks: [
      { subject: 'Machine Learning Foundations', code: 'AI304', internalMarks: 29, externalMarks: 64, maxMarks: 100 },
      { subject: 'Statistical Inference', code: 'DS202', internalMarks: 28, externalMarks: 61, maxMarks: 100 },
      { subject: 'Database Management Systems', code: 'CS302', internalMarks: 27, externalMarks: 60, maxMarks: 100 },
      { subject: 'Data Structures & Algorithms', code: 'CS301', internalMarks: 26, externalMarks: 58, maxMarks: 100 },
    ],
    skills: ['Python', 'Pandas', 'PyTorch', 'SQL', 'Tableau', 'Statistics'],
    careerInterests: ['Data Scientist', 'Machine Learning Engineer'],
    isDemo: true,
  },
  {
    studentCode: 'EDU-2026-003',
    name: 'Kabir Verma',
    email: 'kabir.verma@edupath.demo',
    phone: '+91 97110 88214',
    department: 'Computer Science & Engineering',
    course: 'B.Tech Computer Science',
    semester: 4,
    academicYear: '2025-26',
    dateOfJoining: '2024-08-10',
    attendance: 69,
    cgpa: 58.5,
    assignmentCompletion: 62,
    studyHoursPerWeek: 10,
    subjectMarks: [
      { subject: 'Data Structures & Algorithms', code: 'CS301', internalMarks: 16, externalMarks: 38, maxMarks: 100 },
      { subject: 'Database Management Systems', code: 'CS302', internalMarks: 18, externalMarks: 41, maxMarks: 100 },
      { subject: 'Computer Networks', code: 'CS303', internalMarks: 17, externalMarks: 40, maxMarks: 100 },
    ],
    skills: ['HTML', 'CSS', 'JavaScript', 'Git'],
    careerInterests: ['Web Developer', 'Cybersecurity Analyst'],
    isDemo: true,
  },
  {
    studentCode: 'EDU-2026-004',
    name: 'Ananya Krishnan',
    email: 'ananya.k@edupath.demo',
    phone: '+91 99001 44120',
    department: 'Electronics & Communication',
    course: 'B.Tech Electronics & VLSI',
    semester: 6,
    academicYear: '2025-26',
    dateOfJoining: '2023-08-14',
    attendance: 88,
    cgpa: 81.0,
    assignmentCompletion: 89,
    studyHoursPerWeek: 19,
    subjectMarks: [
      { subject: 'Embedded Systems', code: 'EC301', internalMarks: 26, externalMarks: 57, maxMarks: 100 },
      { subject: 'Digital Signal Processing', code: 'EC304', internalMarks: 24, externalMarks: 54, maxMarks: 100 },
      { subject: 'Computer Networks', code: 'CS303', internalMarks: 25, externalMarks: 56, maxMarks: 100 },
    ],
    skills: ['Verilog', 'C++', 'Embedded C', 'MATLAB', 'Python'],
    careerInterests: ['Cloud Engineer', 'Embedded Systems Architect'],
    isDemo: true,
  },
  {
    studentCode: 'EDU-2026-005',
    name: 'Rohan Malhotra',
    email: 'rohan.m@edupath.demo',
    phone: '+91 98112 77341',
    department: 'Business & Management Analytics',
    course: 'BBA Business Analytics',
    semester: 4,
    academicYear: '2025-26',
    dateOfJoining: '2024-08-10',
    attendance: 84,
    cgpa: 76.8,
    assignmentCompletion: 86,
    studyHoursPerWeek: 16,
    subjectMarks: [
      { subject: 'Statistical Inference', code: 'DS202', internalMarks: 24, externalMarks: 53, maxMarks: 100 },
      { subject: 'Database Management Systems', code: 'CS302', internalMarks: 23, externalMarks: 52, maxMarks: 100 },
    ],
    skills: ['Excel', 'Power BI', 'SQL', 'Business Strategy', 'Communication'],
    careerInterests: ['Business Analyst', 'Data Analyst'],
    isDemo: true,
  },
  {
    studentCode: 'EDU-2026-006',
    name: 'Sneha Patel',
    email: 'sneha.patel@edupath.demo',
    phone: '+91 98980 55412',
    department: 'Data Science & AI',
    course: 'B.Tech Artificial Intelligence & Data Science',
    semester: 8,
    academicYear: '2025-26',
    dateOfJoining: '2022-08-18',
    attendance: 92,
    cgpa: 88.1,
    assignmentCompletion: 95,
    studyHoursPerWeek: 24,
    subjectMarks: [
      { subject: 'Machine Learning Foundations', code: 'AI304', internalMarks: 28, externalMarks: 63, maxMarks: 100 },
      { subject: 'Cloud & Distributed Systems', code: 'CS305', internalMarks: 27, externalMarks: 60, maxMarks: 100 },
    ],
    skills: ['Python', 'TensorFlow', 'NLP', 'AWS', 'FastAPI', 'Kubernetes'],
    careerInterests: ['Artificial Intelligence Engineer', 'Cloud Engineer'],
    isDemo: true,
  },
  {
    studentCode: 'EDU-2026-007',
    name: 'Vikramaditya Rao',
    email: 'vikram.rao@edupath.demo',
    phone: '+91 96501 33890',
    department: 'Mechanical Engineering',
    course: 'B.Tech Robotics & Automation',
    semester: 6,
    academicYear: '2025-26',
    dateOfJoining: '2023-08-14',
    attendance: 74,
    cgpa: 64.2,
    assignmentCompletion: 70,
    studyHoursPerWeek: 13,
    subjectMarks: [
      { subject: 'Kinematics & Robotics', code: 'ME301', internalMarks: 20, externalMarks: 45, maxMarks: 100 },
      { subject: 'Control Systems', code: 'ME304', internalMarks: 19, externalMarks: 44, maxMarks: 100 },
    ],
    skills: ['CAD', 'ROS2', 'Python', 'C++', 'SolidWorks'],
    careerInterests: ['Robotics Software Engineer', 'Automation Analyst'],
    isDemo: true,
  },
  {
    studentCode: 'EDU-2026-008',
    name: 'Meera Banerjee',
    email: 'meera.b@edupath.demo',
    phone: '+91 98300 61209',
    department: 'Computer Science & Engineering',
    course: 'B.Tech Computer Science',
    semester: 6,
    academicYear: '2025-26',
    dateOfJoining: '2023-08-14',
    attendance: 95,
    cgpa: 91.5,
    assignmentCompletion: 98,
    studyHoursPerWeek: 27,
    subjectMarks: [
      { subject: 'Data Structures & Algorithms', code: 'CS301', internalMarks: 29, externalMarks: 65, maxMarks: 100 },
      { subject: 'Cloud & Distributed Systems', code: 'CS305', internalMarks: 28, externalMarks: 62, maxMarks: 100 },
    ],
    skills: ['Go', 'TypeScript', 'React', 'PostgreSQL', 'Terraform', 'AWS'],
    careerInterests: ['Cloud Engineer', 'Software Developer'],
    isDemo: true,
  },
  {
    studentCode: 'EDU-2026-009',
    name: 'Arjun Reddy',
    email: 'arjun.reddy@edupath.demo',
    phone: '+91 99490 71822',
    department: 'Electronics & Communication',
    course: 'B.Tech Electronics & VLSI',
    semester: 4,
    academicYear: '2025-26',
    dateOfJoining: '2024-08-10',
    attendance: 71,
    cgpa: 61.3,
    assignmentCompletion: 68,
    studyHoursPerWeek: 12,
    subjectMarks: [
      { subject: 'Network Security', code: 'EC205', internalMarks: 18, externalMarks: 43, maxMarks: 100 },
      { subject: 'Computer Networks', code: 'CS303', internalMarks: 19, externalMarks: 42, maxMarks: 100 },
    ],
    skills: ['Linux', 'Networking', 'Wireshark', 'Python', 'Bash'],
    careerInterests: ['Cybersecurity Analyst', 'Network Engineer'],
    isDemo: true,
  },
  {
    studentCode: 'EDU-2026-010',
    name: 'Neha Joshi',
    email: 'neha.joshi@edupath.demo',
    phone: '+91 98220 90451',
    department: 'Business & Management Analytics',
    course: 'BBA Business Analytics',
    semester: 6,
    academicYear: '2025-26',
    dateOfJoining: '2023-08-14',
    attendance: 89,
    cgpa: 83.7,
    assignmentCompletion: 91,
    studyHoursPerWeek: 20,
    subjectMarks: [
      { subject: 'Product Design & UX', code: 'BA301', internalMarks: 27, externalMarks: 59, maxMarks: 100 },
      { subject: 'Statistical Inference', code: 'DS202', internalMarks: 25, externalMarks: 56, maxMarks: 100 },
    ],
    skills: ['Figma', 'User Research', 'SQL', 'Design Systems', 'Prototyping'],
    careerInterests: ['UI/UX Designer', 'Product Analyst'],
    isDemo: true,
  },
  {
    studentCode: 'EDU-2026-011',
    name: 'Siddharth Gupta',
    email: 'siddharth.g@edupath.demo',
    phone: '+91 98180 41902',
    department: 'Computer Science & Engineering',
    course: 'B.Tech Computer Science',
    semester: 8,
    academicYear: '2025-26',
    dateOfJoining: '2022-08-18',
    attendance: 86,
    cgpa: 79.4,
    assignmentCompletion: 88,
    studyHoursPerWeek: 18,
    subjectMarks: [
      { subject: 'Data Structures & Algorithms', code: 'CS301', internalMarks: 24, externalMarks: 56, maxMarks: 100 },
      { subject: 'Database Management Systems', code: 'CS302', internalMarks: 25, externalMarks: 54, maxMarks: 100 },
    ],
    skills: ['Java', 'Spring Boot', 'Microservices', 'Kafka', 'SQL'],
    careerInterests: ['Software Developer', 'Backend Engineer'],
    isDemo: true,
  },
  {
    studentCode: 'EDU-2026-012',
    name: 'Ishita Bose',
    email: 'ishita.bose@edupath.demo',
    phone: '+91 97480 12904',
    department: 'Data Science & AI',
    course: 'B.Tech Artificial Intelligence & Data Science',
    semester: 4,
    academicYear: '2025-26',
    dateOfJoining: '2024-08-10',
    attendance: 90,
    cgpa: 84.9,
    assignmentCompletion: 92,
    studyHoursPerWeek: 21,
    subjectMarks: [
      { subject: 'Statistical Inference', code: 'DS202', internalMarks: 26, externalMarks: 59, maxMarks: 100 },
      { subject: 'Machine Learning Foundations', code: 'AI304', internalMarks: 27, externalMarks: 58, maxMarks: 100 },
    ],
    skills: ['Python', 'R', 'SQL', 'Scikit-Learn', 'Data Visualization'],
    careerInterests: ['Data Analyst', 'Data Scientist'],
    isDemo: true,
  },
];

export const DEMO_RESUME_ANALYSIS: Omit<ResumeAnalysisRecord, 'id' | 'uid'> = {
  fileName: 'Sample_CS_Student_Resume.pdf',
  overallScore: 81,
  technicalSkillScore: 85,
  educationScore: 88,
  projectExperienceScore: 76,
  atsAssessment:
    'General Readiness Note (not an employer-specific ATS score): Clean single-column structure with clear technical section headings. Adding quantified latency/scale outcomes on projects and explicit cloud deployment keywords would strengthen recruiter keyword matching.',
  technicalSkills: ['Python', 'TypeScript', 'React', 'Node.js', 'SQL', 'Git', 'Docker'],
  softSkills: ['Technical Writing', 'Team Collaboration', 'Problem Solving'],
  missingSkills: ['Unit Testing (Jest/Pytest)', 'CI/CD Pipelines', 'System Design Documentation'],
  suggestions: [
    'Quantify project impact with measurable numbers (e.g., reduced query response time by 35%).',
    'Add a dedicated Testing & DevOps line in Technical Skills.',
    'Include live repository or demo links next to your top 2 capstone projects.',
  ],
  recommendedJobRoles: ['Software Developer', 'Full-Stack Engineer', 'Data Analyst'],
  improvedSummary:
    'Computer Science undergraduate (8.64 CGPA) specializing in TypeScript, React, Python, and scalable SQL backends. Built full-stack analytics tools and machine learning prototypes with clean REST APIs and automated validation.',
  keywords: ['TypeScript', 'React', 'Python', 'REST API', 'SQL', 'Docker', 'Agile'],
  personalDetails: {
    name: 'Sample CS Student',
    email: 'student.demo@edupath.ai',
    phone: '+91 98201 11402',
    locationOrLinks: 'Bengaluru, India · github.com/demo-student',
  },
  qualificationsSummary: 'B.Tech in Computer Science & Engineering (2022–2026) · 8.64 CGPA',
  certifications: ['AWS Certified Cloud Practitioner (In Progress)', 'Google Data Analytics Certificate'],
  projectsAndInternships: [
    'EduAnalytics Portal — React, TypeScript & PostgreSQL student insight tracker',
    'ML Study Assistant — Python & Scikit-Learn risk classification prototype',
  ],
  isDemo: true,
};

export const DEMO_CAREER_REC: Omit<CareerRecommendationRecord, 'id' | 'uid'> = {
  targetIndustries: ['Enterprise SaaS', 'AI & Analytics', 'Cloud Infrastructure'],
  savedCareers: ['Artificial Intelligence Engineer', 'Software Developer'],
  recommendations: [
    {
      careerTitle: 'Artificial Intelligence Engineer',
      compatibilityScore: 88,
      scoreCalculationBreakdown:
        'Technical Skills Match (40/45) + Academic ML Coursework (26/30) + Project Alignment (22/25) = 88/100',
      whyItMatches:
        'Strong foundation in Python, Machine Learning Foundations (89%), and full-stack TypeScript enables shipping end-to-end AI applications.',
      requiredTechnicalSkills: ['Python', 'LLM APIs', 'Vector Databases', 'FastAPI/Node.js', 'Evaluation Metrics'],
      requiredSoftSkills: ['Analytical Reasoning', 'Product Empathy', 'Clear Technical Communication'],
      missingSkills: ['RAG Pipeline Benchmarking', 'Model Latency Optimization'],
      suggestedProjects: [
        'Build an academic PDF knowledge retrieval assistant with citation verification.',
        'Create an automated code-review evaluation harness.',
      ],
      learningResources: ['Fast.ai Practical Deep Learning', 'DeepLearning.AI Short Courses', 'Hugging Face NLP Course'],
      recommendedCertifications: ['DeepLearning.AI Generative AI with LLMs', 'AWS Certified Machine Learning - Specialty'],
      entryLevelOpportunities: ['Junior AI Application Engineer', 'ML Solutions Intern', 'Associate Data & AI Developer'],
      developmentRoadmap: [
        'Master structured prompting & evaluation benchmarks',
        'Build 2 production-deployed full-stack AI apps',
        'Practice system design and applied ML interviews',
      ],
    },
    {
      careerTitle: 'Software Developer',
      compatibilityScore: 85,
      scoreCalculationBreakdown:
        'Technical Skills Match (39/45) + DSA & DBMS Standing (26/30) + Project Experience (20/25) = 85/100',
      whyItMatches:
        'Consistent high scores in Data Structures (89%) and DBMS (85%) paired with React & TypeScript experience.',
      requiredTechnicalSkills: ['TypeScript', 'React', 'Node.js', 'PostgreSQL', 'Automated Testing'],
      requiredSoftSkills: ['Code Review Etiquette', 'Debugging Discipline', 'Cross-team Collaboration'],
      missingSkills: ['Integration Testing', 'Distributed Caching (Redis)'],
      suggestedProjects: ['Build a multi-tenant student scheduling platform with role-based permissions.'],
      learningResources: ['Full Stack Open', 'System Design Primer', 'TypeScript Handbook'],
      recommendedCertifications: ['Meta Front-End / Back-End Developer Certificate', 'PostgreSQL Associate Certification'],
      entryLevelOpportunities: ['Software Development Engineer I', 'Full-Stack Graduate Trainee'],
      developmentRoadmap: [
        'Strengthen automated test coverage on existing repos',
        'Solve 120 medium DSA problems systematically',
        'Complete 3 full-stack mock technical interviews',
      ],
    },
  ],
  isDemo: true,
};

export const DEMO_LEARNING_ROADMAP: Omit<LearningRoadmapRecord, 'id' | 'uid'> = {
  targetCareer: 'Data Scientist',
  qualification: 'B.Tech Computer Science (Semester 6)',
  skillLevel: 'Intermediate',
  hoursPerDay: 2,
  durationWeeks: 12,
  learningPreference: 'Project-driven weekly milestones',
  overview:
    'A 12-week applied Data Science roadmap bridging intermediate Python and SQL into end-to-end machine learning experimentation, evaluation, and portfolio projects.',
  dailyStudyPlan:
    'Spend 60 minutes on concept review & guided coding, 45 minutes on applied datasets/SQL exercises, and 15 minutes logging takeaways in your study journal.',
  dailyTasks: [
    { dayBlock: 'Mon–Tue', focus: 'Core Theory & Syntax', task: 'Complete concept readings and 2 guided coding drills', durationMinutes: 60 },
    { dayBlock: 'Wed–Thu', focus: 'Dataset Practice', task: 'Solve real-world SQL/NumPy transformation exercises', durationMinutes: 75 },
    { dayBlock: 'Fri', focus: 'Mini-Project Sprint', task: 'Build and document weekly stage milestone code', durationMinutes: 90 },
    { dayBlock: 'Sat', focus: 'Assessment & Review', task: 'Take self-assessment quiz and refactor weak areas', durationMinutes: 60 },
  ],
  weeklyPlans: [
    { weekRange: 'Weeks 1–2', focusTheme: 'Python & Vectorized Computing', targets: ['Master NumPy vectorization', 'Ship CLI Grade Anomaly Detector'] },
    { weekRange: 'Weeks 3–4', focusTheme: 'Analytical SQL & Data Modeling', targets: ['Write CTE & window queries', 'Publish Retention SQL Notebook'] },
    { weekRange: 'Weeks 5–8', focusTheme: 'Supervised ML & Validation', targets: ['Compare tree ensembles', 'Deploy Academic Risk Classifier'] },
  ],
  weeklyGoals: [
    'Complete 100% of current stage topics and push code to GitHub weekly.',
    'Document assumptions, metrics, and error analysis for every mini-project.',
  ],
  weeklyAssessments: [
    { weekLabel: 'Week 2 Checkpoint', assessmentTask: 'Implement cosine similarity and z-score normalization without loops', passingCriteria: 'All unit assertions pass on sample dataset' },
    { weekLabel: 'Week 4 Checkpoint', assessmentTask: 'Write 5 analytical window-function SQL queries on cohort tables', passingCriteria: 'Correct output and <50ms query plan on test DB' },
    { weekLabel: 'Week 8 Checkpoint', assessmentTask: 'End-to-end cross-validated classification notebook with ROC-AUC report', passingCriteria: 'Zero data leakage & documented feature importance' },
  ],
  streakDays: 6,
  completionPercentage: 33,
  stages: [
    {
      stageNumber: 1,
      title: 'Python & Vectorized Computing',
      estimatedDuration: '2 Weeks',
      objectives: ['Write clean Pythonic data pipelines', 'Master NumPy broadcasting and memory efficiency'],
      topics: [
        { id: 'demo-s1-t1', title: 'Python Data Structures & Comprehensions', completed: true },
        { id: 'demo-s1-t2', title: 'NumPy Arrays & Linear Algebra Ops', completed: true },
        { id: 'demo-s1-t3', title: 'Clean Code & Virtual Environments', completed: true },
      ],
      recommendedResources: ['Official Python Docs', 'NumPy Quickstart Guide'],
      practicalAssignment: 'Implement matrix normalization and cosine similarity from scratch in NumPy.',
      miniProject: 'CLI Student Grade Anomaly Detector',
    },
    {
      stageNumber: 2,
      title: 'SQL & Relational Data Modeling',
      estimatedDuration: '2 Weeks',
      objectives: ['Write complex analytical queries', 'Use window functions and CTEs efficiently'],
      topics: [
        { id: 'demo-s2-t1', title: 'Joins, Subqueries & CTEs', completed: true },
        { id: 'demo-s2-t2', title: 'Window Functions (RANK, LAG, AVG OVER)', completed: false },
        { id: 'demo-s2-t3', title: 'Query Indexing & Performance Basics', completed: false },
      ],
      recommendedResources: ['PostgreSQL Tutorial', 'Mode SQL Analytics Guide'],
      practicalAssignment: 'Calculate rolling 3-semester student GPA cohorts using window functions.',
      miniProject: 'University Retention SQL Analytics Notebook',
    },
    {
      stageNumber: 3,
      title: 'Machine Learning & Evaluation',
      estimatedDuration: '4 Weeks',
      objectives: ['Train supervised models with proper cross-validation', 'Prevent data leakage'],
      topics: [
        { id: 'demo-s3-t1', title: 'Regression, Regularization & Metrics', completed: false },
        { id: 'demo-s3-t2', title: 'Tree Ensembles (Random Forest, XGBoost)', completed: false },
        { id: 'demo-s3-t3', title: 'Cross-Validation & Hyperparameter Tuning', completed: false },
      ],
      recommendedResources: ['Scikit-Learn User Guide', 'StatQuest ML Series'],
      practicalAssignment: 'Compare Ridge, Random Forest, and Gradient Boosting on student dropout features.',
      miniProject: 'Explainable Academic Risk Classifier',
    },
  ],
  isDemo: true,
};

export const DEMO_INTERVIEW_SESSION: Omit<InterviewSessionRecord, 'id' | 'uid'> = {
  jobRole: 'Software Developer',
  experienceLevel: 'Entry-Level / Fresher',
  difficulty: 'Medium',
  category: 'Technical',
  totalQuestions: 2,
  overallScore: 84,
  status: 'completed',
  questions: [
    {
      questionNumber: 1,
      question: 'How would you optimize a slow SQL query filtering millions of student attendance logs?',
      focusArea: 'Database Indexing & Query Planning',
      expectedKeyPoints: ['Composite indexes', 'EXPLAIN ANALYZE', 'Pagination / Partitioning'],
    },
    {
      questionNumber: 2,
      question: 'Explain the trade-offs between client-side state and server-synchronized state in React.',
      focusArea: 'Frontend Architecture',
      expectedKeyPoints: ['Cache invalidation', 'Optimistic updates', 'Single source of truth'],
    },
  ],
  evaluations: [
    {
      questionNumber: 1,
      question: 'How would you optimize a slow SQL query filtering millions of student attendance logs?',
      answer: 'I would run EXPLAIN ANALYZE first, add a composite index on (student_id, attendance_date), avoid SELECT *, and use keyset pagination.',
      technicalScore: 88,
      communicationScore: 84,
      overallScore: 86,
      strengths: ['Mentioned EXPLAIN ANALYZE before guessing', 'Identified composite index column ordering'],
      weaknesses: ['Could also discuss table partitioning by academic year'],
      improvedAnswer:
        'Start with EXPLAIN ANALYZE to spot sequential scans, add a selective composite index on (student_id, date), switch offset pagination to cursor/keyset pagination, and archive older academic years.',
      feedbackSummary: 'Strong practical database troubleshooting answer.',
    },
    {
      questionNumber: 2,
      question: 'Explain the trade-offs between client-side state and server-synchronized state in React.',
      answer: 'Local UI state like modal open belongs in React state, while shared database entities need server synchronization, loading states, and error boundaries.',
      technicalScore: 82,
      communicationScore: 82,
      overallScore: 82,
      strengths: ['Clear separation of ephemeral UI state vs server data'],
      weaknesses: ['Could mention stale-while-revalidate caching and optimistic rollback'],
      improvedAnswer:
        'Distinguish ephemeral UI state (inputs, drawers) from asynchronous server cache. Server state requires loading/error states, deduplication, and cache invalidation on mutations.',
      feedbackSummary: 'Clear foundational grasp with room to mention caching strategies.',
    },
  ],
  summary: {
    overallScore: 84,
    technicalKnowledgeAssessment: 'Solid fundamentals across relational databases and React architecture.',
    communicationAssessment: 'Concise, structured answers; adding concrete production trade-offs will elevate responses.',
    areasForImprovement: ['Database partitioning strategies', 'Optimistic UI rollback patterns'],
    recommendedPreparationTopics: ['SQL Indexing & Partitioning', 'React Server State Caching', 'REST API Idempotency'],
  },
  isDemo: true,
};

export async function seedPersonalDemoWorkspace(uid: string): Promise<void> {
  try {
    const suffix = uid.slice(0, 12);
    const entries: { ref: ReturnType<typeof doc>; data: Record<string, unknown> }[] = [
      {
        ref: doc(db, 'resume_analyses', `demo_resume_${suffix}`),
        data: {
          ...DEMO_RESUME_ANALYSIS,
          uid,
          createdAt: serverTimestamp(),
        },
      },
      {
        ref: doc(db, 'career_recommendations', `demo_career_${suffix}`),
        data: {
          ...DEMO_CAREER_REC,
          uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      },
      {
        ref: doc(db, 'learning_roadmaps', `demo_roadmap_${suffix}`),
        data: {
          ...DEMO_LEARNING_ROADMAP,
          uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      },
      {
        ref: doc(db, 'interview_sessions', `demo_interview_${suffix}`),
        data: {
          ...DEMO_INTERVIEW_SESSION,
          uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      },
      {
        ref: doc(db, 'notifications', `demo_notif_${suffix}`),
        data: {
          uid,
          title: 'Sample Workspace Loaded',
          message: 'Demo resume, career, learning roadmap, and interview history records are now active.',
          category: 'system',
          read: false,
          link: '/dashboard',
          createdAt: serverTimestamp(),
        },
      },
    ];

    const snaps = await Promise.all(entries.map((entry) => getDoc(entry.ref)));
    const batch = writeBatch(db);
    let writeCount = 0;

    entries.forEach((entry, idx) => {
      if (!snaps[idx].exists()) {
        batch.set(entry.ref, entry.data);
        writeCount += 1;
      }
    });

    if (writeCount > 0) {
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'demo_workspace');
  }
}

export async function seedAdminDemoDirectory(): Promise<void> {
  try {
    const entries: { ref: ReturnType<typeof doc>; data: Record<string, unknown> }[] = [];

    DEMO_DEPARTMENTS.forEach((dept, i) => {
      entries.push({
        ref: doc(db, 'departments', `demo_dept_${i + 1}`),
        data: {
          ...dept,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      });
    });

    DEMO_COURSES.forEach((course, i) => {
      entries.push({
        ref: doc(db, 'courses', `demo_course_${i + 1}`),
        data: {
          ...course,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      });
    });

    DEMO_SUBJECTS.forEach((sub, i) => {
      entries.push({
        ref: doc(db, 'subjects', `demo_subject_${i + 1}`),
        data: {
          ...sub,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      });
    });

    DEMO_STUDENTS.forEach((st, i) => {
      const id = `demo_student_${i + 1}`;
      entries.push({
        ref: doc(db, 'students', id),
        data: {
          ...st,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      });
      const rec: Omit<AcademicRecord, 'id'> = {
        studentId: id,
        studentName: st.name,
        semester: st.semester,
        academicYear: st.academicYear,
        sgpa: Math.max(0, Math.min(100, st.cgpa)),
        internalAverage: Math.max(0, Math.min(100, Number((st.cgpa - 2.5).toFixed(1)))),
        attendance: Math.max(0, Math.min(100, st.attendance)),
        assignmentCompletion: Math.max(0, Math.min(100, st.assignmentCompletion ?? 85)),
        studyHoursPerWeek: Math.max(0, Math.min(168, st.studyHoursPerWeek ?? 18)),
        subjects: st.subjectMarks,
      };
      entries.push({
        ref: doc(db, 'academic_records', `demo_acad_${i + 1}`),
        data: {
          ...rec,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      });
    });

    const sampleAttendance: Omit<AttendanceRecord, 'id'>[] = [
      { studentId: 'demo_student_1', studentName: 'Aarav Sharma', subjectName: 'Data Structures & Algorithms', date: '2026-12-10', status: 'present', semester: 6 },
      { studentId: 'demo_student_2', studentName: 'Diya Nair', subjectName: 'Machine Learning Foundations', date: '2026-12-10', status: 'present', semester: 6 },
      { studentId: 'demo_student_3', studentName: 'Kabir Verma', subjectName: 'Data Structures & Algorithms', date: '2026-12-10', status: 'absent', semester: 4 },
      { studentId: 'demo_student_4', studentName: 'Ananya Krishnan', subjectName: 'Embedded Systems', date: '2026-12-10', status: 'present', semester: 6 },
      { studentId: 'demo_student_5', studentName: 'Rohan Malhotra', subjectName: 'Statistical Inference', date: '2026-12-10', status: 'late', semester: 4 },
    ];

    sampleAttendance.forEach((att, i) => {
      entries.push({
        ref: doc(db, 'attendance', `demo_att_${i + 1}`),
        data: {
          ...att,
          createdAt: serverTimestamp(),
        },
      });
    });

    const snaps = await Promise.all(entries.map((entry) => getDoc(entry.ref)));
    const batch = writeBatch(db);
    let writeCount = 0;

    entries.forEach((entry, idx) => {
      if (!snaps[idx].exists()) {
        batch.set(entry.ref, entry.data);
        writeCount += 1;
      }
    });

    if (writeCount > 0) {
      await batch.commit();
    }

    const settingsRef = doc(db, 'platform_settings', 'institution');
    const settingsSnap = await getDoc(settingsRef);
    if (!settingsSnap.exists()) {
      await setDoc(settingsRef, {
        institutionName: 'EduPath Institute of Technology & Sciences',
        academicYear: '2025-26',
        minAttendanceThreshold: 75,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'demo_directory');
  }
}
