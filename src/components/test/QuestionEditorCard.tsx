import { Trash2, Plus, BookmarkPlus, AlertTriangle, CheckCircle2, ArrowUp, ArrowDown } from 'lucide-react';
import type { EditableQuestion, QuestionType } from '../../types/database';
import { QuestionImageUploader } from './QuestionImageUploader';

interface QuestionEditorCardProps {
  question: EditableQuestion;
  index: number;
  totalCount: number;
  onChange: (updated: EditableQuestion) => void;
  onDelete: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onSaveToBank?: (q: EditableQuestion) => void;
}

export function QuestionEditorCard({
  question,
  index,
  totalCount,
  onChange,
  onDelete,
  onMoveUp,
  onMoveDown,
  onSaveToBank,
}: QuestionEditorCardProps) {
  const handleTypeChange = (nextType: QuestionType) => {
    if (nextType === question.question_type) return;
    if (nextType === 'mcq') {
      onChange({
        ...question,
        question_type: 'mcq',
        options:
          question.options.length >= 2
            ? question.options
            : [
                { id: 'A', text: '' },
                { id: 'B', text: '' },
                { id: 'C', text: '' },
                { id: 'D', text: '' },
              ],
        correct_answer: '',
      });
    } else if (nextType === 'true_false') {
      onChange({
        ...question,
        question_type: 'true_false',
        options: [
          { id: 'true', text: 'True' },
          { id: 'false', text: 'False' },
        ],
        correct_answer: 'true',
      });
    } else {
      onChange({
        ...question,
        question_type: 'short_answer',
        options: [],
        correct_answer: '',
      });
    }
  };

  const addOption = () => {
    const nextLetter = String.fromCharCode(65 + question.options.length);
    onChange({
      ...question,
      options: [...question.options, { id: nextLetter, text: '' }],
    });
  };

  const removeOption = (optId: string) => {
    if (question.options.length <= 2) return;
    const filtered = question.options
      .filter((o) => o.id !== optId)
      .map((o, i) => ({ id: String.fromCharCode(65 + i), text: o.text }));
    const stillValid = filtered.some((o) => o.id === question.correct_answer);
    onChange({
      ...question,
      options: filtered,
      correct_answer: stillValid ? question.correct_answer : '',
    });
  };

  const updateOptionText = (optId: string, text: string) => {
    onChange({
      ...question,
      options: question.options.map((o) => (o.id === optId ? { ...o, text } : o)),
    });
  };

  return (
    <div
      className={`rounded-2xl border bg-white dark:bg-slate-900 p-5 shadow-xs transition-all ${
        question.needs_review
          ? 'border-amber-400 dark:border-amber-600 ring-2 ring-amber-400/20'
          : 'border-slate-200 dark:border-slate-800'
      }`}
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-2.5 flex-wrap">
          <span className="inline-flex h-7 px-2.5 items-center justify-center rounded-lg bg-slate-900 dark:bg-indigo-600 text-xs font-bold text-white">
            Q{index + 1}
          </span>
          <select
            value={question.question_type}
            onChange={(e) => handleTypeChange(e.target.value as QuestionType)}
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200"
          >
            <option value="mcq">Multiple Choice (MCQ)</option>
            <option value="true_false">True / False</option>
            <option value="short_answer">Short Answer</option>
          </select>

          {question.ocr_confidence !== null && (
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                question.ocr_confidence >= 75
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
              }`}
            >
              OCR Confidence: {Math.round(question.ocr_confidence)}%
            </span>
          )}

          {question.needs_review && (
            <button
              type="button"
              onClick={() => onChange({ ...question, needs_review: false })}
              className="inline-flex items-center gap-1 rounded-full bg-amber-100 dark:bg-amber-950 px-2.5 py-0.5 text-xs font-medium text-amber-800 dark:text-amber-300 hover:bg-amber-200"
              title="Click to mark as verified"
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              Needs Review — Mark Verified
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <div className="flex items-center gap-1.5 mr-2">
            <label className="text-xs font-medium text-slate-500 dark:text-slate-400">Marks</label>
            <input
              type="number"
              min={0.5}
              step={0.5}
              value={question.marks}
              onChange={(e) => onChange({ ...question, marks: Math.max(0.5, Number(e.target.value) || 1) })}
              className="w-16 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2 py-1 text-xs font-semibold text-slate-900 dark:text-slate-100"
            />
          </div>

          <button
            type="button"
            onClick={onMoveUp}
            disabled={index === 0}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30"
            title="Move up"
          >
            <ArrowUp className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onMoveDown}
            disabled={index === totalCount - 1}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30"
            title="Move down"
          >
            <ArrowDown className="h-4 w-4" />
          </button>
          {onSaveToBank && (
            <button
              type="button"
              onClick={() => onSaveToBank(question)}
              className="rounded-lg p-1.5 text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-950/50"
              title="Save to reusable Question Bank"
            >
              <BookmarkPlus className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onDelete}
            className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
            title="Delete question"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Question Text & Topic */}
      <div className="mt-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div className="md:col-span-3">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Question Text *
            </label>
            <textarea
              rows={3}
              value={question.question_text}
              onChange={(e) => onChange({ ...question, question_text: e.target.value })}
              placeholder="Enter the question statement..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Topic Tag
            </label>
            <input
              type="text"
              value={question.topic}
              onChange={(e) => onChange({ ...question, topic: e.target.value })}
              placeholder="e.g. Algebra"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-indigo-500 focus:outline-none"
            />
          </div>
        </div>

        <QuestionImageUploader
          imagePath={question.image_path}
          onChange={(image_path) => onChange({ ...question, image_path })}
        />

        {/* Type-specific Answer Key Editor */}
        {question.question_type === 'mcq' && (
          <div className="space-y-2.5 pt-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Options (Select the radio button for the correct answer)
              </label>
              <button
                type="button"
                onClick={addOption}
                className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400"
              >
                <Plus className="h-3.5 w-3.5" /> Add Option
              </button>
            </div>

            <div className="space-y-2">
              {question.options.map((opt) => {
                const isSelected = question.correct_answer === opt.id;
                return (
                  <div key={opt.id} className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => onChange({ ...question, correct_answer: opt.id })}
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border text-xs font-bold transition-colors ${
                        isSelected
                          ? 'border-emerald-600 bg-emerald-600 text-white'
                          : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-indigo-500'
                      }`}
                      title={`Mark option ${opt.id} as correct`}
                    >
                      {opt.id}
                    </button>
                    <input
                      type="text"
                      value={opt.text}
                      onChange={(e) => updateOptionText(opt.id, e.target.value)}
                      placeholder={`Option ${opt.id} text`}
                      className={`flex-1 rounded-xl border px-3 py-2 text-sm focus:outline-none ${
                        isSelected
                          ? 'border-emerald-400 bg-emerald-50/40 dark:border-emerald-700 dark:bg-emerald-950/20 text-slate-900 dark:text-slate-100'
                          : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100'
                      }`}
                    />
                    {question.options.length > 2 && (
                      <button
                        type="button"
                        onClick={() => removeOption(opt.id)}
                        className="p-1.5 text-slate-400 hover:text-rose-500"
                        title="Remove option"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Answer Explanation (Optional — shown after result release)
              </label>
              <input
                type="text"
                value={question.explanation}
                onChange={(e) => onChange({ ...question, explanation: e.target.value })}
                placeholder="Explain why the correct answer is right..."
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>
        )}

        {question.question_type === 'true_false' && (
          <div className="space-y-2.5 pt-2">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Correct Answer
            </label>
            <div className="flex gap-3">
              {(['true', 'false'] as const).map((val) => {
                const selected = question.correct_answer === val;
                return (
                  <button
                    key={val}
                    type="button"
                    onClick={() => onChange({ ...question, correct_answer: val })}
                    className={`flex items-center gap-2 rounded-xl border px-4 py-2 text-sm font-medium capitalize transition-colors ${
                      selected
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {selected && <CheckCircle2 className="h-4 w-4" />}
                    {val}
                  </button>
                );
              })}
            </div>
            <input
              type="text"
              value={question.explanation}
              onChange={(e) => onChange({ ...question, explanation: e.target.value })}
              placeholder="Optional explanation..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
            />
          </div>
        )}

        {question.question_type === 'short_answer' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Expected Answer (For Teacher Evaluation)
              </label>
              <textarea
                rows={2}
                value={question.expected_answer}
                onChange={(e) => onChange({ ...question, expected_answer: e.target.value })}
                placeholder="Model answer / key points expected..."
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Marking Guidelines (Optional)
              </label>
              <textarea
                rows={2}
                value={question.marking_guidelines}
                onChange={(e) => onChange({ ...question, marking_guidelines: e.target.value })}
                placeholder="e.g. 1 mark for formula, 1 mark for final value..."
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
