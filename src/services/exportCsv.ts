// تصدير ملف CSV يفتح في Excel بالعربي (BOM)
export function downloadCsv(name: string, rows: (string | number)[][]): void {
  const cell = (v: string | number) => {
    let s = String(v ?? '');
    // منع Excel من تنفيذ نص يبدأ بعلامة معادلة
    if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const csv = '\uFEFF' + rows.map((r) => r.map(cell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${name}-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
