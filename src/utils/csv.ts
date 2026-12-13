/**
 * Shared RFC-4180 CSV serializer & safe browser download helper.
 * Neutralizes spreadsheet formula injection (CWE-1236) by prefixing cells
 * beginning with `=`, `+`, `-`, `@`, `\t`, or `\r` with a leading single quote.
 */

const FORMULA_TRIGGER_RE = /^[=+\-@\t\r]/;

export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let str = String(value);
  if (FORMULA_TRIGGER_RE.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function serializeCsv(
  headers: readonly string[],
  rows: ReadonlyArray<readonly unknown[]>,
): string {
  const headerLine = headers.map(escapeCsvCell).join(",");
  const bodyLines = rows.map((row) => row.map(escapeCsvCell).join(","));
  return [headerLine, ...bodyLines].join("\r\n");
}

export function downloadCsvFile(
  filename: string,
  headers: readonly string[],
  rows: ReadonlyArray<readonly unknown[]>,
): void {
  const csvContent = `\uFEFF${serializeCsv(headers, rows)}`;
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
