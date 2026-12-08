import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorkerUrl;

export interface ProcessedFileResult {
  name: string;
  mimeType: string;
  kind: 'pdf' | 'image' | 'doc';
  sizeBytes: number;
  dataUrl: string;
  base64Raw: string;
  extractedText: string;
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export async function extractPdfText(arrayBuffer: ArrayBuffer, maxPages = 35): Promise<string> {
  try {
    const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
    const pdf = await loadingTask.promise;
    const total = Math.min(pdf.numPages, maxPages);
    const chunks: string[] = [];
    for (let i = 1; i <= total; i += 1) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      const pageText = content.items
        .map((item) => ('str' in item ? item.str : ''))
        .join(' ')
        .trim();
      if (pageText) {
        chunks.push(`[Page ${i}]\n${pageText}`);
      }
    }
    return chunks.join('\n\n');
  } catch (err) {
    console.warn('PDF text extraction fallback:', err);
    return '';
  }
}

export async function processUploadedStudyFile(file: File): Promise<ProcessedFileResult> {
  const mime = file.type || 'application/octet-stream';
  const dataUrl = await fileToDataUrl(file);
  const commaIdx = dataUrl.indexOf(',');
  const base64Raw = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : '';

  let kind: 'pdf' | 'image' | 'doc' = 'doc';
  let extractedText = '';

  if (mime === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
    kind = 'pdf';
    const buf = await file.arrayBuffer();
    extractedText = await extractPdfText(buf);
  } else if (mime.startsWith('image/')) {
    kind = 'image';
  } else if (
    mime.startsWith('text/') ||
    /\.(txt|md|csv|json)$/i.test(file.name)
  ) {
    kind = 'doc';
    extractedText = await file.text();
  }

  return {
    name: file.name,
    mimeType: mime,
    kind,
    sizeBytes: file.size,
    dataUrl,
    base64Raw,
    extractedText: extractedText.slice(0, 60_000),
  };
}
