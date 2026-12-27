import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  FileText,
  MapPin,
  Plus,
  Search,
  ShoppingBag,
  Sparkles,
  Star,
  Store,
  X,
} from 'lucide-react';
import {
  MerchantProduct,
  MerchantReview,
  PRODUCT_CATEGORIES,
  ProductCategory,
} from '../data/services';
import {
  fetchPublicMerchantProducts,
  fetchPublicMerchantReviews,
} from '../services/requestsApi';
import { StoreCartItem, StoreInvoiceModal } from './StoreInvoiceModal';
import { ListScannerModal } from './ListScannerModal';

const CART_STORAGE_KEY = 'almasa_store_cart_v1';

interface StoredCartEntry {
  productId: string;
  quantity: number;
  productSnapshot: Omit<MerchantProduct, 'imageData'>;
}

function loadStoredCart(): StoreCartItem[] {
  try {
    const raw = localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as StoredCartEntry[];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((entry) => entry && entry.productSnapshot && entry.productId && entry.quantity >= 1)
      .map((entry) => ({
        product: entry.productSnapshot as MerchantProduct,
        quantity: Math.max(1, Math.min(1000, Math.round(Number(entry.quantity) || 1))),
      }));
  } catch {
    return [];
  }
}

function persistCart(items: StoreCartItem[]): void {
  try {
    const slim: StoredCartEntry[] = items.map(({ product, quantity }) => {
      const { imageData: _omit, ...rest } = product;
      void _omit;
      return {
        productId: product.id,
        quantity,
        productSnapshot: rest,
      };
    });
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(slim));
  } catch {
    // Ignore storage quota errors
  }
}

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
  const [governorateFilter, setGovernorateFilter] = useState<'all' | 'الغربية' | 'الدقهلية'>('all');
  const [shopFilter, setShopFilter] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [brandFilter, setBrandFilter] = useState('');
  const brands = [...new Set(products.map((p) => p.brand).filter(Boolean))] as string[];

  const [cart, setCart] = useState<StoreCartItem[]>(() => loadStoredCart());
  const [invoiceModalOpen, setInvoiceModalOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);

  const [reviewsShop, setReviewsShop] = useState<{
    partnerId: string;
    shopName: string;
  } | null>(null);

  useEffect(() => {
    persistCart(cart);
  }, [cart]);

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
        const available = prods.filter((p) => p.available);
        setProducts(available);
        setReviews(revs);
        // Hydrate cart items with fresh prices, phones, and photos
        setCart((prev) => {
          if (prev.length === 0) return prev;
          const byId = new Map(available.map((p) => [p.id, p]));
          return prev
            .filter((item) => byId.has(item.product.id))
            .map((item) => ({
              product: byId.get(item.product.id) ?? item.product,
              quantity: item.quantity,
            }));
        });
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

  useEffect(() => {
    if (!reviewsShop) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [reviewsShop]);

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
      if (brandFilter && p.brand !== brandFilter) return false;
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      if (
        governorateFilter !== 'all' &&
        p.governorate !== governorateFilter &&
        p.governorate !== 'الغربية والدقهلية'
      ) {
        return false;
      }
      if (shopFilter !== 'all' && p.partnerId !== shopFilter) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        (p.brand ?? '').toLowerCase().includes(q) ||
        p.shopName.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [products, categoryFilter, governorateFilter, shopFilter, searchTerm, brandFilter]);

  const cartQtyMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of cart) {
      map.set(item.product.id, item.quantity);
    }
    return map;
  }, [cart]);

  const cartGrandTotal = useMemo(
    () => cart.reduce((acc, item) => acc + Math.round(item.product.price * item.quantity), 0),
    [cart]
  );

  const handleAddToCart = (product: MerchantProduct) => {
    setCart((prev) => {
      const idx = prev.findIndex((i) => i.product.id === product.id);
      if (idx === -1) return [...prev, { product, quantity: 1 }];
      const next = [...prev];
      next[idx] = { ...next[idx], product, quantity: Math.min(1000, next[idx].quantity + 1) };
      return next;
    });
  };

  const handleBuyNow = (product: MerchantProduct) => {
    setCart((prev) => {
      if (prev.some((i) => i.product.id === product.id)) return prev;
      return [...prev, { product, quantity: 1 }];
    });
    setInvoiceModalOpen(true);
  };

  const handleUpdateCartQty = (productId: string, nextQty: number) => {
    const safeQty = Math.max(1, Math.min(1000, Math.round(nextQty) || 1));
    setCart((prev) =>
      prev.map((item) =>
        item.product.id === productId ? { ...item, quantity: safeQty } : item
      )
    );
  };

  const handleRemoveCartItem = (productId: string) => {
    setCart((prev) => prev.filter((item) => item.product.id !== productId));
  };

  const handleClearCart = () => {
    setCart([]);
  };

  const activeShopReviews = reviewsShop
    ? merchantRatingMap.get(reviewsShop.partnerId)?.items ?? []
    : [];

  return (
    <section
      className={`w-full min-w-0 max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 ${
        cart.length > 0 ? 'pb-28 sm:pb-24' : ''
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBackHome}
            className="w-10 h-10 rounded-xl bg-white border border-[#D9E4F5] text-[#0A1F4D] hover:border-[#0B57C2] transition-colors flex items-center justify-center shrink-0 cursor-pointer"
            aria-label="العودة للرئيسية"
          >
            <ArrowRight className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-[#0A1F4D]">
              معرض التجار والأصناف
            </h1>
            <p className="text-xs sm:text-sm text-[#5B626D]">
              كوّن فاتورة طلباتك مباشرة من المعارض المعتمدة وادفع عند الاستلام أو فودافون كاش / إنستاباي
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setScannerOpen(true)}
            className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-[#B45309] hover:bg-[#92400E] text-white text-xs sm:text-sm font-bold transition-colors whitespace-nowrap cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            <span>صوّر كشف السباك</span>
          </button>
          <button
            type="button"
            onClick={() => setInvoiceModalOpen(true)}
            className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-[#0B57C2] hover:bg-[#0D2F62] text-white text-xs sm:text-sm font-bold transition-colors whitespace-nowrap cursor-pointer"
          >
            <FileText className="w-4 h-4" />
            <span>الفاتورة</span>
            {cart.length > 0 && (
              <span className="bg-white text-[#0B57C2] rounded-md px-1.5 py-0.5 text-[11px] font-extrabold tabular-nums">
                {cart.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={onMerchantLogin}
            className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-white border border-[#D9E4F5] text-[#0A1F4D] text-xs sm:text-sm font-bold hover:border-[#0B57C2] hover:text-[#0B57C2] transition-colors whitespace-nowrap cursor-pointer"
          >
            <Store className="w-4 h-4 text-[#0B57C2]" />
            بوابة التجار
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-[#D9E4F5] rounded-2xl p-4 mb-6 space-y-3 shadow-xs">
        <div className="grid grid-cols-1 md:grid-cols-[1fr_170px_210px] gap-3">
          <div className="relative min-w-0">
            <Search className="w-4 h-4 text-[#5B626D] absolute right-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="ابحث عن صنف، خلاط، طقم صحي، أو اسم معرض..."
              className="w-full min-w-0 h-11 pr-10 pl-3 rounded-xl border border-[#D9E4F5] bg-[#F8FAFF] text-sm text-[#0A1F4D] focus:outline-none focus:border-[#0B57C2]"
            />
          </div>
          <select
            aria-label="تصفية حسب المحافظة"
            value={governorateFilter}
            onChange={(e) =>
              setGovernorateFilter(e.target.value as 'all' | 'الغربية' | 'الدقهلية')
            }
            className="w-full min-w-0 h-11 px-3 rounded-xl border border-[#D9E4F5] bg-[#F8FAFF] text-sm text-[#0A1F4D] focus:outline-none focus:border-[#0B57C2]"
          >
            <option value="all">كل المحافظات</option>
            <option value="الغربية">الغربية</option>
            <option value="الدقهلية">الدقهلية</option>
          </select>
          <select
            aria-label="تصفية حسب المعرض"
            value={shopFilter}
            onChange={(e) => setShopFilter(e.target.value)}
            className="w-full min-w-0 h-11 px-3 rounded-xl border border-[#D9E4F5] bg-[#F8FAFF] text-sm text-[#0A1F4D] focus:outline-none focus:border-[#0B57C2]"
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
                ? 'bg-[#0B57C2] text-white'
                : 'bg-[#F1F6FD] text-[#0A1F4D] hover:bg-[#D9E4F5]'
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
                  ? 'bg-[#0B57C2] text-white'
                  : 'bg-[#F1F6FD] text-[#0A1F4D] hover:bg-[#D9E4F5]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {brands.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {['', ...brands].map((b) => (
            <button key={b} type="button" onClick={() => setBrandFilter(b)}
              className={`px-3.5 py-1.5 rounded-full border text-xs font-bold whitespace-nowrap cursor-pointer ${
                brandFilter === b ? 'bg-[#0B57C2] text-white border-[#0B57C2]' : 'bg-white border-[#D9E4F5]'
              }`}>
              {b || 'كل الماركات'}
            </button>
          ))}
        </div>
      )}

      {/* Product Grid */}
      {loading ? (
        <div className="bg-white border border-[#D9E4F5] rounded-2xl p-12 text-center text-sm text-[#5B626D]">
          جاري تحميل المعرض والأصناف...
        </div>
      ) : error ? (
        <div className="bg-red-50 border border-red-200 rounded-2xl p-6 text-center text-sm text-red-700">
          {error}
        </div>
      ) : filteredProducts.length === 0 ? (
        <div className="bg-white border border-[#D9E4F5] rounded-2xl p-12 text-center">
          <ShoppingBag className="w-10 h-10 text-[#0B57C2]/40 mx-auto mb-3" />
          <p className="text-base font-bold text-[#0A1F4D] mb-1">
            لا توجد أصناف مطابقة حالياً
          </p>
          <p className="text-xs text-[#5B626D]">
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
                className="bg-white border border-[#D9E4F5] rounded-2xl overflow-hidden flex flex-col justify-between hover:border-[#0B57C2]/50 hover:shadow-sm transition-all min-w-0"
              >
                {product.imageData && (
                  <div className="w-full h-44 bg-[#F8FAFF] border-b border-[#D9E4F5] overflow-hidden shrink-0">
                    <img
                      src={product.imageData}
                      alt={product.title}
                      loading="lazy"
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}
                <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-[11px] font-bold text-[#0B57C2] bg-[#0B57C2]/8 px-2.5 py-1 rounded-md">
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

                  <h2 className="text-base font-extrabold text-[#0A1F4D] leading-snug">
                    {product.title}
                  </h2>

                  {product.brand && (
                    <p className="text-xs font-bold text-[#0B57C2]">الصنع: {product.brand}</p>
                  )}

                  {product.description && (
                    <p className="text-xs text-[#5B626D] leading-relaxed line-clamp-2">
                      {product.description}
                    </p>
                  )}

                  <div className="pt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#5B626D]">
                    <span className="inline-flex items-center gap-1 font-semibold text-[#0A1F4D]">
                      <Store className="w-3.5 h-3.5 text-[#0B57C2]" />
                      {product.shopName}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5" />
                      {product.governorate}
                    </span>
                  </div>
                </div>

                <div className="pt-3 border-t border-[#F1F6FD] space-y-2.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="text-lg font-extrabold text-[#0A1F4D] tabular-nums">
                      {product.price.toLocaleString('ar-EG')} ج.م
                    </p>
                    <p className="text-[11px] text-[#5B626D]">لكل {product.unit}</p>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handleAddToCart(product)}
                      className="h-9 px-2.5 rounded-xl bg-[#F8FAFF] hover:bg-[#D9E4F5]/70 border border-[#D9E4F5] text-[#0A1F4D] text-xs font-bold inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5 text-[#0B57C2]" />
                      <span>
                        {cartQtyMap.has(product.id)
                          ? `بالفاتورة (${cartQtyMap.get(product.id)})`
                          : 'أضف للفاتورة'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleBuyNow(product)}
                      className="h-9 px-2.5 rounded-xl bg-[#0B57C2] hover:bg-[#0D2F62] text-white text-xs font-bold transition-colors whitespace-nowrap cursor-pointer"
                    >
                      اطلب الآن
                    </button>
                  </div>
                </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Floating Bottom Invoice Bar */}
      {cart.length > 0 && !invoiceModalOpen && (
        <div className="fixed bottom-3 inset-x-3 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 z-40 sm:w-full sm:max-w-xl">
          <div className="bg-[#0A1F4D] text-white border border-white/10 rounded-2xl px-4 py-3 shadow-2xl flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] text-white/75 truncate">
                فاتورتك الحالية: {cart.length} صنف
              </p>
              <p className="text-base font-extrabold tabular-nums">
                {cartGrandTotal.toLocaleString('ar-EG')} ج.م
              </p>
            </div>
            <button
              type="button"
              onClick={() => setInvoiceModalOpen(true)}
              className="h-10 px-4 rounded-xl bg-[#0B57C2] hover:bg-[#0D2F62] text-white text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileText className="w-4 h-4" />
              <span>مراجعة الفاتورة وتأكيدها</span>
            </button>
          </div>
        </div>
      )}

      {/* Multi-item Invoice & Payment Modal */}
      <StoreInvoiceModal
        isOpen={invoiceModalOpen}
        items={cart}
        onClose={() => setInvoiceModalOpen(false)}
        onUpdateQty={handleUpdateCartQty}
        onRemoveItem={handleRemoveCartItem}
        onClearCart={handleClearCart}
        onTrackOrder={(code) => onTrackOrder(code)}
      />

      {/* Merchant Reviews Modal */}
      {reviewsShop && (
        <div
          className="fixed inset-0 z-50 bg-[#0A1F4D]/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-hidden"
          role="dialog"
          aria-modal="true"
          onClick={() => setReviewsShop(null)}
        >
          <div
            className="bg-white border border-[#D9E4F5] rounded-t-3xl sm:rounded-2xl w-full max-w-full sm:max-w-md max-h-[82dvh] overflow-y-auto overflow-x-hidden p-5 shadow-xl box-border"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 rounded-full bg-[#D9E4F5] mx-auto mb-3 sm:hidden" aria-hidden="true" />
            <div className="flex items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="text-base font-extrabold text-[#0A1F4D]">
                  تقييمات {reviewsShop.shopName}
                </h2>
                <p className="text-xs text-[#5B626D]">آراء عملاء موثقة من طلبات فعلية</p>
              </div>
              <button
                type="button"
                onClick={() => setReviewsShop(null)}
                className="w-9 h-9 rounded-lg hover:bg-[#F1F6FD] flex items-center justify-center text-[#5B626D] cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {activeShopReviews.length === 0 ? (
              <p className="text-xs text-[#5B626D] text-center py-8">
                لا توجد تقييمات لهذا المعرض حتى الآن.
              </p>
            ) : (
              <div className="space-y-3">
                {activeShopReviews.map((rev) => (
                  <div
                    key={rev.id}
                    className="bg-[#F8FAFF] border border-[#D9E4F5] rounded-xl p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span className="text-xs font-bold text-[#0A1F4D]">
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
                      <p className="text-xs text-[#5B626D] leading-relaxed">{rev.comment}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <ListScannerModal
        isOpen={scannerOpen}
        products={products}
        onClose={() => setScannerOpen(false)}
        onAddMatchedToCart={(entries) => {
          setCart((prev) => {
            const next = [...prev];
            for (const entry of entries) {
              const idx = next.findIndex((i) => i.product.id === entry.product.id);
              if (idx === -1) {
                next.push({ product: entry.product, quantity: entry.quantity });
              } else {
                next[idx] = {
                  product: entry.product,
                  quantity: Math.min(1000, next[idx].quantity + entry.quantity),
                };
              }
            }
            return next;
          });
          setInvoiceModalOpen(true);
        }}
      />
    </section>
  );
};
