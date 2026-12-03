/**
 * Minimal RFC 4180 CSV for admin exports (participants, members).
 *
 * Every cell is quoted, and cells that a spreadsheet would read as a formula
 * (starting with = + - @, tab or carriage return) get a leading apostrophe,
 * so member-entered names can't run formulas in Excel / Sheets (CSV
 * injection). Rows end with CRLF; the file starts with a UTF-8 BOM so Excel
 * opens accents correctly.
 */

export type CsvValue = string | number | boolean | null | undefined;

const FORMULA_START = /^[=+\-@\t\r]/;

export function csvCell(value: CsvValue): string {
  let text = value === null || value === undefined ? "" : String(value);
  if (FORMULA_START.test(text) && typeof value !== "number") text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export function toCsv(header: readonly string[], rows: readonly (readonly CsvValue[])[]): string {
  const lines = [header, ...rows].map((row) => row.map(csvCell).join(","));
  return `﻿${lines.join("\r\n")}\r\n`;
}

/** Response headers for a CSV download, e.g. csvHeaders("participants-run.csv"). */
export function csvHeaders(filename: string): HeadersInit {
  const safe = filename.replace(/[^\w.-]+/g, "-");
  return {
    "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": `attachment; filename="${safe}"`,
    "Cache-Control": "no-store",
  };
}
