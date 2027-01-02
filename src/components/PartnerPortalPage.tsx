import { useCallback, useEffect, useMemo, useState } from 'react';
import { User, onAuthStateChanged, signOut } from 'firebase/auth';
import {
  CheckCircle2,
  ClipboardList,
  FileText,
  ImagePlus,
  KeyRound,
  Loader2,
  LogOut,
  MessageCircle,
  Package,
  Pencil,
  Phone,
  Plus,
  Printer,
  RefreshCw,
  ShoppingBag,
  Star,
  Store,
  Trash2,
  X,
} from 'lucide-react';
import { auth } from '../firebase';
import {
  calculateCustomerPriceWithMarkup,
  extractBaseAndMarkup,
  MerchantProduct,
  MerchantReview,
  Partner,
  PARTNER_SALE_STATUS_LABELS,
  PartnerInvoice,
  PartnerSale,
  PartnerSaleStatus,
  PRODUCT_CATEGORIES,
  PRODUCT_UNITS,
  ProductCategory,
  REGISTRATION_STATUS_LABELS,
  STORE_ORDER_STATUS_LABELS,
  STORE_PAYMENT_METHOD_LABELS,
  STORE_PAYMENT_STATUS_LABELS,
  StoreOrder,
  StoreOrderStatus,
  WHATSAPP_DISPLAY,
} from '../data/services';
import {
  buildStoreOrderCustomerWhatsAppUrl,
  buildWhatsAppDirectUrl,
  compressProductImage,
  confirmStoreOrderAndRecordSale,
  createMerchantProduct,
  createPartnerSale,
  deleteMerchantProduct,
  fetchPartnerProfileByAuthUid,
  fetchProductsByPartner,
  fetchPublicMerchantReviews,
  fetchSalesForPartner,
  fetchStoreOrdersForPartner,
  subscribePartnerInvoices,
  subscribePartnerProducts,
  subscribePartnerProfile,
  subscribePartnerSales,
  subscribePartnerStoreOrders,
  syncPartnerShopPhoneToProducts,
  updateMerchantProduct,
  updateStoreOrderStatus,
} from '../services/requestsApi';
import { PartnerContractModal } from './PartnerContractModal';
import { ChangePasswordModal } from './ChangePasswordModal';
import { PartnerCatalogChecklist } from './PartnerCatalogChecklist';
import {
  PartnerInvoiceTab,
  PrintablePartnerInvoiceModal,
} from './PartnerInvoiceTab';

interface PartnerPortalPageProps {
  onOpenLogin: () => void;
  onRegisterPartner: () => void;
}

type PartnerTab = 'products' | 'orders' | 'invoices' | 'sales' | 'reviews';

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function PartnerPortalPage({
  onOpenLogin,
  onRegisterPartner,
}: PartnerPortalPageProps) {
  const [user, setUser] = useState<User | null>(auth.currentUser);
  const [authReady, setAuthReady] = useState(false);

  const [partner, setPartner] = useState<Partner | null>(null);
  const [products, setProducts] = useState<MerchantProduct[]>([]);
  const [storeOrders, setStoreOrders] = useState<StoreOrder[]>([]);
  const [sales, setSales] = useState<PartnerSale[]>([]);
  const [invoices, setInvoices] = useState<PartnerInvoice[]>([]);
  const [reviews, setReviews] = useState<MerchantReview[]>([]);
  const [activeTab, setActiveTab] = useState<PartnerTab>('products');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showAgreement, setShowAgreement] = useState(false);
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [previewOrderInvoice, setPreviewOrderInvoice] = useState<{
    invoice: PartnerInvoice;
    isStored: boolean;
  } | null>(null);

  // Product form & view mode
  const [productViewMode, setProductViewMode] = useState<'checklist' | 'cards'>('checklist');
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [prodTitle, setProdTitle] = useState('');
  const [prodCategory, setProdCategory] = useState<ProductCategory>(PRODUCT_CATEGORIES[0]);
  const [prodUnit, setProdUnit] = useState<string>(PRODUCT_UNITS[0]);
  const [prodPrice, setProdPrice] = useState('');
  const [prodQuantity, setProdQuantity] = useState('');
  const [prodDesc, setProdDesc] = useState('');
  const [prodAvailable, setProdAvailable] = useState(true);
  const [prodImageData, setProdImageData] = useState<string | null>(null);
  const [prodImageChanged, setProdImageChanged] = useState(false);
  const [prodImageBusy, setProdImageBusy] = useState(false);
  const [prodBusy, setProdBusy] = useState(false);
  const [syncPhoneBusy, setSyncPhoneBusy] = useState(false);
  const [syncPhoneNotice, setSyncPhoneNotice] = useState<string | null>(null);
  const [prodError, setProdError] = useState<string | null>(null);
  const [confirmDeleteProdId, setConfirmDeleteProdId] = useState<string | null>(null);

  // Order actions
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [busyGroupKey, setBusyGroupKey] = useState<string | null>(null);

  // New sale form
  const [customerName, setCustomerName] = useState('');
  const [invoiceRef, setInvoiceRef] = useState('');
  const [saleDate, setSaleDate] = useState(getTodayIso());
  const [saleAmount, setSaleAmount] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<PartnerSale | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const loadData = useCallback(async (uid: string) => {
    setLoading(true);
    setError(null);
    try {
      const profile = await fetchPartnerProfileByAuthUid(uid);
      setPartner(profile);
      if (
        profile &&
        profile.registrationStatus === 'approved' &&
        profile.accountActive !== false
      ) {
        const [salesList, prodList, ordersList, allReviews] = await Promise.all([
          fetchSalesForPartner(uid),
          fetchProductsByPartner(uid),
          fetchStoreOrdersForPartner(uid),
          fetchPublicMerchantReviews(),
        ]);
        setSales(salesList);
        setStoreOrders(ordersList);
        setReviews(allReviews.filter((r) => r.partnerId === profile.id));
        const cleanProfilePhone = (profile.phone ?? '').trim();
        const needsPhoneSync =
          cleanProfilePhone.replace(/\D/g, '').length >= 8 &&
          prodList.some(
            (p) =>
              (p.shopPhone ?? '').trim() !== cleanProfilePhone ||
              (p.shopName ?? '').trim() !== (profile.shopName ?? '').trim()
          );
        if (needsPhoneSync) {
          setProducts(
            prodList.map((p) => ({
              ...p,
              shopPhone: cleanProfilePhone,
              shopName: profile.shopName.trim(),
            }))
          );
          void syncPartnerShopPhoneToProducts(profile).catch(() => {});
        } else {
          setProducts(prodList);
        }
      } else {
        setSales([]);
        setProducts([]);
        setStoreOrders([]);
        setReviews([]);
      }
    } catch {
      setError('تعذر تحميل بيانات المعرض حالياً. حاول مرة أخرى.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authReady && user && !user.isAnonymous) {
      void loadData(user.uid);
    } else if (authReady && (!user || user.isAnonymous)) {
      setPartner(null);
      setSales([]);
      setProducts([]);
      setStoreOrders([]);
      setInvoices([]);
      setReviews([]);
    }
  }, [authReady, user, loadData]);

  // Real-time listeners so merchants never need to log out and back in for updates
  const userUid = user && !user.isAnonymous ? user.uid : '';
  const isPartnerApproved =
    partner?.registrationStatus === 'approved' && partner?.accountActive !== false;

  useEffect(() => {
    if (!authReady || !userUid) return;
    const unsubProfile = subscribePartnerProfile(
      userUid,
      (nextProfile) => {
        if (nextProfile) setPartner(nextProfile);
      },
      () => {}
    );
    return () => {
      unsubProfile();
    };
  }, [authReady, userUid]);

  useEffect(() => {
    if (!authReady || !userUid || !isPartnerApproved) return;
    const unsubOrders = subscribePartnerStoreOrders(
      userUid,
      (nextOrders) => setStoreOrders(nextOrders),
      () => {}
    );
    const unsubSales = subscribePartnerSales(
      userUid,
      (nextSales) => setSales(nextSales),
      () => {}
    );
    const unsubProducts = subscribePartnerProducts(
      userUid,
      (nextProds) => setProducts(nextProds),
      () => {}
    );
    const unsubInvoices = subscribePartnerInvoices(
      userUid,
      (nextInvoices) => setInvoices(nextInvoices),
      () => {}
    );
    return () => {
      unsubOrders();
      unsubSales();
      unsubProducts();
      unsubInvoices();
    };
  }, [authReady, userUid, isPartnerApproved]);

  const parsedAmount = Math.max(0, Number(saleAmount) || 0);
  const previewCustomerTotal = partner
    ? calculateCustomerPriceWithMarkup(parsedAmount, partner.commissionRate)
    : 0;
  const previewShare = partner
    ? Math.max(0, Math.round((previewCustomerTotal - parsedAmount) * 100) / 100)
    : 0;

  const avgRating = useMemo(() => {
    if (reviews.length === 0) return 0;
    const sum = reviews.reduce((acc, r) => acc + r.score, 0);
    return Math.round((sum / reviews.length) * 10) / 10;
  }, [reviews]);

  const groupedStoreOrders = useMemo(() => {
    const groups = new Map<
      string,
      {
        key: string;
        invoiceCode?: string;
        orders: StoreOrder[];
        latestCreatedAt: string;
      }
    >();

    for (const order of storeOrders) {
      const key = order.invoiceCode || order.id;
      const existing = groups.get(key);
      if (!existing) {
        groups.set(key, {
          key,
          invoiceCode: order.invoiceCode,
          orders: [order],
          latestCreatedAt: order.createdAt,
        });
      } else {
        existing.orders.push(order);
        if (order.createdAt > existing.latestCreatedAt) {
          existing.latestCreatedAt = order.createdAt;
        }
      }
    }

    return Array.from(groups.values())
      .map((group) => {
        const activeOrders = group.orders.filter((o) => o.status !== 'cancelled');
        const totalOrders = activeOrders.length > 0 ? activeOrders : group.orders;
        const totalAmount = totalOrders.reduce((sum, o) => sum + o.totalAmount, 0);
        const pendingToConfirm = group.orders.filter(
          (o) => !o.saleRecorded && o.status !== 'cancelled'
        );
        const acceptedOrders = group.orders.filter(
          (o) => o.status === 'confirmed' || o.status === 'delivered'
        );
        const cancelledCount = group.orders.filter((o) => o.status === 'cancelled').length;
        const combinedNotes = Array.from(
          new Set(group.orders.map((o) => o.notes.trim()).filter(Boolean))
        ).join(' · ');
        const leadOrder = group.orders[0];
        return {
          ...group,
          leadOrder,
          activeOrders,
          pendingToConfirm,
          acceptedOrders,
          cancelledCount,
          combinedNotes,
          totalAmount,
          hasNew: group.orders.some((o) => o.status === 'new'),
          allCancelled: activeOrders.length === 0,
        };
      })
      .sort((a, b) => b.latestCreatedAt.localeCompare(a.latestCreatedAt));
  }, [storeOrders]);

  const newOrdersCount = useMemo(
    () => groupedStoreOrders.filter((g) => g.hasNew).length,
    [groupedStoreOrders]
  );

  const summary = useMemo(() => {
    let totalRecordedSales = 0;
    let approvedCommission = 0;
    let paidCommission = 0;
    let pendingCount = 0;

    for (const sale of sales) {
      if (sale.status === 'pending_approval') pendingCount += 1;
      if (sale.status !== 'rejected') totalRecordedSales += sale.saleAmount;
      if (sale.status === 'approved' || sale.status === 'paid') {
        approvedCommission += sale.companyShare;
      }
      if (sale.status === 'paid') paidCommission += sale.companyShare;
    }

    return {
      totalRecordedSales,
      approvedCommission,
      paidCommission,
      remaining: Math.max(0, Math.round((approvedCommission - paidCommission) * 100) / 100),
      pendingCount,
    };
  }, [sales]);

  const outdatedPhoneCount = useMemo(() => {
    if (!partner?.phone) return 0;
    const clean = partner.phone.trim();
    return products.filter((p) => (p.shopPhone ?? '').trim() !== clean).length;
  }, [products, partner]);

  const handleSyncShopPhone = async () => {
    if (!partner) return;
    setSyncPhoneBusy(true);
    setSyncPhoneNotice(null);
    setProdError(null);
    try {
      const updated = await syncPartnerShopPhoneToProducts(partner);
      setProducts((prev) =>
        prev.map((p) => ({
          ...p,
          shopPhone: partner.phone.trim(),
          shopName: partner.shopName.trim(),
        }))
      );
      setSyncPhoneNotice(
        updated > 0
          ? `تم تحديث رقم واتساب المعرض (${partner.phone}) في ${updated} صنف.`
          : 'جميع الأصناف محدّثة بالفعل برقم واتساب المعرض.'
      );
    } catch {
      setProdError('تعذر تحديث رقم الواتساب لجميع الأصناف.');
    } finally {
      setSyncPhoneBusy(false);
    }
  };

  const resetProductForm = () => {
    setEditingProductId(null);
    setProdTitle('');
    setProdCategory(PRODUCT_CATEGORIES[0]);
    setProdUnit(PRODUCT_UNITS[0]);
    setProdPrice('');
    setProdQuantity('');
    setProdDesc('');
    setProdAvailable(true);
    setProdImageData(null);
    setProdImageChanged(false);
    setProdError(null);
  };

  const handleEditProduct = (product: MerchantProduct) => {
    const rate = partner?.commissionRate ?? 0;
    const { baseAmount } = extractBaseAndMarkup(product.price, rate);
    setProductViewMode('cards');
    setEditingProductId(product.id);
    setProdTitle(product.title);
    setProdCategory(product.category);
    setProdUnit(product.unit);
    setProdPrice(String(Math.round(baseAmount * 100) / 100));
    setProdQuantity(
      typeof product.stockQuantity === 'number' ? String(product.stockQuantity) : ''
    );
    setProdDesc(product.description);
    setProdAvailable(product.available);
    setProdImageData(product.imageData ?? null);
    setProdImageChanged(false);
    setProdError(null);
  };

  const handleSelectProductImage = async (file: File | undefined) => {
    if (!file) return;
    setProdError(null);
    if (!file.type.startsWith('image/')) {
      setProdError('يرجى اختيار ملف صورة (JPG / PNG / WebP).');
      return;
    }
    setProdImageBusy(true);
    try {
      const compressed = await compressProductImage(file);
      setProdImageData(compressed);
      setProdImageChanged(true);
    } catch {
      setProdError('تعذر ضغط الصورة أو حجمها كبير جداً. جرّب صورة أصغر.');
    } finally {
      setProdImageBusy(false);
    }
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!partner) return;
    setProdError(null);
    const priceNum = Number(prodPrice) || 0;
    if (prodTitle.trim().length < 2) {
      setProdError('أدخل اسم الصنف.');
      return;
    }
    if (priceNum <= 0) {
      setProdError('أدخل سعر بيع صحيح أكبر من صفر.');
      return;
    }

    const finalCustomerPrice = calculateCustomerPriceWithMarkup(
      priceNum,
      partner.commissionRate
    );
    const qtyRaw = prodQuantity.trim();
    const parsedStockQty =
      qtyRaw === ''
        ? undefined
        : Math.max(0, Math.min(100000, Math.round(Number(qtyRaw) || 0)));

    setProdBusy(true);
    try {
      if (editingProductId) {
        const patch: Parameters<typeof updateMerchantProduct>[1] = {
          category: prodCategory,
          title: prodTitle,
          description: prodDesc,
          unit: prodUnit,
          price: finalCustomerPrice,
          stockQuantity: parsedStockQty !== undefined ? parsedStockQty : null,
          available: prodAvailable,
          shopPhone: partner.phone,
        };
        if (prodImageChanged) {
          patch.imageData = prodImageData ?? null;
        }
        await updateMerchantProduct(editingProductId, patch);
        setProducts((prev) =>
          prev.map((p) =>
            p.id === editingProductId
              ? {
                  ...p,
                  category: prodCategory,
                  title: prodTitle.trim(),
                  description: prodDesc.trim(),
                  unit: prodUnit,
                  price: finalCustomerPrice,
                  stockQuantity: parsedStockQty,
                  available: prodAvailable,
                  shopPhone: partner.phone.trim(),
                  imageData: prodImageChanged ? (prodImageData ?? undefined) : p.imageData,
                  updatedAt: new Date().toISOString(),
                }
              : p
          )
        );
      } else {
        const created = await createMerchantProduct({
          partner,
          category: prodCategory,
          title: prodTitle,
          description: prodDesc,
          unit: prodUnit,
          price: finalCustomerPrice,
          stockQuantity: parsedStockQty,
          imageData: prodImageData ?? undefined,
          available: prodAvailable,
        });
        setProducts((prev) =>
          prev.some((p) => p.id === created.id) ? prev : [created, ...prev]
        );
      }
      resetProductForm();
    } catch {
      setProdError('تعذر حفظ الصنف. تأكد من أن حساب المعرض معتمد ومفعّل.');
    } finally {
      setProdBusy(false);
    }
  };

  const handleDeleteProduct = async (productId: string) => {
    setProdBusy(true);
    try {
      await deleteMerchantProduct(productId);
      setProducts((prev) => prev.filter((p) => p.id !== productId));
      setConfirmDeleteProdId(null);
      if (editingProductId === productId) resetProductForm();
    } catch {
      setError('تعذر حذف الصنف.');
    } finally {
      setProdBusy(false);
    }
  };

  const handleToggleProductAvailable = async (product: MerchantProduct) => {
    if (!partner) return;
    setProdBusy(true);
    try {
      const next = !product.available;
      await updateMerchantProduct(product.id, {
        category: product.category,
        title: product.title,
        description: product.description,
        unit: product.unit,
        price: product.price,
        available: next,
        shopPhone: partner.phone,
      });
      setProducts((prev) =>
        prev.map((p) =>
          p.id === product.id ? { ...p, available: next, shopPhone: partner.phone.trim() } : p
        )
      );
    } catch {
      setError('تعذر تحديث حالة توفر الصنف.');
    } finally {
      setProdBusy(false);
    }
  };

  const handleConfirmAndRecordSale = async (order: StoreOrder) => {
    if (!partner) return;
    const alreadyRecorded =
      order.saleRecorded ||
      sales.some((s) => s.invoiceRef === order.referenceCode);
    if (alreadyRecorded) {
      if (order.status !== 'confirmed') {
        setBusyOrderId(order.id);
        setError(null);
        try {
          await updateStoreOrderStatus(order, 'confirmed');
          setStoreOrders((prev) =>
            prev.map((o) =>
              o.id === order.id ? { ...o, status: 'confirmed', saleRecorded: true } : o
            )
          );
        } catch {
          setError('تعذر تحديث حالة الطلب.');
        } finally {
          setBusyOrderId(null);
        }
      }
      return;
    }
    setBusyOrderId(order.id);
    setError(null);
    try {
      const createdSale = await confirmStoreOrderAndRecordSale(order, partner);
      setSales((prev) =>
        prev.some(
          (s) =>
            s.id === createdSale.id ||
            (createdSale.invoiceRef && s.invoiceRef === createdSale.invoiceRef)
        )
          ? prev
          : [createdSale, ...prev]
      );
      setStoreOrders((prev) =>
        prev.map((o) =>
          o.id === order.id ? { ...o, status: 'confirmed', saleRecorded: true } : o
        )
      );
    } catch {
      setError('تعذر تأكيد البيع وتسجيل العمولة.');
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleConfirmInvoiceGroup = async (groupKey: string, items: StoreOrder[]) => {
    if (!partner || items.length === 0) return;
    setBusyGroupKey(groupKey);
    setError(null);
    const knownRefs = new Set(sales.map((s) => s.invoiceRef).filter(Boolean));
    try {
      for (const item of items) {
        if (item.status === 'cancelled') continue;
        const alreadyRecorded = item.saleRecorded || knownRefs.has(item.referenceCode);
        if (alreadyRecorded) {
          if (item.status !== 'confirmed') {
            await updateStoreOrderStatus(item, 'confirmed');
            setStoreOrders((prev) =>
              prev.map((o) =>
                o.id === item.id ? { ...o, status: 'confirmed', saleRecorded: true } : o
              )
            );
          }
          continue;
        }
        const createdSale = await confirmStoreOrderAndRecordSale(item, partner);
        if (createdSale.invoiceRef) knownRefs.add(createdSale.invoiceRef);
        setSales((prev) =>
          prev.some(
            (s) =>
              s.id === createdSale.id ||
              (createdSale.invoiceRef && s.invoiceRef === createdSale.invoiceRef)
          )
            ? prev
            : [createdSale, ...prev]
        );
        setStoreOrders((prev) =>
          prev.map((o) =>
            o.id === item.id ? { ...o, status: 'confirmed', saleRecorded: true } : o
          )
        );
      }
    } catch {
      setError('تعذر تأكيد بعض أصناف الفاتورة وتسجيل العمولة.');
    } finally {
      setBusyGroupKey(null);
    }
  };

  const handleOrderStatus = async (order: StoreOrder, status: StoreOrderStatus) => {
    if (status === 'confirmed') {
      await handleConfirmAndRecordSale(order);
      return;
    }
    if (order.status === status) return;
    setBusyOrderId(order.id);
    setError(null);
    try {
      await updateStoreOrderStatus(order, status);
      setStoreOrders((prev) =>
        prev.map((o) => (o.id === order.id ? { ...o, status } : o))
      );
    } catch {
      setError('تعذر تحديث حالة الطلب.');
    } finally {
      setBusyOrderId(null);
    }
  };

  const openCustomerOrderInvoice = (targetOrder: StoreOrder) => {
    if (!partner) return;
    const isAccepted = (s: StoreOrderStatus) => s === 'confirmed' || s === 'delivered';
    const matchingGroup = targetOrder.invoiceCode
      ? storeOrders.filter(
          (o) => o.invoiceCode === targetOrder.invoiceCode && isAccepted(o.status)
        )
      : isAccepted(targetOrder.status)
      ? [targetOrder]
      : [];

    if (matchingGroup.length === 0) return;

    const invoiceCode = targetOrder.invoiceCode || targetOrder.referenceCode;
    const storedInvoice = targetOrder.invoiceCode
      ? invoices.find((inv) => inv.invoiceCode === targetOrder.invoiceCode)
      : undefined;

    if (storedInvoice) {
      setPreviewOrderInvoice({ invoice: storedInvoice, isStored: true });
      return;
    }

    const items: PartnerInvoice['items'] = matchingGroup.map((o) => ({
      productId: o.productId,
      title: o.productTitle,
      unit: o.unit,
      quantity: o.quantity,
      unitPrice: o.unitPrice,
      lineTotal: Math.round(o.totalAmount),
    }));
    const totalAmount = items.reduce((sum, line) => sum + line.lineTotal, 0);
    const combinedNotes = Array.from(
      new Set(matchingGroup.map((o) => o.notes.trim()).filter(Boolean))
    ).join(' · ');

    const derived: PartnerInvoice = {
      id: `order_inv_${invoiceCode}`,
      invoiceCode,
      partnerId: partner.id,
      partnerAuthUid: partner.authUid ?? '',
      shopName: partner.shopName,
      shopPhone: partner.phone || targetOrder.shopPhone,
      customerName: targetOrder.customerName,
      customerPhone: targetOrder.phone,
      paymentMethod: targetOrder.paymentMethod ?? 'cod',
      notes: combinedNotes,
      items,
      totalAmount,
      saleId: '',
      printedCount: 0,
      createdAt: targetOrder.createdAt,
      updatedAt: targetOrder.updatedAt || targetOrder.createdAt,
    };

    setPreviewOrderInvoice({ invoice: derived, isStored: false });
  };

  const handleCreateSale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!partner) return;
    setFormError(null);
    setFormSuccess(null);

    if (customerName.trim().length < 2) {
      setFormError('اكتب اسم العميل أو جهة الشراء.');
      return;
    }
    if (parsedAmount <= 0) {
      setFormError('أدخل قيمة مبيعات صحيحة أكبر من صفر.');
      return;
    }
    if (description.trim().length < 3) {
      setFormError('اكتب وصفاً مختصراً للمبيعات أو الأصناف.');
      return;
    }

    setSubmitting(true);
    try {
      const created = await createPartnerSale({
        partner,
        customerName: customerName.trim(),
        invoiceRef: invoiceRef.trim(),
        description: description.trim(),
        saleDate,
        saleAmount: previewCustomerTotal,
      });
      setSales((prev) =>
        prev.some((s) => s.id === created.id) ? prev : [created, ...prev]
      );
      setFormSuccess(created);
      setCustomerName('');
      setInvoiceRef('');
      setSaleAmount('');
      setDescription('');
      setSaleDate(getTodayIso());
    } catch {
      setFormError('تعذر تسجيل عملية البيع. تأكد من أن حساب المعرض معتمد ومفعّل.');
    } finally {
      setSubmitting(false);
    }
  };

  const saleStatusColor = (status: PartnerSaleStatus) => {
    if (status === 'paid') return 'text-[#047857]';
    if (status === 'approved') return 'text-[#0A58CA]';
    if (status === 'rejected') return 'text-[#B91C1C]';
    return 'text-[#B45309]';
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setPartner(null);
    setSales([]);
    setProducts([]);
    setStoreOrders([]);
    setReviews([]);
  };

  return (
    <main className="flex-1 py-8 sm:py-10 px-4 sm:px-6">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="bg-white border border-[#D7E2EE] rounded-2xl p-5 sm:p-8 shadow-xs">
          {!authReady || loading ? (
            <div className="flex items-center justify-center py-16 gap-2 text-sm text-[#4F637D]">
              <Loader2 className="w-5 h-5 animate-spin text-[#0A58CA]" />
              <span>جاري تحميل بوابة المعرض...</span>
            </div>
          ) : !user || user.isAnonymous ? (
            <div className="max-w-md mx-auto text-center py-10 space-y-4">
              <Store className="w-10 h-10 text-[#0A58CA] mx-auto" aria-hidden="true" />
              <h1 className="text-2xl font-extrabold text-[#0B2545]">
                بوابة الشركاء والتجار
              </h1>
              <p className="text-sm text-[#4F637D]">
                سجّل الدخول من شاشة الدخول الموحّدة لإدارة معرضك وأصنافك وطلبات العملاء
                ونسبة التطبيق.
              </p>
              <div className="flex flex-wrap justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={onOpenLogin}
                  className="px-6 py-2.5 text-sm font-bold text-white bg-[#0A58CA] hover:bg-[#084298] rounded-xl cursor-pointer"
                >
                  تسجيل الدخول
                </button>
                <button
                  type="button"
                  onClick={onRegisterPartner}
                  className="px-6 py-2.5 text-sm font-semibold text-[#0B2545] border border-[#D7E2EE] hover:bg-[#EEF4FB] rounded-xl cursor-pointer"
                >
                  تسجيل معرض جديد
                </button>
              </div>
            </div>
          ) : !partner ? (
            <div className="max-w-md mx-auto text-center py-10 space-y-4">
              <h1 className="text-xl font-bold text-[#0B2545]">
                هذا الحساب غير مرتبط بمعرض أو تاجر سباكة
              </h1>
              <p className="text-sm text-[#4F637D]">
                إذا كنت صاحب معرض أو محل سباكة، أرسل طلب شراكة جديد أو راسل الإدارة.
              </p>
              <div className="flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  onClick={onRegisterPartner}
                  className="px-5 py-2.5 text-sm font-semibold text-white bg-[#0A58CA] rounded-xl cursor-pointer"
                >
                  تسجيل معرض جديد
                </button>
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="px-5 py-2.5 text-sm font-medium text-[#0B2545] border border-[#D7E2EE] rounded-xl cursor-pointer"
                >
                  تسجيل خروج
                </button>
              </div>
            </div>
          ) : partner.registrationStatus !== 'approved' ||
            partner.accountActive === false ? (
            <div className="max-w-lg mx-auto text-center py-10 space-y-4">
              <Store className="w-10 h-10 text-[#B45309] mx-auto" aria-hidden="true" />
              <h1 className="text-2xl font-extrabold text-[#0B2545]">
                {partner.shopName}
              </h1>
              <p className="text-sm font-semibold text-[#B45309]">
                {partner.accountActive === false
                  ? 'الحساب موقوف مؤقتاً من الإدارة'
                  : `حالة طلب الشراكة: ${REGISTRATION_STATUS_LABELS[partner.registrationStatus]}`}
              </p>
              <p className="text-sm text-[#4F637D] leading-relaxed">
                بمجرد اعتماد إدارة شركة الماسة للطلب يمكنك عرض أصنافك وأسعارها واستقبال
                طلبات العملاء مباشرة.
              </p>
              <div className="flex flex-wrap justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAgreement(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs sm:text-sm font-semibold text-[#0A58CA] bg-[#0A58CA]/8 border border-[#0A58CA]/25 rounded-xl cursor-pointer"
                >
                  <FileText className="w-4 h-4" />
                  <span>عرض اتفاقية الشراكة</span>
                </button>
                <a
                  href={buildWhatsAppDirectUrl(
                    `مرحباً إدارة الماسة، أستفسر عن تفعيل حساب المعرض الشريك: ${partner.shopName} (@${partner.username ?? ''}).`
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white bg-[#15803D] rounded-xl"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>تواصل مع الإدارة ({WHATSAPP_DISPLAY})</span>
                </a>
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="px-4 py-2.5 text-xs sm:text-sm font-medium text-[#4F637D] border border-[#D7E2EE] rounded-xl cursor-pointer"
                >
                  تسجيل خروج
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[#D7E2EE]">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#4F637D]">
                    <span className="font-semibold text-[#0A58CA]">معرض شريك معتمد</span>
                    <span aria-hidden="true">·</span>
                    <span>{partner.governorate}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-[#B45309]">
                      عمولة التطبيق الداخلية: {partner.commissionRate}% (لا تظهر للعميل)
                    </span>
                  </div>
                  <h1 className="text-2xl font-extrabold text-[#0B2545]">
                    {partner.shopName}
                  </h1>
                  <p className="text-xs sm:text-sm text-[#4F637D] flex flex-wrap items-center gap-2">
                    <span>
                      أ/ {partner.ownerName}{' '}
                      {partner.username ? (
                        <span dir="ltr" className="text-[#0A58CA]">
                          (@{partner.username})
                        </span>
                      ) : null}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 text-[#B45309] font-bold">
                      <Star className="w-3.5 h-3.5 fill-[#B45309]" />
                      <span className="tabular-nums">
                        {reviews.length > 0 ? `${avgRating} (${reviews.length} تقييم)` : 'لا تقييمات بعد'}
                      </span>
                    </span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAgreement(true)}
                    className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[#0A58CA] bg-[#0A58CA]/8 border border-[#0A58CA]/25 rounded-lg cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>الاتفاقية</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => user && void loadData(user.uid)}
                    aria-label="تحديث البيانات"
                    className="h-9 px-3 inline-flex items-center justify-center rounded-lg border border-[#D7E2EE] text-[#0B2545] hover:bg-[#EEF4FB] cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowChangePassword(true)}
                    className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-[#0A58CA] border border-[#0A58CA]/25 hover:bg-[#0A58CA]/8 rounded-lg cursor-pointer"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>تغيير كلمة المرور</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSignOut()}
                    className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-[#4F637D] border border-[#D7E2EE] hover:bg-[#EEF4FB] rounded-lg cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>خروج</span>
                  </button>
                </div>
              </div>

              {error && (
                <p role="alert" className="text-xs text-[#B91C1C] font-semibold">
                  {error}
                </p>
              )}

              {/* KPIs */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-xl bg-[#F6F9FD] border border-[#D7E2EE]">
                  <div className="text-xs text-[#4F637D]">الأصناف المعروضة</div>
                  <div className="text-xl font-extrabold text-[#0B2545] tabular-nums mt-0.5">
                    {products.length}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[#F6F9FD] border border-[#D7E2EE]">
                  <div className="text-xs text-[#4F637D]">إجمالي المبيعات</div>
                  <div className="text-xl font-extrabold text-[#0B2545] tabular-nums mt-0.5">
                    {summary.totalRecordedSales.toLocaleString('ar-EG')} ج.م
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0]">
                  <div className="text-xs text-[#065F46]">المسدد للشركة</div>
                  <div className="text-xl font-extrabold text-[#047857] tabular-nums mt-0.5">
                    {summary.paidCommission.toLocaleString('ar-EG')} ج.م
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[#FFFBEB] border border-[#FDE68A]">
                  <div className="text-xs text-[#92400E]">المتبقي للسداد</div>
                  <div className="text-xl font-extrabold text-[#B45309] tabular-nums mt-0.5">
                    {summary.remaining.toLocaleString('ar-EG')} ج.م
                  </div>
                </div>
              </div>

              {/* Navigation Tabs */}
              <div className="flex items-center gap-2 overflow-x-auto pb-1 border-b border-[#D7E2EE]">
                <button
                  type="button"
                  onClick={() => setActiveTab('products')}
                  className={`px-4 py-2 rounded-t-xl text-xs sm:text-sm font-bold whitespace-nowrap inline-flex items-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
                    activeTab === 'products'
                      ? 'border-[#0A58CA] text-[#0A58CA] bg-[#0A58CA]/5'
                      : 'border-transparent text-[#4F637D] hover:text-[#0B2545]'
                  }`}
                >
                  <Package className="w-4 h-4" />
                  الأصناف والأسعار ({products.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('orders')}
                  className={`px-4 py-2 rounded-t-xl text-xs sm:text-sm font-bold whitespace-nowrap inline-flex items-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
                    activeTab === 'orders'
                      ? 'border-[#0A58CA] text-[#0A58CA] bg-[#0A58CA]/5'
                      : 'border-transparent text-[#4F637D] hover:text-[#0B2545]'
                  }`}
                >
                  <ShoppingBag className="w-4 h-4" />
                  طلبات العملاء ({groupedStoreOrders.length}
                  {newOrdersCount > 0 ? ` · ${newOrdersCount} جديد` : ''})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('invoices')}
                  className={`px-4 py-2 rounded-t-xl text-xs sm:text-sm font-bold whitespace-nowrap inline-flex items-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
                    activeTab === 'invoices'
                      ? 'border-[#0A58CA] text-[#0A58CA] bg-[#0A58CA]/5'
                      : 'border-transparent text-[#4F637D] hover:text-[#0B2545]'
                  }`}
                >
                  <Printer className="w-4 h-4" />
                  إنشاء وطباعة فاتورة ({invoices.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('sales')}
                  className={`px-4 py-2 rounded-t-xl text-xs sm:text-sm font-bold whitespace-nowrap inline-flex items-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
                    activeTab === 'sales'
                      ? 'border-[#0A58CA] text-[#0A58CA] bg-[#0A58CA]/5'
                      : 'border-transparent text-[#4F637D] hover:text-[#0B2545]'
                  }`}
                >
                  <FileText className="w-4 h-4" />
                  المبيعات والنسب ({sales.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('reviews')}
                  className={`px-4 py-2 rounded-t-xl text-xs sm:text-sm font-bold whitespace-nowrap inline-flex items-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
                    activeTab === 'reviews'
                      ? 'border-[#0A58CA] text-[#0A58CA] bg-[#0A58CA]/5'
                      : 'border-transparent text-[#4F637D] hover:text-[#0B2545]'
                  }`}
                >
                  <Star className="w-4 h-4" />
                  تقييمات المتجر ({reviews.length})
                </button>
              </div>

              {/* TAB 1: PRODUCTS */}
              {activeTab === 'products' && (
                <div className="space-y-5">
                  {/* Switch between Pre-built Checklist & Individual Product Cards */}
                  <div className="flex flex-wrap items-center gap-2 bg-[#F6F9FD] border border-[#D7E2EE] rounded-2xl p-1.5">
                    <button
                      type="button"
                      onClick={() => setProductViewMode('checklist')}
                      className={`flex-1 min-w-[170px] h-10 px-4 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                        productViewMode === 'checklist'
                          ? 'bg-[#0A58CA] text-white shadow-sm'
                          : 'text-[#4F637D] hover:text-[#0B2545] hover:bg-white'
                      }`}
                    >
                      <ClipboardList className="w-4 h-4" />
                      <span>قائمة البضاعة الجاهزة (سريع)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setProductViewMode('cards')}
                      className={`flex-1 min-w-[170px] h-10 px-4 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                        productViewMode === 'cards'
                          ? 'bg-[#0B2545] text-white shadow-sm'
                          : 'text-[#4F637D] hover:text-[#0B2545] hover:bg-white'
                      }`}
                    >
                      <Package className="w-4 h-4" />
                      <span>أصنافي وإضافة بصورة ({products.length})</span>
                    </button>
                  </div>

                  {outdatedPhoneCount > 0 && (
                    <div className="p-3.5 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] flex flex-wrap items-center justify-between gap-3 text-xs text-[#92400E]">
                      <span>
                        يوجد <strong>{outdatedPhoneCount}</strong> صنف غير مربوط برقم واتساب
                        المعرض الحالي (<span dir="ltr" className="tabular-nums font-bold">{partner.phone}</span>).
                        حدّثهم بضغطة واحدة لتصل طلبات العملاء مباشرة لواتساب معرضك.
                      </span>
                      <button
                        type="button"
                        disabled={syncPhoneBusy}
                        onClick={() => void handleSyncShopPhone()}
                        className="h-9 px-3.5 rounded-lg bg-[#B45309] hover:bg-[#92400E] text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
                      >
                        {syncPhoneBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        <span>تحديث رقم الواتساب لكل الأصناف</span>
                      </button>
                    </div>
                  )}

                  {syncPhoneNotice && (
                    <div className="p-3 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-xs font-bold text-[#065F46] flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>{syncPhoneNotice}</span>
                    </div>
                  )}

                  {productViewMode === 'checklist' ? (
                    <PartnerCatalogChecklist
                      partner={partner}
                      products={products}
                      onProductsChanged={setProducts}
                    />
                  ) : (
                    <>
                  <form
                    onSubmit={(e) => void handleSaveProduct(e)}
                    className="p-5 rounded-2xl bg-[#F6F9FD] border border-[#D7E2EE] space-y-3.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="text-base font-extrabold text-[#0B2545] inline-flex items-center gap-1.5">
                        <Plus className="w-4 h-4 text-[#0A58CA]" />
                        {editingProductId ? 'تعديل صنف بالمعرض' : 'إضافة صنف جديد للبيع'}
                      </h2>
                      <span className="text-xs text-[#4F637D]">
                        تُضاف نسبة التطبيق ({partner.commissionRate}%) تلقائياً فوق سعرك الصافي — بدون خصم من المعرض
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                      <input
                        type="text"
                        required
                        value={prodTitle}
                        onChange={(e) => setProdTitle(e.target.value)}
                        placeholder="اسم الصنف (مثال: خلاط دش ألماني)"
                        className="h-10 px-3 bg-white border border-[#D7E2EE] rounded-lg text-sm"
                      />
                      <select
                        value={prodCategory}
                        onChange={(e) => setProdCategory(e.target.value as ProductCategory)}
                        className="h-10 px-3 bg-white border border-[#D7E2EE] rounded-lg text-sm"
                      >
                        {PRODUCT_CATEGORIES.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                      <select
                        value={prodUnit}
                        onChange={(e) => setProdUnit(e.target.value)}
                        className="h-10 px-3 bg-white border border-[#D7E2EE] rounded-lg text-sm"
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
                        value={prodQuantity}
                        onChange={(e) => setProdQuantity(e.target.value)}
                        placeholder="الكمية المتاحة (اختياري)"
                        className="h-10 px-3 bg-white border border-[#D7E2EE] rounded-lg text-sm tabular-nums"
                      />
                      <input
                        type="number"
                        required
                        min={1}
                        value={prodPrice}
                        onChange={(e) => setProdPrice(e.target.value)}
                        placeholder="سعر المعرض الصافي (ج.م)"
                        className="h-10 px-3 bg-white border border-[#D7E2EE] rounded-lg text-sm tabular-nums"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-3 items-center">
                      <input
                        type="text"
                        value={prodDesc}
                        onChange={(e) => setProdDesc(e.target.value)}
                        placeholder="وصف مختصر / الماركة / الضمان (اختياري)"
                        className="h-10 px-3 bg-white border border-[#D7E2EE] rounded-lg text-sm"
                      />
                      <label className="inline-flex items-center gap-2 text-xs font-bold text-[#0B2545] cursor-pointer whitespace-nowrap">
                        <input
                          type="checkbox"
                          checked={prodAvailable}
                          onChange={(e) => setProdAvailable(e.target.checked)}
                          className="accent-[#0A58CA] w-4 h-4"
                        />
                        متاح حالياً للبيع
                      </label>
                    </div>

                    {/* Optional Product Image */}
                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <label className="inline-flex items-center gap-2 h-10 px-3.5 rounded-lg border border-dashed border-[#0A58CA]/50 bg-white hover:bg-[#0A58CA]/5 text-xs font-bold text-[#0A58CA] cursor-pointer transition-colors">
                        {prodImageBusy ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <ImagePlus className="w-4 h-4" />
                        )}
                        <span>{prodImageData ? 'تغيير صورة الصنف' : 'إضافة صورة للصنف (اختياري)'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="sr-only"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            void handleSelectProductImage(f);
                          }}
                        />
                      </label>
                      {prodImageData && (
                        <div className="relative inline-flex items-center gap-2 bg-white border border-[#D7E2EE] rounded-lg p-1.5">
                          <img
                            src={prodImageData}
                            alt="معاينة صورة الصنف"
                            className="w-12 h-12 rounded-md object-cover"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              setProdImageData(null);
                              setProdImageChanged(true);
                            }}
                            className="w-7 h-7 rounded-md text-[#B91C1C] hover:bg-red-50 flex items-center justify-center cursor-pointer"
                            aria-label="إزالة الصورة"
                            title="إزالة الصورة"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                      <span className="text-[11px] text-[#4F637D]">
                        تُضغط الصورة تلقائياً لتظهر بسرعة في معرض التجار.
                      </span>
                    </div>

                    {prodPrice && Number(prodPrice) > 0 && (() => {
                      const base = Number(prodPrice);
                      const customerFinal = calculateCustomerPriceWithMarkup(
                        base,
                        partner.commissionRate
                      );
                      const addedFee = Math.max(0, Math.round((customerFinal - base) * 100) / 100);
                      return (
                        <div className="text-xs text-[#4F637D] bg-white border border-[#D7E2EE] rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2 tabular-nums">
                          <span>
                            صافي المعرض (لك كاملاً):{' '}
                            <strong className="text-[#047857]">
                              {base.toLocaleString('ar-EG')} ج.م
                            </strong>
                          </span>
                          <span className="text-[#B45309] font-semibold">
                            إضافة التطبيق ({partner.commissionRate}%): +{addedFee.toLocaleString('ar-EG')} ج.م
                          </span>
                          <span>
                            السعر المعروض للعميل:{' '}
                            <strong className="text-[#0B2545]">
                              {customerFinal.toLocaleString('ar-EG')} ج.م
                            </strong>
                          </span>
                        </div>
                      );
                    })()}

                    {prodError && (
                      <p role="alert" className="text-xs text-[#B91C1C] font-semibold">
                        {prodError}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center justify-end gap-2">
                      {editingProductId && (
                        <button
                          type="button"
                          onClick={resetProductForm}
                          className="h-10 px-4 text-xs font-bold text-[#4F637D] border border-[#D7E2EE] rounded-xl cursor-pointer"
                        >
                          إلغاء التعديل
                        </button>
                      )}
                      <button
                        type="submit"
                        disabled={prodBusy}
                        className="h-10 px-5 inline-flex items-center gap-2 text-sm font-bold text-white bg-[#0A58CA] hover:bg-[#084298] rounded-xl cursor-pointer disabled:opacity-60"
                      >
                        {prodBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                        <span>{editingProductId ? 'حفظ التعديلات' : 'إضافة الصنف للمعرض'}</span>
                      </button>
                    </div>
                  </form>

                  {products.length === 0 ? (
                    <div className="text-center py-10 text-sm text-[#4F637D] border border-dashed border-[#D7E2EE] rounded-xl">
                      لم تضف أي أصناف بعد. أضف أصنافك وأسعارها لتظهر في صفحة معرض التجار.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {products.map((p) => {
                        const { baseAmount: shopNet, appShare: fee } = extractBaseAndMarkup(
                          p.price,
                          partner.commissionRate
                        );
                        return (
                          <div
                            key={p.id}
                            className="border border-[#D7E2EE] rounded-xl p-4 bg-white flex flex-col justify-between gap-3"
                          >
                            <div className="flex items-start gap-3">
                              {p.imageData && (
                                <img
                                  src={p.imageData}
                                  alt={p.title}
                                  className="w-16 h-16 rounded-xl object-cover border border-[#D7E2EE] shrink-0"
                                />
                              )}
                              <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between gap-2 mb-1">
                                <span className="text-[11px] font-bold text-[#0A58CA] bg-[#0A58CA]/8 px-2 py-0.5 rounded-md">
                                  {p.category}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => void handleToggleProductAvailable(p)}
                                  className={`text-[11px] font-bold px-2 py-0.5 rounded-md cursor-pointer ${
                                    p.available
                                      ? 'bg-[#ECFDF5] text-[#047857]'
                                      : 'bg-[#EEF4FB] text-[#4F637D]'
                                  }`}
                                >
                                  {p.available ? 'متاح' : 'غير متاح'}
                                </button>
                              </div>
                              <h3 className="text-sm font-extrabold text-[#0B2545]">{p.title}</h3>
                              {typeof p.stockQuantity === 'number' && (
                                <div className="text-[11px] font-semibold text-[#0369A1] mt-0.5 tabular-nums">
                                  الكمية المتاحة: {p.stockQuantity.toLocaleString('ar-EG')} {p.unit}
                                </div>
                              )}
                              {p.description && (
                                <p className="text-xs text-[#4F637D] mt-1">{p.description}</p>
                              )}
                              </div>
                            </div>

                            <div className="pt-3 border-t border-[#EEF4FB] flex flex-wrap items-center justify-between gap-2">
                              <div className="tabular-nums">
                                <span className="text-base font-extrabold text-[#0B2545]">
                                  {p.price.toLocaleString('ar-EG')} ج.م
                                </span>
                                <span className="text-[11px] text-[#4F637D] mr-1">/{p.unit}</span>
                                <div className="text-[11px] text-[#047857] font-semibold">
                                  صافي المعرض: {shopNet.toLocaleString('ar-EG')} ج.م · إضافة التطبيق ({partner.commissionRate}%): {fee.toLocaleString('ar-EG')} ج.م
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleEditProduct(p)}
                                  className="h-8 px-2.5 inline-flex items-center gap-1 text-xs font-semibold text-[#0A58CA] border border-[#0A58CA]/25 rounded-lg cursor-pointer"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                  تعديل
                                </button>
                                {confirmDeleteProdId === p.id ? (
                                  <button
                                    type="button"
                                    disabled={prodBusy}
                                    onClick={() => void handleDeleteProduct(p.id)}
                                    className="h-8 px-2.5 text-xs font-bold text-white bg-[#B91C1C] rounded-lg cursor-pointer"
                                  >
                                    تأكيد الحذف
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteProdId(p.id)}
                                    aria-label={`حذف ${p.title}`}
                                    className="h-8 px-2 inline-flex items-center justify-center text-[#B91C1C] border border-red-200 rounded-lg cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                    </>
                  )}
                </div>
              )}

              {/* TAB 2: INCOMING STORE ORDERS */}
              {activeTab === 'orders' && (
                <div className="space-y-3">
                  {groupedStoreOrders.length === 0 ? (
                    <div className="text-center py-10 text-sm text-[#4F637D] border border-dashed border-[#D7E2EE] rounded-xl">
                      لا توجد طلبات شراء من العملاء حالياً.
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {groupedStoreOrders.map((group) => {
                        const { leadOrder } = group;
                        const isGroupBusy = busyGroupKey === group.key;
                        const { baseAmount: groupNet, appShare: groupFee } = extractBaseAndMarkup(
                          group.totalAmount,
                          partner.commissionRate
                        );
                        const isMultiItem = group.orders.length > 1;
                        return (
                          <div
                            key={group.key}
                            className="border border-[#D7E2EE] rounded-xl overflow-hidden bg-white"
                          >
                            {/* Unified invoice header (customer shown once) */}
                            <div className="px-4 py-3.5 bg-[#F6F9FD] border-b border-[#D7E2EE] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                              <div className="space-y-1">
                                <div className="flex flex-wrap items-center gap-2 text-xs text-[#4F637D]">
                                  <span dir="ltr" className="font-extrabold text-[#0B2545] tabular-nums">
                                    {group.invoiceCode
                                      ? `فاتورة: ${group.invoiceCode}`
                                      : leadOrder.referenceCode}
                                  </span>
                                  <span>·</span>
                                  <span className="font-bold text-[#0A58CA]">
                                    {group.orders.length === 1
                                      ? 'صنف واحد'
                                      : `${group.orders.length} أصناف`}
                                  </span>
                                  {leadOrder.paymentMethod && (
                                    <>
                                      <span>·</span>
                                      <span className="font-bold text-[#0B2545]">
                                        {STORE_PAYMENT_METHOD_LABELS[leadOrder.paymentMethod]}
                                        {leadOrder.paymentMethod !== 'cod' &&
                                        leadOrder.paymentStatus
                                          ? ` — ${STORE_PAYMENT_STATUS_LABELS[leadOrder.paymentStatus]}`
                                          : ''}
                                      </span>
                                    </>
                                  )}
                                  {group.allCancelled && (
                                    <>
                                      <span>·</span>
                                      <span className="font-bold text-[#B91C1C]">
                                        ملغي بالكامل
                                      </span>
                                    </>
                                  )}
                                </div>
                                <div className="text-xs text-[#4F637D]">
                                  العميل:{' '}
                                  <strong className="text-[#0B2545]">
                                    {leadOrder.customerName}
                                  </strong>{' '}
                                  · {leadOrder.area} · {leadOrder.address}
                                </div>
                                {group.combinedNotes && (
                                  <p className="text-xs text-[#4F637D]">
                                    ملاحظات: {group.combinedNotes}
                                  </p>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                {group.pendingToConfirm.length > 1 && (
                                  <button
                                    type="button"
                                    disabled={isGroupBusy || busyOrderId !== null}
                                    onClick={() =>
                                      void handleConfirmInvoiceGroup(
                                        group.key,
                                        group.pendingToConfirm
                                      )
                                    }
                                    className="h-9 px-3 text-xs font-bold text-white bg-[#0A58CA] hover:bg-[#084298] rounded-lg cursor-pointer disabled:opacity-50"
                                  >
                                    {isGroupBusy
                                      ? 'جارٍ التأكيد...'
                                      : `تأكيد الفاتورة كاملة (${group.pendingToConfirm.length} أصناف)`}
                                  </button>
                                )}

                                {group.acceptedOrders.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openCustomerOrderInvoice(group.acceptedOrders[0])
                                    }
                                    className="h-9 px-3 text-xs font-bold text-[#0A58CA] bg-[#0A58CA]/10 hover:bg-[#0A58CA]/15 border border-[#0A58CA]/25 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                                  >
                                    <Printer className="w-3.5 h-3.5" />
                                    <span>
                                      فاتورة العميل
                                      {group.acceptedOrders.length > 1
                                        ? ` (${group.acceptedOrders.length} أصناف)`
                                        : ''}
                                    </span>
                                  </button>
                                )}

                                <a
                                  href={buildStoreOrderCustomerWhatsAppUrl(leadOrder)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="h-9 px-3 inline-flex items-center gap-1 text-xs font-semibold text-white bg-[#15803D] rounded-lg"
                                >
                                  <MessageCircle className="w-3.5 h-3.5" />
                                  واتساب
                                </a>
                                <a
                                  href={`tel:${leadOrder.phone}`}
                                  className="h-9 px-2.5 inline-flex items-center gap-1 text-xs font-medium text-[#0B2545] border border-[#D7E2EE] bg-white rounded-lg"
                                >
                                  <Phone className="w-3.5 h-3.5" />
                                  اتصال
                                </a>
                              </div>
                            </div>

                            {/* Items inside this invoice */}
                            <div className="divide-y divide-[#D7E2EE] px-4">
                              {group.orders.map((order) => {
                                const isBusy = isGroupBusy || busyOrderId === order.id;
                                const { baseAmount: shopNet, appShare: fee } =
                                  extractBaseAndMarkup(
                                    order.totalAmount,
                                    partner.commissionRate
                                  );
                                return (
                                  <div
                                    key={order.id}
                                    className={`py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${
                                      order.status === 'cancelled' ? 'opacity-65' : ''
                                    }`}
                                  >
                                    <div className="space-y-1">
                                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#4F637D]">
                                        <span
                                          dir="ltr"
                                          className="font-bold text-[#0A58CA] tabular-nums"
                                        >
                                          {order.referenceCode}
                                        </span>
                                        <span>·</span>
                                        <span className="font-bold text-[#0B2545]">
                                          {STORE_ORDER_STATUS_LABELS[order.status]}
                                        </span>
                                        {order.saleRecorded && (
                                          <>
                                            <span>·</span>
                                            <span className="text-[#047857] font-bold">
                                              تم تسجيل عمولة التطبيق ({partner.commissionRate}%)
                                            </span>
                                          </>
                                        )}
                                      </div>
                                      <div className="text-sm sm:text-base font-extrabold text-[#0B2545]">
                                        {order.productTitle} × {order.quantity} {order.unit}
                                      </div>
                                      <div className="text-xs font-bold tabular-nums text-[#0B2545]">
                                        الإجمالي للعميل:{' '}
                                        {order.totalAmount.toLocaleString('ar-EG')} ج.م ·{' '}
                                        <span className="text-[#047857]">
                                          صافي المعرض: {shopNet.toLocaleString('ar-EG')} ج.م
                                        </span>{' '}
                                        ·{' '}
                                        <span className="text-[#B45309]">
                                          إضافة التطبيق ({partner.commissionRate}%):{' '}
                                          {fee.toLocaleString('ar-EG')} ج.م
                                        </span>
                                      </div>
                                    </div>

                                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                                      {!order.saleRecorded && order.status !== 'cancelled' && (
                                        <button
                                          type="button"
                                          disabled={isBusy}
                                          onClick={() => void handleConfirmAndRecordSale(order)}
                                          className="h-9 px-3 text-xs font-bold text-white bg-[#0A58CA] hover:bg-[#084298] rounded-lg cursor-pointer disabled:opacity-50"
                                        >
                                          تأكيد الصنف ({partner.commissionRate}%)
                                        </button>
                                      )}

                                      {order.status !== 'cancelled' && (
                                        <select
                                          value={order.status}
                                          disabled={isBusy}
                                          onChange={(e) =>
                                            void handleOrderStatus(
                                              order,
                                              e.target.value as StoreOrderStatus
                                            )
                                          }
                                          className="h-9 px-2.5 bg-white border border-[#D7E2EE] rounded-lg text-xs font-medium cursor-pointer"
                                        >
                                          <option value="new">طلب جديد</option>
                                          <option value="confirmed">تم التأكيد والتجهيز</option>
                                          <option value="delivered">تم التسليم</option>
                                          <option value="cancelled">ملغي</option>
                                        </select>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>

                            {/* Unified invoice total footer (for multi-item invoices) */}
                            {isMultiItem && (
                              <div className="px-4 py-3 bg-[#F6F9FD] border-t border-[#D7E2EE] flex flex-wrap items-center justify-between gap-2 text-xs font-bold tabular-nums text-[#0B2545]">
                                <span>
                                  إجمالي الفاتورة للعميل:{' '}
                                  <strong className="text-sm text-[#0B2545]">
                                    {group.totalAmount.toLocaleString('ar-EG')} ج.م
                                  </strong>
                                  {group.cancelledCount > 0 && !group.allCancelled && (
                                    <span className="font-normal text-[#4F637D]">
                                      {' '}
                                      (مستثنى {group.cancelledCount} صنف ملغي)
                                    </span>
                                  )}
                                </span>
                                <span className="flex flex-wrap items-center gap-3">
                                  <span className="text-[#047857]">
                                    صافي المعرض: {groupNet.toLocaleString('ar-EG')} ج.م
                                  </span>
                                  <span className="text-[#B45309]">
                                    إضافة التطبيق ({partner.commissionRate}%):{' '}
                                    {groupFee.toLocaleString('ar-EG')} ج.م
                                  </span>
                                </span>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* TAB: DIRECT INVOICES & PRINTING */}
              {activeTab === 'invoices' && (
                <PartnerInvoiceTab
                  partner={partner}
                  products={products}
                  invoices={invoices}
                  onInvoiceCreated={(invoice, sale) => {
                    setInvoices((prev) =>
                      prev.some((inv) => inv.id === invoice.id) ? prev : [invoice, ...prev]
                    );
                    setSales((prev) =>
                      prev.some((s) => s.id === sale.id) ? prev : [sale, ...prev]
                    );
                  }}
                  onInvoicePrinted={(invoiceId) => {
                    setInvoices((prev) =>
                      prev.map((inv) =>
                        inv.id === invoiceId
                          ? {
                              ...inv,
                              printedCount: inv.printedCount + 1,
                              lastPrintedAt: new Date().toISOString(),
                            }
                          : inv
                      )
                    );
                  }}
                />
              )}

              {/* TAB 3: SALES & COMMISSIONS */}
              {activeTab === 'sales' && (
                <div className="space-y-6">
                  <form
                    onSubmit={(e) => void handleCreateSale(e)}
                    noValidate
                    className="p-5 rounded-2xl bg-[#F6F9FD] border border-[#D7E2EE] space-y-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="text-base font-bold text-[#0B2545] inline-flex items-center gap-2">
                        <Plus className="w-4 h-4 text-[#0A58CA]" aria-hidden="true" />
                        <span>تسجيل عملية بيع / فاتورة يدوية</span>
                      </h2>
                      <span className="text-xs text-[#4F637D]">
                        تُرسل للإدارة للموافقة واعتماد النسبة ({partner.commissionRate}%)
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      <input
                        type="text"
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder="اسم العميل"
                        className="h-10 px-3 bg-white border border-[#D7E2EE] rounded-lg text-sm"
                      />
                      <input
                        type="text"
                        value={invoiceRef}
                        onChange={(e) => setInvoiceRef(e.target.value)}
                        placeholder="رقم الفاتورة (اختياري)"
                        className="h-10 px-3 bg-white border border-[#D7E2EE] rounded-lg text-sm"
                      />
                      <input
                        type="date"
                        value={saleDate}
                        onChange={(e) => setSaleDate(e.target.value)}
                        className="h-10 px-3 bg-white border border-[#D7E2EE] rounded-lg text-sm tabular-nums"
                      />
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={saleAmount}
                        onChange={(e) => setSaleAmount(e.target.value)}
                        placeholder="سعر المعرض الصافي (ج.م)"
                        className="h-10 px-3 bg-white border border-[#D7E2EE] rounded-lg text-sm tabular-nums"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
                      <input
                        type="text"
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        placeholder="تفاصيل الأصناف المباعة"
                        className="sm:col-span-2 h-10 px-3 bg-white border border-[#D7E2EE] rounded-lg text-sm"
                      />
                      <div className="text-xs sm:text-sm font-semibold text-[#0A58CA] bg-[#0A58CA]/8 border border-[#0A58CA]/25 rounded-lg px-3 py-2 text-center tabular-nums">
                        للعميل: {previewCustomerTotal.toLocaleString('ar-EG')} · إضافة التطبيق: {previewShare.toLocaleString('ar-EG')} ج.م
                      </div>
                    </div>

                    {formError && (
                      <p role="alert" className="text-xs text-[#B91C1C]">
                        {formError}
                      </p>
                    )}

                    {formSuccess && (
                      <div className="p-3 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] flex flex-wrap items-center justify-between gap-2 text-xs text-[#065F46]">
                        <span className="inline-flex items-center gap-1.5 font-semibold">
                          <CheckCircle2 className="w-4 h-4" />
                          تم تسجيل العملية ({formSuccess.referenceCode}) وإرسالها لموافقة
                          الإدارة.
                        </span>
                        <a
                          href={buildWhatsAppDirectUrl(
                            `إدارة الماسة، تم تسجيل عملية بيع جديدة من معرض ${partner.shopName}\nالرقم المرجعي: ${formSuccess.referenceCode}\nالعميل: ${formSuccess.customerName}\nالقيمة: ${formSuccess.saleAmount} ج.م\nعمولة الشركة (${formSuccess.commissionRate}%): ${formSuccess.companyShare} ج.م`
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-bold text-[#15803D] hover:underline"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>إخطار الإدارة واتساب</span>
                        </a>
                      </div>
                    )}

                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={submitting}
                        className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-bold text-white bg-[#0A58CA] hover:bg-[#084298] rounded-xl cursor-pointer disabled:opacity-60"
                      >
                        {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                        <span>إرسال العملية لموافقة الإدارة</span>
                      </button>
                    </div>
                  </form>

                  {sales.length === 0 ? (
                    <div className="text-center py-10 text-sm text-[#4F637D] border border-dashed border-[#D7E2EE] rounded-xl">
                      لم يتم تسجيل أي عمليات بيع بعد.
                    </div>
                  ) : (
                    <div className="divide-y divide-[#D7E2EE] border border-[#D7E2EE] rounded-xl px-4 bg-white">
                      {sales.map((sale) => (
                        <div
                          key={sale.id}
                          className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2 text-xs text-[#4F637D]">
                              <span
                                className="font-semibold text-[#0A58CA] tabular-nums"
                                dir="ltr"
                              >
                                {sale.referenceCode}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className={`font-semibold ${saleStatusColor(sale.status)}`}>
                                {PARTNER_SALE_STATUS_LABELS[sale.status]}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="tabular-nums">{sale.saleDate}</span>
                            </div>
                            <div className="text-sm sm:text-base font-bold text-[#0B2545]">
                              {sale.customerName}
                              {sale.invoiceRef ? ` — فاتورة ${sale.invoiceRef}` : ''}
                            </div>
                            <p className="text-xs text-[#4F637D]">{sale.description}</p>
                            {sale.adminNote && (
                              <p className="text-xs text-[#0A58CA] font-medium">
                                ملاحظة الإدارة: {sale.adminNote}
                              </p>
                            )}
                          </div>

                          <div className="text-right sm:text-left shrink-0 space-y-0.5 tabular-nums">
                            <div className="text-sm sm:text-base font-extrabold text-[#0B2545]">
                              {sale.saleAmount.toLocaleString('ar-EG')} ج.م
                            </div>
                            <div className="text-xs font-semibold text-[#0A58CA]">
                              نسبة الشركة ({sale.commissionRate}%):{' '}
                              {sale.companyShare.toLocaleString('ar-EG')} ج.م
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 4: MERCHANT REVIEWS */}
              {activeTab === 'reviews' && (
                <div className="space-y-3">
                  {reviews.length === 0 ? (
                    <div className="text-center py-10 text-sm text-[#4F637D] border border-dashed border-[#D7E2EE] rounded-xl">
                      لا توجد تقييمات للمتجر حتى الآن. تظهر التقييمات هنا بعد تأكيد وتنفيذ
                      طلبات العملاء.
                    </div>
                  ) : (
                    <div className="divide-y divide-[#D7E2EE] border border-[#D7E2EE] rounded-xl px-4 bg-white">
                      {reviews.map((rev) => (
                        <div key={rev.id} className="py-4 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <div className="text-xs sm:text-sm font-bold text-[#0B2545]">
                              {rev.reviewerName}{' '}
                              <span dir="ltr" className="text-xs font-normal text-[#4F637D] mr-1">
                                ({rev.referenceCode})
                              </span>
                            </div>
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
                            <p className="text-xs sm:text-sm text-[#4F637D]">{rev.comment}</p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {partner && (
        <PartnerContractModal
          isOpen={showAgreement}
          party={{
            shopName: partner.shopName,
            ownerName: partner.ownerName,
            phone: partner.phone,
            address: partner.address,
            governorate: partner.governorate,
            commercialReg: partner.commercialReg,
            commissionRate: partner.commissionRate,
          }}
          onClose={() => setShowAgreement(false)}
        />
      )}
      <ChangePasswordModal
        isOpen={showChangePassword}
        onClose={() => setShowChangePassword(false)}
      />
      <PrintablePartnerInvoiceModal
        invoice={previewOrderInvoice?.invoice ?? null}
        skipPrintTracking={!previewOrderInvoice?.isStored}
        onClose={() => setPreviewOrderInvoice(null)}
        onInvoicePrinted={(invId) => {
          setInvoices((prev) =>
            prev.map((inv) =>
              inv.id === invId
                ? {
                    ...inv,
                    printedCount: inv.printedCount + 1,
                    lastPrintedAt: new Date().toISOString(),
                  }
                : inv
            )
          );
        }}
      />
    </main>
  );
}
