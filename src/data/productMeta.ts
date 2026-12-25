// الماركة ورقم الصنف في القائمة الجاهزة محفوظين في آخر الوصف: ⟦الماركة|الرقم⟧
// (بدون حقول جديدة، فلا تحتاج قواعد Firestore أي تعديل)
const META = /⟦([^|⟦⟧]*)\|([^|⟦⟧]*)⟧\s*$/;

export function decodeMeta(raw: unknown) {
  const text = String(raw ?? '');
  const m = text.match(META);
  return {
    description: text.replace(META, '').trim(),
    brand: m?.[1] || undefined,
    catalogKey: m?.[2] || undefined,
  };
}

export function encodeMeta(description: string, brand?: string, catalogKey?: string): string {
  const clean = (v?: string) => (v ?? '').replace(/[|⟦⟧]/g, ' ').trim().slice(0, 40);
  const meta = clean(brand) || clean(catalogKey) ? `⟦${clean(brand)}|${clean(catalogKey)}⟧` : '';
  return decodeMeta(description).description.slice(0, 400 - meta.length) + meta;
}

export function titleWithBrand(p: { title: string; brand?: string }): string {
  return p.brand ? `${p.title} — ${p.brand}` : p.title;
}
