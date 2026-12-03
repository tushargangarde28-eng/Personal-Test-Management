import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { recognizeImageWithTesseract } from './tesseractOcr';

GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface ExtractedPage {
  pageNumber: number;
  text: string;
  confidence: number;
  method: 'pdf-text' | 'ocr';
}

export interface OcrProgressUpdate {
  currentPage: number;
  totalPages: number;
  stage: 'loading' | 'extracting' | 'ocr' | 'done';
  message: string;
  pageProgress?: number;
}

/**
 * Reconstructs readable lines from PDF.js text items sorted top-to-bottom, left-to-right.
 */
function reconstructLinesFromItems(
  items: Array<{ str?: string; transform?: number[] }>
): string {
  const positioned = items
    .filter((item) => typeof item.str === 'string' && item.str.trim().length > 0 && Array.isArray(item.transform))
    .map((item) => ({
      text: item.str!,
      x: item.transform![4],
      y: item.transform![5],
    }));

  if (positioned.length === 0) return '';

  // Sort top-to-bottom (higher y first in PDF coordinate space), then left-to-right
  positioned.sort((a, b) => {
    if (Math.abs(a.y - b.y) > 4) return b.y - a.y;
    return a.x - b.x;
  });

  const lines: string[] = [];
  let currentY = positioned[0].y;
  let currentLine: string[] = [];

  for (const item of positioned) {
    if (Math.abs(item.y - currentY) > 5) {
      lines.push(currentLine.join(' ').replace(/\s+/g, ' ').trim());
      currentLine = [item.text];
      currentY = item.y;
    } else {
      currentLine.push(item.text);
    }
  }
  if (currentLine.length > 0) {
    lines.push(currentLine.join(' ').replace(/\s+/g, ' ').trim());
  }

  return lines.filter(Boolean).join('\n');
}

export async function processPdfDocument(
  file: File,
  onProgress?: (update: OcrProgressUpdate) => void
): Promise<ExtractedPage[]> {
  onProgress?.({
    currentPage: 0,
    totalPages: 0,
    stage: 'loading',
    message: 'Reading PDF structure...',
  });

  const buffer = await file.arrayBuffer();
  const pdf = await getDocument({ data: buffer }).promise;
  const totalPages = pdf.numPages;
  const results: ExtractedPage[] = [];

  for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
    onProgress?.({
      currentPage: pageNum,
      totalPages,
      stage: 'extracting',
      message: `Checking embedded text on page ${pageNum} of ${totalPages}...`,
    });

    const page = await pdf.getPage(pageNum);
    const textContent = await page.getTextContent();
    const extracted = reconstructLinesFromItems(
      textContent.items as Array<{ str?: string; transform?: number[] }>
    );

    const alphaCount = extracted.replace(/[^a-zA-Z0-9]/g, '').length;
    if (alphaCount >= 40) {
      results.push({
        pageNumber: pageNum,
        text: extracted,
        confidence: 98,
        method: 'pdf-text',
      });
      continue;
    }

    // Fallback to Tesseract OCR for scanned PDF page
    onProgress?.({
      currentPage: pageNum,
      totalPages,
      stage: 'ocr',
      message: `Scanned page detected — running browser OCR on page ${pageNum} of ${totalPages}...`,
      pageProgress: 0,
    });

    const viewport = page.getViewport({ scale: 2.0 });
    const canvas = document.createElement('canvas');
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Could not initialize canvas context for PDF OCR');
    }

    await page.render({ canvasContext: context, viewport, canvas }).promise;

    const ocrResult = await recognizeImageWithTesseract(canvas, (pct) => {
      onProgress?.({
        currentPage: pageNum,
        totalPages,
        stage: 'ocr',
        message: `Running OCR on page ${pageNum} of ${totalPages} (${Math.round(pct)}%)...`,
        pageProgress: pct,
      });
    });

    results.push({
      pageNumber: pageNum,
      text: ocrResult.text,
      confidence: ocrResult.confidence,
      method: 'ocr',
    });
  }

  onProgress?.({
    currentPage: totalPages,
    totalPages,
    stage: 'done',
    message: 'Document processing complete.',
  });

  return results;
}

export async function processImageDocument(
  file: File,
  onProgress?: (update: OcrProgressUpdate) => void
): Promise<ExtractedPage[]> {
  onProgress?.({
    currentPage: 1,
    totalPages: 1,
    stage: 'ocr',
    message: 'Running browser OCR on image...',
    pageProgress: 0,
  });

  const ocrResult = await recognizeImageWithTesseract(file, (pct) => {
    onProgress?.({
      currentPage: 1,
      totalPages: 1,
      stage: 'ocr',
      message: `Recognizing text (${Math.round(pct)}%)...`,
      pageProgress: pct,
    });
  });

  onProgress?.({
    currentPage: 1,
    totalPages: 1,
    stage: 'done',
    message: 'Image OCR complete.',
  });

  return [
    {
      pageNumber: 1,
      text: ocrResult.text,
      confidence: ocrResult.confidence,
      method: 'ocr',
    },
  ];
}
