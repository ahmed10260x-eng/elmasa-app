import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Copy,
  FileText,
  ImagePlus,
  Loader2,
  MessageCircle,
  ShoppingCart,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { MerchantProduct } from '../data/services';
import { normalizeCatalogTitle } from '../data/plumbingCatalog';
import { buildWhatsAppDirectUrl } from '../services/requestsApi';

interface ListScannerModalProps {
  isOpen: boolean;
  products: MerchantProduct[];
  onClose: () => void;
  onAddMatchedToCart: (entries: Array<{ product: MerchantProduct; quantity: number }>) => void;
}

interface RawScannedItem {
  name: string;
  quantity: number;
  unit: string;
  notes?: string;
}

interface PricedScanRow {
  rowId: string;
  name: string;
  quantity: number;
  unit: string;
  notes: string;
  matchedProductId: string;
}

function normalizeForMatch(text: string): string {
  return normalizeCatalogTitle(text)
    .replace(/½/g, ' نصف 1/2 20 ')
    .replace(/¾/g, ' ثلاثة ارباع 3/4 25 ')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[^\u0600-\u06FFa-z0-9/.\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const STOP_WORDS = new Set([
  'بوصه',
  'بوصة',
  'مم',
  'سم',
  'قطعه',
  'قطعة',
  'عدد',
  'نوع',
  'مقاس',
  'ماركه',
  'ماركة',
  'اصلي',
  'او',
  'و',
  'في',
  'من',
  'على',
  'علي',
  'مع',
]);

function findBestProductMatch(
  itemName: string,
  products: MerchantProduct[]
): MerchantProduct | null {
  if (products.length === 0) return null;
  const targetNorm = normalizeForMatch(itemName);
  if (!targetNorm) return null;

  const targetTokens = targetNorm
    .split(' ')
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));

  let bestProd: MerchantProduct | null = null;
  let bestScore = 0;

  for (const prod of products) {
    const prodNorm = normalizeForMatch(`${prod.title} ${prod.category}`);
    if (prodNorm === targetNorm) return prod;

    let score = 0;
    if (prodNorm.includes(targetNorm) || targetNorm.includes(prodNorm)) {
      score += 4;
    }
    if (targetTokens.length > 0) {
      const prodTokens = new Set(
        prodNorm.split(' ').filter((t) => t.length >= 2 && !STOP_WORDS.has(t))
      );
      let hits = 0;
      for (const tok of targetTokens) {
        if (prodTokens.has(tok) || prodNorm.includes(tok)) hits += 1;
      }
      score += (hits / targetTokens.length) * 5;
      // Reward exact size matches (boundary-safe, no duplicate tokens)
      const uniqueSizeTokens = ['1/2', '3/4', '20', '25', '30', '32', '50', '75', '80', '110', '150', '170'];
      for (const sizeTok of uniqueSizeTokens) {
        const escaped = sizeTok.replace('/', '\\/');
        const re = new RegExp(`(?:^|\\s)${escaped}(?:\\s|$)`);
        if (re.test(targetNorm) && re.test(prodNorm)) {
          score += 1.5;
        }
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestProd = prod;
    }
  }

  return bestScore >= 2.2 ? bestProd : null;
}

async function compressListImage(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('READ_FAILED'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('IMAGE_LOAD_FAILED'));
    image.src = dataUrl;
  });

  const maxSide = 1600;
  let { width, height } = img;
  if (width > maxSide || height > maxSide) {
    if (width >= height) {
      height = Math.round((height * maxSide) / width);
      width = maxSide;
    } else {
      width = Math.round((width * maxSide) / height);
      height = maxSide;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, width);
  canvas.height = Math.max(1, height);
  const ctx = canvas.getContext('2d');
  if (!ctx) return dataUrl;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.84);
}

export const ListScannerModal: React.FC<ListScannerModalProps> = ({
  isOpen,
  products,
  onClose,
  onAddMatchedToCart,
}) => {
  const [imagePreview, setImagePreview] = useState<string>('');
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState('');
  const [summary, setSummary] = useState('');
  const [rows, setRows] = useState<PricedScanRow[]>([]);
  const [copied, setCopied] = useState(false);

  const cameraRef = useRef<HTMLInputElement | null>(null);
  const galleryRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  const productById = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products]
  );

  const pricingSummary = useMemo(() => {
    let matchedCount = 0;
    let unmatchedCount = 0;
    let total = 0;
    for (const row of rows) {
      const matched = row.matchedProductId ? productById.get(row.matchedProductId) : undefined;
      if (matched) {
        matchedCount += 1;
        total += Math.round(matched.price * row.quantity);
      } else {
        unmatchedCount += 1;
      }
    }
    return { matchedCount, unmatchedCount, total };
  }, [rows, productById]);

  if (!isOpen) return null;

  const handleSelectFile = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    setSummary('');
    setRows([]);
    if (!file.type.startsWith('image/')) {
      setError('يرجى اختيار صورة واضحة (JPG أو PNG أو WebP).');
      return;
    }
    try {
      const compressed = await compressListImage(file);
      setImagePreview(compressed);
    } catch {
      setError('تعذر تجهيز الصورة. جرّب اختيار صورة أخرى.');
    }
  };

  const handleScan = async () => {
    if (!imagePreview) {
      setError('صوّر أو ارفع صورة كشف السباك أولاً.');
      return;
    }
    setScanning(true);
    setError('');
    setSummary('');
    setRows([]);
    try {
      const resp = await fetch('/api/scan-list', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageDataUrl: imagePreview }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        error?: string;
        summary?: string;
        items?: RawScannedItem[];
      };
      if (!resp.ok) {
        setError(data.error || 'تعذر قراءة الكشف حالياً. حاول مرة أخرى.');
        return;
      }
      const scanned = Array.isArray(data.items) ? data.items : [];
      if (scanned.length === 0) {
        setError('لم يتم العثور على أصناف واضحة في الصورة. جرّب تصويرها بإضاءة أوضح وبشكل مستقيم.');
        return;
      }
      setSummary(data.summary ?? '');
      setRows(
        scanned.map((item, idx) => {
          const best = findBestProductMatch(item.name, products);
          return {
            rowId: `scan_${Date.now()}_${idx}`,
            name: item.name,
            quantity: Math.max(1, Math.min(1000, Math.round(Number(item.quantity) || 1))),
            unit: item.unit || 'قطعة',
            notes: item.notes ?? '',
            matchedProductId: best?.id ?? '',
          };
        })
      );
    } catch {
      setError('تعذر الاتصال بخدمة قراءة الكشف. تأكد من الاتصال بالإنترنت وأعد المحاولة.');
    } finally {
      setScanning(false);
    }
  };

  const handleUpdateRow = (rowId: string, patch: Partial<PricedScanRow>) => {
    setRows((prev) =>
      prev.map((r) => (r.rowId === rowId ? { ...r, ...patch } : r))
    );
  };

  const handleRemoveRow = (rowId: string) => {
    setRows((prev) => prev.filter((r) => r.rowId !== rowId));
  };

  const buildSummaryText = () => {
    const lines = [
      'تسعير كشف مواد سباكة — الماسة للخدمات الفنية',
      '',
      ...rows.map((r, i) => {
        const matched = r.matchedProductId ? productById.get(r.matchedProductId) : undefined;
        if (matched) {
          const lineTotal = Math.round(matched.price * r.quantity);
          return `${i + 1}) ${matched.title} (${r.quantity} ${matched.unit}) — ${lineTotal.toLocaleString('ar-EG')} ج.م`;
        }
        return `${i + 1}) ${r.name} (${r.quantity} ${r.unit}) — يُرجى توفير السعر`;
      }),
      '',
      `الإجمالي التقديري للأصناف المتاحة: ${pricingSummary.total.toLocaleString('ar-EG')} ج.م`,
    ];
    return lines.join('\n');
  };

  const handleCopySummary = async () => {
    try {
      await navigator.clipboard.writeText(buildSummaryText());
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked
    }
  };

  const handleAddAllToCart = () => {
    const entries: Array<{ product: MerchantProduct; quantity: number }> = [];
    for (const row of rows) {
      const matched = row.matchedProductId ? productById.get(row.matchedProductId) : undefined;
      if (matched) {
        entries.push({ product: matched, quantity: row.quantity });
      }
    }
    if (entries.length === 0) return;
    onAddMatchedToCart(entries);
    onClose();
  };

  const resetAll = () => {
    setImagePreview('');
    setSummary('');
    setRows([]);
    setError('');
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0F2A2E]/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="تصوير وتسعير كشف السباك"
      onClick={onClose}
    >
      <div
        className="bg-white border border-[#E5E0D5] rounded-t-3xl sm:rounded-2xl w-full max-w-full sm:max-w-3xl max-h-[92dvh] overflow-y-auto overflow-x-hidden p-4 sm:p-6 shadow-xl box-border"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="w-10 h-1 rounded-full bg-[#E5E0D5] mx-auto mb-3 sm:hidden"
          aria-hidden="true"
        />

        {/* Header */}
        <div className="flex items-start justify-between gap-3 pb-3 mb-4 border-b border-[#E5E0D5]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#0F766E]/12 text-[#0F766E] flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-extrabold text-[#0F2A2E] leading-snug">
                صوّر كشف السباك وسعّره فوراً
              </h2>
              <p className="text-xs text-[#5B6B6D]">
                ارفع صورة الورقة وسيقوم الذكاء الاصطناعي بقراءة الأصناف وتسعيرها تلقائياً من المعارض المتاحة
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-lg hover:bg-[#F4F2EC] flex items-center justify-center text-[#5B6B6D] shrink-0 cursor-pointer"
            aria-label="إغلاق"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-4">
          {/* Upload / Camera Zone */}
          <div className="p-4 rounded-2xl bg-[#FAF9F6] border border-dashed border-[#0F766E]/45 space-y-3">
            <input
              ref={cameraRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                void handleSelectFile(f);
              }}
            />
            <input
              ref={galleryRef}
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                void handleSelectFile(f);
              }}
            />

            {imagePreview ? (
              <div className="flex flex-col sm:flex-row items-center gap-4">
                <img
                  src={imagePreview}
                  alt="معاينة كشف السباك"
                  className="w-full sm:w-44 h-44 object-contain rounded-xl bg-white border border-[#E5E0D5]"
                />
                <div className="flex-1 w-full space-y-2.5 text-center sm:text-right">
                  <p className="text-xs sm:text-sm font-bold text-[#0F2A2E]">
                    تم تجهيز صورة الكشف بنجاح
                  </p>
                  <p className="text-xs text-[#5B6B6D]">
                    تأكد أن الخط واضح وأن الورقة غير مائلة، ثم اضغط على «قراءة وتسعير الكشف».
                  </p>
                  <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-1">
                    <button
                      type="button"
                      disabled={scanning}
                      onClick={() => void handleScan()}
                      className="h-11 px-5 rounded-xl bg-[#0F766E] hover:bg-[#0D625B] text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
                    >
                      {scanning ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Sparkles className="w-4 h-4" />
                      )}
                      <span>{scanning ? 'جاري قراءة الورقة...' : 'قراءة وتسعير الكشف الآن'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={scanning}
                      onClick={resetAll}
                      className="h-11 px-4 rounded-xl bg-white border border-[#E5E0D5] text-xs font-bold text-[#5B6B6D] hover:text-[#0F2A2E] cursor-pointer"
                    >
                      تغيير الصورة
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="py-5 text-center space-y-3">
                <FileText className="w-10 h-10 text-[#0F766E]/55 mx-auto" />
                <div className="space-y-1">
                  <p className="text-sm font-extrabold text-[#0F2A2E]">
                    عندك كشف خامات مكتوب على ورقة؟
                  </p>
                  <p className="text-xs text-[#5B6B6D] max-w-md mx-auto">
                    صوّر الورقة بالكاميرا أو اخترها من المعرض وهنحوّلها لك لقائمة أصناف بأسعارها الفورية من المعارض المعتمدة.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => cameraRef.current?.click()}
                    className="h-11 px-5 rounded-xl bg-[#0F766E] hover:bg-[#0D625B] text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Camera className="w-4 h-4" />
                    <span>تصوير بالكاميرا</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => galleryRef.current?.click()}
                    className="h-11 px-5 rounded-xl bg-white border border-[#0F766E]/40 text-[#0F766E] hover:bg-[#0F766E]/5 text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
                  >
                    <ImagePlus className="w-4 h-4" />
                    <span>اختيار صورة من الجهاز</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {error && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs font-bold text-[#B91C1C]"
            >
              {error}
            </div>
          )}

          {/* Extracted & Priced Results */}
          {rows.length > 0 && (
            <div className="space-y-3">
              {summary && (
                <div className="p-3 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-xs font-semibold text-[#065F46]">
                  {summary}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
                <span className="text-[#0F2A2E]">
                  تم استخراج {rows.length} صنف من الكشف:
                </span>
                <div className="flex items-center gap-2 tabular-nums">
                  <span className="text-[#047857]">
                    متوفر ومسعّر: {pricingSummary.matchedCount}
                  </span>
                  {pricingSummary.unmatchedCount > 0 && (
                    <span className="text-[#B45309]">
                      · غير متوفر بالمعارض حالياً: {pricingSummary.unmatchedCount}
                    </span>
                  )}
                </div>
              </div>

              <div className="border border-[#E5E0D5] rounded-2xl divide-y divide-[#F1EEE6] overflow-hidden">
                {rows.map((row) => {
                  const matched = row.matchedProductId
                    ? productById.get(row.matchedProductId)
                    : undefined;
                  const lineTotal = matched ? Math.round(matched.price * row.quantity) : 0;

                  return (
                    <div
                      key={row.rowId}
                      className={`p-3 space-y-2 ${
                        matched ? 'bg-white' : 'bg-[#FFFBEB]/50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-extrabold text-[#0F2A2E]">
                            {row.name}
                          </p>
                          <p className="text-[11px] text-[#5B6B6D]">
                            المطلوب في الورقة: {row.quantity} {row.unit}
                            {row.notes ? ` · ${row.notes}` : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveRow(row.rowId)}
                          aria-label={`حذف ${row.name}`}
                          className="w-7 h-7 rounded-lg text-[#5B6B6D] hover:text-[#B91C1C] hover:bg-red-50 flex items-center justify-center shrink-0 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-[1fr_92px_100px] gap-2 items-center">
                        <select
                          aria-label={`اختيار صنف مطابق لـ ${row.name}`}
                          value={row.matchedProductId}
                          onChange={(e) =>
                            handleUpdateRow(row.rowId, {
                              matchedProductId: e.target.value,
                            })
                          }
                          className={`h-9 px-2.5 rounded-lg text-xs border bg-[#FAF9F6] ${
                            matched
                              ? 'border-[#0F766E]/40 text-[#0F2A2E] font-semibold'
                              : 'border-[#FCD34D] text-[#92400E]'
                          }`}
                        >
                          <option value="">غير مطابق / غير متوفر حالياً بالمعرض</option>
                          {products.map((prod) => (
                            <option key={prod.id} value={prod.id}>
                              {prod.title} — {prod.price.toLocaleString('ar-EG')} ج.م/{prod.unit} ({prod.shopName})
                            </option>
                          ))}
                        </select>

                        <input
                          type="number"
                          min={1}
                          max={1000}
                          value={row.quantity}
                          onChange={(e) =>
                            handleUpdateRow(row.rowId, {
                              quantity: Math.max(
                                1,
                                Math.min(1000, Math.round(Number(e.target.value) || 1))
                              ),
                            })
                          }
                          aria-label={`كمية ${row.name}`}
                          className="h-9 px-2.5 rounded-lg border border-[#E5E0D5] bg-white text-xs text-center font-bold tabular-nums"
                        />

                        <div className="text-left sm:text-center text-xs font-extrabold tabular-nums">
                          {matched ? (
                            <span className="text-[#0F766E]">
                              {lineTotal.toLocaleString('ar-EG')} ج.م
                            </span>
                          ) : (
                            <span className="text-[#B45309]">غير مسعّر</span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Total & Actions */}
              <div className="bg-[#0F2A2E] text-white rounded-2xl p-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-[11px] text-white/75">
                    الإجمالي التقديري للأصناف المتاحة بالمعارض
                  </div>
                  <div className="text-xs text-white/85">
                    {pricingSummary.matchedCount} صنف متوفر
                    {pricingSummary.unmatchedCount > 0
                      ? ` · ${pricingSummary.unmatchedCount} صنف يحتاج تسعير يدوي`
                      : ''}
                  </div>
                </div>
                <div className="text-2xl font-extrabold tabular-nums">
                  {pricingSummary.total.toLocaleString('ar-EG')} ج.م
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={pricingSummary.matchedCount === 0}
                  onClick={handleAddAllToCart}
                  className="h-11 px-4 rounded-xl bg-[#0F766E] hover:bg-[#0D625B] disabled:opacity-50 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <ShoppingCart className="w-4 h-4" />
                  <span>إضافة المتاح للفاتورة</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopySummary()}
                  className="h-11 px-4 rounded-xl bg-[#F4F2EC] hover:bg-[#E5E0D5] text-[#0F2A2E] text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check className="w-4 h-4 text-[#15803D]" />
                      <span>تم النسخ</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" />
                      <span>نسخ الكشف والأسعار</span>
                    </>
                  )}
                </button>
                <a
                  href={buildWhatsAppDirectUrl(buildSummaryText())}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-11 px-4 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>إرسال الكشف واتساب</span>
                </a>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
