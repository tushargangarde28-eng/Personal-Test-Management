import { Link } from 'react-router-dom';
import {
  Clock,
  Eye,
  Send,
  Lock,
  CheckCircle2,
  XCircle,
  MinusCircle,
  User,
} from 'lucide-react';
import { formatDateTimeIST, formatDurationSeconds } from '../../lib/date';
import { StatusBadge } from '../common/StatusBadge';
import type { AttemptRecord, TestRecord } from '../../types/database';

interface ResultSummaryCardProps {
  mode: 'teacher' | 'student';
  attempt: AttemptRecord;
  test: TestRecord;
  studentName?: string;
  studentEmail?: string;
  pendingShortCount?: number;
  onOpenScorecard?: (attemptId: string) => void;
  detailHref?: string;
  onToggleRelease?: (attemptId: string, release: boolean) => void;
}

export function ResultSummaryCard({
  mode,
  attempt,
  test,
  studentName,
  studentEmail,
  pendingShortCount = 0,
  onOpenScorecard,
  detailHref,
  onToggleRelease,
}: ResultSummaryCardProps) {
  const pct = Number(attempt.percentage || 0);

  const pctBadgeTone =
    pct >= 85
      ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300'
      : pct >= 70
      ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300'
      : pct >= 50
      ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
      : 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300';

  const barTone =
    pct >= 85
      ? 'bg-emerald-500'
      : pct >= 70
      ? 'bg-indigo-600'
      : pct >= 50
      ? 'bg-amber-500'
      : 'bg-rose-500';

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs flex flex-col justify-between gap-4 hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors">
      <div className="space-y-3.5">
        {/* Top Row: Subject/Topic + Status + Percentage */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                {test.subject} {test.topic ? `• ${test.topic}` : ''}
              </span>
              <StatusBadge status={attempt.status} />
              {mode === 'teacher' && (
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                    attempt.result_released
                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                  }`}
                >
                  {!attempt.result_released && <Lock className="h-3 w-3" />}
                  {attempt.result_released ? 'Released' : 'Hidden'}
                </span>
              )}
            </div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white line-clamp-1">
              {test.title}
            </h3>
            {studentName && (
              <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <User className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                <span className="font-medium text-slate-700 dark:text-slate-300">{studentName}</span>
                {studentEmail && <span className="truncate hidden sm:inline">({studentEmail})</span>}
              </p>
            )}
          </div>

          <span className={`shrink-0 rounded-xl px-3 py-1.5 text-sm font-bold ${pctBadgeTone}`}>
            {pct}%
          </span>
        </div>

        {/* Progress Bar */}
        <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all ${barTone}`}
            style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
          />
        </div>

        {/* Unified 4-Tile Info Grid (Same for Teacher & Student) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
          <div className="rounded-xl bg-slate-50 dark:bg-slate-950 p-2.5 border border-slate-100 dark:border-slate-800/80">
            <p className="text-[11px] text-slate-500">Final Score</p>
            <p className="font-bold text-slate-900 dark:text-white mt-0.5">
              {attempt.obtained_marks} / {attempt.total_marks}
            </p>
            <p className="text-[10px] text-slate-400 mt-0.5">
              Auto {attempt.auto_marks} • Manual {attempt.manual_marks}
            </p>
          </div>

          <div className="rounded-xl bg-slate-50 dark:bg-slate-950 p-2.5 border border-slate-100 dark:border-slate-800/80">
            <p className="text-[11px] text-slate-500">Accuracy</p>
            <div className="flex items-center gap-2 mt-1 font-semibold">
              <span className="inline-flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" /> {attempt.correct_count}
              </span>
              <span className="inline-flex items-center gap-0.5 text-rose-500">
                <XCircle className="h-3.5 w-3.5" /> {attempt.incorrect_count}
              </span>
              <span className="inline-flex items-center gap-0.5 text-slate-400">
                <MinusCircle className="h-3.5 w-3.5" /> {attempt.unanswered_count}
              </span>
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 dark:bg-slate-950 p-2.5 border border-slate-100 dark:border-slate-800/80">
            <p className="text-[11px] text-slate-500">Time Taken</p>
            <p className="font-bold text-slate-900 dark:text-white mt-0.5 inline-flex items-center gap-1">
              <Clock className="h-3.5 w-3.5 text-indigo-500" />
              {formatDurationSeconds(attempt.time_taken_seconds)}
            </p>
          </div>

          <div className="rounded-xl bg-slate-50 dark:bg-slate-950 p-2.5 border border-slate-100 dark:border-slate-800/80">
            <p className="text-[11px] text-slate-500">Submitted (IST)</p>
            <p className="font-semibold text-slate-800 dark:text-slate-200 mt-0.5 text-[11px]">
              {formatDateTimeIST(attempt.submitted_at)}
            </p>
          </div>
        </div>
      </div>

      {/* Footer Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
        <div>
          {mode === 'teacher' && pendingShortCount > 0 && (
            <span className="rounded-full bg-purple-100 dark:bg-purple-950/70 px-2.5 py-1 text-[11px] font-semibold text-purple-700 dark:text-purple-300">
              {pendingShortCount} short answer{pendingShortCount > 1 ? 's' : ''} pending grading
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {mode === 'teacher' && onToggleRelease && (
            <button
              type="button"
              onClick={() => onToggleRelease(attempt.id, !attempt.result_released)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                attempt.result_released
                  ? 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  : 'border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
              }`}
            >
              {attempt.result_released ? (
                <>
                  <Lock className="h-3.5 w-3.5" /> Unrelease
                </>
              ) : (
                <>
                  <Send className="h-3.5 w-3.5" /> Release Result
                </>
              )}
            </button>
          )}

          {onOpenScorecard ? (
            <button
              type="button"
              onClick={() => onOpenScorecard(attempt.id)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors"
            >
              <Eye className="h-3.5 w-3.5" />
              {mode === 'teacher' && pendingShortCount > 0 ? 'Evaluate & Scorecard' : 'Open Full Scorecard'}
            </button>
          ) : (
            detailHref && (
              <Link
                to={detailHref}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors"
              >
                <Eye className="h-3.5 w-3.5" /> Open Full Scorecard
              </Link>
            )
          )}
        </div>
      </div>
    </div>
  );
}
