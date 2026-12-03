import type { EditableQuestion, QuestionOption } from '../../types/database';
import type { ExtractedPage } from './pdfProcessor';

const QUESTION_START_RE = /^(?:Q\.?\s*|Question\s*)?(\d{1,3})\s*[.):-]\s+(.+)$/i;
const OPTION_LINE_RE = /^\(?([A-Fa-f])\s*[.):]\s+(.+)$/;
const INLINE_OPTIONS_RE = /(?:^|\s)\(?([A-Fa-f])[.)]\s+/g;
const MARKS_HINT_RE = /(?:\(|\[)\s*(\d+(?:\.\d+)?)\s*(?:marks?|pts?|m)\s*(?:\)|\])/i;
const TF_HINT_RE = /\b(?:true\s*(?:\/|or)\s*false|t\s*\/\s*f)\b/i;

function splitInlineOptions(line: string): QuestionOption[] | null {
  const matches = Array.from(line.matchAll(INLINE_OPTIONS_RE));
  if (matches.length < 2) return null;

  const options: QuestionOption[] = [];
  for (let i = 0; i < matches.length; i++) {
    const label = matches[i][1].toUpperCase();
    const start = (matches[i].index ?? 0) + matches[i][0].length;
    const end = i + 1 < matches.length ? matches[i + 1].index! : line.length;
    const text = line.slice(start, end).trim();
    if (text) {
      options.push({ id: label, text });
    }
  }
  return options.length >= 2 ? options : null;
}

/**
 * Parses extracted page text into structured EditableQuestion items.
 * Never assigns an answer key automatically; marks items for teacher review.
 */
export function parseExtractedQuestions(
  pages: ExtractedPage[],
  defaultMarks = 1
): EditableQuestion[] {
  const blocks: Array<{
    textLines: string[];
    options: QuestionOption[];
    confidence: number;
    marks: number;
  }> = [];

  let current: {
    textLines: string[];
    options: QuestionOption[];
    confidence: number;
    marks: number;
  } | null = null;

  for (const page of pages) {
    const rawLines = page.text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    for (const line of rawLines) {
      const qMatch = line.match(QUESTION_START_RE);
      if (qMatch) {
        if (current) blocks.push(current);
        let body = qMatch[2].trim();
        let marks = defaultMarks;
        const marksMatch = body.match(MARKS_HINT_RE);
        if (marksMatch) {
          marks = Math.max(0.5, Number(marksMatch[1]) || defaultMarks);
          body = body.replace(MARKS_HINT_RE, '').trim();
        }
        current = {
          textLines: [body],
          options: [],
          confidence: page.confidence,
          marks,
        };
        continue;
      }

      if (!current) continue;

      // Check for multiple options on one line e.g. "(A) 2  (B) 4  (C) 6  (D) 8"
      const inlineOpts = splitInlineOptions(line);
      if (inlineOpts) {
        current.options.push(...inlineOpts);
        continue;
      }

      // Check single option line e.g. "A) Nitrogen" or "(B) Oxygen"
      const optMatch = line.match(OPTION_LINE_RE);
      if (optMatch) {
        current.options.push({
          id: optMatch[1].toUpperCase(),
          text: optMatch[2].trim(),
        });
        continue;
      }

      // Otherwise append as continuation of question text (before options start)
      if (current.options.length === 0) {
        const marksMatch = line.match(MARKS_HINT_RE);
        if (marksMatch) {
          current.marks = Math.max(0.5, Number(marksMatch[1]) || current.marks);
        }
        current.textLines.push(line.replace(MARKS_HINT_RE, '').trim());
      } else {
        // Continuation of the last option text
        const last = current.options[current.options.length - 1];
        last.text = `${last.text} ${line}`.trim();
      }
    }
  }

  if (current) blocks.push(current);

  return blocks.map((b) => {
    const questionText = b.textLines.join(' ').replace(/\s+/g, ' ').trim();
    const isTF =
      TF_HINT_RE.test(questionText) ||
      (b.options.length === 2 &&
        b.options.some((o) => /^true$/i.test(o.text)) &&
        b.options.some((o) => /^false$/i.test(o.text)));

    if (isTF) {
      return {
        tempId: crypto.randomUUID(),
        question_text: questionText,
        question_type: 'true_false',
        options: [
          { id: 'true', text: 'True' },
          { id: 'false', text: 'False' },
        ],
        marks: b.marks,
        topic: '',
        image_path: null,
        ocr_confidence: b.confidence,
        needs_review: true, // Always require teacher verification
        correct_answer: '',
        expected_answer: '',
        marking_guidelines: '',
        explanation: '',
      };
    }

    if (b.options.length >= 2) {
      const normalizedOpts = b.options.map((o, idx) => ({
        id: String.fromCharCode(65 + idx),
        text: o.text,
      }));
      return {
        tempId: crypto.randomUUID(),
        question_text: questionText,
        question_type: 'mcq',
        options: normalizedOpts,
        marks: b.marks,
        topic: '',
        image_path: null,
        ocr_confidence: b.confidence,
        needs_review: true,
        correct_answer: '',
        expected_answer: '',
        marking_guidelines: '',
        explanation: '',
      };
    }

    return {
      tempId: crypto.randomUUID(),
      question_text: questionText,
      question_type: 'short_answer',
      options: [],
      marks: b.marks,
      topic: '',
      image_path: null,
      ocr_confidence: b.confidence,
      needs_review: true,
      correct_answer: '',
      expected_answer: '',
      marking_guidelines: '',
      explanation: '',
    };
  });
}
