import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Clock,
  CheckCircle2,
  Flag,
  ChevronLeft,
  ChevronRight,
  Send,
  WifiOff,
  Loader2,
  AlertCircle,
  LayoutList,
  Square,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useToast } from '../../contexts/ToastContext';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { formatCountdown, formatDateTimeIST, formatDurationSeconds } from '../../lib/date';
import type {
  AssignmentRecord,
  AttemptAnswerRecord,
  AttemptRecord,
  QuestionRecord,
  TestRecord,
} from '../../types/database';

type SaveState = 'idle' | 'saving' | 'saved' | 'offline';

export function ExamPortalPage() {
  const { assignmentId } = useParams<{ assignmentId: string }>();
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [assignment, setAssignment] = useState<(AssignmentRecord & { tests: TestRecord }) | null>(null);
  const [questions, setQuestions] = useState<QuestionRecord[]>([]);
  const [questionImages, setQuestionImages] = useState<Record<string, string>>({});
  const [attempt, setAttempt] = useState<AttemptRecord | null>(null);

  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [flagged, setFlagged] = useState<Record<string, boolean>>({});
  const [currentIdx, setCurrentIdx] = useState(0);
  const [viewMode, setViewMode] = useState<'single' | 'all'>('single');

  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [pendingServerConfirm, setPendingServerConfirm] = useState(false);
  const [submittedAttempt, setSubmittedAttempt] = useState<AttemptRecord | null>(null);

  const clockOffsetMsRef = useRef(0);
  const autoSubmittedRef = useRef(false);
  const debounceTimersRef = useRef<Record<string, number>>({});
  const dirtyQuestionsRef = useRef<Set<string>>(new Set());
  const latestAnswersRef = useRef<Record<string, string>>({});
  const latestFlaggedRef = useRef<Record<string, boolean>>({});
  const pendingSubmissionRef = useRef<{ isAuto: boolean } | null>(null);
  const pendingOfflineQueueRef = useRef<Record<string, { answer: string; marked: boolean }>>({});

  const persistAnswerToServer = useCallback(
    async (attemptId: string, questionId: string, answer: string, marked: boolean): Promise<boolean> => {
      setSaveState('saving');
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        pendingOfflineQueueRef.current[questionId] = { answer, marked };
        sessionStorage.setItem(
          `exam_queue_${attemptId}`,
          JSON.stringify(pendingOfflineQueueRef.current)
        );
        setSaveState('offline');
        return false;
      }

      const { error: rpcErr } = await supabase.rpc('save_student_answer', {
        p_attempt_id: attemptId,
        p_question_id: questionId,
        p_answer: answer,
        p_marked_for_review: marked,
      });

      if (rpcErr) {
        pendingOfflineQueueRef.current[questionId] = { answer, marked };
        sessionStorage.setItem(
          `exam_queue_${attemptId}`,
          JSON.stringify(pendingOfflineQueueRef.current)
        );
        setSaveState('offline');
        return false;
      }

      delete pendingOfflineQueueRef.current[questionId];
      dirtyQuestionsRef.current.delete(questionId);
      sessionStorage.setItem(
        `exam_queue_${attemptId}`,
        JSON.stringify(pendingOfflineQueueRef.current)
      );
      setSaveState('saved');
      return true;
    },
    []
  );

  // Flush any queued offline answers when connection comes back
  const flushOfflineQueue = useCallback(
    async (attemptId: string): Promise<boolean> => {
      const entries = Object.entries(pendingOfflineQueueRef.current);
      if (entries.length === 0) return true;
      let allSynced = true;
      for (const [qId, item] of entries) {
        const ok = await persistAnswerToServer(attemptId, qId, item.answer, item.marked);
        if (!ok) allSynced = false;
      }
      return allSynced;
    },
    [persistAnswerToServer]
  );

  useEffect(() => {
    if (!assignmentId) return;
    let active = true;

    async function initExam() {
      setLoading(true);
      setError(null);

      // 1. Fetch assignment + test details
      const { data: assignData, error: assignErr } = await supabase
        .from('assignments')
        .select('*, tests!inner(*)')
        .eq('id', assignmentId)
        .single();

      if (assignErr || !assignData) {
        if (active) {
          setError(assignErr?.message ?? 'Assignment not found');
          setLoading(false);
        }
        return;
      }

      // 2. Start or resume attempt via secure server RPC
      const { data: startPayload, error: startErr } = await supabase.rpc('start_exam_attempt', {
        p_assignment_id: assignmentId,
      });

      if (startErr || !startPayload) {
        if (active) {
          setError(startErr?.message ?? 'Unable to start examination.');
          setLoading(false);
        }
        return;
      }

      const payload = startPayload as {
        attempt: AttemptRecord;
        server_time: string;
        resumed: boolean;
      };
      const att = payload.attempt;
      clockOffsetMsRef.current = new Date(payload.server_time).getTime() - Date.now();

      // 3. Load questions (never exposes answer_keys!)
      const { data: qRows, error: qErr } = await supabase
        .from('questions')
        .select('*')
        .eq('test_id', assignData.test_id)
        .order('display_order', { ascending: true });

      if (qErr) {
        if (active) {
          setError(qErr.message);
          setLoading(false);
        }
        return;
      }

      // 4. Load previously saved answers for resume / page refresh
      const { data: savedRows } = await supabase
        .from('attempt_answers')
        .select('*')
        .eq('attempt_id', att.id);

      const initialAnswers: Record<string, string> = {};
      const initialFlagged: Record<string, boolean> = {};
      for (const row of (savedRows as AttemptAnswerRecord[]) ?? []) {
        initialAnswers[row.question_id] = row.answer ?? '';
        initialFlagged[row.question_id] = Boolean(row.marked_for_review);
      }

      // Restore any unsynced answers from temporary sessionStorage queue
      const rawQueue = sessionStorage.getItem(`exam_queue_${att.id}`);
      if (rawQueue) {
        try {
          const parsedQueue = JSON.parse(rawQueue) as Record<string, { answer: string; marked: boolean }>;
          pendingOfflineQueueRef.current = parsedQueue;
          for (const [qId, item] of Object.entries(parsedQueue)) {
            initialAnswers[qId] = item.answer;
            initialFlagged[qId] = item.marked;
          }
        } catch {
          // ignore corrupted queue
        }
      }

      // 5. Fetch signed URLs for question diagrams
      const typedQuestions = (qRows as QuestionRecord[]) ?? [];
      const imgPaths = typedQuestions.map((q) => q.image_path).filter((p): p is string => Boolean(p));
      if (imgPaths.length > 0) {
        const entries = await Promise.all(
          imgPaths.map(async (path) => {
            const { data } = await supabase.storage.from('question-images').createSignedUrl(path, 7200);
            return [path, data?.signedUrl ?? ''] as const;
          })
        );
        if (active) {
          setQuestionImages(Object.fromEntries(entries.filter(([, u]) => Boolean(u))));
        }
      }

      if (!active) return;
      setAssignment(assignData as AssignmentRecord & { tests: TestRecord });
      setAttempt(att);
      setQuestions(typedQuestions);
      latestAnswersRef.current = initialAnswers;
      latestFlaggedRef.current = initialFlagged;
      setAnswers(initialAnswers);
      setFlagged(initialFlagged);
      setLoading(false);

      if (Object.keys(pendingOfflineQueueRef.current).length > 0) {
        flushOfflineQueue(att.id);
      }
    }

    initExam();
    return () => {
      active = false;
    };
  }, [assignmentId, flushOfflineQueue]);

  const submitAttempt = useCallback(
    async (isAuto: boolean) => {
      if (!attempt || submitting || submittedAttempt) return;
      setSubmitting(true);
      setConfirmSubmitOpen(false);
      pendingSubmissionRef.current = { isAuto };

      // Flush pending debounced edits into server before submission
      Object.values(debounceTimersRef.current).forEach((t) => window.clearTimeout(t));
      for (const qId of Array.from(dirtyQuestionsRef.current)) {
        await persistAnswerToServer(
          attempt.id,
          qId,
          latestAnswersRef.current[qId] ?? '',
          Boolean(latestFlaggedRef.current[qId])
        );
      }

      const synced = await flushOfflineQueue(attempt.id);
      if (!synced || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        setSubmitting(false);
        setPendingServerConfirm(true);
        showToast(
          'Waiting for connection',
          'Submission requires server confirmation and will automatically complete when online.',
          'info'
        );
        return;
      }

      const { data, error: subErr } = await supabase.rpc('submit_exam_attempt', {
        p_attempt_id: attempt.id,
        p_auto_submitted: isAuto,
      });

      setSubmitting(false);

      if (subErr) {
        setPendingServerConfirm(true);
        showToast('Submission awaiting server confirmation', subErr.message, 'error');
        return;
      }

      pendingSubmissionRef.current = null;
      setPendingServerConfirm(false);
      sessionStorage.removeItem(`exam_queue_${attempt.id}`);
      setSubmittedAttempt(data as AttemptRecord);
      showToast(
        isAuto ? 'Time expired — Exam Auto-Submitted' : 'Examination Submitted',
        'Your answers have been securely recorded by the server.',
        'success'
      );
    },
    [attempt, submitting, submittedAttempt, persistAnswerToServer, flushOfflineQueue, showToast]
  );

  // Listen for reconnect events to sync queued answers and complete pending submission
  useEffect(() => {
    if (!attempt) return;
    const onOnline = async () => {
      const allSynced = await flushOfflineQueue(attempt.id);
      if (allSynced && pendingSubmissionRef.current) {
        submitAttempt(pendingSubmissionRef.current.isAuto);
      }
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [attempt, flushOfflineQueue, submitAttempt]);

  // Server-authoritative countdown ticker
  useEffect(() => {
    if (!attempt || submittedAttempt) return;

    const updateTimer = () => {
      const expiresMs = new Date(attempt.expires_at).getTime();
      const serverNow = Date.now() + clockOffsetMsRef.current;
      const secs = Math.max(0, Math.floor((expiresMs - serverNow) / 1000));
      setRemainingSeconds(secs);

      if (secs <= 0 && !autoSubmittedRef.current) {
        autoSubmittedRef.current = true;
        submitAttempt(true);
      }
    };

    updateTimer();
    const id = window.setInterval(updateTimer, 1000);
    return () => window.clearInterval(id);
  }, [attempt, submittedAttempt, submitAttempt]);

  const handleAnswerChange = (questionId: string, value: string, immediate = false) => {
    if (!attempt || submittedAttempt) return;
    latestAnswersRef.current[questionId] = value;
    dirtyQuestionsRef.current.add(questionId);
    setAnswers((prev) => ({ ...prev, [questionId]: value }));
    const isMarked = Boolean(latestFlaggedRef.current[questionId]);

    if (debounceTimersRef.current[questionId]) {
      window.clearTimeout(debounceTimersRef.current[questionId]);
    }

    if (immediate) {
      persistAnswerToServer(attempt.id, questionId, value, isMarked);
    } else {
      setSaveState('saving');
      debounceTimersRef.current[questionId] = window.setTimeout(() => {
        persistAnswerToServer(attempt.id, questionId, value, isMarked);
      }, 600);
    }
  };

  const handleToggleFlag = (questionId: string) => {
    if (!attempt || submittedAttempt) return;
    const nextMarked = !flagged[questionId];
    latestFlaggedRef.current[questionId] = nextMarked;
    dirtyQuestionsRef.current.add(questionId);
    setFlagged((prev) => ({ ...prev, [questionId]: nextMarked }));
    persistAnswerToServer(attempt.id, questionId, latestAnswersRef.current[questionId] ?? '', nextMarked);
  };

  if (loading) {
    return <LoadingSpinner fullScreen label="Preparing your secure examination environment..." />;
  }

  if (error) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4">
        <div className="max-w-md w-full rounded-2xl border border-rose-200 dark:border-rose-900 bg-white dark:bg-slate-900 p-6 text-center space-y-4">
          <AlertCircle className="h-10 w-10 text-rose-500 mx-auto" />
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">Cannot Open Examination</h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">{error}</p>
          <button
            type="button"
            onClick={() => navigate('/student')}
            className="rounded-xl bg-slate-900 dark:bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white"
          >
            Return to Dashboard
          </button>
        </div>
      </div>
    );
  }

  if (submittedAttempt) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4">
        <div className="max-w-lg w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-5 shadow-lg">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-100 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="h-8 w-8" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Examination Submitted</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              {assignment?.tests.title} • Answers locked and recorded.
            </p>
          </div>

          <div className="rounded-xl bg-slate-50 dark:bg-slate-950 p-4 text-left space-y-2.5 text-xs text-slate-600 dark:text-slate-300">
            <div className="flex justify-between">
              <span>Submission Status</span>
              <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                Submitted — Pending Release
              </span>
            </div>
            <div className="flex justify-between">
              <span>Submitted At (IST)</span>
              <span className="font-semibold">{formatDateTimeIST(submittedAttempt.submitted_at)}</span>
            </div>
            <div className="flex justify-between">
              <span>Time Taken</span>
              <span className="font-semibold">
                {formatDurationSeconds(submittedAttempt.time_taken_seconds)}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 pt-1 border-t border-slate-200 dark:border-slate-800">
              Your answers are locked and saved securely. Your detailed scorecard, marks, and teacher feedback will appear once your teacher releases the result.
            </p>
          </div>

          <button
            type="button"
            onClick={() => navigate('/student')}
            className="w-full rounded-xl bg-indigo-600 hover:bg-indigo-700 px-4 py-2.5 text-sm font-semibold text-white"
          >
            Back to Student Dashboard
          </button>
        </div>
      </div>
    );
  }

  const currentQuestion = questions[currentIdx];
  const answeredCount = questions.filter((q) => (answers[q.id] ?? '').trim().length > 0).length;

  const renderQuestionCard = (q: QuestionRecord, idx: number) => {
    const val = answers[q.id] ?? '';
    const isFlagged = Boolean(flagged[q.id]);

    return (
      <div
        key={q.id}
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 shadow-xs space-y-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div className="space-y-1">
            <span className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
              Question {idx + 1} of {questions.length} {q.topic ? `• ${q.topic}` : ''}
            </span>
            <p className="text-base font-medium text-slate-900 dark:text-white whitespace-pre-line leading-relaxed">
              {q.question_text}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
              {q.marks} {q.marks === 1 ? 'mark' : 'marks'}
            </span>
            <button
              type="button"
              onClick={() => handleToggleFlag(q.id)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                isFlagged
                  ? 'border-amber-400 bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Flag className="h-3.5 w-3.5" />
              {isFlagged ? 'Marked' : 'Mark for Review'}
            </button>
          </div>
        </div>

        {q.image_path && questionImages[q.image_path] && (
          <img
            src={questionImages[q.image_path]}
            alt={`Question ${idx + 1} diagram`}
            className="max-h-72 rounded-xl border border-slate-200 dark:border-slate-700 object-contain bg-slate-50 dark:bg-slate-950 p-2"
          />
        )}

        {q.question_type === 'mcq' && (
          <div className="space-y-2.5">
            {q.options.map((opt) => {
              const selected = val === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleAnswerChange(q.id, opt.id, true)}
                  className={`w-full flex items-center gap-3 rounded-xl border px-4 py-3 text-left text-sm transition-all ${
                    selected
                      ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/50 text-slate-900 dark:text-white ring-2 ring-indigo-500/20'
                      : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold ${
                      selected
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {opt.id}
                  </span>
                  <span className="flex-1">{opt.text}</span>
                </button>
              );
            })}
          </div>
        )}

        {q.question_type === 'true_false' && (
          <div className="grid grid-cols-2 gap-3">
            {(['true', 'false'] as const).map((choice) => {
              const selected = val === choice;
              return (
                <button
                  key={choice}
                  type="button"
                  onClick={() => handleAnswerChange(q.id, choice, true)}
                  className={`rounded-xl border px-4 py-3 text-sm font-semibold capitalize transition-all ${
                    selected
                      ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 ring-2 ring-indigo-500/20'
                      : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {choice}
                </button>
              );
            })}
          </div>
        )}

        {q.question_type === 'short_answer' && (
          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
              Your Answer
            </label>
            <textarea
              rows={5}
              value={val}
              onChange={(e) => handleAnswerChange(q.id, e.target.value, false)}
              placeholder="Write your clear, complete answer here..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-4 py-3 text-sm text-slate-900 dark:text-slate-100 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>
        )}
      </div>
    );
  };

  const isLowTime = remainingSeconds !== null && remainingSeconds <= 120;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col">
      {/* Distraction-Free Exam Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md px-4 sm:px-6 py-3">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
              {assignment?.tests.subject} • {assignment?.tests.total_marks} Marks
            </p>
            <h1 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white truncate">
              {assignment?.tests.title}
            </h1>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            {/* Autosave Status */}
            <div className="text-xs font-medium flex items-center gap-1.5">
              {saveState === 'saving' && (
                <span className="text-slate-500 flex items-center gap-1">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Saving...
                </span>
              )}
              {saveState === 'saved' && (
                <span className="text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Saved
                </span>
              )}
              {saveState === 'offline' && (
                <span className="text-amber-600 dark:text-amber-400 flex items-center gap-1">
                  <WifiOff className="h-3.5 w-3.5" /> Offline queued
                </span>
              )}
            </div>

            {/* Server-Synced Countdown Timer */}
            <div
              className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 font-mono text-sm font-bold ${
                isLowTime
                  ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300 animate-pulse'
                  : 'bg-slate-900 text-white dark:bg-indigo-600'
              }`}
            >
              <Clock className="h-4 w-4" />
              <span>{remainingSeconds !== null ? formatCountdown(remainingSeconds) : '--:--'}</span>
            </div>

            <button
              type="button"
              onClick={() => setViewMode((m) => (m === 'single' ? 'all' : 'single'))}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              {viewMode === 'single' ? (
                <>
                  <LayoutList className="h-4 w-4" /> All Questions
                </>
              ) : (
                <>
                  <Square className="h-4 w-4" /> Single View
                </>
              )}
            </button>

            <button
              type="button"
              disabled={submitting}
              onClick={() => setConfirmSubmitOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-4 py-2 text-xs font-semibold text-white"
            >
              <Send className="h-3.5 w-3.5" /> Submit Test
            </button>
          </div>
        </div>
      </header>

      {/* Main Exam Body */}
      {pendingServerConfirm && (
        <div className="bg-amber-50 dark:bg-amber-950/60 border-b border-amber-300 dark:border-amber-800 px-4 py-3">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-200">
            <span className="flex items-center gap-2 font-medium">
              <WifiOff className="h-4 w-4 shrink-0" />
              Submission not yet confirmed by server. Your saved answers are queued securely and will submit automatically once reconnected.
            </span>
            <button
              type="button"
              disabled={submitting}
              onClick={() => submitAttempt(Boolean(pendingSubmissionRef.current?.isAuto))}
              className="rounded-lg bg-amber-600 hover:bg-amber-700 px-3 py-1.5 font-semibold text-white disabled:opacity-50"
            >
              {submitting ? 'Confirming...' : 'Retry Server Submission'}
            </button>
          </div>
        </div>
      )}
      <div className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-4 gap-6 items-start">
        {/* Questions Area */}
        <div className="lg:col-span-3 space-y-5">
          {viewMode === 'single' && currentQuestion ? (
            <>
              {renderQuestionCard(currentQuestion, currentIdx)}
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  disabled={currentIdx === 0}
                  onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" /> Previous
                </button>
                <button
                  type="button"
                  disabled={currentIdx === questions.length - 1}
                  onClick={() => setCurrentIdx((i) => Math.min(questions.length - 1, i + 1))}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-40"
                >
                  Next <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </>
          ) : (
            <div className="space-y-5">
              {questions.map((q, idx) => renderQuestionCard(q, idx))}
            </div>
          )}
        </div>

        {/* Question Navigation Panel */}
        <aside className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-4 lg:sticky lg:top-24">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Question Navigator</h2>
            <span className="text-xs text-slate-500">
              {answeredCount}/{questions.length} answered
            </span>
          </div>

          <div className="grid grid-cols-5 gap-2">
            {questions.map((q, idx) => {
              const isAnswered = (answers[q.id] ?? '').trim().length > 0;
              const isFlag = Boolean(flagged[q.id]);
              const isCurr = viewMode === 'single' && idx === currentIdx;

              let tone =
                'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300';
              if (isFlag) {
                tone =
                  'border-amber-400 bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300';
              } else if (isAnswered) {
                tone =
                  'border-emerald-500 bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300';
              }

              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => {
                    setViewMode('single');
                    setCurrentIdx(idx);
                  }}
                  className={`h-9 rounded-lg border text-xs font-bold transition-all ${tone} ${
                    isCurr ? 'ring-2 ring-indigo-600 ring-offset-1 dark:ring-offset-slate-900' : ''
                  }`}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>

          <div className="space-y-1.5 pt-3 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
            <div className="flex items-center gap-2">
              <span className="h-3 w-3 rounded bg-emerald-500/80" /> Answered
            </div>
            <div className="flex items-center gap-2">
              <span className="h-3 w-3 rounded bg-amber-400" /> Marked for Review
            </div>
            <div className="flex items-center gap-2">
              <span className="h-3 w-3 rounded border border-slate-300 dark:border-slate-600" /> Unanswered
            </div>
          </div>
        </aside>
      </div>

      <ConfirmDialog
        open={confirmSubmitOpen}
        title="Submit Examination?"
        message={`You have answered ${answeredCount} out of ${questions.length} questions. Once submitted, your answers will be locked and cannot be edited.`}
        confirmLabel="Yes, Submit Now"
        variant="primary"
        loading={submitting}
        onConfirm={() => submitAttempt(false)}
        onCancel={() => setConfirmSubmitOpen(false)}
      />
    </div>
  );
}
