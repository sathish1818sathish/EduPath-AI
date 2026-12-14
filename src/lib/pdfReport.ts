import { jsPDF } from 'jspdf';
import type { ResumeAnalysisRecord, StudentRecord } from '../types/edupath';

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
    y += 6;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('Verified & Listed Skills', 14, y);
    y += 6;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    const wrapped = doc.splitTextToSize(student.skills.join(', '), 180) as string[];
    doc.text(wrapped, 14, y);
  }

  doc.save(`${student.studentCode || 'student'}_academic_report.pdf`);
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
  doc.text(`File: ${analysis.fileName} · Generated ${new Date().toLocaleDateString()}`, 14, y);
  y += 10;

  doc.setDrawColor(226, 232, 240);
  doc.line(14, y, 196, y);
  y += 10;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text(`Overall Score: ${analysis.overallScore}/100`, 14, y);
  y += 7;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(
    `Technical: ${analysis.technicalSkillScore}/100  |  Education: ${analysis.educationScore}/100  |  Projects: ${analysis.projectExperienceScore}/100`,
    14,
    y
  );
  y += 9;

  const addSection = (title: string, content: string | string[]) => {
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
    y += 5;
  };

  addSection('General ATS Readiness Assessment', analysis.atsAssessment);
  addSection('Identified Technical Skills', analysis.technicalSkills.join(', '));
  addSection('Missing or Recommended Skills', analysis.missingSkills.join(', '));
  addSection('Recommended Roles', analysis.recommendedJobRoles.join(', '));
  addSection('Improved Professional Summary', analysis.improvedSummary);
  addSection('Actionable Improvement Suggestions', analysis.suggestions);

  doc.save(`${analysis.fileName.replace(/\.pdf$/i, '')}_analysis.pdf`);
}
