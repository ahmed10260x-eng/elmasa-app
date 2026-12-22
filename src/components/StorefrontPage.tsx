import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  MapPin,
  MessageCircle,
  Search,
  ShoppingBag,
  Star,
  Store,
  X,
} from 'lucide-react';
import {
  MerchantProduct,
  MerchantReview,
  PRODUCT_CATEGORIES,
  ProductCategory,
  SERVICE_AREAS,
  StoreOrder,
} from '../data/services';
import {
  buildStoreOrderWhatsAppUrl,
  createStoreOrder,
  fetchPublicMerchantProducts,
  fetchPublicMerchantReviews,
} from '../services/requestsApi';

interface StorefrontPageProps {
  onBackHome: () => void;
  onTrackOrder: (code?: string) => void;
  onMerchantLogin: () => void;
}

export const StorefrontPage: React.FC<StorefrontPageProps> = ({
  onBackHome,
  onTrackOrder,
  onMerchantLogin,
}) => {
  const [products, setProducts] = useState<MerchantProduct[]>([]);
  const [reviews, setReviews] = useState<MerchantReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [categoryFilter, setCategoryFilter] = useState<'all' | ProductCategory>('all');
  const [shopFilter, setShopFilter] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState('');

  const [selectedProduct, setSelectedProduct] = useState<MerchantProduct | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('');
  const [area, setArea] = useState(SERVICE_AREAS[0]);
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [confirmedOrder, setConfirmedOrder] = useState<StoreOrder | null>(null);

  const [reviewsShop, setReviewsShop] = useState<{
    partnerId: string;
    shopName: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError('');
      try {
        const [prods, revs] = await Promise.all([
          fetchPublicMerchantProducts(),
          fetchPublicMerchantReviews(),
        ]);
        if (!active) return;
        setProducts(prods.filter((p) => p.available));
        setReviews(revs);
      } catch {
        if (active) {
          setError('تعذر تحميل الأصناف الآن. يرجى إعادة المحاولة.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, []);

  const merchantRatingMap = useMemo(() => {
    const map = new Map<string, { avg: number; count: number; items: MerchantReview[] }>();
    for (const r of reviews) {
      const current = map.get(r.partnerId) ?? { avg: 0, count: 0, items: [] };
      current.items.push(r);
      current.count += 1;
      map.set(r.partnerId, current);
    }
    map.forEach((val, key) => {
      const sum = val.items.reduce((acc, item) => acc + item.score, 0);
      map.set(key, {
        ...val,
        avg: val.count > 0 ? Math.round((sum / val.count) * 10) / 10 : 0,
      });
    });
    return map;
  }, [reviews]);

  const shops = useMemo(() => {
    const seen = new Map<string, string>();
    for (const p of products) {
      if (!seen.has(p.partnerId)) {
        seen.set(p.partnerId, p.shopName);
      }
    }
    return Array.from(seen.entries()).map(([id, name]) => ({ id, name }));
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      if (shopFilter !== 'all' && p.partnerId !== shopFilter) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.shopName.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [products, categoryFilter, shopFilter, searchTerm]);

  const openOrderModal = (product: MerchantProduct) => {
    setSelectedProduct(product);
    setQuantity(1);
    setFormError('');
    setConfirmedOrder(null);
  };

  const closeOrderModal = () => {
    setSelectedProduct(null);
    setConfirmedOrder(null);
    setFormError('');
  };

  const handleOrderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProduct) return;
    if (customerName.trim().length < 2) {
      setFormError('يرجى إدخال اسمك الكامل.');
      return;
    }
    if (phone.replace(/\D/g, '').length < 10) {
      setFormError('يرجى إدخال رقم هاتف صحيح.');
      return;
    }
    if (address.trim().length < 4) {
      setFormError('يرجى كتابة العنوان بالتفصيل.');
      return;
    }

    setSubmitting(true);
    setFormError('');
    try {
      const created = await createStoreOrder({
        product: selectedProduct,
        quantity,
        customerName,
        phone,
        area,
        address,
        notes,
      });
      setConfirmedOrder(created);
      setCustomerName('');
      setPhone('');
      setAddress('');
      setNotes('');
    } catch {
      setFormError('حدث خطأ أثناء تسجيل الطلب. يرجى المحاولة مرة أخرى.');
    } finally {
      setSubmitting(false);
    }
  };

  const activeShopReviews = reviewsShop
    ? merchantRatingMap.get(reviewsShop.partnerId)?.items ?? []
    : [];

  return (
    <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBackHome}
            className="w-10 h-10 rounded-xl bg-white border border-[#E5E0D5] text-[#0F2A2E] hover:border-[#0F766E] transition-colors flex items-center justify-center shrink-0"
            aria-label="العودة للرئيسية"
          >
            <ArrowRight className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-[#0F2A2E]">
              معرض التجار والأصناف
            </h1>
            <p className="text-xs sm:text-sm text-[#5B6B6D]">
              أدوات صحية وخامات تأسيس وتشطيب مباشرة من المعارض المعتمدة
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onMerchantLogin}
          className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-white border border-[#E5E0D5] text-[#0F2A2E] text-xs sm:text-sm font-bold hover:border-[#0F766E] hover:text-[#0F766E] transition-colors whitespace-nowrap"
        >
          <Store className="w-4 h-4 text-[#0F766E]" />
          بوابة التجار لإضافة أصناف
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white border border-[#E5E0D5] rounded-2xl p-4 mb-6 space-y-3 shadow-xs">
        <div className="grid grid-cols-1 md:grid-cols-[1fr_220px] gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-[#5B6B6D] absolute right-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="ابحث عن صنف، خلاط، طقم صحي، أو اسم معرض..."
              className="w-full h-11 pr-10 pl-3 rounded-xl border border-[#E5E0D5] bg-[#FAF9F6] text-sm text-[#0F2A2E] focus:outline-none focus:border-[#0F766E]"
            />
          </div>
          <select
            value={shopFilter}
            onChange={(e) => setShopFilter(e.target.value)}
            className="h-11 px-3 rounded-xl border border-[#E5E0D5] bg-[#FAF9F6] text-sm text-[#0F2A2E] focus:outline-none focus:border-[#0F766E]"
          >
            <option value="all">جميع المعارض ({shops.length})</option>
            {shops.map((shop) => (
              <option key={shop.id} value={shop.id}>
                {shop.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setCategoryFilter('all')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-colors ${
              categoryFilter === 'all'
                ? 'bg-[#0F766E] text-white'
                : 'bg-[#F4F2EC] text-[#0F2A2E] hover:bg-[#E5E0D5]'
            }`}
          >
            الكل
          </button>
          {PRODUCT_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-colors ${
                categoryFilter === cat
                  ? 'bg-[#0F766E] text-white'
                  : 'bg-[#F4F2EC] text-[#0F2A2E] hover:bg-[#E5E0D5]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Product Grid */}
      {loading ? (
        <div className="bg-white border border-[#E5E0D5] rounded-2xl p-12 text-center text-sm text-[#5B6B6D]">
          جاري تحميل المعرض والأصناف...
        </div>
      ) : error ? (
        <div className="bg-red-50 border border-red-200 rounded-2xl p-6 text-center text-sm text-red-700">
          {error}
        </div>
      ) : filteredProducts.length === 0 ? (
        <div className="bg-white border border-[#E5E0D5] rounded-2xl p-12 text-center">
          <ShoppingBag className="w-10 h-10 text-[#0F766E]/40 mx-auto mb-3" />
          <p className="text-base font-bold text-[#0F2A2E] mb-1">
            لا توجد أصناف مطابقة حالياً
          </p>
          <p className="text-xs text-[#5B6B6D]">
            يمكن للتجار المعتمدين إضافة أصنافهم وأسعارها مباشرة من بوابة التجار.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredProducts.map((product) => {
            const rating = merchantRatingMap.get(product.partnerId);
            return (
              <article
                key={product.id}
                className="bg-white border border-[#E5E0D5] rounded-2xl p-5 flex flex-col justify-between gap-4 hover:border-[#0F766E]/50 hover:shadow-sm transition-all"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-[11px] font-bold text-[#0F766E] bg-[#0F766E]/8 px-2.5 py-1 rounded-md">
                      {product.category}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setReviewsShop({
                          partnerId: product.partnerId,
                          shopName: product.shopName,
                        })
                      }
                      className="inline-flex items-center gap-1 text-xs font-bold text-[#B45309] hover:underline"
                      title="عرض تقييمات المعرض"
                    >
                      <Star className="w-3.5 h-3.5 fill-[#B45309] text-[#B45309]" />
                      <span className="tabular-nums">
                        {rating && rating.count > 0
                          ? `${rating.avg} (${rating.count})`
                          : 'جديد'}
                      </span>
                    </button>
                  </div>

                  <h2 className="text-base font-extrabold text-[#0F2A2E] leading-snug">
                    {product.title}
                  </h2>

                  {product.description && (
                    <p className="text-xs text-[#5B6B6D] leading-relaxed line-clamp-2">
                      {product.description}
                    </p>
                  )}

                  <div className="pt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#5B6B6D]">
                    <span className="inline-flex items-center gap-1 font-semibold text-[#0F2A2E]">
                      <Store className="w-3.5 h-3.5 text-[#0F766E]" />
                      {product.shopName}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5" />
                      {product.governorate}
                    </span>
                  </div>
                </div>

                <div className="pt-3 border-t border-[#F4F2EC] flex items-center justify-between gap-3">
                  <div>
                    <p className="text-lg font-extrabold text-[#0F2A2E] tabular-nums">
                      {product.price.toLocaleString('ar-EG')} ج.م
                    </p>
                    <p className="text-[11px] text-[#5B6B6D]">لكل {product.unit}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openOrderModal(product)}
                    className="h-10 px-4 rounded-xl bg-[#0F766E] hover:bg-[#0D625B] text-white text-xs font-bold transition-colors whitespace-nowrap"
                  >
                    اطلب الآن
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Order Modal */}
      {selectedProduct && (
        <div
          className="fixed inset-0 z-50 bg-[#0F2A2E]/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-[#E5E0D5] rounded-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-5 sm:p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3 mb-4">
              <div>
                <h2 className="text-lg font-extrabold text-[#0F2A2E]">
                  {confirmedOrder ? 'تم تسجيل طلب الشراء بنجاح' : 'طلب شراء من المعرض'}
                </h2>
                <p className="text-xs text-[#5B6B6D] mt-0.5">
                  {selectedProduct.title} — {selectedProduct.shopName}
                </p>
              </div>
              <button
                type="button"
                onClick={closeOrderModal}
                className="w-8 h-8 rounded-lg hover:bg-[#F4F2EC] flex items-center justify-center text-[#5B6B6D]"
                aria-label="إغلاق"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {confirmedOrder ? (
              <div className="space-y-4">
                <div className="bg-[#0F766E]/8 border border-[#0F766E]/20 rounded-xl p-4 text-center">
                  <CheckCircle2 className="w-10 h-10 text-[#0F766E] mx-auto mb-2" />
                  <p className="text-xs text-[#5B6B6D] mb-1">رقم متابعة الطلب</p>
                  <p className="text-xl font-extrabold text-[#0F2A2E] tracking-wide tabular-nums" dir="ltr">
                    {confirmedOrder.referenceCode}
                  </p>
                  <p className="text-xs text-[#5B6B6D] mt-2">
                    الإجمالي: <strong className="text-[#0F2A2E] tabular-nums">{confirmedOrder.totalAmount.toLocaleString('ar-EG')} ج.م</strong>
                    {' · '}
                    احتفظ بالرقم لمتابعة الطلب وتقييم المعرض بعد الاستلام.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <a
                    href={buildStoreOrderWhatsAppUrl(confirmedOrder)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-11 rounded-xl bg-[#0F766E] hover:bg-[#0D625B] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    <MessageCircle className="w-4 h-4" />
                    تأكيد عبر واتساب
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      const code = confirmedOrder.referenceCode;
                      closeOrderModal();
                      onTrackOrder(code);
                    }}
                    className="h-11 rounded-xl bg-[#F4F2EC] hover:bg-[#E5E0D5] text-[#0F2A2E] text-sm font-bold transition-colors"
                  >
                    متابعة الطلب
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleOrderSubmit} className="space-y-3.5">
                <div className="bg-[#FAF9F6] border border-[#E5E0D5] rounded-xl p-3.5 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs text-[#5B6B6D]">سعر {selectedProduct.unit}</p>
                    <p className="text-base font-extrabold text-[#0F2A2E] tabular-nums">
                      {selectedProduct.price.toLocaleString('ar-EG')} ج.م
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <label htmlFor="store-qty" className="text-xs font-bold text-[#0F2A2E]">
                      الكمية:
                    </label>
                    <input
                      id="store-qty"
                      type="number"
                      min={1}
                      max={1000}
                      value={quantity}
                      onChange={(e) => setQuantity(Math.max(1, Number(e.target.value) || 1))}
                      className="w-20 h-9 px-2 rounded-lg border border-[#E5E0D5] bg-white text-center text-sm font-bold tabular-nums"
                    />
                  </div>
                  <div className="text-left">
                    <p className="text-xs text-[#5B6B6D]">الإجمالي</p>
                    <p className="text-base font-extrabold text-[#0F766E] tabular-nums">
                      {(selectedProduct.price * quantity).toLocaleString('ar-EG')} ج.م
                    </p>
                  </div>
                </div>

                {formError && (
                  <p className="text-xs font-bold text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                    {formError}
                  </p>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="الاسم الكامل"
                    className="h-11 px-3 rounded-xl border border-[#E5E0D5] text-sm focus:outline-none focus:border-[#0F766E]"
                  />
                  <input
                    type="tel"
                    required
                    dir="ltr"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="01XXXXXXXXX"
                    className="h-11 px-3 rounded-xl border border-[#E5E0D5] text-sm text-right focus:outline-none focus:border-[#0F766E]"
                  />
                </div>

                <select
                  value={area}
                  onChange={(e) => setArea(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl border border-[#E5E0D5] bg-white text-sm focus:outline-none focus:border-[#0F766E]"
                >
                  {SERVICE_AREAS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>

                <input
                  type="text"
                  required
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="العنوان بالتفصيل (الشارع، رقم العقار، الدور)"
                  className="w-full h-11 px-3 rounded-xl border border-[#E5E0D5] text-sm focus:outline-none focus:border-[#0F766E]"
                />

                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="ملاحظات إضافية للتوصيل أو اللون/المقاس (اختياري)"
                  className="w-full px-3 py-2.5 rounded-xl border border-[#E5E0D5] text-sm focus:outline-none focus:border-[#0F766E] resize-none"
                />

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full h-11 rounded-xl bg-[#0F766E] hover:bg-[#0D625B] disabled:opacity-60 text-white text-sm font-extrabold transition-colors"
                >
                  {submitting ? 'جاري تسجيل الطلب...' : 'تأكيد طلب الشراء'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Merchant Reviews Modal */}
      {reviewsShop && (
        <div
          className="fixed inset-0 z-50 bg-[#0F2A2E]/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-[#E5E0D5] rounded-2xl w-full max-w-md max-h-[80vh] overflow-y-auto p-5 shadow-xl">
            <div className="flex items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="text-base font-extrabold text-[#0F2A2E]">
                  تقييمات {reviewsShop.shopName}
                </h2>
                <p className="text-xs text-[#5B6B6D]">آراء عملاء موثقة من طلبات فعلية</p>
              </div>
              <button
                type="button"
                onClick={() => setReviewsShop(null)}
                className="w-8 h-8 rounded-lg hover:bg-[#F4F2EC] flex items-center justify-center text-[#5B6B6D]"
                aria-label="إغلاق"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {activeShopReviews.length === 0 ? (
              <p className="text-xs text-[#5B6B6D] text-center py-8">
                لا توجد تقييمات لهذا المعرض حتى الآن.
              </p>
            ) : (
              <div className="space-y-3">
                {activeShopReviews.map((rev) => (
                  <div
                    key={rev.id}
                    className="bg-[#FAF9F6] border border-[#E5E0D5] rounded-xl p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span className="text-xs font-bold text-[#0F2A2E]">
                        {rev.reviewerName}
                      </span>
                      <span className="inline-flex items-center gap-0.5 text-[#B45309]">
                        {[1, 2, 3, 4, 5].map((n) => (
                          <Star
                            key={n}
                            className={`w-3.5 h-3.5 ${
                              n <= rev.score ? 'fill-[#B45309]' : 'text-[#D6D0C4]'
                            }`}
                          />
                        ))}
                      </span>
                    </div>
                    {rev.comment && (
                      <p className="text-xs text-[#5B6B6D] leading-relaxed">{rev.comment}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
