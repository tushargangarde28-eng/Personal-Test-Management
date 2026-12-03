import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  UploadCloud,
  FileText,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Plus,
  Eye,
  Save,
  Send,
  Download,
  Trash2,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import {
  processImageDocument,
  processPdfDocument,
  type ExtractedPage,
  type OcrProgressUpdate,
} from '../../lib/ocr/pdfProcessor';
import { parseExtractedQuestions } from '../../lib/ocr/questionParser';
import { createBlankQuestion, saveTestWithQuestions } from '../../lib/testService';
import { computeTotalMarks, validateQuestionSet } from '../../lib/grading';
import { formatDateTimeIST } from '../../lib/date';
import { QuestionEditorCard } from '../../components/test/QuestionEditorCard';
import { TestPreviewModal } from '../../components/test/TestPreviewModal';
import type { Difficulty, EditableQuestion, TestFileRecord, TestStatus } from '../../types/database';

const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

export function UploadPaperPage() {
  const { user, teacherSettings } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadedFileRecordId, setUploadedFileRecordId] = useState<string | null>(null);

  const [processing, setProcessing] = useState(false);
  const [ocrProgress, setOcrProgress] = useState<OcrProgressUpdate | null>(null);
  const [ocrError, setOcrError] = useState<string | null>(null);
  const [extractedPages, setExtractedPages] = useState<ExtractedPage[]>([]);
  const [showRawText, setShowRawText] = useState(false);

  // Test metadata for extracted questions
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [topic, setTopic] = useState('');
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [durationMinutes, setDurationMinutes] = useState(
    teacherSettings?.default_duration_minutes ?? 60
  );
  const [instructions, setInstructions] = useState(
    teacherSettings?.default_instructions ?? 'Read all questions carefully before answering.'
  );
  const [questions, setQuestions] = useState<EditableQuestion[]>([]);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);

  // Library of previously uploaded papers
  const [libraryFiles, setLibraryFiles] = useState<TestFileRecord[]>([]);

  const loadLibrary = async () => {
    if (!user) return;
    const { data } = await supabase
      .from('test_files')
      .select('*')
      .eq('teacher_id', user.id)
      .order('created_at', { ascending: false });
    setLibraryFiles((data as TestFileRecord[]) ?? []);
  };

  useEffect(() => {
    loadLibrary();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const validateAndRunFile = async (file: File) => {
    if (!user) return;
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    const allowedExt = ['pdf', 'jpg', 'jpeg', 'png'];
    if (!allowedExt.includes(ext)) {
      showToast('Unsupported format', 'Upload a PDF, JPG, JPEG, or PNG file.', 'error');
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      showToast('File exceeds 10 MB', 'Maximum recommended upload size is 10 MB per paper.', 'error');
      return;
    }

    setSelectedFile(file);
    if (!title) {
      setTitle(file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' '));
    }
    setOcrError(null);
    setValidationErrors([]);
    setExtractedPages([]);
    setUploadProgress(20);

    const storagePath = `${user.id}/${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    const { error: upErr } = await supabase.storage
      .from('question-papers')
      .upload(storagePath, file, { contentType: file.type, upsert: false });

    if (upErr) {
      setUploadProgress(0);
      showToast('Storage upload failed', upErr.message, 'error');
      return;
    }

    setUploadProgress(70);
    const { data: fileRow, error: dbErr } = await supabase
      .from('test_files')
      .insert({
        teacher_id: user.id,
        file_name: file.name,
        storage_path: storagePath,
        file_type: ext as TestFileRecord['file_type'],
        file_size_bytes: file.size,
        ocr_status: 'processing',
      })
      .select('id')
      .single();

    if (dbErr) {
      showToast('Could not log file metadata', dbErr.message, 'error');
    } else if (fileRow) {
      setUploadedFileRecordId(fileRow.id);
    }

    setUploadProgress(100);
    loadLibrary();
    await runExtraction(file, fileRow?.id ?? null);
  };

  const runExtraction = async (file: File, fileRecordId: string | null) => {
    setProcessing(true);
    setOcrError(null);

    try {
      const ext = file.name.split('.').pop()?.toLowerCase();
      const pages =
        ext === 'pdf'
          ? await processPdfDocument(file, setOcrProgress)
          : await processImageDocument(file, setOcrProgress);

      setExtractedPages(pages);
      const parsed = parseExtractedQuestions(
        pages,
        teacherSettings?.default_marks_per_question ?? 1
      );

      if (parsed.length === 0) {
        setOcrError(
          'No numbered questions could be detected automatically. View raw extracted text or add questions manually below.'
        );
        setQuestions([createBlankQuestion(teacherSettings?.default_marks_per_question ?? 1)]);
      } else {
        setQuestions(parsed);
        showToast(
          'Extraction complete',
          `Detected ${parsed.length} question(s). Review and enter answer keys before publishing.`,
          'success'
        );
      }

      if (fileRecordId) {
        await supabase.from('test_files').update({ ocr_status: 'completed' }).eq('id', fileRecordId);
        loadLibrary();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'OCR processing failed';
      setOcrError(`${msg}. You can retry OCR or enter questions manually.`);
      if (fileRecordId) {
        await supabase.from('test_files').update({ ocr_status: 'failed' }).eq('id', fileRecordId);
        loadLibrary();
      }
    } finally {
      setProcessing(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) validateAndRunFile(file);
  };

  const markAllVerified = () => {
    setQuestions((prev) => prev.map((q) => ({ ...q, needs_review: false })));
    showToast('Questions marked verified', 'Now ensure all MCQ / True-False correct answers are set.', 'info');
  };

  const handleSaveTest = async (status: TestStatus, redirectAssign = false) => {
    if (!user) return;
    const errs: string[] = [];
    if (!title.trim()) errs.push('Test title is required.');
    if (!subject.trim()) errs.push('Subject is required.');
    if (status === 'published') {
      errs.push(...validateQuestionSet(questions));
      const unreviewed = questions.filter((q) => q.needs_review).length;
      if (unreviewed > 0) {
        errs.push(
          `${unreviewed} OCR question(s) still require teacher verification ("Needs Review"). Review or click "Mark All Verified" before publishing.`
        );
      }
    } else if (questions.length === 0) {
      errs.push('Add at least one question before saving draft.');
    }

    if (errs.length > 0) {
      setValidationErrors(errs);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    setValidationErrors([]);
    setSaving(true);
    try {
      const savedTestId = await saveTestWithQuestions({
        teacherId: user.id,
        title,
        subject,
        topic,
        description: selectedFile ? `Imported from ${selectedFile.name}` : 'Imported via Question Paper Library',
        difficulty,
        duration_minutes: durationMinutes,
        instructions,
        status,
        source_type: 'ocr',
        available_from: null,
        deadline: null,
        questions,
      });

      if (uploadedFileRecordId) {
        await supabase
          .from('test_files')
          .update({ test_id: savedTestId })
          .eq('id', uploadedFileRecordId);
      }

      showToast(
        status === 'published' ? 'Test published' : 'Draft saved',
        `"${title}" saved successfully.`,
        'success'
      );

      if (redirectAssign) {
        navigate(`/teacher/assignments?testId=${savedTestId}`);
      } else {
        navigate(`/teacher/tests/${savedTestId}/edit`);
      }
    } catch (err) {
      showToast('Save failed', err instanceof Error ? err.message : 'Error saving test', 'error');
    } finally {
      setSaving(false);
    }
  };

  const downloadPaper = async (fileRec: TestFileRecord) => {
    const { data, error } = await supabase.storage
      .from('question-papers')
      .createSignedUrl(fileRec.storage_path, 300);
    if (error || !data?.signedUrl) {
      showToast('Download failed', error?.message ?? 'Could not create signed link', 'error');
      return;
    }
    window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
  };

  const deletePaper = async (fileRec: TestFileRecord) => {
    await supabase.storage.from('question-papers').remove([fileRec.storage_path]);
    await supabase.from('test_files').delete().eq('id', fileRec.id);
    setLibraryFiles((prev) => prev.filter((f) => f.id !== fileRec.id));
    showToast('Paper removed', `${fileRec.file_name} deleted from private storage.`, 'success');
  };

  const avgConfidence =
    extractedPages.length > 0
      ? Math.round(
          extractedPages.reduce((s, p) => s + p.confidence, 0) / extractedPages.length
        )
      : null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
          Upload Question Paper (PDF / Image OCR)
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          Original papers stay in private Supabase Storage. Text extraction and OCR run 100% locally in your browser.
        </p>
      </div>

      {/* Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={handleDrop}
        className={`rounded-2xl border-2 border-dashed p-8 text-center transition-colors ${
          dragActive
            ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/30'
            : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900'
        }`}
      >
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400">
          <UploadCloud className="h-6 w-6" />
        </div>
        <h2 className="mt-3 text-base font-semibold text-slate-900 dark:text-white">
          Drag & drop a question paper here
        </h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Supports PDF (text-based & scanned), JPG, JPEG, PNG • Max 10 MB
        </p>
        <label className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-xl bg-slate-900 dark:bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 dark:hover:bg-indigo-700">
          <span>Choose File</span>
          <input
            type="file"
            accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) validateAndRunFile(f);
            }}
            className="hidden"
          />
        </label>

        {uploadProgress > 0 && (
          <div className="mt-5 max-w-md mx-auto space-y-1.5 text-left">
            <div className="flex justify-between text-xs text-slate-600 dark:text-slate-300">
              <span className="truncate">{selectedFile?.name}</span>
              <span>{uploadProgress}% uploaded</span>
            </div>
            <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-indigo-600 transition-all"
                style={{ width: `${uploadProgress}%` }}
              />
            </div>
          </div>
        )}

        {processing && ocrProgress && (
          <div className="mt-4 max-w-md mx-auto rounded-xl bg-indigo-50 dark:bg-indigo-950/50 p-3 text-xs text-indigo-800 dark:text-indigo-200">
            <p className="font-medium">{ocrProgress.message}</p>
            {ocrProgress.totalPages > 0 && (
              <p className="mt-1 text-[11px] opacity-80">
                Page {ocrProgress.currentPage} of {ocrProgress.totalPages}
              </p>
            )}
          </div>
        )}
      </div>

      {ocrError && (
        <div className="rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{ocrError}</span>
          </div>
          {selectedFile && (
            <button
              type="button"
              disabled={processing}
              onClick={() => runExtraction(selectedFile, uploadedFileRecordId)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 px-3 py-1.5 text-xs font-semibold text-white"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Retry OCR
            </button>
          )}
        </div>
      )}

      {validationErrors.length > 0 && (
        <div className="rounded-2xl border border-rose-300 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 p-4 text-xs text-rose-800 dark:text-rose-200 space-y-1">
          <p className="font-semibold">Please resolve before continuing:</p>
          <ul className="list-disc pl-5 space-y-0.5">
            {validationErrors.map((e, idx) => (
              <li key={idx}>{e}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Raw Extracted Text Collapsible Reference */}
      {extractedPages.length > 0 && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <button
            type="button"
            onClick={() => setShowRawText((s) => !s)}
            className="w-full flex items-center justify-between px-5 py-3.5 text-left text-sm font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800/50"
          >
            <span className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              Raw Extracted Document Text ({extractedPages.length} page{extractedPages.length > 1 ? 's' : ''})
              {avgConfidence !== null && (
                <span className="rounded-full bg-indigo-50 dark:bg-indigo-950 px-2.5 py-0.5 text-xs text-indigo-700 dark:text-indigo-300">
                  Avg Confidence: {avgConfidence}%
                </span>
              )}
            </span>
            {showRawText ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
          {showRawText && (
            <div className="border-t border-slate-200 dark:border-slate-800 p-4 space-y-3 max-h-80 overflow-y-auto bg-slate-50 dark:bg-slate-950">
              {extractedPages.map((p) => (
                <div key={p.pageNumber} className="space-y-1">
                  <p className="text-xs font-bold text-indigo-600 dark:text-indigo-400">
                    Page {p.pageNumber} ({p.method === 'pdf-text' ? 'Direct PDF Text' : 'Tesseract OCR'} •{' '}
                    {Math.round(p.confidence)}%)
                  </p>
                  <pre className="whitespace-pre-wrap text-xs text-slate-700 dark:text-slate-300 font-mono bg-white dark:bg-slate-900 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
                    {p.text || '(No text extracted on this page)'}
                  </pre>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Editable Extracted Test Section */}
      {questions.length > 0 && (
        <div className="space-y-5">
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Review & Configure Test
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  OCR never auto-publishes or guesses answer keys. Verify questions and enter correct answers below.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={markAllVerified}
                  className="rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 px-3 py-1.5 text-xs font-semibold text-amber-800 dark:text-amber-200"
                >
                  Mark All Verified
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  <Eye className="h-3.5 w-3.5" /> Preview
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSaveTest('draft')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  <Save className="h-3.5 w-3.5" /> Save Draft
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSaveTest('published')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-3.5 py-1.5 text-xs font-semibold text-white"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" /> Publish
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSaveTest('published', true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white"
                >
                  <Send className="h-3.5 w-3.5" /> Publish & Assign
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div className="lg:col-span-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Test Title *
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Subject *
                </label>
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="e.g. Science"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Duration (mins)
                </label>
                <input
                  type="number"
                  min={1}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(Math.max(1, Number(e.target.value) || 60))}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Difficulty
                </label>
                <select
                  value={difficulty}
                  onChange={(e) => setDifficulty(e.target.value as Difficulty)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                >
                  <option value="easy">Easy</option>
                  <option value="medium">Medium</option>
                  <option value="hard">Hard</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Topic
                </label>
                <input
                  type="text"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Instructions
                </label>
                <input
                  type="text"
                  value={instructions}
                  onChange={(e) => setInstructions(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>
          </section>

          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Extracted Questions ({questions.length}) • Total Marks: {computeTotalMarks(questions)}
            </h3>
            <button
              type="button"
              onClick={() =>
                setQuestions((prev) => [
                  ...prev,
                  createBlankQuestion(teacherSettings?.default_marks_per_question ?? 1),
                ])
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white"
            >
              <Plus className="h-4 w-4" /> Add Question
            </button>
          </div>

          <div className="space-y-4">
            {questions.map((q, idx) => (
              <QuestionEditorCard
                key={q.tempId}
                question={q}
                index={idx}
                totalCount={questions.length}
                onChange={(upd) =>
                  setQuestions((prev) => prev.map((item, i) => (i === idx ? upd : item)))
                }
                onDelete={() => setQuestions((prev) => prev.filter((_, i) => i !== idx))}
                onMoveUp={() => {
                  if (idx === 0) return;
                  setQuestions((prev) => {
                    const copy = [...prev];
                    [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
                    return copy;
                  });
                }}
                onMoveDown={() => {
                  if (idx === questions.length - 1) return;
                  setQuestions((prev) => {
                    const copy = [...prev];
                    [copy[idx + 1], copy[idx]] = [copy[idx], copy[idx + 1]];
                    return copy;
                  });
                }}
              />
            ))}
          </div>
        </div>
      )}

      {/* Uploaded Question Paper Archive */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
        <h2 className="text-base font-semibold text-slate-900 dark:text-white mb-4">
          Private Question Paper Library
        </h2>
        {libraryFiles.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400 py-4 text-center">
            Uploaded PDF and image papers will appear here.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2.5 pr-4 font-medium">File Name</th>
                  <th className="py-2.5 pr-4 font-medium">Type</th>
                  <th className="py-2.5 pr-4 font-medium">Size</th>
                  <th className="py-2.5 pr-4 font-medium">OCR Status</th>
                  <th className="py-2.5 pr-4 font-medium">Uploaded</th>
                  <th className="py-2.5 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {libraryFiles.map((f) => (
                  <tr key={f.id}>
                    <td className="py-3 pr-4 font-medium text-slate-900 dark:text-slate-100">
                      {f.file_name}
                    </td>
                    <td className="py-3 pr-4 uppercase text-slate-500">{f.file_type}</td>
                    <td className="py-3 pr-4 text-slate-500">
                      {(f.file_size_bytes / 1024 / 1024).toFixed(2)} MB
                    </td>
                    <td className="py-3 pr-4 capitalize text-slate-700 dark:text-slate-300">
                      {f.ocr_status}
                    </td>
                    <td className="py-3 pr-4 text-slate-500">{formatDateTimeIST(f.created_at)}</td>
                    <td className="py-3 text-right">
                      <button
                        type="button"
                        onClick={() => downloadPaper(f)}
                        className="inline-flex items-center gap-1 rounded-lg p-1.5 text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-950/40"
                        title="Download original file"
                      >
                        <Download className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deletePaper(f)}
                        className="inline-flex items-center gap-1 rounded-lg p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        title="Delete file"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <TestPreviewModal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        title={title}
        subject={subject}
        topic={topic}
        durationMinutes={durationMinutes}
        instructions={instructions}
        questions={questions}
      />
    </div>
  );
}
