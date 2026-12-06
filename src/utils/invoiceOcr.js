import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.entry';
import { createWorker } from 'tesseract.js';
import { parseInvoiceText } from './invoiceParser';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

const MAX_PDF_TEXT_PAGES = 3;
const MIN_EMBEDDED_TEXT_LENGTH = 25;

const runImageOcr = async (imageSource, onProgress) => {
  const worker = await createWorker('eng', 1, {
    logger: (message) => {
      if (typeof onProgress === 'function' && message?.status === 'recognizing text') {
        const pct = Math.round((message.progress || 0) * 100);
        onProgress(`Scanning text (${pct}%)…`);
      }
    },
  });

  try {
    const { data } = await worker.recognize(imageSource);
    return data?.text || '';
  } finally {
    await worker.terminate().catch(() => {});
  }
};

const renderPdfFirstPageToCanvas = async (pdf) => {
  const page = await pdf.getPage(1);
  const viewport = page.getViewport({ scale: 2 });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const canvasContext = canvas.getContext('2d');
  if (!canvasContext) {
    throw new Error('Could not initialize canvas for PDF OCR.');
  }
  await page.render({ canvasContext, viewport }).promise;
  return canvas;
};

const extractTextFromPdf = async (file, onProgress) => {
  if (typeof onProgress === 'function') onProgress('Reading PDF…');
  const buffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;

  const pageCount = Math.min(pdf.numPages || 1, MAX_PDF_TEXT_PAGES);
  const pageTexts = [];
  for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    const lines = [];
    let currentLine = [];
    let lastY = null;

    for (const item of content.items || []) {
      const text = typeof item.str === 'string' ? item.str : '';
      const y = Array.isArray(item.transform) ? item.transform[5] : null;
      if (lastY !== null && y !== null && Math.abs(y - lastY) > 4 && currentLine.length) {
        lines.push(currentLine.join(' '));
        currentLine = [];
      }
      if (text.trim()) currentLine.push(text.trim());
      if (y !== null) lastY = y;
    }
    if (currentLine.length) lines.push(currentLine.join(' '));
    pageTexts.push(lines.join('\n'));
  }

  const combinedText = pageTexts.join('\n').trim();
  if (combinedText.length >= MIN_EMBEDDED_TEXT_LENGTH) {
    return combinedText;
  }

  // Fallback to OCR when the PDF contains scanned images instead of selectable text.
  if (typeof onProgress === 'function') onProgress('Running OCR on PDF…');
  const canvas = await renderPdfFirstPageToCanvas(pdf);
  return runImageOcr(canvas, onProgress);
};

/**
 * Extracts text from an uploaded image or PDF invoice in the browser and parses fields.
 */
export async function extractInvoiceFieldsFromFile(file, onProgress) {
  if (!(file instanceof File)) {
    throw new Error('Choose an invoice image or PDF to scan.');
  }

  let rawText = '';
  if (file.type === 'application/pdf') {
    rawText = await extractTextFromPdf(file, onProgress);
  } else if (file.type.startsWith('image/')) {
    if (typeof onProgress === 'function') onProgress('Loading OCR engine…');
    rawText = await runImageOcr(file, onProgress);
  } else {
    throw new Error('Scanning supports JPG, PNG, and PDF files.');
  }

  if (!rawText.trim()) {
    throw new Error('No readable text was found in this invoice.');
  }

  return {
    rawText,
    fields: parseInvoiceText(rawText),
  };
}
