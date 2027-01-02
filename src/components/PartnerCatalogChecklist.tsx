import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ClipboardList,
  Loader2,
  Plus,
  Search,
  X,
} from 'lucide-react';
import {
  calculateCustomerPriceWithMarkup,
  extractBaseAndMarkup,
  MerchantProduct,
  Partner,
  PRODUCT_CATEGORIES,
  PRODUCT_UNITS,
  ProductCategory,
} from '../data/services';
import {
  normalizeCatalogTitle,
  PLUMBING_CATALOG_TEMPLATES,
} from '../data/plumbingCatalog';
import {
  BatchUpsertMerchantProductItem,
  batchUpsertMerchantProducts,
  createMerchantProduct,
  updateMerchantProduct,
} from '../services/requestsApi';

import { ProductEdit, ProductEditPanel } from './ProductEditPanel';

interface PartnerCatalogChecklistProps {
  partner: Partner;
  products: MerchantProduct[];
  onProductsChanged: (nextProducts: MerchantProduct[]) => void;
}

interface DraftRow {
  available: boolean;
  quantity: string;
  netPrice: string;
}

interface DisplayRow {
  key: string;
  title: string;
  category: ProductCategory;
  unit: string;
  existingProduct?: MerchantProduct;
  isCustomExisting: boolean;
}

function formatBaseNumber(val: number): string {
  const rounded = Math.round(val * 100) / 100;
  return Number.isFinite(rounded) && rounded > 0 ? String(rounded) : '';
}

function getInitialDraft(
  existing: MerchantProduct | undefined,
  commissionRate: number
): DraftRow {
  if (!existing) {
    return { available: false, quantity: '', netPrice: '' };
  }
  const { baseAmount } = extractBaseAndMarkup(existing.price, commissionRate);
  return {
    available: existing.available,
    quantity:
      typeof existing.stockQuantity === 'number'
        ? String(existing.stockQuantity)
        : '',
    netPrice: formatBaseNumber(baseAmount),
  };
}

export function PartnerCatalogChecklist({
  partner,
  products,
  onProductsChanged,
}: PartnerCatalogChecklistProps) {
  const [search, setSearch] = useState('');
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<'all' | ProductCategory>('all');
  const [viewFilter, setViewFilter] = useState<'all' | 'available' | 'modified'>('all');

  const [drafts, setDrafts] = useState<Record<string, DraftRow>>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [invalidKeys, setInvalidKeys] = useState<Set<string>>(new Set());

  // Inline custom item form (for goods not in the pre-built list)
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [customTitle, setCustomTitle] = useState('');
  const [customCategory, setCustomCategory] = useState<ProductCategory>(PRODUCT_CATEGORIES[0]);
  const [customUnit, setCustomUnit] = useState<string>(PRODUCT_UNITS[0]);
  const [customQty, setCustomQty] = useState('');
  const [customNetPrice, setCustomNetPrice] = useState('');
  const [customAvailable, setCustomAvailable] = useState(true);
  const [customBusy, setCustomBusy] = useState(false);
  const [customError, setCustomError] = useState<string | null>(null);

  // Build unified display rows: pre-built catalog matched with existing store items + any extra merchant items
  const rows: DisplayRow[] = useMemo(() => {
    const byNormalized = new Map<string, MerchantProduct>();
    for (const prod of products) {
      const norm = normalizeCatalogTitle(prod.title);
      if (!byNormalized.has(norm)) {
        byNormalized.set(norm, prod);
      }
    }

    const matchedIds = new Set<string>();
    const templateRows: DisplayRow[] = PLUMBING_CATALOG_TEMPLATES.map((tpl) => {
      // الصنف المعدّل اسمه يفضل مربوط بمكانه في القائمة
      const byTitle = byNormalized.get(normalizeCatalogTitle(tpl.title));
      const match =
        products.find((p) => p.catalogKey === tpl.id) ??
        (byTitle && !byTitle.catalogKey ? byTitle : undefined);
      if (match) matchedIds.add(match.id);
      return {
        key: tpl.id,
        title: match ? match.title : tpl.title,
        category: match ? match.category : tpl.category,
        unit: match ? match.unit : tpl.unit,
        existingProduct: match,
        isCustomExisting: false,
      };
    });

    const extraRows: DisplayRow[] = products
      .filter((p) => !matchedIds.has(p.id))
      .map((p) => ({
        key: `ext_${p.id}`,
        title: p.title,
        category: p.category,
        unit: p.unit,
        existingProduct: p,
        isCustomExisting: true,
      }));

    return [...extraRows, ...templateRows];
  }, [products]);

  // Initialize / sync drafts for rows not yet tracked in state
  useEffect(() => {
    setDrafts((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const row of rows) {
        if (!next[row.key]) {
          next[row.key] = getInitialDraft(row.existingProduct, partner.commissionRate);
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [rows, partner.commissionRate]);

  const isRowDirty = (row: DisplayRow): boolean => {
    const draft = drafts[row.key];
    if (!draft) return false;
    const base = getInitialDraft(row.existingProduct, partner.commissionRate);

    if (!row.existingProduct) {
      return draft.available;
    }

    if (draft.available !== base.available) return true;
    const draftQty = draft.quantity.trim();
    const baseQty = base.quantity.trim();
    if (draftQty !== baseQty) return true;

    const draftPriceNum = Number(draft.netPrice) || 0;
    const basePriceNum = Number(base.netPrice) || 0;
    if (Math.abs(draftPriceNum - basePriceNum) > 0.01) return true;
    return false;
  };

  const dirtyRows = useMemo(
    () => rows.filter((row) => isRowDirty(row)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, drafts, partner.commissionRate]
  );

  const availableCount = useMemo(
    () => rows.filter((row) => drafts[row.key]?.available).length,
    [rows, drafts]
  );

  const filteredRows = useMemo(() => {
    const q = normalizeCatalogTitle(search);
    return rows.filter((row) => {
      if (categoryFilter !== 'all' && row.category !== categoryFilter) return false;
      const draft = drafts[row.key];
      if (viewFilter === 'available' && !draft?.available) return false;
      if (viewFilter === 'modified' && !isRowDirty(row)) return false;
      if (q) {
        const hay = normalizeCatalogTitle(`${row.title} ${row.category} ${row.unit} ${row.existingProduct?.brand ?? ''}`);
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, drafts, search, categoryFilter, viewFilter, partner.commissionRate]);

  const updateDraft = (key: string, patch: Partial<DraftRow>) => {
    setSaveError(null);
    setSaveSuccess(null);
    setInvalidKeys((prev) => {
      if (!prev.has(key)) return prev;
      const copy = new Set(prev);
      copy.delete(key);
      return copy;
    });
    setDrafts((prev) => ({
      ...prev,
      [key]: {
        available: prev[key]?.available ?? false,
        quantity: prev[key]?.quantity ?? '',
        netPrice: prev[key]?.netPrice ?? '',
        ...patch,
      },
    }));
  };

  const handleEditItem = async (row: DisplayRow, edit: ProductEdit) => {
    const old = row.existingProduct;
    const catalogKey = row.isCustomExisting ? old?.catalogKey : row.key;
    if (old) {
      const patch = {
        category: old.category,
        title: edit.title,
        description: old.description,
        brand: edit.brand,
        catalogKey,
        unit: old.unit,
        price: old.price,
        available: old.available,
        imageData: edit.imageData,
      };
      await updateMerchantProduct(old.id, patch);
      onProductsChanged(
        products.map((p) =>
          p.id === old.id
            ? {
                ...p,
                title: edit.title,
                brand: edit.brand || undefined,
                catalogKey,
                imageData: edit.imageData === undefined ? p.imageData : (edit.imageData ?? undefined),
              }
            : p
        )
      );
      return;
    }
    const draft = drafts[row.key];
    const net = Number(draft?.netPrice) || 0;
    if (net <= 0) throw new Error('NEED_PRICE');
    const qty = draft?.quantity.trim();
    const created = await createMerchantProduct({
      partner,
      category: row.category,
      title: edit.title,
      description: '',
      brand: edit.brand,
      catalogKey,
      unit: row.unit,
      price: calculateCustomerPriceWithMarkup(net, partner.commissionRate),
      stockQuantity: qty ? Math.max(0, Math.min(100000, Math.round(Number(qty) || 0))) : undefined,
      imageData: edit.imageData ?? undefined,
      available: draft?.available ?? true,
    });
    onProductsChanged([created, ...products]);
  };

  // نفس الصنف بماركة تانية: نسخة جديدة بسعرها الخاص، ومخفية لحد ما تراجع سعرها
  const handleCopyForBrand = async (row: DisplayRow) => {
    const old = row.existingProduct;
    if (!old) return;
    const brand = window.prompt(`اكتب ماركة النسخة الجديدة من «${old.title}»`)?.trim();
    if (!brand) return;
    setSaveError(null);
    try {
      const base = (old.catalogKey || (row.isCustomExisting ? '' : row.key)).split('~')[0];
      const created = await createMerchantProduct({
        partner,
        category: old.category,
        title: old.title,
        description: '',
        brand,
        catalogKey: base ? `${base}~${Date.now().toString(36)}` : undefined,
        unit: old.unit,
        price: old.price,
        available: false,
      });
      onProductsChanged([created, ...products]);
      setSaveSuccess(`اتضافت نسخة «${brand}». هتلاقيها في آخر القائمة: عدّل سعرها وعلّم متوفر.`);
    } catch {
      setSaveError('تعذر إضافة النسخة. حاول مرة أخرى.');
    }
  };

  const handleSaveAll = async () => {
    setSaveError(null);
    setSaveSuccess(null);

    const targets = rows.filter((row) => isRowDirty(row));
    if (targets.length === 0) {
      setSaveSuccess('لا توجد تعديلات جديدة للحفظ.');
      return;
    }

    const badKeys = new Set<string>();
    const payload: BatchUpsertMerchantProductItem[] = [];

    for (const row of targets) {
      const draft = drafts[row.key];
      if (!draft) continue;

      const netNum = Number(draft.netPrice) || 0;
      const qtyRaw = draft.quantity.trim();
      const qtyNum = qtyRaw === '' ? undefined : Math.max(0, Math.min(100000, Math.round(Number(qtyRaw) || 0)));

      if (draft.available && netNum <= 0) {
        badKeys.add(row.key);
        continue;
      }

      const finalCustomerPrice =
        netNum > 0
          ? calculateCustomerPriceWithMarkup(netNum, partner.commissionRate)
          : row.existingProduct?.price ?? 0;

      if (finalCustomerPrice <= 0) {
        badKeys.add(row.key);
        continue;
      }

      payload.push({
        existingProductId: row.existingProduct?.id,
        category: row.category,
        title: row.title,
        description: row.existingProduct?.description ?? '',
        unit: row.unit,
        price: finalCustomerPrice,
        stockQuantity: qtyNum,
        available: draft.available,
      });
    }

    if (badKeys.size > 0) {
      setInvalidKeys(badKeys);
      setSaveError(
        `يرجى إدخال السعر الصافي لـ ${badKeys.size} صنف محدّد كمتوفر قبل الحفظ.`
      );
      return;
    }

    setSaving(true);
    try {
      const { created, updated } = await batchUpsertMerchantProducts(partner, payload);
      const updatedMap = new Map(updated.map((u) => [u.id, u]));
      const nextProducts = products.map((prod) => {
        const u = updatedMap.get(prod.id);
        if (!u) return prod;
        return {
          ...prod,
          category: u.category,
          title: u.title,
          unit: u.unit,
          price: u.price,
          stockQuantity: u.stockQuantity !== undefined ? u.stockQuantity : prod.stockQuantity,
          available: u.available,
          shopPhone: u.shopPhone ?? prod.shopPhone,
          updatedAt: u.updatedAt,
        };
      });
      const merged = [...created, ...nextProducts];
      onProductsChanged(merged);

      // Reset drafts for the saved rows so they match exact persisted state
      setDrafts((prev) => {
        const next = { ...prev };
        for (const item of updated) {
          const matchedRow = rows.find((r) => r.existingProduct?.id === item.id);
          if (matchedRow) {
            const { baseAmount } = extractBaseAndMarkup(item.price, partner.commissionRate);
            next[matchedRow.key] = {
              available: item.available,
              quantity:
                typeof item.stockQuantity === 'number'
                  ? String(item.stockQuantity)
                  : prev[matchedRow.key]?.quantity ?? '',
              netPrice: formatBaseNumber(baseAmount),
            };
          }
        }
        for (const c of created) {
          const matchedRow = PLUMBING_CATALOG_TEMPLATES.find(
            (t) => normalizeCatalogTitle(t.title) === normalizeCatalogTitle(c.title)
          );
          const { baseAmount } = extractBaseAndMarkup(c.price, partner.commissionRate);
          const key = matchedRow ? matchedRow.id : `ext_${c.id}`;
          next[key] = {
            available: c.available,
            quantity:
              typeof c.stockQuantity === 'number' ? String(c.stockQuantity) : '',
            netPrice: formatBaseNumber(baseAmount),
          };
        }
        return next;
      });

      const parts: string[] = [];
      if (created.length > 0) parts.push(`إضافة ${created.length} صنف جديد`);
      if (updated.length > 0) parts.push(`تحديث ${updated.length} صنف`);
      setSaveSuccess(`تم الحفظ بنجاح (${parts.join(' و ')}).`);
      setInvalidKeys(new Set());
    } catch {
      setSaveError('تعذر حفظ القائمة حالياً. تأكد من أن حساب المعرض معتمد ومفعّل.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddCustomItem = async (e: React.FormEvent) => {
    e.preventDefault();
    setCustomError(null);
    setSaveSuccess(null);
    const title = customTitle.trim();
    const netNum = Number(customNetPrice) || 0;
    const qtyRaw = customQty.trim();
    const qtyNum =
      qtyRaw === ''
        ? undefined
        : Math.max(0, Math.min(100000, Math.round(Number(qtyRaw) || 0)));

    if (title.length < 2) {
      setCustomError('أدخل اسم الصنف (حرفين على الأقل).');
      return;
    }
    if (netNum <= 0) {
      setCustomError('أدخل سعر المعرض الصافي بشكل صحيح.');
      return;
    }

    const existsAlready = products.some(
      (p) => normalizeCatalogTitle(p.title) === normalizeCatalogTitle(title)
    );
    if (existsAlready) {
      setCustomError('هذا الصنف موجود بالفعل في القائمة — يمكنك تعديل كميته وسعره مباشرة.');
      return;
    }

    const finalCustomerPrice = calculateCustomerPriceWithMarkup(
      netNum,
      partner.commissionRate
    );

    setCustomBusy(true);
    try {
      const created = await createMerchantProduct({
        partner,
        category: customCategory,
        title,
        description: '',
        unit: customUnit,
        price: finalCustomerPrice,
        stockQuantity: qtyNum,
        available: customAvailable,
      });
      onProductsChanged([created, ...products]);
      setDrafts((prev) => ({
        ...prev,
        [`ext_${created.id}`]: {
          available: created.available,
          quantity:
            typeof created.stockQuantity === 'number'
              ? String(created.stockQuantity)
              : '',
          netPrice: formatBaseNumber(netNum),
        },
      }));
      setCustomTitle('');
      setCustomQty('');
      setCustomNetPrice('');
      setCustomAvailable(true);
      setShowCustomForm(false);
      setSaveSuccess(`تمت إضافة الصنف "${created.title}" إلى قائمة متجرك بنجاح.`);
    } catch {
      setCustomError('تعذر إضافة الصنف. تأكد من أن حساب المعرض معتمد ومفعّل.');
    } finally {
      setCustomBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Intro & Quick Action */}
      <div className="p-4 sm:p-5 rounded-2xl bg-[#F8FAFF] border border-[#D9E4F5] space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-base font-extrabold text-[#0A1F4D] inline-flex items-center gap-2">
              <ClipboardList className="w-5 h-5 text-[#0B57C2]" />
              قائمة البضاعة الجاهزة (إدخال سريع)
            </h2>
            <p className="text-xs text-[#5B626D] leading-relaxed">
              علّم على الأصناف الموجودة عندك بـ <strong>«متوفر»</strong>، واكتب{' '}
              <strong>الكمية</strong> و<strong>سعرك الصافي</strong> فقط — وتُضاف نسبة التطبيق (
              {partner.commissionRate}%) تلقائياً فوق سعرك للعميل دون أي خصم منك.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setShowCustomForm((v) => !v);
              setCustomError(null);
            }}
            className="h-9 px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border border-[#0B57C2]/40 text-[#0B57C2] bg-white hover:bg-[#0B57C2]/5 cursor-pointer whitespace-nowrap"
          >
            {showCustomForm ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            <span>{showCustomForm ? 'إغلاق الإضافة السريعة' : 'إضافة صنف مش في القائمة'}</span>
          </button>
        </div>

        {/* Inline add custom product not in the list */}
        {showCustomForm && (
          <form
            onSubmit={(e) => void handleAddCustomItem(e)}
            className="p-4 rounded-xl bg-white border border-[#0B57C2]/30 space-y-3"
          >
            <div className="text-xs font-extrabold text-[#0A1F4D]">
              إضافة صنف جديد غير موجود بالقائمة
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              <input
                type="text"
                required
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder="اسم الصنف (مثال: كرنك بولي ¾)"
                className="h-10 px-3 bg-[#F8FAFF] border border-[#D9E4F5] rounded-lg text-sm lg:col-span-2"
              />
              <select
                value={customCategory}
                onChange={(e) => setCustomCategory(e.target.value as ProductCategory)}
                className="h-10 px-3 bg-[#F8FAFF] border border-[#D9E4F5] rounded-lg text-sm"
              >
                {PRODUCT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
              <select
                value={customUnit}
                onChange={(e) => setCustomUnit(e.target.value)}
                className="h-10 px-3 bg-[#F8FAFF] border border-[#D9E4F5] rounded-lg text-sm"
              >
                {PRODUCT_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={0}
                max={100000}
                value={customQty}
                onChange={(e) => setCustomQty(e.target.value)}
                placeholder="الكمية"
                className="h-10 px-3 bg-[#F8FAFF] border border-[#D9E4F5] rounded-lg text-sm tabular-nums"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <input
                  type="number"
                  required
                  min={1}
                  value={customNetPrice}
                  onChange={(e) => setCustomNetPrice(e.target.value)}
                  placeholder="السعر الصافي (ج.م)"
                  className="h-10 w-44 px-3 bg-[#F8FAFF] border border-[#D9E4F5] rounded-lg text-sm tabular-nums"
                />
                {Number(customNetPrice) > 0 && (
                  <span className="text-xs text-[#5B626D] tabular-nums">
                    للعميل:{' '}
                    <strong className="text-[#0A1F4D]">
                      {calculateCustomerPriceWithMarkup(
                        Number(customNetPrice),
                        partner.commissionRate
                      ).toLocaleString('ar-EG')}{' '}
                      ج.م
                    </strong>
                  </span>
                )}
                <label className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0A1F4D] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={customAvailable}
                    onChange={(e) => setCustomAvailable(e.target.checked)}
                    className="accent-[#0B57C2] w-4 h-4"
                  />
                  متوفر
                </label>
              </div>
              <button
                type="submit"
                disabled={customBusy}
                className="h-9 px-4 rounded-lg bg-[#0B57C2] hover:bg-[#0D2F62] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {customBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>إضافة وحفظ الصنف</span>
              </button>
            </div>
            {customError && (
              <p role="alert" className="text-xs font-semibold text-[#B91C1C]">
                {customError}
              </p>
            )}
          </form>
        )}

        {/* Search & Filters */}
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#5B626D] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ابحث عن صنف (ماسورة، خلاط، محبس، سخان...)"
              className="w-full h-10 pr-9 pl-3 bg-white border border-[#D9E4F5] rounded-lg text-sm"
            />
          </div>
          <div className="flex items-center gap-1.5">
            {(
              [
                { id: 'all', label: `الكل (${rows.length})` },
                { id: 'available', label: `المتوفر (${availableCount})` },
                { id: 'modified', label: `المعدّل (${dirtyRows.length})` },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setViewFilter(opt.id)}
                className={`h-10 px-3 rounded-lg text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                  viewFilter === opt.id
                    ? 'bg-[#0A1F4D] text-white border-[#0A1F4D]'
                    : 'bg-white text-[#5B626D] border-[#D9E4F5] hover:text-[#0A1F4D]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Category filter bar */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setCategoryFilter('all')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer border ${
              categoryFilter === 'all'
                ? 'bg-[#0B57C2] text-white border-[#0B57C2]'
                : 'bg-white text-[#5B626D] border-[#D9E4F5] hover:text-[#0A1F4D]'
            }`}
          >
            كل الأقسام
          </button>
          {PRODUCT_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer border ${
                categoryFilter === cat
                  ? 'bg-[#0B57C2] text-white border-[#0B57C2]'
                  : 'bg-white text-[#5B626D] border-[#D9E4F5] hover:text-[#0A1F4D]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Feedback alerts */}
      {saveError && (
        <div
          role="alert"
          className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs font-bold text-[#B91C1C]"
        >
          {saveError}
        </div>
      )}
      {saveSuccess && (
        <div className="p-3 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-xs font-bold text-[#065F46] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{saveSuccess}</span>
        </div>
      )}

      {/* Checklist header (desktop) */}
      <div className="border border-[#D9E4F5] rounded-2xl bg-white overflow-hidden">
        <div className="hidden md:grid md:grid-cols-[90px_1fr_130px_185px] gap-3 items-center px-4 py-2.5 bg-[#F1F6FD] text-[11px] font-extrabold text-[#5B626D]">
          <span>متوفر؟</span>
          <span>اسم الصنف / القسم / الوحدة</span>
          <span>الكمية المتاحة</span>
          <span>سعرك الصافي (ج.م)</span>
        </div>

        {filteredRows.length === 0 ? (
          <div className="py-10 px-4 text-center space-y-3">
            <p className="text-sm text-[#5B626D]">
              لا توجد أصناف مطابقة للبحث الحالي.
            </p>
            <button
              type="button"
              onClick={() => {
                setCustomTitle(search.trim());
                setShowCustomForm(true);
              }}
              className="h-9 px-4 rounded-xl bg-[#0B57C2] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>إضافة «{search.trim() || 'صنف جديد'}» كصنف خاص</span>
            </button>
          </div>
        ) : (
          <div className="divide-y divide-[#F1EEE6]">
            {filteredRows.map((row) => {
              const draft = drafts[row.key] ?? {
                available: false,
                quantity: '',
                netPrice: '',
              };
              const dirty = isRowDirty(row);
              const invalid = invalidKeys.has(row.key);
              const netNum = Number(draft.netPrice) || 0;
              const customerPrice =
                netNum > 0
                  ? calculateCustomerPriceWithMarkup(netNum, partner.commissionRate)
                  : 0;

              return (
                <div
                  key={row.key}
                  className={`p-3 sm:px-4 grid grid-cols-1 md:grid-cols-[90px_1fr_130px_185px] gap-2.5 md:gap-3 items-start md:items-center transition-colors ${
                    invalid
                      ? 'bg-[#FEF2F2]/70'
                      : dirty
                        ? 'bg-[#FFFBEB]/60'
                        : draft.available
                          ? 'bg-[#ECFDF5]/35'
                          : 'bg-white'
                  }`}
                >
                  {/* Available Toggle */}
                  <div className="flex items-center justify-between md:justify-start gap-2">
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={draft.available}
                      onClick={() =>
                        updateDraft(row.key, { available: !draft.available })
                      }
                      className={`h-9 px-3 rounded-lg border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                        draft.available
                          ? 'bg-[#0B57C2] text-white border-[#0B57C2]'
                          : 'bg-white text-[#5B626D] border-[#D8D2C5] hover:border-[#0B57C2]'
                      }`}
                    >
                      <Check
                        className={`w-3.5 h-3.5 ${
                          draft.available ? 'opacity-100' : 'opacity-30'
                        }`}
                      />
                      <span>{draft.available ? 'متوفر' : 'غير متوفر'}</span>
                    </button>

                    {/* Mobile status indicators */}
                    <div className="flex items-center gap-1 md:hidden">
                      {row.existingProduct && (
                        <span className="text-[10px] font-bold text-[#047857] bg-[#ECFDF5] px-1.5 py-0.5 rounded">
                          مضاف بمتجرك
                        </span>
                      )}
                      {dirty && (
                        <span className="text-[10px] font-bold text-[#B45309] bg-[#FEF3C7] px-1.5 py-0.5 rounded">
                          تعديل غير محفوظ
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Product Title & Meta */}
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-sm font-bold text-[#0A1F4D] leading-snug">
                      {row.title}
                      <button
                        type="button"
                        onClick={() => setEditingKey(row.key)}
                        className="mr-2 text-xs text-[#0B57C2] underline cursor-pointer"
                      >
                        الماركة والاسم والصورة
                      </button>
                      {row.existingProduct && (
                        <button
                          type="button"
                          onClick={() => void handleCopyForBrand(row)}
                          className="mr-2 text-xs text-[#0B57C2] underline cursor-pointer"
                        >
                          + ماركة تانية
                        </button>
                      )}
                    </div>
                    {row.existingProduct?.brand && (
                      <div className="text-[11px] font-bold text-[#0B57C2]">
                        الصنع: {row.existingProduct.brand}
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#5B626D]">
                      <span>{row.category}</span>
                      <span>·</span>
                      <span>الوحدة: {row.unit}</span>
                      {row.isCustomExisting && (
                        <span className="text-[#0369A1] font-semibold">· صنف خاص</span>
                      )}
                      {row.existingProduct && (
                        <span className="hidden md:inline text-[#047857] font-semibold">
                          · مضاف بمتجرك
                        </span>
                      )}
                      {dirty && (
                        <span className="hidden md:inline text-[#B45309] font-semibold">
                          · غير محفوظ
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Quantity & Price inputs */}
                  <div className="grid grid-cols-2 md:contents gap-2">
                    <div className="space-y-0.5">
                      <label className="text-[10px] font-bold text-[#5B626D] md:hidden block">
                        الكمية ({row.unit})
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={100000}
                        value={draft.quantity}
                        onChange={(e) => {
                          const val = e.target.value;
                          updateDraft(row.key, {
                            quantity: val,
                            available: Number(val) > 0 ? true : draft.available,
                          });
                        }}
                        placeholder="العدد"
                        aria-label={`كمية ${row.title}`}
                        className="w-full h-9 px-2.5 bg-white border border-[#D9E4F5] rounded-lg text-sm tabular-nums"
                      />
                    </div>

                    <div className="space-y-0.5">
                      <label className="text-[10px] font-bold text-[#5B626D] md:hidden block">
                        السعر الصافي (ج.م)
                      </label>
                      <input
                        type="number"
                        min={1}
                        step="any"
                        value={draft.netPrice}
                        onChange={(e) => {
                          const val = e.target.value;
                          updateDraft(row.key, {
                            netPrice: val,
                            available: Number(val) > 0 ? true : draft.available,
                          });
                        }}
                        placeholder="سعرك الصافي"
                        aria-label={`سعر ${row.title}`}
                        className={`w-full h-9 px-2.5 bg-white rounded-lg text-sm tabular-nums border ${
                          invalid ? 'border-[#DC2626]' : 'border-[#D9E4F5]'
                        }`}
                      />
                      {invalid ? (
                        <div className="text-[10px] font-bold text-[#B91C1C]">
                          أدخل السعر الصافي أولاً
                        </div>
                      ) : customerPrice > 0 ? (
                        <div className="text-[10px] font-semibold text-[#0B57C2] tabular-nums">
                          للعميل: {customerPrice.toLocaleString('ar-EG')} ج.م
                        </div>
                      ) : null}
                    </div>
                  </div>

                  {editingKey === row.key && (
                    <ProductEditPanel
                      title={row.title}
                      brand={row.existingProduct?.brand}
                      image={row.existingProduct?.imageData}
                      onSave={(edit) => handleEditItem(row, edit)}
                      onClose={() => setEditingKey(null)}
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Bottom Save Bar */}
      <div className="sticky bottom-3 z-20 p-3.5 sm:p-4 rounded-2xl bg-white/95 backdrop-blur border border-[#D8D2C5] shadow-[0_10px_30px_rgba(10, 31, 77,0.12)] flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs sm:text-sm text-[#0A1F4D] tabular-nums">
          <strong>{availableCount}</strong> صنف محدد كمتوفر
          {dirtyRows.length > 0 && (
            <span className="text-[#B45309] font-bold mr-2">
              · {dirtyRows.length} تعديل بانتظار الحفظ
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setShowCustomForm(true);
              setCustomError(null);
            }}
            className="h-10 px-3.5 rounded-xl border border-[#D9E4F5] bg-[#F8FAFF] text-xs font-bold text-[#0A1F4D] hover:border-[#0B57C2] cursor-pointer whitespace-nowrap"
          >
            + صنف غير موجود
          </button>
          <button
            type="button"
            disabled={saving || dirtyRows.length === 0}
            onClick={() => void handleSaveAll()}
            className="h-10 px-5 rounded-xl bg-[#0B57C2] hover:bg-[#0D2F62] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>
              حفظ القائمة {dirtyRows.length > 0 ? `(${dirtyRows.length})` : ''}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
