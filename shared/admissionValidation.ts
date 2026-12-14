export type CollegePreferenceValue = '' | 'government' | 'private' | 'either';

export interface AdmissionFormState {
  studentName: string;
  age: string;
  educationalQualification: string;
  percentageOrCGPA: string;
  previousAcademicMarks: string;
  preferredCourse: string;
  preferredLocation: string;
  preferredLocations: string[];
  budgetRange: string;
  collegePreference: CollegePreferenceValue;
  entranceExaminationDetails: string;
}

export const INITIAL_ADMISSION_PROFILE: AdmissionFormState = {
  studentName: '',
  age: '',
  educationalQualification: '',
  percentageOrCGPA: '',
  previousAcademicMarks: '',
  preferredCourse: '',
  preferredLocation: '',
  preferredLocations: [],
  budgetRange: '',
  collegePreference: '',
  entranceExaminationDetails: '',
};

export const QUALIFICATION_OPTIONS = [
  '10th Grade / Secondary',
  '12th Grade / Higher Secondary (Science - PCM)',
  '12th Grade / Higher Secondary (Science - PCB)',
  '12th Grade / Higher Secondary (Commerce)',
  '12th Grade / Higher Secondary (Arts / Humanities)',
  'Diploma / Polytechnic',
  'Undergraduate Degree (B.Tech / B.E / B.Sc / B.Com / B.A)',
  'Postgraduate Degree',
  'Other',
] as const;

export const COURSE_OPTIONS = [
  'B.Tech Computer Science & Engineering',
  'B.Tech Artificial Intelligence & Data Science',
  'B.Tech Electronics & Communication Engineering',
  'B.Tech Mechanical Engineering',
  'MBBS / Medical Sciences',
  'B.Sc Nursing / Allied Health Sciences',
  'B.Sc Computer Science / Data Science',
  'BCA (Bachelor of Computer Applications)',
  'B.Com / B.Com (Hons)',
  'BBA / Management Studies',
  'B.A. / Humanities & Social Sciences',
  'BA LL.B / Integrated Law',
  'M.Tech / M.S. Computer Science',
  'MBA / PGDM',
  'MCA',
  'Other',
] as const;

export const BUDGET_RANGE_OPTIONS = [
  'Under ₹50,000 per year',
  '₹50,000 – ₹1.5L per year',
  '₹1.5L – ₹3.5L per year',
  '₹3.5L – ₹6L per year',
  '₹6L – ₹12L per year',
  'Above ₹12L per year',
  'Scholarship / Financial Aid Dependent',
  'Flexible / Undecided',
] as const;

export const POPULAR_LOCATIONS = [
  'Bengaluru',
  'Chennai',
  'Delhi NCR',
  'Hyderabad',
  'Kolkata',
  'Mumbai',
  'Pune',
  'Ahmedabad',
  'Jaipur',
  'Kochi',
  'Anywhere in India',
  'International / Abroad',
] as const;

export interface ParsedAcademicScore {
  valid: boolean;
  empty: boolean;
  scale: 'percentage' | 'cgpa10' | 'gpa4' | 'unknown';
  numericValue: number | null;
  percentageEquivalent: number | null;
  normalizedLabel: string;
  error?: string;
}

export function parsePercentageOrCgpa(rawInput: unknown): ParsedAcademicScore {
  const raw = typeof rawInput === 'string' ? rawInput.trim() : String(rawInput ?? '').trim();
  if (!raw) {
    return {
      valid: false,
      empty: true,
      scale: 'unknown',
      numericValue: null,
      percentageEquivalent: null,
      normalizedLabel: '',
      error: 'Please enter your percentage or CGPA.',
    };
  }

  // Match optional explicit denominator or unit like "88%", "8.6 CGPA", "8.5/10", "3.7/4.0 GPA", "82"
  const ratioMatch = raw.match(/^(\d+(?:\.\d+)?)\s*\/\s*(100|10|4(?:\.0)?)\s*(?:cgpa|gpa|%)?$/i);
  if (ratioMatch) {
    const num = Number(ratioMatch[1]);
    const denom = Number(ratioMatch[2]);
    if (!Number.isFinite(num) || num < 0 || num > denom) {
      return {
        valid: false,
        empty: false,
        scale: denom === 4 ? 'gpa4' : denom === 10 ? 'cgpa10' : 'percentage',
        numericValue: null,
        percentageEquivalent: null,
        normalizedLabel: raw,
        error: `Score must be between 0 and ${denom}.`,
      };
    }
    const pct = denom === 100 ? num : (num / denom) * 100;
    return {
      valid: true,
      empty: false,
      scale: denom === 4 ? 'gpa4' : denom === 10 ? 'cgpa10' : 'percentage',
      numericValue: num,
      percentageEquivalent: Math.round(pct * 10) / 10,
      normalizedLabel: denom === 100 ? `${num}%` : `${num}/${denom}`,
    };
  }

  const unitMatch = raw.match(/^(\d+(?:\.\d+)?)\s*(%|percent|percentage|cgpa|gpa)?$/i);
  if (!unitMatch) {
    return {
      valid: false,
      empty: false,
      scale: 'unknown',
      numericValue: null,
      percentageEquivalent: null,
      normalizedLabel: raw,
      error: 'Enter a valid score such as 86%, 8.4 CGPA, or 3.7/4.0 GPA.',
    };
  }

  const value = Number(unitMatch[1]);
  const unit = (unitMatch[2] || '').toLowerCase();

  if (!Number.isFinite(value) || value <= 0) {
    return {
      valid: false,
      empty: false,
      scale: 'unknown',
      numericValue: null,
      percentageEquivalent: null,
      normalizedLabel: raw,
      error: 'Academic score must be greater than 0.',
    };
  }

  if (unit === 'gpa') {
    if (value > 4.0) {
      return {
        valid: false,
        empty: false,
        scale: 'gpa4',
        numericValue: null,
        percentageEquivalent: null,
        normalizedLabel: raw,
        error: 'GPA on a 4.0 scale cannot exceed 4.0 (use "/10" or "CGPA" for a 10-point scale).',
      };
    }
    return {
      valid: true,
      empty: false,
      scale: 'gpa4',
      numericValue: value,
      percentageEquivalent: Math.round((value / 4) * 1000) / 10,
      normalizedLabel: `${value} GPA`,
    };
  }

  if (unit === 'cgpa') {
    if (value > 10) {
      return {
        valid: false,
        empty: false,
        scale: 'cgpa10',
        numericValue: null,
        percentageEquivalent: null,
        normalizedLabel: raw,
        error: 'CGPA cannot exceed 10.0.',
      };
    }
    return {
      valid: true,
      empty: false,
      scale: 'cgpa10',
      numericValue: value,
      percentageEquivalent: Math.round(value * 9.5 * 10) / 10,
      normalizedLabel: `${value} CGPA`,
    };
  }

  if (unit === '%' || unit === 'percent' || unit === 'percentage') {
    if (value > 100) {
      return {
        valid: false,
        empty: false,
        scale: 'percentage',
        numericValue: null,
        percentageEquivalent: null,
        normalizedLabel: raw,
        error: 'Percentage cannot exceed 100%.',
      };
    }
    return {
      valid: true,
      empty: false,
      scale: 'percentage',
      numericValue: value,
      percentageEquivalent: Math.round(value * 10) / 10,
      normalizedLabel: `${value}%`,
    };
  }

  // No explicit unit: <= 10 treated as 10-point CGPA, 10..100 treated as percentage
  if (value > 100) {
    return {
      valid: false,
      empty: false,
      scale: 'percentage',
      numericValue: null,
      percentageEquivalent: null,
      normalizedLabel: raw,
      error: 'Percentage cannot exceed 100% (or CGPA 10.0).',
    };
  }

  if (value <= 10) {
    return {
      valid: true,
      empty: false,
      scale: 'cgpa10',
      numericValue: value,
      percentageEquivalent: Math.round(value * 9.5 * 10) / 10,
      normalizedLabel: `${value} CGPA`,
    };
  }

  return {
    valid: true,
    empty: false,
    scale: 'percentage',
    numericValue: value,
    percentageEquivalent: Math.round(value * 10) / 10,
    normalizedLabel: `${value}%`,
  };
}

export interface AdmissionFieldErrors {
  studentName?: string;
  age?: string;
  educationalQualification?: string;
  percentageOrCGPA?: string;
  previousAcademicMarks?: string;
  preferredCourse?: string;
  preferredLocation?: string;
  budgetRange?: string;
  collegePreference?: string;
  entranceExaminationDetails?: string;
}

export interface AdmissionValidationResult {
  isValid: boolean;
  errors: AdmissionFieldErrors;
  parsedAge: number | undefined;
  parsedScore: ParsedAcademicScore;
  combinedLocation: string;
  missingOptionalFields: string[];
}

export function combinePreferredLocations(locations: string[], extraText: string): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const loc of locations) {
    const clean = loc.trim();
    if (clean && !seen.has(clean.toLowerCase())) {
      seen.add(clean.toLowerCase());
      out.push(clean);
    }
  }
  for (const part of extraText.split(/[,/|;]+/)) {
    const clean = part.trim();
    if (clean && !seen.has(clean.toLowerCase())) {
      seen.add(clean.toLowerCase());
      out.push(clean);
    }
  }
  return out.join(', ').slice(0, 150);
}

export function parseLocationsFromString(raw: unknown): string[] {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  const seen = new Set<string>();
  const list: string[] = [];
  for (const part of raw.split(/[,/|;]+/)) {
    const clean = part.trim();
    if (clean && !seen.has(clean.toLowerCase())) {
      seen.add(clean.toLowerCase());
      list.push(clean);
    }
  }
  return list;
}

export function validateAdmissionForm(form: AdmissionFormState): AdmissionValidationResult {
  const errors: AdmissionFieldErrors = {};

  const cleanName = form.studentName.trim();
  if (!cleanName) {
    errors.studentName = 'Please enter your full name.';
  } else if (cleanName.length < 2) {
    errors.studentName = 'Name must be at least 2 characters.';
  }

  let parsedAge: number | undefined;
  const rawAge = form.age.trim();
  if (rawAge) {
    const n = Number(rawAge);
    if (!Number.isFinite(n) || !Number.isInteger(n) || n < 14 || n > 100) {
      errors.age = 'Age must be a whole number between 14 and 100.';
    } else {
      parsedAge = n;
    }
  }

  if (!form.educationalQualification.trim()) {
    errors.educationalQualification = 'Please select or enter your educational qualification.';
  }

  const parsedScore = parsePercentageOrCgpa(form.percentageOrCGPA);
  if (!parsedScore.valid) {
    errors.percentageOrCGPA = parsedScore.error || 'Enter a valid percentage or CGPA.';
  }

  if (!form.preferredCourse.trim()) {
    errors.preferredCourse = 'Please select or enter your preferred course.';
  }

  const combinedLocation = combinePreferredLocations(
    form.preferredLocations,
    form.preferredLocation
  );

  const missingOptionalFields: string[] = [];
  if (parsedAge === undefined) missingOptionalFields.push('Age');
  if (!form.previousAcademicMarks.trim()) missingOptionalFields.push('Subject-wise marks');
  if (!combinedLocation) missingOptionalFields.push('Preferred location');
  if (!form.budgetRange.trim()) missingOptionalFields.push('Annual budget range');
  if (!form.collegePreference) missingOptionalFields.push('College preference');
  if (!form.entranceExaminationDetails.trim()) {
    missingOptionalFields.push('Entrance examination details');
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
    parsedAge,
    parsedScore,
    combinedLocation,
    missingOptionalFields,
  };
}

export function buildAdmissionProfileFingerprint(params: {
  age?: number;
  qualification: string;
  previousMarks: string;
  percentageOrCgpa: string;
  preferredCourse: string;
  preferredLocation: string;
  budget: string;
  collegePreference: string;
  entranceExamDetails: string;
}): string {
  const norm = (v: unknown) =>
    typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().toLowerCase() : '';
  return JSON.stringify({
    age: typeof params.age === 'number' && Number.isFinite(params.age) ? params.age : null,
    q: norm(params.qualification),
    pm: norm(params.previousMarks),
    sc: norm(params.percentageOrCgpa),
    c: norm(params.preferredCourse),
    l: norm(params.preferredLocation),
    b: norm(params.budget),
    cp: norm(params.collegePreference || 'either'),
    ex: norm(params.entranceExamDetails),
  });
}

export interface DeterministicCriterion {
  criterion: string;
  studentStanding: string;
  generalBenchmark: string;
  met: boolean;
}

export interface DeterministicEligibilitySnapshot {
  criteriaComparison: DeterministicCriterion[];
  missingInformation: string[];
  preliminaryStatus: 'Likely Eligible' | 'Conditionally Eligible' | 'Needs Prerequisite Review';
}

export function computeDeterministicEligibilitySnapshot(params: {
  age?: number;
  qualification: string;
  previousMarks: string;
  percentageOrCgpa: string;
  preferredCourse: string;
  preferredLocation: string;
  budget: string;
  collegePreference: CollegePreferenceValue;
  entranceExamDetails: string;
}): DeterministicEligibilitySnapshot {
  const criteria: DeterministicCriterion[] = [];
  const missingInformation: string[] = [];

  const qualLower = params.qualification.toLowerCase();
  const courseLower = params.preferredCourse.toLowerCase();
  const marksLower = params.previousMarks.toLowerCase();
  const parsedScore = parsePercentageOrCgpa(params.percentageOrCgpa);

  const isPgCourse = /\b(m\.tech|m\.e\.?|mba|pgdm|mca|m\.sc|m\.com|m\.a\.?|master|postgraduate|llm)\b/i.test(
    courseLower
  );
  const isMedicalCourse = /\b(mbbs|bds|bams|bhms|nursing|medical)\b/i.test(courseLower);
  const isEngineeringCourse = /\b(b\.tech|b\.e\.?|engineering|computer science|ai|data science)\b/i.test(
    courseLower
  );

  // 1. Qualification level vs target program
  let qualMet = Boolean(params.qualification.trim());
  let qualBenchmark = 'Completed prerequisite academic qualification matching target degree level';
  if (isPgCourse) {
    qualBenchmark = 'Recognized undergraduate (Bachelor’s) degree or final-year equivalent';
    qualMet = /\b(undergraduate|bachelor|b\.tech|b\.e|b\.sc|b\.com|b\.a|bca|bba|postgraduate)\b/i.test(
      qualLower
    );
  } else if (isEngineeringCourse || isMedicalCourse) {
    qualBenchmark = isMedicalCourse
      ? '10+2 / Higher Secondary with Physics, Chemistry, and Biology (PCB)'
      : '10+2 / Higher Secondary (Science - PCM) or recognized Technical Diploma';
    if (/\b(10th|secondary)\b/i.test(qualLower) && !/12th|higher|diploma|undergraduate/i.test(qualLower)) {
      qualMet = false;
    } else if (isMedicalCourse && /\b(pcm|commerce|arts|humanities)\b/i.test(qualLower) && !/pcb|biology/i.test(marksLower)) {
      qualMet = false;
    }
  }

  criteria.push({
    criterion: 'Prerequisite Qualification Level',
    studentStanding: params.qualification.trim() || 'Not provided',
    generalBenchmark: qualBenchmark,
    met: qualMet,
  });

  // 2. Academic Score Standing
  const pct = parsedScore.percentageEquivalent;
  const scoreMet = pct !== null ? pct >= 50 : false;
  criteria.push({
    criterion: 'Minimum Academic Aggregate Benchmark',
    studentStanding: parsedScore.valid ? parsedScore.normalizedLabel : params.percentageOrCgpa || 'Not provided',
    generalBenchmark:
      'Typically 50%–60%+ aggregate (varies by institution, board, and category; verify official rules)',
    met: scoreMet,
  });

  // 3. Subject prerequisites when subject marks or stream are provided
  const cleanMarks = (params.previousMarks || '').trim();
  if (isEngineeringCourse && !isPgCourse) {
    const hasPcm =
      /\bpcm\b|physics|math/i.test(qualLower) || (/math/i.test(marksLower) && /phys/i.test(marksLower));
    if (!cleanMarks && !/\b(pcm|pcb|commerce|arts)\b/i.test(qualLower)) {
      missingInformation.push(
        'Subject-wise marks (e.g., Physics & Mathematics) were not provided to verify engineering subject prerequisites.'
      );
    } else {
      criteria.push({
        criterion: 'Core Subject Prerequisites',
        studentStanding: cleanMarks || params.qualification,
        generalBenchmark: 'Physics & Mathematics typically required for B.Tech / B.E. tracks',
        met: hasPcm || /\bdiploma\b/i.test(qualLower),
      });
    }
  } else if (!cleanMarks) {
    missingInformation.push('Subject-wise marks were not entered; subject-level eligibility could not be checked.');
  }

  // 4. Age benchmark (when provided)
  if (typeof params.age === 'number' && Number.isFinite(params.age)) {
    const minAge = isPgCourse ? 19 : 16;
    criteria.push({
      criterion: 'General Age Criterion',
      studentStanding: `${params.age} years`,
      generalBenchmark: isPgCourse
        ? 'Typically 19+ years after completing undergraduate degree'
        : 'Typically 17+ years in the year of undergraduate admission (verify institutional norms)',
      met: params.age >= minAge,
    });
  } else {
    missingInformation.push('Age was not provided; confirm institutional minimum/maximum age rules.');
  }

  // 5. Entrance examination details
  if (params.entranceExamDetails.trim()) {
    criteria.push({
      criterion: 'Entrance Examination Standing',
      studentStanding: params.entranceExamDetails.trim(),
      generalBenchmark:
        'Entrance test rank/percentile or merit-based direct admission depending on institution',
      met: true,
    });
  } else {
    missingInformation.push(
      'No entrance exam score provided; institutions requiring JEE/NEET/CUET/CAT/GATE will require an exam score or direct-merit pathway.'
    );
  }

  if (!params.preferredLocation.trim()) {
    missingInformation.push('Preferred location was left open; recommendations cover broad Indian/accredited hubs.');
  }
  if (!params.budget.trim()) {
    missingInformation.push('Annual budget range was not selected; verify fee affordability on each institution portal.');
  }

  let preliminaryStatus: 'Likely Eligible' | 'Conditionally Eligible' | 'Needs Prerequisite Review' =
    'Likely Eligible';
  if (!qualMet || (pct !== null && pct < 45)) {
    preliminaryStatus = 'Needs Prerequisite Review';
  } else if (
    criteria.some((c) => !c.met) ||
    !params.entranceExamDetails.trim() ||
    missingInformation.length >= 2
  ) {
    preliminaryStatus = 'Conditionally Eligible';
  }

  return {
    criteriaComparison: criteria,
    missingInformation,
    preliminaryStatus,
  };
}
