import { MAX_VOCAB_PAIRS_PER_LIST, type VocabPair } from "../../schemas/vocabBattle";

export interface ParseVocabCsvOptions {
  swapColumns?: boolean;
  maxItems?: number;
}

export interface ParseVocabCsvResult {
  items: VocabPair[];
  skippedRows: number;
  truncatedCount: number;
  detectedHeader: boolean;
}

const HTML_TAG_RE = /<\/?[a-zA-Z][^>]*>/g;
const HEADER_TOKENS = new Set([
  "japanese",
  "japan",
  "jp",
  "ja",
  "nihongo",
  "日本語",
  "english",
  "eng",
  "en",
  "eigo",
  "英語",
  "word",
  "term",
  "meaning",
  "translation",
  "prompt",
  "answer",
]);

function stripHtml(value: string): string {
  return value.replace(HTML_TAG_RE, "").trim();
}

function splitRecords(rawText: string): string[] {
  const clean = rawText.replace(/^\uFEFF/, "");
  const records: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (ch === '"') {
      if (inQuotes && clean[i + 1] === '"') {
        current += '""';
        i++;
      } else {
        inQuotes = !inQuotes;
        current += ch;
      }
    } else if ((ch === "\n" || ch === "\r") && !inQuotes) {
      if (ch === "\r" && clean[i + 1] === "\n") {
        i++;
      }
      if (current.trim().length > 0) {
        records.push(current);
      }
      current = "";
    } else {
      current += ch;
    }
  }

  if (current.trim().length > 0) {
    records.push(current);
  }

  return records;
}

function parseDelimitedLine(line: string, delimiter: "," | "\t"): string[] {
  const fields: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      fields.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }

  fields.push(current.trim());
  return fields;
}

function detectDelimiter(records: string[]): "," | "\t" {
  let tabScore = 0;
  let commaScore = 0;

  for (const record of records.slice(0, 5)) {
    if (record.includes("\t")) tabScore++;
    if (record.includes(",")) commaScore++;
  }

  return tabScore > commaScore ? "\t" : ",";
}

function looksLikeHeader(colA: string, colB: string): boolean {
  const a = colA.trim().toLowerCase();
  const b = colB.trim().toLowerCase();
  return HEADER_TOKENS.has(a) && HEADER_TOKENS.has(b);
}

export function createPairId(index: number): string {
  return `pair-${Date.now().toString(36)}-${index}-${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Parses a 2-column Japanese/English CSV or tab-separated paste (Excel/Google Sheets).
 */
export function parseVocabCsv(
  rawText: string,
  options: ParseVocabCsvOptions = {},
): ParseVocabCsvResult {
  const maxItems = options.maxItems ?? MAX_VOCAB_PAIRS_PER_LIST;
  const swapColumns = Boolean(options.swapColumns);
  const records = splitRecords(rawText || "");

  if (records.length === 0) {
    return { items: [], skippedRows: 0, truncatedCount: 0, detectedHeader: false };
  }

  const delimiter = detectDelimiter(records);
  let detectedHeader = false;
  let skippedRows = 0;
  let truncatedCount = 0;
  const items: VocabPair[] = [];
  const seenKeys = new Set<string>();

  for (let i = 0; i < records.length; i++) {
    const fields = parseDelimitedLine(records[i], delimiter);
    if (fields.length < 2) {
      skippedRows++;
      continue;
    }

    const rawFirst = stripHtml(fields[0] ?? "");
    const rawSecond = stripHtml(fields[1] ?? "");

    if (i === 0 && looksLikeHeader(rawFirst, rawSecond)) {
      detectedHeader = true;
      continue;
    }

    const ja = (swapColumns ? rawSecond : rawFirst).slice(0, 120).trim();
    const en = (swapColumns ? rawFirst : rawSecond).slice(0, 120).trim();

    if (!ja || !en) {
      skippedRows++;
      continue;
    }

    const dedupeKey = `${ja}\u0000${en.toLowerCase()}`;
    if (seenKeys.has(dedupeKey)) {
      skippedRows++;
      continue;
    }
    seenKeys.add(dedupeKey);

    if (items.length >= maxItems) {
      truncatedCount++;
      continue;
    }

    items.push({
      id: createPairId(items.length),
      ja,
      en,
    });
  }

  return { items, skippedRows, truncatedCount, detectedHeader };
}

export function generateVocabCsvTemplate(): string {
  return [
    "Japanese,English",
    "りんご,apple",
    "図書館,library",
    "約束する,promise",
    "環境,environment",
    "参加する,participate",
  ].join("\n");
}
