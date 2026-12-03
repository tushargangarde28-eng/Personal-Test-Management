import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { AttemptReviewPayload } from '../../types/database';
import { formatDateIST, formatDateTimeIST, formatDurationSeconds } from '../date';

export interface ReportAttemptRow {
  attemptId: string;
  studentName: string;
  studentEmail: string;
  testTitle: string;
  subject: string;
  topic: string;
  examDate: string;
  obtainedMarks: number;
  totalMarks: number;
  percentage: number;
  status: string;
  resultReleased: boolean;
  timeTakenSeconds: number | null;
}

export function exportAttemptPdfReport(review: AttemptReviewPayload): void {
  const doc = new jsPDF();
  const { attempt, test, student, items } = review;

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 210, 34, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.text('TestForge — Examination Result Report', 14, 15);
  doc.setFontSize(10);
  doc.text(`${test.title} (${test.subject})`, 14, 24);

  doc.setTextColor(30, 41, 59);
  doc.setFontSize(10);
  doc.text(`Student: ${student.full_name} (${student.email})`, 14, 44);
  doc.text(`Date: ${formatDateTimeIST(attempt.submitted_at)}`, 14, 50);
  doc.text(
    `Score: ${attempt.obtained_marks} / ${attempt.total_marks} (${attempt.percentage}%)`,
    14,
    56
  );
  doc.text(
    `Auto Marks: ${attempt.auto_marks}  |  Manual Marks: ${attempt.manual_marks}  |  Time Taken: ${formatDurationSeconds(attempt.time_taken_seconds)}`,
    14,
    62
  );
  doc.text(`Status: ${attempt.status.replace(/_/g, ' ').toUpperCase()}`, 14, 68);

  const tableRows = items.map((item, idx) => [
    `Q${idx + 1}`,
    item.question_text,
    item.question_type.replace('_', ' ').toUpperCase(),
    item.student_answer || '—',
    item.question_type === 'short_answer'
      ? item.expected_answer || 'Manual'
      : item.correct_answer || '—',
    `${item.awarded_marks} / ${item.max_marks}`,
    item.teacher_feedback || '—',
  ]);

  autoTable(doc, {
    startY: 75,
    head: [['#', 'Question', 'Type', 'Student Answer', 'Key / Expected', 'Marks', 'Feedback']],
    body: tableRows,
    styles: { fontSize: 8, cellPadding: 2.5 },
    headStyles: { fillColor: [79, 70, 229] },
    columnStyles: {
      0: { cellWidth: 10 },
      1: { cellWidth: 46 },
      2: { cellWidth: 20 },
      3: { cellWidth: 30 },
      4: { cellWidth: 30 },
      5: { cellWidth: 18 },
      6: { cellWidth: 28 },
    },
  });

  const safeTitle = test.title.replace(/[^a-z0-9]+/gi, '_').toLowerCase();
  const safeStudent = student.full_name.replace(/[^a-z0-9]+/gi, '_').toLowerCase();
  doc.save(`result_${safeStudent}_${safeTitle}.pdf`);
}

export function exportHistoryPdfReport(
  rows: ReportAttemptRow[],
  reportTitle = 'Complete Examination History & Performance Report'
): void {
  const doc = new jsPDF({ orientation: 'landscape' });

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 297, 28, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(15);
  doc.text(`TestForge — ${reportTitle}`, 14, 13);
  doc.setFontSize(9);
  doc.text(`Generated: ${formatDateTimeIST(new Date().toISOString())} IST  |  Records: ${rows.length}`, 14, 21);

  const avgPct =
    rows.length > 0
      ? Math.round((rows.reduce((s, r) => s + r.percentage, 0) / rows.length) * 100) / 100
      : 0;

  doc.setTextColor(30, 41, 59);
  doc.setFontSize(10);
  doc.text(`Overall Average Percentage: ${avgPct}%`, 14, 36);

  autoTable(doc, {
    startY: 42,
    head: [
      [
        'Student Name',
        'Test Name',
        'Subject',
        'Exam Date (IST)',
        'Obtained',
        'Total',
        'Percentage',
        'Status',
      ],
    ],
    body: rows.map((r) => [
      r.studentName,
      r.testTitle,
      r.subject,
      formatDateIST(r.examDate),
      String(r.obtainedMarks),
      String(r.totalMarks),
      `${r.percentage}%`,
      r.status.replace(/_/g, ' ').toUpperCase(),
    ]),
    styles: { fontSize: 8.5, cellPadding: 2.5 },
    headStyles: { fillColor: [79, 70, 229] },
  });

  doc.save(`testforge_report_${new Date().toISOString().slice(0, 10)}.pdf`);
}
