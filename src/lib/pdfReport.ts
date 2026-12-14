import { jsPDF } from 'jspdf';
import { formatExtensionLabel } from '../../shared/fileMetadata';
import type {
  InterviewSessionRecord,
  PerformancePredictionRecord,
  ResumeAnalysisRecord,
  StudentRecord,
} from '../types/edupath';

function addWrappedSection(
  doc: jsPDF,
  title: string,
  content: string | string[],
  yStart: number
): number {
  let y = yStart;
  if (y > 255) {
    doc.addPage();
    y = 20;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(30, 64, 175);
  doc.text(title, 14, y);
  y += 6;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);

  const textStr = Array.isArray(content)
    ? content.map((c) => `• ${c}`).join('\n')
    : content;
  const lines = doc.splitTextToSize(textStr || 'N/A', 180) as string[];
  for (const line of lines) {
    if (y > 278) {
      doc.addPage();
      y = 20;
    }
    doc.text(line, 14, y);
    y += 5;
  }
  return y + 5;
}

export function downloadStudentAcademicPdf(student: StudentRecord) {
  const doc = new jsPDF();
  let y = 20;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(30, 58, 138);
  doc.text('EduPath AI — Student Academic Report', 14, y);
  y += 8;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(100, 116, 139);
  doc.text(`Generated on ${new Date().toLocaleDateString()}${student.isDemo ? ' · Demo Record' : ''}`, 14, y);
  y += 10;

  doc.setDrawColor(226, 232, 240);
  doc.line(14, y, 196, y);
  y += 10;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text('Student Information', 14, y);
  y += 7;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  const infoLines = [
    `Name: ${student.name} (${student.studentCode})`,
    `Email: ${student.email}`,
    `Department: ${student.department}`,
    `Course: ${student.course} · Semester ${student.semester} (${student.academicYear})`,
    `Attendance: ${student.attendance}%   |   Overall Score / CGPA: ${student.cgpa}%`,
  ];
  for (const line of infoLines) {
    doc.text(line, 14, y);
    y += 6;
  }

  y += 6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('Subject-Wise Performance', 14, y);
  y += 8;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('Subject', 14, y);
  doc.text('Internal', 115, y);
  doc.text('External', 145, y);
  doc.text('Total', 175, y);
  y += 4;
  doc.line(14, y, 196, y);
  y += 6;

  doc.setFont('helvetica', 'normal');
  const marks = student.subjectMarks || [];
  if (marks.length === 0) {
    doc.text('No subject marks recorded yet.', 14, y);
    y += 7;
  } else {
    for (const m of marks) {
      if (y > 270) {
        doc.addPage();
        y = 20;
      }
      const total = m.internalMarks + m.externalMarks;
      doc.text(m.subject.slice(0, 48), 14, y);
      doc.text(String(m.internalMarks), 115, y);
      doc.text(String(m.externalMarks), 145, y);
      doc.text(`${total}/${m.maxMarks}`, 175, y);
      y += 6.5;
    }
  }

  if (student.skills?.length) {
    y = addWrappedSection(doc, 'Verified & Listed Skills', student.skills.join(', '), y + 4);
  }
  if (student.careerInterests?.length) {
    addWrappedSection(doc, 'Career Interests', student.careerInterests.join(', '), y);
  }

  doc.save(`${student.studentCode || 'student'}_academic_report.pdf`);
}

export function exportStudentsCsv(students: StudentRecord[]) {
  const headers = [
    'Student Code',
    'Name',
    'Email',
    'Phone',
    'Department',
    'Course',
    'Semester',
    'Academic Year',
    'Attendance (%)',
    'Overall Score (%)',
    'Skills',
  ];
  const escape = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = students.map((s) =>
    [
      s.studentCode,
      s.name,
      s.email,
      s.phone || '',
      s.department,
      s.course,
      s.semester,
      s.academicYear,
      s.attendance,
      s.cgpa,
      (s.skills || []).join('; '),
    ]
      .map(escape)
      .join(',')
  );

  const csv = [headers.map(escape).join(','), ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `edupath_students_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function downloadPerformanceReportPdf(
  prediction: Omit<PerformancePredictionRecord, 'id' | 'uid'>
) {
  const doc = new jsPDF();
  let y = 20;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(30, 58, 138);
  doc.text('EduPath AI — Academic Performance Forecast', 14, y);
  y += 8;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Student: ${prediction.studentName} · Generated ${new Date().toLocaleDateString()}`,
    14,
    y
  );
  y += 10;
  doc.setDrawColor(226, 232, 240);
  doc.line(14, y, 196, y);
  y += 10;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `Baseline Predicted Score: ${prediction.baselinePredictedScore}% (${prediction.expectedCategory})`,
    14,
    y
  );
  y += 6;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(
    `Support Risk Level: ${prediction.riskLevel}  |  Attendance: ${prediction.attendancePercentage ?? '—'}%  |  Assignments: ${prediction.assignmentCompletion ?? '—'}%`,
    14,
    y
  );
  y += 10;

  y = addWrappedSection(
    doc,
    'Prediction Methodology & Disclaimer',
    prediction.methodologyNote ||
      'Deterministic weighted baseline estimate paired with Gemini recommendations. Forecasts are directional indicators, not guaranteed final grades.',
    y
  );

  if (prediction.subjectForecasts?.length) {
    y = addWrappedSection(
      doc,
      'Subject-Wise Forecast',
      prediction.subjectForecasts.map(
        (sf) =>
          `${sf.subject}: Current Avg ${sf.currentAverage}% -> Projected ${sf.projectedScore}% (${sf.status})`
      ),
      y
    );
  }

  y = addWrappedSection(
    doc,
    'Subject Strengths',
    prediction.subjectStrengths?.length
      ? prediction.subjectStrengths.join(', ')
      : 'Balanced across subjects',
    y
  );
  y = addWrappedSection(
    doc,
    'Weak Subjects & Focus Areas',
    prediction.weakSubjects?.length ? prediction.weakSubjects.join(', ') : 'None flagged',
    y
  );
  if (prediction.riskIndicators?.length) {
    y = addWrappedSection(doc, 'Academic Risk Indicators', prediction.riskIndicators, y);
  }
  addWrappedSection(
    doc,
    'Actionable Improvement Recommendations',
    prediction.improvementSuggestions || [],
    y
  );

  doc.save(`${prediction.studentName.replace(/\s+/g, '_')}_performance_forecast.pdf`);
}

export function downloadResumeAnalysisPdf(analysis: ResumeAnalysisRecord) {
  const doc = new jsPDF();
  let y = 20;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(30, 58, 138);
  doc.text('EduPath AI — Resume Intelligence Report', 14, y);
  y += 8;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(100, 116, 139);
  const safeFmt = formatExtensionLabel(analysis.fileFormat, '');
  doc.text(
    `File: ${analysis.fileName}${safeFmt ? ` (${safeFmt})` : ''}${analysis.targetRole ? ` · Target: ${analysis.targetRole}` : ''} · Generated ${new Date().toLocaleDateString()}`,
    14,
    y
  );
  y += 10;

  doc.setDrawColor(226, 232, 240);
  doc.line(14, y, 196, y);
  y += 10;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text(`Overall Readiness Score: ${analysis.overallScore}/100`, 14, y);
  y += 7;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(
    `Technical: ${analysis.technicalSkillScore}/100  |  Education: ${analysis.educationScore}/100  |  Projects: ${analysis.projectExperienceScore}/100`,
    14,
    y
  );
  y += 9;

  if (analysis.personalDetails) {
    y = addWrappedSection(
      doc,
      'Extracted Candidate Details',
      `Name: ${analysis.personalDetails.name} | Email: ${analysis.personalDetails.email} | Phone: ${analysis.personalDetails.phone} | Links/Location: ${analysis.personalDetails.locationOrLinks}`,
      y
    );
  }
  if (analysis.careerObjectives) {
    y = addWrappedSection(doc, 'Career Objectives', analysis.careerObjectives, y);
  }
  if (analysis.qualificationsSummary) {
    y = addWrappedSection(doc, 'Education & Qualifications', analysis.qualificationsSummary, y);
  }

  y = addWrappedSection(doc, 'General Readability & Structure Assessment', analysis.atsAssessment, y);
  y = addWrappedSection(doc, 'Identified Technical Skills', analysis.technicalSkills.join(', '), y);
  y = addWrappedSection(doc, 'Soft Skills', analysis.softSkills.join(', '), y);
  if (analysis.workExperience?.length) {
    y = addWrappedSection(doc, 'Work Experience', analysis.workExperience, y);
  }
  if (analysis.projectsAndInternships?.length) {
    y = addWrappedSection(doc, 'Projects & Internships', analysis.projectsAndInternships, y);
  }
  if (analysis.certifications?.length) {
    y = addWrappedSection(doc, 'Certifications', analysis.certifications, y);
  }
  if (analysis.achievements?.length) {
    y = addWrappedSection(doc, 'Achievements & Honors', analysis.achievements, y);
  }
  if (analysis.strengths?.length) {
    y = addWrappedSection(doc, 'Key Strengths', analysis.strengths, y);
  }
  if (analysis.weaknesses?.length) {
    y = addWrappedSection(doc, 'Weaknesses & Gaps', analysis.weaknesses, y);
  }
  if (analysis.weakSections?.length) {
    y = addWrappedSection(doc, 'Weak Resume Sections', analysis.weakSections, y);
  }
  y = addWrappedSection(doc, 'Missing or Recommended Skills', analysis.missingSkills.join(', '), y);
  y = addWrappedSection(doc, 'Recommended Roles', analysis.recommendedJobRoles.join(', '), y);
  if (analysis.jobDescriptionMatch) {
    y = addWrappedSection(
      doc,
      `Target Job Description Comparison (${analysis.jobDescriptionMatch.matchScore}/100)`,
      [
        `Matched: ${analysis.jobDescriptionMatch.matchedRequirements.join(', ')}`,
        `Missing Keywords: ${analysis.jobDescriptionMatch.missingKeywords.join(', ')}`,
        `Advice: ${analysis.jobDescriptionMatch.tailoringAdvice}`,
      ],
      y
    );
  }
  y = addWrappedSection(doc, 'Suggested Keywords', analysis.keywords.join(', '), y);
  y = addWrappedSection(doc, 'Improved Professional Summary', analysis.improvedSummary, y);
  if (analysis.formattingRecommendations?.length) {
    y = addWrappedSection(doc, 'Formatting Recommendations', analysis.formattingRecommendations, y);
  }
  addWrappedSection(doc, 'Actionable Improvement Suggestions', analysis.suggestions, y);

  const baseName = analysis.fileName.replace(/\.[a-z0-9]{1,6}$/i, '');
  doc.save(`${baseName || 'resume'}_analysis.pdf`);
}

export function downloadMockInterviewPdf(session: InterviewSessionRecord) {
  const doc = new jsPDF();
  let y = 20;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(30, 58, 138);
  doc.text('EduPath AI — Mock Interview Performance Report', 14, y);
  y += 8;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `${session.jobRole} · ${session.category} (${session.difficulty || 'Medium'}) · Generated ${new Date().toLocaleDateString()}`,
    14,
    y
  );
  y += 10;

  doc.setDrawColor(226, 232, 240);
  doc.line(14, y, 196, y);
  y += 10;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text(`Final Interview Score: ${session.summary?.overallScore ?? session.overallScore ?? 0}/100`, 14, y);
  y += 9;

  if (session.summary) {
    y = addWrappedSection(
      doc,
      'Technical Knowledge Assessment',
      session.summary.technicalKnowledgeAssessment,
      y
    );
    y = addWrappedSection(
      doc,
      'Communication Assessment',
      session.summary.communicationAssessment,
      y
    );
    y = addWrappedSection(doc, 'Areas for Improvement', session.summary.areasForImprovement, y);
    y = addWrappedSection(
      doc,
      'Recommended Preparation Topics',
      session.summary.recommendedPreparationTopics,
      y
    );
  }

  for (const ev of session.evaluations || []) {
    y = addWrappedSection(
      doc,
      `Q${ev.questionNumber} (${ev.overallScore}/100): ${ev.question}`,
      [
        `Your Answer: ${ev.answer}`,
        `Feedback: ${ev.feedbackSummary}`,
        `Suggested Answer: ${ev.improvedAnswer}`,
      ],
      y
    );
  }

  doc.save(`${session.jobRole.replace(/\s+/g, '_')}_mock_interview_report.pdf`);
}
