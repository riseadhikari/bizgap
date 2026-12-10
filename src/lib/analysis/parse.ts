import Papa from 'papaparse';
import { extractText } from 'unpdf';
import type { SourceDocument } from '@/lib/types';
export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_TOTAL_CHARS = 60000;
export async function parseFile(file: File): Promise<SourceDocument> {
  if (!file.size || file.size > MAX_FILE_BYTES)
    throw new Error(`${file.name}: files must be between 1 byte and 5 MB.`);
  const extension = file.name.split('.').pop()?.toLowerCase();
  let text: string;
  if (extension === 'pdf') {
    const result = await extractText(new Uint8Array(await file.arrayBuffer()), {
      mergePages: true,
    });
    text = result.text;
  } else {
    const raw = await file.text();
    if (extension === 'csv') {
      const parsed = Papa.parse<Record<string, string>>(raw, {
        header: true,
        skipEmptyLines: true,
      });
      if (
        !parsed.meta.fields?.length ||
        parsed.errors.some((e) => e.type === 'Quotes' || e.type === 'Delimiter')
      )
        throw new Error(`${file.name}: could not read this CSV. Check its headers and quoting.`);
      text = parsed.data
        .map(
          (row, i) =>
            `Row ${i + 1}: ${Object.entries(row)
              .map(([k, v]) => `${k}: ${v}`)
              .join('; ')}`,
        )
        .join('\n');
    } else if (extension === 'json') {
      try {
        text = JSON.stringify(JSON.parse(raw), null, 2);
      } catch {
        throw new Error(`${file.name}: invalid JSON.`);
      }
    } else if (['txt', 'md'].includes(extension || '')) text = raw;
    else throw new Error(`${file.name}: use CSV, JSON, TXT, Markdown, or a text-based PDF.`);
  }
  text = text.replace(/\u0000/g, '').trim();
  if (text.length < 30)
    throw new Error(`${file.name}: too little readable text. Scanned PDFs need OCR first.`);
  return { id: crypto.randomUUID(), name: file.name.slice(0, 180), text, size: file.size };
}
