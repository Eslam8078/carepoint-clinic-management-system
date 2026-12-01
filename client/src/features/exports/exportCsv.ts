export function serializeCsv(
  headers: string[],
  rows: (string | number | boolean | null | undefined)[][],
): string {
  const escapeCell = (value: string | number | boolean | null | undefined): string => {
    const raw = value == null ? '' : String(value);
    const safe = /^[\u0000-\u0020]*[=+\-@]/.test(raw) ? `'${raw}` : raw;
    return `\"${safe.replaceAll('\"', '\"\"')}\"`;
  };
  return [headers, ...rows].map((row) => row.map(escapeCell).join(',')).join('\r\n');
}

export function exportCsv(
  filename: string,
  headers: string[],
  rows: (string | number | boolean | null | undefined)[][],
): void {
  const csv = serializeCsv(headers, rows);
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
