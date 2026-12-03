import { createWorker } from 'tesseract.js';

export interface TesseractResult {
  text: string;
  confidence: number;
}

export async function recognizeImageWithTesseract(
  image: File | HTMLCanvasElement | Blob,
  onProgress?: (percent: number) => void
): Promise<TesseractResult> {
  const worker = await createWorker('eng', 1, {
    logger: (m) => {
      if (m.status === 'recognizing text' && typeof m.progress === 'number') {
        onProgress?.(m.progress * 100);
      }
    },
  });

  try {
    const { data } = await worker.recognize(image);
    return {
      text: data.text ?? '',
      confidence: typeof data.confidence === 'number' ? data.confidence : 0,
    };
  } finally {
    await worker.terminate();
  }
}
