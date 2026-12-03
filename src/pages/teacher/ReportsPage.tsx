import { useEffect, useState } from 'react';
import { FileDown, FileSpreadsheet, FileText } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { EmptyState } from '../../components/common/EmptyState';
import { StatusBadge } from '../../components/common/StatusBadge';
import { formatDateIST } from '../../lib/date';
import {
  exportAttemptPdfReport,
  exportHistoryPdfReport,
  type ReportAttemptRow,
} from '../../lib/reports/pdfReports';
import {
  exportHistoryExcelReport,
  type QuestionEvaluationExportRow,
} from '../../lib/reports/excelReports';
import type {
  AssignmentRecord,
  AttemptRecord,
  AttemptReviewPayload,
  Profile,
  TestRecord,
} from '../../types/database';

type RichAttempt = AttemptRecord & {
  assignments: AssignmentRecord & { tests: TestRecord; student: Profile };
};

export function ReportsPage() {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [rows, setRows] = useState<ReportAttemptRow[]>([]);
  const [studentFilter, setStudentFilter] = useState('all');
  const [subjectFilter, setSubjectFilter] = useState('all');

  useEffect(() => {
    if (!user) return;
    supabase
      .from('attempts')
      .select('*, assignments!inner(*, tests!inner(*), student:profiles!assignments_student_id_fkey(*))')
      .eq('assignments.tests.teacher_id', user.id)
      .neq('status', 'in_progress')
      .order('submitted_at', { ascending: false })
      .then(({ data }) => {
        const mapped: ReportAttemptRow[] = ((data as RichAttempt[]) ?? []).map((a) => ({
          attemptId: a.id,
          studentName: a.assignments.student.full_name,
          studentEmail: a.assignments.student.email,
          testTitle: a.assignments.tests.title,
          subject: a.assignments.tests.subject,
          topic: a.assignments.tests.topic,
          examDate: a.submitted_at ?? a.created_at,
          obtainedMarks: Number(a.obtained_marks),
          totalMarks: Number(a.total_marks),
          percentage: Number(a.percentage),
          status: a.status,
          resultReleased: a.result_released,
          timeTakenSeconds: a.time_taken_seconds,
        }));
        setRows(mapped);
        setLoading(false);
      });
  }, [user]);

  if (loading) return <LoadingSpinner label="Preparing reports..." />;

  const students = Array.from(new Set(rows.map((r) => r.studentName))).sort();
  const subjects = Array.from(new Set(rows.map((r) => r.subject))).sort();

  const filtered = rows.filter((r) => {
    if (studentFilter !== 'all' && r.studentName !== studentFilter) return false;
    if (subjectFilter !== 'all' && r.subject !== subjectFilter) return false;
    return true;
  });

  const handleDownloadIndividualPdf = async (attemptId: string) => {
    const { data, error } = await supabase.rpc('get_student_attempt_review', {
      p_attempt_id: attemptId,
    });
    if (error || !data) {
      showToast('Export failed', error?.message ?? 'Could not load attempt details', 'error');
      return;
    }
    exportAttemptPdfReport(data as AttemptReviewPayload);
  };

  const handleDownloadExcelWithQuestions = async () => {
    setExportingExcel(true);
    try {
      const questionRows: QuestionEvaluationExportRow[] = [];
      for (const r of filtered.slice(0, 40)) {
        const { data } = await supabase.rpc('get_student_attempt_review', {
          p_attempt_id: r.attemptId,
        });
        const review = data as AttemptReviewPayload | null;
        if (!review) continue;
        review.items.forEach((item, idx) => {
          questionRows.push({
            studentName: r.studentName,
            testTitle: r.testTitle,
            questionNumber: idx + 1,
            questionText: item.question_text,
            questionType: item.question_type,
            studentAnswer: item.student_answer,
            correctOrExpected:
              item.question_type === 'short_answer'
                ? item.expected_answer || ''
                : item.correct_answer || '',
            awardedMarks: item.awarded_marks,
            maxMarks: item.max_marks,
            teacherFeedback: item.teacher_feedback,
          });
        });
      }
      exportHistoryExcelReport(filtered, questionRows);
      showToast('Excel report downloaded', 'Multi-sheet workbook generated in browser.', 'success');
    } catch (err) {
      showToast('Excel export failed', err instanceof Error ? err.message : 'Error', 'error');
    } finally {
      setExportingExcel(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">PDF & Excel Reports</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Generate printable PDF reports and multi-sheet Excel workbooks directly in your browser.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() =>
              exportHistoryPdfReport(
                filtered,
                studentFilter !== 'all'
                  ? `Performance Report — ${studentFilter}`
                  : 'Complete Examination History Report'
              )
            }
            className="inline-flex items-center gap-2 rounded-xl bg-slate-900 dark:bg-indigo-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
          >
            <FileText className="h-4 w-4" /> Export Summary PDF
          </button>
          <button
            type="button"
            disabled={filtered.length === 0 || exportingExcel}
            onClick={handleDownloadExcelWithQuestions}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
          >
            <FileSpreadsheet className="h-4 w-4" />
            {exportingExcel ? 'Generating Excel...' : 'Export Full Excel (.xlsx)'}
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        <select
          value={studentFilter}
          onChange={(e) => setStudentFilter(e.target.value)}
          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
        >
          <option value="all">All Students</option>
          {students.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>

        <select
          value={subjectFilter}
          onChange={(e) => setSubjectFilter(e.target.value)}
          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
        >
          <option value="all">All Subjects</option>
          {subjects.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={FileDown}
          title="No report data yet"
          description="Submitted examinations will appear here ready for PDF and Excel export."
        />
      ) : (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Student</th>
                  <th className="px-4 py-3 font-medium">Test</th>
                  <th className="px-4 py-3 font-medium">Subject</th>
                  <th className="px-4 py-3 font-medium">Exam Date</th>
                  <th className="px-4 py-3 font-medium">Score</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 text-right font-medium">Individual PDF</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((r) => (
                  <tr key={r.attemptId}>
                    <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">
                      {r.studentName}
                    </td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{r.testTitle}</td>
                    <td className="px-4 py-3 text-slate-500">{r.subject}</td>
                    <td className="px-4 py-3 text-slate-500">{formatDateIST(r.examDate)}</td>
                    <td className="px-4 py-3 font-bold text-slate-900 dark:text-white">
                      {r.obtainedMarks}/{r.totalMarks} ({r.percentage}%)
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={r.status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleDownloadIndividualPdf(r.attemptId)}
                        className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 px-2.5 py-1.5 font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100"
                      >
                        <FileDown className="h-3.5 w-3.5" /> Detailed PDF
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
