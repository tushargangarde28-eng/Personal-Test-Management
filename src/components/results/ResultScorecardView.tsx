import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  MinusCircle,
  Clock,
  Award,
  FileDown,
  Send,
  Lock,
  Save,
  MessageSquare,
  Lightbulb,
  BookOpen,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { formatDateTimeIST, formatDurationSeconds } from '../../lib/date';
import { exportAttemptPdfReport } from '../../lib/reports/pdfReports';
import { StatusBadge } from '../common/StatusBadge';
import type { AttemptReviewPayload, ReviewItem } from '../../types/database';

interface ResultScorecardViewProps {
  review: AttemptReviewPayload;
  mode: 'student' | 'teacher';
  draftScores?: Record<string, { marks: string; feedback: string }>;
  onDraftChange?: (attemptAnswerId: string, next: { marks: string; feedback: string }) => void;
  onSaveGrade?: (attemptAnswerId: string, maxMarks: number) => void;
  savingItemId?: string | null;
  onToggleRelease?: (attemptId: string, release: boolean) => void;
}

type QuestionFilter = 'all' | 'correct' | 'incorrect' | 'unanswered' | 'short_answer';

function getPerformanceTier(pct: number): { label: string; stroke: string; badge: string } {
  if (pct >= 85) {
    return {
      label: 'Excellent',
      stroke: '#10b981',
      badge: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/30',
    };
  }
  if (pct >= 70) {
    return {
      label: 'Good',
      stroke: '#6366f1',
      badge: 'bg-indigo-500/20 text-indigo-200 border-indigo-400/30',
    };
  }
  if (pct >= 50) {
    return {
      label: 'Average',
      stroke: '#f59e0b',
      badge: 'bg-amber-500/20 text-amber-200 border-amber-400/30',
    };
  }
  return {
    label: 'Needs Improvement',
    stroke: '#f43f5e',
    badge: 'bg-rose-500/20 text-rose-200 border-rose-400/30',
  };
}

export function ResultScorecardView({
  review,
  mode,
  draftScores,
  onDraftChange,
  onSaveGrade,
  savingItemId,
  onToggleRelease,
}: ResultScorecardViewProps) {
  const { attempt, test, student, items } = review;
  const [filter, setFilter] = useState<QuestionFilter>('all');
  const [signedImages, setSignedImages] = useState<Record<string, string>>({});

  useEffect(() => {
    const paths = items.map((i) => i.image_path).filter((p): p is string => Boolean(p));
    if (paths.length === 0) return;

    let active = true;
    Promise.all(
      paths.map(async (path) => {
        const { data } = await supabase.storage.from('question-images').createSignedUrl(path, 3600);
        return [path, data?.signedUrl ?? ''] as const;
      })
    ).then((entries) => {
      if (active) {
        setSignedImages(Object.fromEntries(entries.filter(([, u]) => Boolean(u))));
      }
    });

    return () => {
      active = false;
    };
  }, [items]);

  const pct = Number(attempt.percentage || 0);
  const tier = getPerformanceTier(pct);

  // SVG circular gauge calculations
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  const strokeOffset = circumference - (Math.max(0, Math.min(100, pct)) / 100) * circumference;

  // Topic & Question-Type Breakdown
  const { topicSummary, typeSummary } = useMemo(() => {
    const tMap = new Map<string, { earned: number; max: number; count: number }>();
    const qTypeMap = new Map<string, { earned: number; max: number; count: number }>();

    for (const item of items) {
      const topicKey = item.topic?.trim() || 'General';
      const tCur = tMap.get(topicKey) ?? { earned: 0, max: 0, count: 0 };
      tCur.earned += Number(item.awarded_marks || 0);
      tCur.max += Number(item.max_marks || 0);
      tCur.count += 1;
      tMap.set(topicKey, tCur);

      const typeCur = qTypeMap.get(item.question_type) ?? { earned: 0, max: 0, count: 0 };
      typeCur.earned += Number(item.awarded_marks || 0);
      typeCur.max += Number(item.max_marks || 0);
      typeCur.count += 1;
      qTypeMap.set(item.question_type, typeCur);
    }

    return {
      topicSummary: Array.from(tMap.entries()).map(([topic, v]) => ({
        topic,
        ...v,
        pct: v.max > 0 ? Math.round((v.earned / v.max) * 100) : 0,
      })),
      typeSummary: Array.from(qTypeMap.entries()).map(([type, v]) => ({
        type,
        ...v,
        pct: v.max > 0 ? Math.round((v.earned / v.max) * 100) : 0,
      })),
    };
  }, [items]);

  const filteredItems = items.filter((item) => {
    const isUnanswered = !item.student_answer?.trim();
    if (filter === 'correct') return item.is_correct === true;
    if (filter === 'incorrect') return !isUnanswered && item.is_correct === false;
    if (filter === 'unanswered') return isUnanswered;
    if (filter === 'short_answer') return item.question_type === 'short_answer';
    return true;
  });

  const getAccentBorder = (item: ReviewItem) => {
    if (item.question_type === 'short_answer' && !item.evaluated_at) {
      return 'border-l-4 border-l-purple-500';
    }
    if (item.is_correct === true || (item.awarded_marks >= item.max_marks && item.max_marks > 0)) {
      return 'border-l-4 border-l-emerald-500';
    }
    if (item.awarded_marks > 0) {
      return 'border-l-4 border-l-amber-500';
    }
    return 'border-l-4 border-l-rose-500';
  };

  return (
    <div className="space-y-6">
      {/* Executive Scorecard Hero */}
      <section className="rounded-2xl bg-slate-900 dark:bg-slate-950 border border-slate-800 text-white p-5 sm:p-6 shadow-md">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          {/* Left: Ring + Title */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5">
            <div className="relative h-28 w-28 shrink-0 flex items-center justify-center">
              <svg className="h-28 w-28 -rotate-90" viewBox="0 0 100 100">
                <circle
                  cx="50"
                  cy="50"
                  r={radius}
                  stroke="#1e293b"
                  strokeWidth="9"
                  fill="none"
                />
                <circle
                  cx="50"
                  cy="50"
                  r={radius}
                  stroke={tier.stroke}
                  strokeWidth="9"
                  strokeLinecap="round"
                  fill="none"
                  strokeDasharray={circumference}
                  strokeDashoffset={strokeOffset}
                  className="transition-all duration-700"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-xl font-bold">{pct}%</span>
                <span className="text-[10px] text-slate-400">Score</span>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-indigo-300">
                  {test.subject} {test.topic ? `• ${test.topic}` : ''}
                </span>
                <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${tier.badge}`}>
                  {tier.label}
                </span>
                <StatusBadge status={attempt.status} />
              </div>

              <h2 className="text-xl sm:text-2xl font-bold text-white">{test.title}</h2>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-300">
                <span>
                  Student: <strong className="text-white">{student.full_name}</strong>
                </span>
                <span>Submitted: {formatDateTimeIST(attempt.submitted_at)}</span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5 text-indigo-400" />
                  {formatDurationSeconds(attempt.time_taken_seconds)}
                </span>
              </div>
            </div>
          </div>

          {/* Right: Actions */}
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => exportAttemptPdfReport(review)}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 px-4 py-2.5 text-xs font-semibold text-white transition-colors"
            >
              <FileDown className="h-4 w-4 text-indigo-400" />
              Download PDF Scorecard
            </button>

            {mode === 'teacher' && onToggleRelease && (
              <button
                type="button"
                onClick={() => onToggleRelease(attempt.id, !attempt.result_released)}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold text-white transition-colors ${
                  attempt.result_released
                    ? 'bg-slate-700 hover:bg-slate-600'
                    : 'bg-indigo-600 hover:bg-indigo-700'
                }`}
              >
                {attempt.result_released ? (
                  <>
                    <Lock className="h-4 w-4" /> Hide from Student
                  </>
                ) : (
                  <>
                    <Send className="h-4 w-4" /> Release Result
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        {/* Marks & Counts Strip */}
        <div className="mt-6 pt-5 border-t border-slate-800 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="rounded-xl bg-slate-800/70 p-3">
            <p className="text-[11px] text-slate-400 flex items-center gap-1">
              <Award className="h-3.5 w-3.5 text-indigo-400" /> Final Marks
            </p>
            <p className="text-lg font-bold mt-0.5">
              {attempt.obtained_marks} <span className="text-xs font-normal text-slate-400">/ {attempt.total_marks}</span>
            </p>
          </div>
          <div className="rounded-xl bg-slate-800/70 p-3">
            <p className="text-[11px] text-slate-400">Objective (Auto)</p>
            <p className="text-lg font-bold mt-0.5">{attempt.auto_marks}</p>
          </div>
          <div className="rounded-xl bg-slate-800/70 p-3">
            <p className="text-[11px] text-slate-400">Subjective (Manual)</p>
            <p className="text-lg font-bold mt-0.5">{attempt.manual_marks}</p>
          </div>
          <div className="rounded-xl bg-emerald-950/50 border border-emerald-900/50 p-3">
            <p className="text-[11px] text-emerald-300 flex items-center gap-1">
              <CheckCircle2 className="h-3.5 w-3.5" /> Correct
            </p>
            <p className="text-lg font-bold text-emerald-200 mt-0.5">{attempt.correct_count}</p>
          </div>
          <div className="rounded-xl bg-rose-950/50 border border-rose-900/50 p-3">
            <p className="text-[11px] text-rose-300 flex items-center gap-1">
              <XCircle className="h-3.5 w-3.5" /> Incorrect
            </p>
            <p className="text-lg font-bold text-rose-200 mt-0.5">{attempt.incorrect_count}</p>
          </div>
          <div className="rounded-xl bg-slate-800/70 p-3">
            <p className="text-[11px] text-slate-400 flex items-center gap-1">
              <MinusCircle className="h-3.5 w-3.5" /> Unanswered
            </p>
            <p className="text-lg font-bold mt-0.5">{attempt.unanswered_count}</p>
          </div>
        </div>
      </section>

      {/* Section Breakdown (By Type & By Topic) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Performance by Question Type
          </h3>
          <div className="space-y-2.5">
            {typeSummary.map((row) => (
              <div key={row.type} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="font-medium text-slate-800 dark:text-slate-200 uppercase">
                    {row.type.replace('_', ' ')} ({row.count} Qs)
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {row.earned} / {row.max} ({row.pct}%)
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-indigo-600 transition-all"
                    style={{ width: `${row.pct}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Topic Breakdown
          </h3>
          <div className="space-y-2.5">
            {topicSummary.map((row) => (
              <div key={row.topic} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                    {row.topic} ({row.count} Qs)
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {row.earned} / {row.max} ({row.pct}%)
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-purple-600 transition-all"
                    style={{ width: `${row.pct}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Filter Bar for Question-wise Review */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
          Question-by-Question Review ({filteredItems.length})
        </h3>
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'all', label: `All (${items.length})` },
              { id: 'correct', label: 'Correct' },
              { id: 'incorrect', label: 'Incorrect' },
              { id: 'unanswered', label: 'Unanswered' },
              { id: 'short_answer', label: 'Short Answer' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`rounded-xl px-3 py-1.5 text-xs font-medium transition-colors ${
                filter === tab.id
                  ? 'bg-slate-900 dark:bg-indigo-600 text-white'
                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Question Cards */}
      {filteredItems.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-sm text-slate-500">
          No questions match the selected filter.
        </div>
      ) : (
        <div className="space-y-4">
          {filteredItems.map((item) => {
            const draft = item.attempt_answer_id
              ? draftScores?.[item.attempt_answer_id] ?? {
                  marks: String(item.awarded_marks ?? 0),
                  feedback: item.teacher_feedback ?? '',
                }
              : { marks: '0', feedback: '' };

            return (
              <div
                key={item.question_id}
                className={`rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs space-y-4 ${getAccentBorder(
                  item
                )}`}
              >
                {/* Header */}
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-xs font-bold text-slate-800 dark:text-slate-200">
                        Q{item.display_order}
                      </span>
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-indigo-600 dark:text-indigo-400">
                        {item.question_type.replace('_', ' ')}
                      </span>
                      {item.topic && (
                        <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                          {item.topic}
                        </span>
                      )}
                      {item.question_type === 'short_answer' && !item.evaluated_at && (
                        <span className="rounded-full bg-purple-100 dark:bg-purple-950/70 px-2.5 py-0.5 text-[11px] font-semibold text-purple-700 dark:text-purple-300">
                          Pending Manual Evaluation
                        </span>
                      )}
                    </div>
                    <p className="text-sm sm:text-base font-medium text-slate-900 dark:text-white whitespace-pre-line">
                      {item.question_text}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {item.is_correct === true && <CheckCircle2 className="h-5 w-5 text-emerald-500" />}
                    {item.is_correct === false && <XCircle className="h-5 w-5 text-rose-500" />}
                    <span className="rounded-xl bg-slate-100 dark:bg-slate-800 px-3 py-1 text-xs font-bold text-slate-900 dark:text-white">
                      {item.awarded_marks} / {item.max_marks} marks
                    </span>
                  </div>
                </div>

                {item.image_path && signedImages[item.image_path] && (
                  <img
                    src={signedImages[item.image_path]}
                    alt={`Question ${item.display_order} diagram`}
                    className="max-h-60 rounded-xl border border-slate-200 dark:border-slate-700 object-contain bg-slate-50 dark:bg-slate-950 p-2"
                  />
                )}

                {/* MCQ Visual Option Breakdown */}
                {item.question_type === 'mcq' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {item.options.map((opt) => {
                      const isStudentChoice =
                        item.student_answer?.trim().toLowerCase() === opt.id.trim().toLowerCase();
                      const isCorrectOption =
                        item.correct_answer?.trim().toLowerCase() === opt.id.trim().toLowerCase();

                      let style =
                        'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 text-slate-700 dark:text-slate-300';
                      if (isCorrectOption) {
                        style =
                          'border-emerald-500 bg-emerald-50/80 dark:bg-emerald-950/35 text-emerald-950 dark:text-emerald-100';
                      } else if (isStudentChoice && !isCorrectOption) {
                        style =
                          'border-rose-400 bg-rose-50/80 dark:bg-rose-950/35 text-rose-950 dark:text-rose-100';
                      }

                      return (
                        <div
                          key={opt.id}
                          className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-xs ${style}`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="font-bold shrink-0">{opt.id}.</span>
                            <span className="break-words">{opt.text}</span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {isStudentChoice && (
                              <span className="rounded-md bg-slate-900 dark:bg-slate-700 px-2 py-0.5 text-[10px] font-semibold text-white">
                                {mode === 'student' ? 'Your Choice' : 'Student Choice'}
                              </span>
                            )}
                            {isCorrectOption && (
                              <span className="rounded-md bg-emerald-600 px-2 py-0.5 text-[10px] font-semibold text-white">
                                Correct
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* True / False Visual Comparison */}
                {item.question_type === 'true_false' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="rounded-xl bg-slate-50 dark:bg-slate-950 p-3 border border-slate-200 dark:border-slate-800">
                      <p className="font-semibold text-slate-500 mb-1">
                        {mode === 'student' ? 'Your Answer' : 'Student Answer'}
                      </p>
                      <p className="font-bold capitalize text-slate-900 dark:text-white">
                        {item.student_answer || '(Not answered)'}
                      </p>
                    </div>
                    <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/25 p-3 border border-emerald-200 dark:border-emerald-900">
                      <p className="font-semibold text-emerald-700 dark:text-emerald-400 mb-1">
                        Correct Answer
                      </p>
                      <p className="font-bold capitalize text-emerald-900 dark:text-emerald-200">
                        {item.correct_answer || '—'}
                      </p>
                    </div>
                  </div>
                )}

                {/* Short Answer Side-by-Side */}
                {item.question_type === 'short_answer' && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                      <div className="rounded-xl bg-slate-50 dark:bg-slate-950 p-3.5 border border-slate-200 dark:border-slate-800">
                        <p className="font-semibold text-slate-500 mb-1">
                          {mode === 'student' ? 'Your Response' : 'Student Response'}
                        </p>
                        <p className="text-slate-900 dark:text-slate-100 whitespace-pre-line leading-relaxed">
                          {item.student_answer || '(Not answered)'}
                        </p>
                      </div>
                      <div className="rounded-xl bg-emerald-50/60 dark:bg-emerald-950/20 p-3.5 border border-emerald-200/70 dark:border-emerald-900/60">
                        <p className="font-semibold text-emerald-700 dark:text-emerald-400 mb-1">
                          Expected Answer & Marking Guidelines
                        </p>
                        <p className="text-slate-900 dark:text-slate-100 whitespace-pre-line leading-relaxed">
                          {item.expected_answer || 'Evaluated manually by teacher.'}
                        </p>
                        {item.marking_guidelines && (
                          <p className="mt-2 pt-2 border-t border-emerald-200/60 dark:border-emerald-900/50 text-[11px] text-slate-600 dark:text-slate-300">
                            <strong>Guidelines:</strong> {item.marking_guidelines}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Teacher Manual Grading Controls */}
                    {mode === 'teacher' && item.attempt_answer_id && onDraftChange && onSaveGrade && (
                      <div className="rounded-xl bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-900 p-3.5 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-indigo-900 dark:text-indigo-200">
                            Teacher Manual Evaluation
                          </span>
                          <div className="flex items-center gap-1.5">
                            <span className="text-[11px] text-slate-500 mr-1">Quick Award:</span>
                            {[
                              { label: '0', val: 0 },
                              { label: '50%', val: Math.round((item.max_marks / 2) * 100) / 100 },
                              { label: 'Full', val: item.max_marks },
                            ].map((preset) => (
                              <button
                                key={preset.label}
                                type="button"
                                onClick={() =>
                                  onDraftChange(item.attempt_answer_id!, {
                                    ...draft,
                                    marks: String(preset.val),
                                  })
                                }
                                className="rounded-lg border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50"
                              >
                                {preset.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                          <div>
                            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                              Marks (Max {item.max_marks})
                            </label>
                            <input
                              type="number"
                              min={0}
                              max={item.max_marks}
                              step={0.5}
                              value={draft.marks}
                              onChange={(e) =>
                                onDraftChange(item.attempt_answer_id!, {
                                  ...draft,
                                  marks: e.target.value,
                                })
                              }
                              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-semibold text-slate-900 dark:text-slate-100"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                              Evaluation Feedback
                            </label>
                            <input
                              type="text"
                              value={draft.feedback}
                              onChange={(e) =>
                                onDraftChange(item.attempt_answer_id!, {
                                  ...draft,
                                  feedback: e.target.value,
                                })
                              }
                              placeholder="Write constructive feedback for the student..."
                              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                            />
                          </div>
                          <button
                            type="button"
                            disabled={savingItemId === item.attempt_answer_id}
                            onClick={() => onSaveGrade(item.attempt_answer_id!, item.max_marks)}
                            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-50"
                          >
                            <Save className="h-3.5 w-3.5" />
                            {savingItemId === item.attempt_answer_id ? 'Saving...' : 'Save Grade'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Teacher Feedback Callout (Student & Read-Only View) */}
                {item.teacher_feedback && (mode === 'student' || item.question_type !== 'short_answer') && (
                  <div className="rounded-xl bg-indigo-50/80 dark:bg-indigo-950/35 border border-indigo-200 dark:border-indigo-900 px-3.5 py-2.5 text-xs text-indigo-950 dark:text-indigo-200 flex items-start gap-2">
                    <MessageSquare className="h-4 w-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-semibold">Teacher Feedback: </span>
                      <span>{item.teacher_feedback}</span>
                    </div>
                  </div>
                )}

                {/* Explanation Callout */}
                {item.explanation && (
                  <div className="rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 text-xs text-slate-600 dark:text-slate-300 flex items-start gap-2">
                    <Lightbulb className="h-4 w-4 text-amber-500 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-semibold text-slate-800 dark:text-slate-200">Explanation: </span>
                      <span>{item.explanation}</span>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
