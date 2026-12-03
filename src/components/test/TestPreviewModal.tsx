import { useEffect, useState } from 'react';
import { Clock, FileText, Award } from 'lucide-react';
import { Modal } from '../common/Modal';
import { supabase } from '../../lib/supabase';
import type { EditableQuestion } from '../../types/database';
import { computeTotalMarks } from '../../lib/grading';

interface TestPreviewModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subject: string;
  topic: string;
  durationMinutes: number;
  instructions: string;
  questions: EditableQuestion[];
}

export function TestPreviewModal({
  open,
  onClose,
  title,
  subject,
  topic,
  durationMinutes,
  instructions,
  questions,
}: TestPreviewModalProps) {
  const [signedImages, setSignedImages] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    const paths = questions.map((q) => q.image_path).filter((p): p is string => Boolean(p));
    if (paths.length === 0) return;

    Promise.all(
      paths.map(async (path) => {
        const { data } = await supabase.storage.from('question-images').createSignedUrl(path, 1800);
        return [path, data?.signedUrl ?? ''] as const;
      })
    ).then((entries) => {
      setSignedImages(Object.fromEntries(entries.filter(([, url]) => Boolean(url))));
    });
  }, [open, questions]);

  const totalMarks = computeTotalMarks(questions);

  return (
    <Modal open={open} onClose={onClose} title="Examination Preview (Student View)" maxWidthClass="max-w-4xl">
      <div className="space-y-5">
        <div className="rounded-2xl bg-slate-900 text-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs uppercase tracking-wider text-indigo-300 font-semibold">
                {subject || 'Subject'} {topic ? `• ${topic}` : ''}
              </p>
              <h2 className="text-xl font-bold mt-1">{title || 'Untitled Examination'}</h2>
            </div>
            <div className="flex items-center gap-4 text-xs">
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-1.5">
                <Clock className="h-4 w-4 text-indigo-400" />
                {durationMinutes} mins
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-1.5">
                <Award className="h-4 w-4 text-emerald-400" />
                {totalMarks} Marks
              </span>
            </div>
          </div>
          {instructions && (
            <div className="mt-4 pt-3 border-t border-slate-800 text-xs text-slate-300 flex items-start gap-2">
              <FileText className="h-4 w-4 text-indigo-400 shrink-0 mt-0.5" />
              <p className="whitespace-pre-line">{instructions}</p>
            </div>
          )}
        </div>

        <div className="space-y-4">
          {questions.map((q, idx) => (
            <div
              key={q.tempId}
              className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 bg-slate-50/50 dark:bg-slate-950/50"
            >
              <div className="flex items-start justify-between gap-4">
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100 whitespace-pre-line">
                  <span className="font-bold text-indigo-600 dark:text-indigo-400 mr-2">Q{idx + 1}.</span>
                  {q.question_text || '(Empty question text)'}
                </p>
                <span className="shrink-0 rounded-lg bg-slate-200 dark:bg-slate-800 px-2 py-0.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {q.marks} {q.marks === 1 ? 'mark' : 'marks'}
                </span>
              </div>

              {q.image_path && signedImages[q.image_path] && (
                <img
                  src={signedImages[q.image_path]}
                  alt={`Diagram for question ${idx + 1}`}
                  className="max-h-56 rounded-lg border border-slate-200 dark:border-slate-700 object-contain"
                />
              )}

              {q.question_type === 'mcq' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {q.options.map((opt) => (
                    <div
                      key={opt.id}
                      className="flex items-center gap-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-700 dark:text-slate-300"
                    >
                      <span className="font-semibold text-indigo-600 dark:text-indigo-400">{opt.id}.</span>
                      <span>{opt.text || '(Empty option)'}</span>
                    </div>
                  ))}
                </div>
              )}

              {q.question_type === 'true_false' && (
                <div className="flex gap-3">
                  {['True', 'False'].map((label) => (
                    <div
                      key={label}
                      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2 text-sm text-slate-700 dark:text-slate-300"
                    >
                      {label}
                    </div>
                  ))}
                </div>
              )}

              {q.question_type === 'short_answer' && (
                <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-4 text-xs text-slate-400">
                  Student short answer text area appears here...
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
}
