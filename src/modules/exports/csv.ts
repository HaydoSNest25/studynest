// CSV that opens safely in Excel and Google Sheets: every cell quoted, and cells
// that start like a formula (= + - @ tab return) prefixed with ' so a spreadsheet
// shows them as text instead of running them.
export type Column<T> = { header: string; value: (row: T) => string | number | boolean | null | undefined };

function cell(v: string | number | boolean | null | undefined): string {
  if (v === null || v === undefined) return '""';
  let s = typeof v === "boolean" ? (v ? "Yes" : "No") : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

export function toCsv<T>(rows: T[], columns: Column<T>[]): string {
  const lines = [columns.map((c) => cell(c.header)).join(","), ...rows.map((r) => columns.map((c) => cell(c.value(r))).join(","))];
  // A byte-order mark so Excel reads accents and $ correctly; CRLF line ends per RFC 4180.
  return `﻿${lines.join("\r\n")}\r\n`;
}
