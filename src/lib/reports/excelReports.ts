import * as XLSX from 'xlsx';
import type { ReportAttemptRow } from './pdfReports';
import { formatDateIST } from '../date';

export interface QuestionEvaluationExportRow {
  studentName: string;
  testTitle: string;
  questionNumber: number;
  questionText: string;
  questionType: string;
  studentAnswer: string;
  correctOrExpected: string;
  awardedMarks: number;
  maxMarks: number;
  teacherFeedback: string;
}

export function exportHistoryExcelReport(
  rows: ReportAttemptRow[],
  questionRows: QuestionEvaluationExportRow[] = [],
  filename = `testforge_export_${new Date().toISOString().slice(0, 10)}.xlsx`
): void {
  const wb = XLSX.utils.book_new();

  // Sheet 1: Test History & Student Marks
  const historySheetData = rows.map((r) => ({
    'Student Name': r.studentName,
    'Student Email': r.studentEmail,
    'Test Name': r.testTitle,
    Subject: r.subject,
    Topic: r.topic || '—',
    'Examination Date (IST)': formatDateIST(r.examDate),
    'Obtained Marks': r.obtainedMarks,
    'Total Marks': r.totalMarks,
    'Percentage (%)': r.percentage,
    'Result Status': r.status.replace(/_/g, ' '),
    Released: r.resultReleased ? 'Yes' : 'No',
  }));
  const wsHistory = XLSX.utils.json_to_sheet(historySheetData);
  XLSX.utils.book_append_sheet(wb, wsHistory, 'Test History & Marks');

  // Sheet 2: Test-wise Performance Summary
  const testMap = new Map<string, { subject: string; scores: number[]; count: number }>();
  for (const r of rows) {
    const cur = testMap.get(r.testTitle) ?? { subject: r.subject, scores: [], count: 0 };
    cur.scores.push(r.percentage);
    cur.count += 1;
    testMap.set(r.testTitle, cur);
  }
  const testSummaryData = Array.from(testMap.entries()).map(([testName, info]) => ({
    'Test Name': testName,
    Subject: info.subject,
    Attempts: info.count,
    'Average (%)': Math.round((info.scores.reduce((a, b) => a + b, 0) / info.count) * 100) / 100,
    'Highest (%)': Math.max(...info.scores),
    'Lowest (%)': Math.min(...info.scores),
  }));
  const wsTests = XLSX.utils.json_to_sheet(testSummaryData);
  XLSX.utils.book_append_sheet(wb, wsTests, 'Test-wise Performance');

  // Sheet 3: Student Performance Summary
  const studentMap = new Map<string, { email: string; scores: number[]; count: number }>();
  for (const r of rows) {
    const cur = studentMap.get(r.studentName) ?? { email: r.studentEmail, scores: [], count: 0 };
    cur.scores.push(r.percentage);
    cur.count += 1;
    studentMap.set(r.studentName, cur);
  }
  const studentSummaryData = Array.from(studentMap.entries()).map(([name, info]) => ({
    'Student Name': name,
    Email: info.email,
    'Completed Attempts': info.count,
    'Average (%)': Math.round((info.scores.reduce((a, b) => a + b, 0) / info.count) * 100) / 100,
    'Best Score (%)': Math.max(...info.scores),
  }));
  const wsStudents = XLSX.utils.json_to_sheet(studentSummaryData);
  XLSX.utils.book_append_sheet(wb, wsStudents, 'Student Summary');

  // Sheet 4: Question-wise Evaluation (when available)
  if (questionRows.length > 0) {
    const wsQuestions = XLSX.utils.json_to_sheet(
      questionRows.map((q) => ({
        'Student Name': q.studentName,
        'Test Name': q.testTitle,
        'Q#': q.questionNumber,
        Question: q.questionText,
        Type: q.questionType,
        'Student Answer': q.studentAnswer,
        'Key / Expected': q.correctOrExpected,
        'Awarded Marks': q.awardedMarks,
        'Max Marks': q.maxMarks,
        'Teacher Feedback': q.teacherFeedback,
      }))
    );
    XLSX.utils.book_append_sheet(wb, wsQuestions, 'Question-wise Evaluation');
  }

  XLSX.writeFile(wb, filename);
}
