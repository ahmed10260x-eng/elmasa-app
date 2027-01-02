import { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  FileText,
  KeyRound,
  Loader2,
  MessageCircle,
  Pencil,
  Printer,
  Smartphone,
  Star,
  Store,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  DEFAULT_PARTNER_COMMISSION_RATE,
  GOVERNORATE_OPTIONS,
  GovernorateOption,
  MerchantReview,
  Partner,
  PartnerInvoice,
  PARTNER_SALE_STATUS_LABELS,
  PartnerSale,
  PartnerSaleStatus,
  PAYMENT_WALLET_NUMBER,
  REGISTRATION_STATUS_LABELS,
  RegistrationStatus,
  STORE_PAYMENT_METHOD_LABELS,
  STORE_PAYMENT_STATUS_LABELS,
  StoreOrder,
} from '../data/services';
import {
  bumpUsernameSlot,
  isValidUsernameFormat,
  mapAuthErrorMessage,
  normalizeUsername,
  provisionAuthAccountWithoutSwitchingSession,
} from '../firebase';
import {
  buildAccountCredentialsWhatsAppUrl,
  buildPartnerStatementWhatsAppUrl,
  createPartnerInFirestore,
  deletePartnerFromFirestore,
  deletePartnerSaleFromFirestore,
  reviewStoreOrderPayment,
  syncAllPartnersShopPhonesToProducts,
  syncPartnerShopPhoneToProducts,
  updatePartnerInFirestore,
  updatePartnerSaleStatusInFirestore,
} from '../services/requestsApi';
import { EmailPasswordSetupBanner } from './EmailPasswordSetupBanner';
import { PartnerContractModal } from './PartnerContractModal';
import { PrintablePartnerInvoiceModal } from './PartnerInvoiceTab';

interface PartnersTabProps {
  partners: Partner[];
  partnerSales: PartnerSale[];
  partnerInvoices?: PartnerInvoice[];
  merchantReviews?: MerchantReview[];
  storeOrders?: StoreOrder[];
  isSuperAdmin: boolean;
  onPartnersChanged: (next: Partner[]) => void;
  onPartnerSalesChanged: (next: PartnerSale[]) => void;
  onPartnerInvoicesChanged?: (next: PartnerInvoice[]) => void;
  onStoreOrdersChanged?: (next: StoreOrder[]) => void;
  storefrontVisible?: boolean;
  storefrontToggleBusy?: boolean;
  onToggleStorefront?: (nextVisible: boolean) => void;
}

type SaleFilter = 'all' | PartnerSaleStatus;

interface PartnerCredBanner {
  shopName: string;
  ownerName: string;
  phone: string;
  username: string;
  password: string;
}

export function PartnersTab({
  partners,
  partnerSales,
  partnerInvoices = [],
  merchantReviews = [],
  storeOrders = [],
  isSuperAdmin,
  onPartnersChanged,
  onPartnerSalesChanged,
  onPartnerInvoicesChanged,
  onStoreOrdersChanged,
  storefrontVisible = true,
  storefrontToggleBusy = false,
  onToggleStorefront,
}: PartnersTabProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [shopName, setShopName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [governorate, setGovernorate] =
    useState<GovernorateOption>('الغربية والدقهلية');
  const [commercialReg, setCommercialReg] = useState('');
  const [commissionRate, setCommissionRate] = useState(
    DEFAULT_PARTNER_COMMISSION_RATE
  );
  const [regStatus, setRegStatus] = useState<RegistrationStatus>('approved');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [formBusy, setFormBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [needsProviderSetup, setNeedsProviderSetup] = useState(false);
  const [credBanner, setCredBanner] = useState<PartnerCredBanner | null>(null);
  const [copiedCred, setCopiedCred] = useState(false);

  // Activate login inline for existing partner
  const [activatingPartnerId, setActivatingPartnerId] = useState<string | null>(null);
  const [activateUser, setActivateUser] = useState('');
  const [activatePw, setActivatePw] = useState('');
  const [activateBusy, setActivateBusy] = useState(false);
  const [activateError, setActivateError] = useState<string | null>(null);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeletePartnerId, setConfirmDeletePartnerId] = useState<string | null>(
    null
  );
  const [confirmDeleteSaleId, setConfirmDeleteSaleId] = useState<string | null>(null);
  const [agreementPartner, setAgreementPartner] = useState<Partner | null>(null);

  const [saleFilter, setSaleFilter] = useState<SaleFilter>('pending_approval');
  const [adminNotes, setAdminNotes] = useState<Record<string, string>>({});
  const [syncingPhones, setSyncingPhones] = useState(false);
  const [syncPhonesMsg, setSyncPhonesMsg] = useState<string | null>(null);
  const [reviewingInvoiceKey, setReviewingInvoiceKey] = useState<string | null>(null);
  const [previewProofSrc, setPreviewProofSrc] = useState<string | null>(null);
  const [previewInvoice, setPreviewInvoice] = useState<PartnerInvoice | null>(null);

  const electronicOrderGroups = useMemo(() => {
    const groups = new Map<
      string,
      {
        key: string;
        invoiceCode?: string;
        orders: StoreOrder[];
        totalAmount: number;
        paymentMethod: 'vodafone_cash' | 'instapay';
        paymentStatus: NonNullable<StoreOrder['paymentStatus']>;
        paymentRef?: string;
        paymentProofData?: string;
        customerName: string;
        phone: string;
      }
    >();
    for (const order of storeOrders) {
      if (order.paymentMethod !== 'vodafone_cash' && order.paymentMethod !== 'instapay') {
        continue;
      }
      const key = order.invoiceCode || order.id;
      const existing = groups.get(key);
      if (!existing) {
        groups.set(key, {
          key,
          invoiceCode: order.invoiceCode,
          orders: [order],
          totalAmount: order.totalAmount,
          paymentMethod: order.paymentMethod,
          paymentStatus: order.paymentStatus ?? 'awaiting_verification',
          paymentRef: order.paymentRef,
          paymentProofData: order.paymentProofData,
          customerName: order.customerName,
          phone: order.phone,
        });
      } else {
        existing.orders.push(order);
        existing.totalAmount += order.totalAmount;
        if (!existing.paymentProofData && order.paymentProofData) {
          existing.paymentProofData = order.paymentProofData;
        }
        if (!existing.paymentRef && order.paymentRef) {
          existing.paymentRef = order.paymentRef;
        }
      }
    }
    return Array.from(groups.values());
  }, [storeOrders]);

  const [paymentFeedback, setPaymentFeedback] = useState<string | null>(null);

  const handleReviewElectronicPayment = async (
    groupKey: string,
    orderIds: string[],
    decision: 'verified' | 'rejected'
  ) => {
    setReviewingInvoiceKey(groupKey);
    setPaymentFeedback(null);
    try {
      const result = await reviewStoreOrderPayment(orderIds, decision, {
        orders: storeOrders,
        partners,
        existingSales: partnerSales,
        recordSales: decision === 'verified',
      });
      if (onStoreOrdersChanged) {
        const idSet = new Set(orderIds);
        const recordedSet = new Set(result.recordedOrderIds);
        onStoreOrdersChanged(
          storeOrders.map((o) => {
            if (!idSet.has(o.id)) return o;
            const recorded = recordedSet.has(o.id);
            return {
              ...o,
              paymentStatus: decision,
              saleRecorded: recorded ? true : o.saleRecorded,
              status: recorded && o.status === 'new' ? 'confirmed' : o.status,
            };
          })
        );
      }
      if (result.createdSales.length > 0) {
        const existingIds = new Set(partnerSales.map((s) => s.id));
        const uniqueNewSales = result.createdSales.filter((s) => !existingIds.has(s.id));
        if (uniqueNewSales.length > 0) {
          onPartnerSalesChanged([...uniqueNewSales, ...partnerSales]);
        }
        const addedShare = result.createdSales.reduce((acc, s) => acc + s.companyShare, 0);
        setPaymentFeedback(
          `تم اعتماد الدفع وترحيل ${result.createdSales.length} بند إلى المالية والنسب (حصة التطبيق المحصّلة: ${addedShare.toLocaleString('ar-EG')} ج.م).`
        );
      } else if (decision === 'verified') {
        setPaymentFeedback('تم اعتماد الدفع بنجاح (العملية مسجلة مسبقاً في المالية والنسب).');
      } else {
        setPaymentFeedback('تم تحديث حالة الإيصال إلى مرفوض.');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('insufficient')) {
        setPaymentFeedback(
          'رفضت قاعدة البيانات العملية بسبب الصلاحيات. تأكد من صلاحية المعارض/المالية أو أعد تسجيل الدخول.'
        );
      } else {
        setPaymentFeedback('تعذر تحديث حالة الدفع أو ترحيل النسبة. حاول مرة أخرى.');
      }
    } finally {
      setReviewingInvoiceKey(null);
    }
  };

  const handleSyncAllPhones = async () => {
    setSyncingPhones(true);
    setSyncPhonesMsg(null);
    try {
      const res = await syncAllPartnersShopPhonesToProducts(partners);
      setSyncPhonesMsg(
        res.updatedProducts > 0
          ? `تم ربط رقم واتساب ${res.syncedPartners} معرض في ${res.updatedProducts} صنف بنجاح.`
          : 'جميع أصناف المعارض مربوطة بالفعل بأرقام الواتساب المسجّلة.'
      );
    } catch {
      setSyncPhonesMsg('تعذر تحديث بعض الأصناف الآن. حاول مرة أخرى.');
    } finally {
      setSyncingPhones(false);
    }
  };

  const resetForm = () => {
    setEditingId(null);
    setShopName('');
    setOwnerName('');
    setPhone('');
    setAddress('');
    setGovernorate('الغربية والدقهلية');
    setCommercialReg('');
    setCommissionRate(DEFAULT_PARTNER_COMMISSION_RATE);
    setRegStatus('approved');
    setUsername('');
    setPassword('');
    setFormError(null);
    setNeedsProviderSetup(false);
  };

  const startEdit = (partner: Partner) => {
    setEditingId(partner.id);
    setShopName(partner.shopName);
    setOwnerName(partner.ownerName);
    setPhone(partner.phone);
    setAddress(partner.address);
    setGovernorate(partner.governorate);
    setCommercialReg(partner.commercialReg ?? '');
    setCommissionRate(partner.commissionRate);
    setRegStatus(partner.registrationStatus);
    setUsername(partner.username ?? '');
    setPassword('');
    setFormError(null);
  };

  const handleSavePartner = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setNeedsProviderSetup(false);

    if (shopName.trim().length < 2 || ownerName.trim().length < 2) {
      setFormError('اكتب اسم المعرض واسم المالك.');
      return;
    }
    const cleanPhone = phone.replace(/[\s-]/g, '');
    if (!/^\+?[0-9]{8,15}$/.test(cleanPhone)) {
      setFormError('أدخل رقم هاتف صحيح.');
      return;
    }
    if (address.trim().length < 4) {
      setFormError('اكتب عنوان المعرض.');
      return;
    }

    const wantsNewAccount =
      !editingId && (username.trim().length > 0 || password.length > 0);
    const cleanUser = normalizeUsername(username);
    if (wantsNewAccount) {
      if (!isValidUsernameFormat(cleanUser)) {
        setFormError('أدخل اسم مستخدم إنجليزي صحيح (3-32 حرفاً أو رقماً).');
        return;
      }
      if (password.length < 8) {
        setFormError('كلمة المرور يجب أن تكون 8 أحرف أو أرقام على الأقل.');
        return;
      }
    }

    setFormBusy(true);
    try {
      let provisionedUid: string | undefined;
      if (wantsNewAccount) {
        if (partners.some((p) => p.username && normalizeUsername(p.username) === cleanUser)) {
          setFormError('اسم المستخدم موجود بالفعل لمعرض نشط حالياً.');
          setFormBusy(false);
          return;
        }
        provisionedUid = await provisionAuthAccountWithoutSwitchingSession(
          cleanUser,
          password,
          { allowSlotFallback: true }
        );
      }

      const existing = editingId
        ? partners.find((p) => p.id === editingId)
        : undefined;

      const payload = {
        shopName: shopName.trim(),
        ownerName: ownerName.trim(),
        phone: phone.trim(),
        address: address.trim(),
        governorate,
        commercialReg: commercialReg.trim(),
        username: wantsNewAccount ? cleanUser : existing?.username,
        authUid: wantsNewAccount ? provisionedUid : existing?.authUid,
        accountActive: existing?.accountActive ?? true,
        registrationStatus: regStatus,
        commissionRate: Math.min(50, Math.max(0, Number(commissionRate) || 0)),
        agreementAccepted: true,
      };

      if (editingId) {
        await updatePartnerInFirestore(editingId, payload);
        if (
          existing &&
          (existing.phone !== payload.phone || existing.shopName !== payload.shopName)
        ) {
          void syncPartnerShopPhoneToProducts({
            id: editingId,
            phone: payload.phone,
            shopName: payload.shopName,
            authUid: payload.authUid,
          }).catch(() => {});
        }
        onPartnersChanged(
          partners.map((p) => (p.id === editingId ? { ...p, ...payload } : p))
        );
      } else {
        const created = await createPartnerInFirestore(payload);
        onPartnersChanged([created, ...partners]);
        if (wantsNewAccount) {
          setCredBanner({
            shopName: payload.shopName,
            ownerName: payload.ownerName,
            phone: payload.phone,
            username: cleanUser,
            password,
          });
        }
      }
      resetForm();
    } catch (err) {
      const msg = mapAuthErrorMessage(err);
      if (msg === 'OPERATION_NOT_ALLOWED') {
        setNeedsProviderSetup(true);
      } else {
        setFormError(msg);
      }
    } finally {
      setFormBusy(false);
    }
  };

  const handleActivatePartnerAccount = async (partner: Partner) => {
    setActivateError(null);
    setNeedsProviderSetup(false);
    const cleanUser = normalizeUsername(activateUser);
    if (!isValidUsernameFormat(cleanUser)) {
      setActivateError('أدخل اسم مستخدم إنجليزي صحيح (3-32 حرفاً).');
      return;
    }
    if (activatePw.length < 8) {
      setActivateError('كلمة المرور يجب أن تكون 8 أحرف أو أرقام على الأقل.');
      return;
    }

    if (
      partners.some(
        (p) => p.id !== partner.id && p.username && normalizeUsername(p.username) === cleanUser
      )
    ) {
      setActivateError('اسم المستخدم موجود بالفعل لمعرض نشط حالياً.');
      return;
    }

    setActivateBusy(true);
    try {
      const uid = await provisionAuthAccountWithoutSwitchingSession(
        cleanUser,
        activatePw,
        { allowSlotFallback: true }
      );
      const next = {
        shopName: partner.shopName,
        ownerName: partner.ownerName,
        phone: partner.phone,
        address: partner.address,
        governorate: partner.governorate,
        commercialReg: partner.commercialReg ?? '',
        username: cleanUser,
        authUid: uid,
        accountActive: true,
        registrationStatus: partner.registrationStatus,
        commissionRate: partner.commissionRate,
        agreementAccepted: partner.agreementAccepted,
      };
      await updatePartnerInFirestore(partner.id, next);
      onPartnersChanged(
        partners.map((p) => (p.id === partner.id ? { ...p, ...next } : p))
      );
      setCredBanner({
        shopName: partner.shopName,
        ownerName: partner.ownerName,
        phone: partner.phone,
        username: cleanUser,
        password: activatePw,
      });
      setActivatingPartnerId(null);
      setActivateUser('');
      setActivatePw('');
    } catch (err) {
      const msg = mapAuthErrorMessage(err);
      if (msg === 'OPERATION_NOT_ALLOWED') {
        setNeedsProviderSetup(true);
      } else {
        setActivateError(msg);
      }
    } finally {
      setActivateBusy(false);
    }
  };

  const handleQuickUpdatePartner = async (
    partner: Partner,
    patch: Partial<{ registrationStatus: RegistrationStatus; accountActive: boolean }>
  ) => {
    setBusyId(partner.id);
    try {
      const next = {
        shopName: partner.shopName,
        ownerName: partner.ownerName,
        phone: partner.phone,
        address: partner.address,
        governorate: partner.governorate,
        commercialReg: partner.commercialReg ?? '',
        username: partner.username,
        authUid: partner.authUid,
        accountActive: patch.accountActive ?? partner.accountActive ?? true,
        registrationStatus: patch.registrationStatus ?? partner.registrationStatus,
        commissionRate: partner.commissionRate,
        agreementAccepted: partner.agreementAccepted,
      };
      await updatePartnerInFirestore(partner.id, next);
      void syncPartnerShopPhoneToProducts({
        id: partner.id,
        phone: partner.phone,
        shopName: partner.shopName,
        authUid: partner.authUid,
      }).catch(() => {});
      onPartnersChanged(
        partners.map((p) => (p.id === partner.id ? { ...p, ...next } : p))
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDeletePartner = async (id: string) => {
    setBusyId(id);
    try {
      const target = partners.find((p) => p.id === id);
      await deletePartnerFromFirestore(id);
      if (target?.username) {
        await bumpUsernameSlot(target.username);
      }
      onPartnersChanged(partners.filter((p) => p.id !== id));
      setConfirmDeletePartnerId(null);
    } finally {
      setBusyId(null);
    }
  };

  const handleSaleStatus = async (sale: PartnerSale, status: PartnerSaleStatus) => {
    setBusyId(sale.id);
    const note = adminNotes[sale.id] ?? sale.adminNote ?? '';
    try {
      await updatePartnerSaleStatusInFirestore(sale.id, {
        status,
        adminNote: note,
      });
      onPartnerSalesChanged(
        partnerSales.map((s) =>
          s.id === sale.id ? { ...s, status, adminNote: note } : s
        )
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteSale = async (id: string) => {
    setBusyId(id);
    try {
      await deletePartnerSaleFromFirestore(id);
      onPartnerSalesChanged(partnerSales.filter((s) => s.id !== id));
      setConfirmDeleteSaleId(null);
    } finally {
      setBusyId(null);
    }
  };

  const summaryByPartner = useMemo(() => {
    const map: Record<
      string,
      {
        approvedCount: number;
        totalSales: number;
        totalApprovedCommission: number;
        totalPaid: number;
        remaining: number;
      }
    > = {};
    for (const s of partnerSales) {
      if (!map[s.partnerId]) {
        map[s.partnerId] = {
          approvedCount: 0,
          totalSales: 0,
          totalApprovedCommission: 0,
          totalPaid: 0,
          remaining: 0,
        };
      }
      if (s.status === 'approved' || s.status === 'paid') {
        map[s.partnerId].approvedCount += 1;
        map[s.partnerId].totalSales += s.saleAmount;
        map[s.partnerId].totalApprovedCommission += s.companyShare;
      }
      if (s.status === 'paid') {
        map[s.partnerId].totalPaid += s.companyShare;
      }
      map[s.partnerId].remaining = Math.max(
        0,
        map[s.partnerId].totalApprovedCommission - map[s.partnerId].totalPaid
      );
    }
    return map;
  }, [partnerSales]);

  const merchantStatsByPartner = useMemo(() => {
    const map: Record<string, { avgRating: number; reviewCount: number; storeOrderCount: number }> = {};
    for (const r of merchantReviews) {
      if (!map[r.partnerId]) {
        map[r.partnerId] = { avgRating: 0, reviewCount: 0, storeOrderCount: 0 };
      }
      map[r.partnerId].reviewCount += 1;
      map[r.partnerId].avgRating += r.score;
    }
    for (const key of Object.keys(map)) {
      if (map[key].reviewCount > 0) {
        map[key].avgRating =
          Math.round((map[key].avgRating / map[key].reviewCount) * 10) / 10;
      }
    }
    for (const o of storeOrders) {
      if (!map[o.partnerId]) {
        map[o.partnerId] = { avgRating: 0, reviewCount: 0, storeOrderCount: 0 };
      }
      map[o.partnerId].storeOrderCount += 1;
    }
    return map;
  }, [merchantReviews, storeOrders]);

  const kpis = useMemo(() => {
    const approvedPartners = partners.filter(
      (p) => p.registrationStatus === 'approved' && p.accountActive !== false
    ).length;
    const pendingSales = partnerSales.filter(
      (s) => s.status === 'pending_approval'
    ).length;
    const dueCommission = partnerSales
      .filter((s) => s.status === 'approved')
      .reduce((acc, s) => acc + s.companyShare, 0);
    const paidCommission = partnerSales
      .filter((s) => s.status === 'paid')
      .reduce((acc, s) => acc + s.companyShare, 0);
    return { approvedPartners, pendingSales, dueCommission, paidCommission };
  }, [partners, partnerSales]);

  const visibleSales = useMemo(
    () =>
      partnerSales.filter(
        (s) => saleFilter === 'all' || s.status === saleFilter
      ),
    [partnerSales, saleFilter]
  );

  const handleCopyCreds = async () => {
    if (!credBanner) return;
    const text = `بيانات الدخول لبوابة المعارض الشريكة — شركة الماسة للخدمات الفنية\nالمعرض: ${credBanner.shopName}\nالمالك: ${credBanner.ownerName}\nاسم المستخدم: ${credBanner.username}\nكلمة المرور: ${credBanner.password}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCred(true);
      setTimeout(() => setCopiedCred(false), 2000);
    } catch {
      // Clipboard may be restricted
    }
  };

  return (
    <div className="space-y-6">
      {needsProviderSetup && <EmailPasswordSetupBanner />}

      {onToggleStorefront && (
        <div
          className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            storefrontVisible
              ? 'bg-[#ECFDF5] border-[#A7F3D0]'
              : 'bg-[#FFFBEB] border-[#FDE68A]'
          }`}
        >
          <div className="flex items-start gap-3 min-w-0">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                storefrontVisible
                  ? 'bg-[#047857] text-white'
                  : 'bg-[#B45309] text-white'
              }`}
            >
              {storefrontVisible ? <Eye className="w-5 h-5" /> : <EyeOff className="w-5 h-5" />}
            </div>
            <div className="space-y-0.5 min-w-0">
              <div className="text-sm font-extrabold text-[#0B2545]">
                {storefrontVisible
                  ? 'معرض التجار ظاهر حالياً للعملاء'
                  : 'معرض التجار مخفي حالياً عن العملاء'}
              </div>
              <p className="text-xs text-[#475B75] leading-relaxed">
                {storefrontVisible
                  ? 'يمكن للعملاء تصفح المعارض والطلب مباشرة. يمكنك إخفاؤه مؤقتاً أثناء التجهيز.'
                  : 'زر المعارض مخفي عن العملاء فقط، بينما يظل تسجيل ودخول أصحاب المعارض وإضافة الأصناف يعمل بشكل طبيعي تماماً بدون أن يظهر لهم الإخفاء.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={storefrontToggleBusy}
            onClick={() => onToggleStorefront(!storefrontVisible)}
            className={`h-10 px-4 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer shrink-0 whitespace-nowrap disabled:opacity-60 transition-colors ${
              storefrontVisible
                ? 'bg-[#B45309] hover:bg-[#92400E] text-white'
                : 'bg-[#047857] hover:bg-[#065F46] text-white'
            }`}
          >
            {storefrontToggleBusy ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : storefrontVisible ? (
              <EyeOff className="w-4 h-4" />
            ) : (
              <Eye className="w-4 h-4" />
            )}
            <span>
              {storefrontVisible ? 'إخفاء المعارض عن العملاء' : 'إظهار المعارض للعملاء'}
            </span>
          </button>
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        <div className="p-3.5 rounded-xl bg-[#F4F8FC] border border-[#D8E4EE]">
          <div className="text-xs text-[#4B5D70]">معارض وشركاء معتمدون</div>
          <div className="font-display text-2xl font-extrabold text-[#071A2F] tabular-nums mt-0.5">
            {kpis.approvedPartners}
          </div>
        </div>
        <div className="p-3.5 rounded-xl bg-[#FFFBEB] border border-[#FDE68A]">
          <div className="text-xs text-[#92400E]">مبيعات بانتظار موافقتك</div>
          <div className="font-display text-2xl font-extrabold text-[#B45309] tabular-nums mt-0.5">
            {kpis.pendingSales}
          </div>
        </div>
        <div className="p-3.5 rounded-xl bg-[#F0F9FF] border border-[#BAE6FD]">
          <div className="text-xs text-[#0369A1]">عمولات معتمدة غير مسددة</div>
          <div className="font-display text-xl font-extrabold text-[#0284C7] tabular-nums mt-0.5">
            {kpis.dueCommission.toLocaleString('ar-EG')} ج.م
          </div>
        </div>
        <div className="p-3.5 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0]">
          <div className="text-xs text-[#065F46]">إجمالي المحصّل من المعارض</div>
          <div className="font-display text-xl font-extrabold text-[#047857] tabular-nums mt-0.5">
            {kpis.paidCommission.toLocaleString('ar-EG')} ج.م
          </div>
        </div>
      </div>

      {partners.length > 0 && (
        <div className="p-3.5 rounded-xl bg-[#F0F9FF] border border-[#BAE6FD] flex flex-wrap items-center justify-between gap-2.5 text-xs">
          <span className="text-[#0C4A6E] font-medium">
            {syncPhonesMsg ??
              'لضمان وصول طلبات المعرض لرقم واتساب كل معرض المسجّل (وليس واتساب التطبيق)، اربط الأرقام بالأصناف القديمة بضغطة واحدة.'}
          </span>
          <button
            type="button"
            disabled={syncingPhones}
            onClick={() => void handleSyncAllPhones()}
            className="h-9 px-3.5 rounded-lg bg-[#0369A1] hover:bg-[#075985] text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            {syncingPhones && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>ربط أرقام واتساب المعارض بالأصناف</span>
          </button>
        </div>
      )}

      {credBanner && (
        <div className="p-4 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-display text-sm font-bold text-[#065F46]">
              تم تفعيل حساب دخول معرض ({credBanner.shopName}) — احفظ البيانات الآن
            </div>
            <button
              type="button"
              onClick={() => setCredBanner(null)}
              className="text-xs text-[#047857] hover:underline cursor-pointer"
            >
              إخفاء
            </button>
          </div>
          <div className="text-xs sm:text-sm text-[#064E3B] space-y-0.5">
            <div>
              اسم المستخدم: <strong dir="ltr">{credBanner.username}</strong>
            </div>
            <div>
              كلمة المرور: <strong dir="ltr">{credBanner.password}</strong>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void handleCopyCreds()}
              className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[#065F46] bg-white border border-[#A7F3D0] rounded-lg cursor-pointer"
            >
              {copiedCred ? (
                <Check className="w-3.5 h-3.5" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedCred ? 'تم النسخ' : 'نسخ البيانات'}</span>
            </button>
            <a
              href={buildAccountCredentialsWhatsAppUrl(
                credBanner.phone,
                credBanner.ownerName,
                `شريك / ${credBanner.shopName}`,
                credBanner.username,
                credBanner.password
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-[#15803D] rounded-lg"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>إرسال للمعرض واتساب</span>
            </a>
          </div>
        </div>
      )}

      {/* Sales Approval Queue */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="font-display text-base sm:text-lg font-bold text-[#071A2F]">
            مراجعة وموافقة مبيعات المعارض ({partnerSales.length})
          </h2>
          <div className="inline-flex items-center p-1 bg-[#E9EEF3] rounded-lg overflow-x-auto max-w-full">
            {(
              [
                { id: 'pending_approval', label: 'بانتظار الموافقة' },
                { id: 'approved', label: 'معتمدة' },
                { id: 'paid', label: 'تم السداد' },
                { id: 'rejected', label: 'مرفوضة' },
                { id: 'all', label: 'الكل' },
              ] as { id: SaleFilter; label: string }[]
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setSaleFilter(item.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                  saleFilter === item.id
                    ? 'bg-white text-[#071A2F] shadow-sm'
                    : 'text-[#4B5D70] hover:text-[#071A2F]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {visibleSales.length === 0 ? (
          <div className="text-center py-8 text-sm text-[#4B5D70] border border-dashed border-[#CBD5E1] rounded-xl">
            لا توجد عمليات مبيعات ضمن هذا التصنيف.
          </div>
        ) : (
          <div className="divide-y divide-[#D8E4EE] border border-[#D8E4EE] rounded-xl px-4 bg-white">
            {visibleSales.map((sale) => {
              const isBusy = busyId === sale.id;
              return (
                <div key={sale.id} className="py-4 space-y-3">
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#4B5D70]">
                        <span
                          dir="ltr"
                          className="font-semibold text-[#0284C7] tabular-nums"
                        >
                          {sale.referenceCode}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-[#0E7490]">
                          {sale.shopName}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{sale.saleDate}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-[#071A2F]">
                          {PARTNER_SALE_STATUS_LABELS[sale.status]}
                        </span>
                      </div>
                      <h3 className="font-display text-sm sm:text-base font-bold text-[#071A2F]">
                        العميل: {sale.customerName}
                        {sale.invoiceRef ? ` — فاتورة ${sale.invoiceRef}` : ''}
                      </h3>
                      <p className="text-xs text-[#4B5D70]">{sale.description}</p>
                    </div>

                    <div className="text-right lg:text-left shrink-0 tabular-nums space-y-0.5">
                      <div className="font-display text-base font-extrabold text-[#071A2F]">
                        {sale.saleAmount.toLocaleString('ar-EG')} ج.م
                      </div>
                      <div className="text-xs font-bold text-[#0E7490]">
                        إضافة التطبيق ({sale.commissionRate}%):{' '}
                        {sale.companyShare.toLocaleString('ar-EG')} ج.م
                      </div>
                      <div className="text-[11px] font-semibold text-[#047857]">
                        صافي المعرض كاملاً:{' '}
                        {Math.max(0, Math.round((sale.saleAmount - sale.companyShare) * 100) / 100).toLocaleString('ar-EG')} ج.م
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                    <input
                      type="text"
                      value={adminNotes[sale.id] ?? sale.adminNote ?? ''}
                      onChange={(e) =>
                        setAdminNotes((prev) => ({
                          ...prev,
                          [sale.id]: e.target.value,
                        }))
                      }
                      placeholder="ملاحظة الإدارة (اختياري، مثال: تم استلام التحويل)"
                      className="flex-1 h-9 px-3 bg-[#F4F8FC] border border-[#CBD5E1] rounded-lg text-xs"
                    />
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {sale.status !== 'approved' && sale.status !== 'paid' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleSaleStatus(sale, 'approved')}
                          className="h-9 px-3 inline-flex items-center gap-1 text-xs font-semibold text-white bg-[#0284C7] hover:bg-[#0369A1] rounded-lg cursor-pointer disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>موافقة</span>
                        </button>
                      )}
                      {sale.status !== 'paid' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleSaleStatus(sale, 'paid')}
                          className="h-9 px-3 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer disabled:opacity-50"
                        >
                          تم السداد
                        </button>
                      )}
                      {sale.status !== 'rejected' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleSaleStatus(sale, 'rejected')}
                          className="h-9 px-3 inline-flex items-center gap-1 text-xs font-semibold text-[#B91C1C] border border-[#FECACA] hover:bg-[#FEF2F2] rounded-lg cursor-pointer disabled:opacity-50"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>رفض</span>
                        </button>
                      )}
                      {isSuperAdmin &&
                        (confirmDeleteSaleId === sale.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleDeleteSale(sale.id)}
                              className="h-9 px-2.5 text-xs font-semibold text-white bg-[#B91C1C] rounded-lg cursor-pointer"
                            >
                              تأكيد
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteSaleId(null)}
                              className="h-9 px-2 text-xs text-[#4B5D70] cursor-pointer"
                            >
                              إلغاء
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            aria-label="حذف العملية"
                            onClick={() => setConfirmDeleteSaleId(sale.id)}
                            className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-[#4B5D70] hover:text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        ))}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Add / Edit partner form */}
      <form
        onSubmit={(e) => void handleSavePartner(e)}
        className="p-5 rounded-xl bg-[#F4F8FC] border border-[#D8E4EE] space-y-4"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-base font-bold text-[#071A2F] inline-flex items-center gap-2">
            <Store className="w-4 h-4 text-[#0E7490]" aria-hidden="true" />
            <span>
              {editingId ? 'تعديل بيانات المعرض / التاجر' : 'إضافة معرض / محل سباكة شريك'}
            </span>
          </h2>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="text-xs text-[#4B5D70] hover:text-[#071A2F] cursor-pointer"
            >
              إلغاء التعديل
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <input
            type="text"
            value={shopName}
            onChange={(e) => setShopName(e.target.value)}
            placeholder="اسم المعرض / المحل"
            className="h-10 px-3 bg-white border border-[#CBD5E1] rounded-lg text-sm"
          />
          <input
            type="text"
            value={ownerName}
            onChange={(e) => setOwnerName(e.target.value)}
            placeholder="اسم المالك"
            className="h-10 px-3 bg-white border border-[#CBD5E1] rounded-lg text-sm"
          />
          <input
            type="tel"
            dir="ltr"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="رقم الهاتف / واتساب"
            className="h-10 px-3 bg-white border border-[#CBD5E1] rounded-lg text-sm text-right tabular-nums"
          />
          <select
            value={governorate}
            onChange={(e) => setGovernorate(e.target.value as GovernorateOption)}
            className="h-10 px-3 bg-white border border-[#CBD5E1] rounded-lg text-sm cursor-pointer"
          >
            {GOVERNORATE_OPTIONS.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <input
            type="text"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="العنوان بالتفصيل"
            className="h-10 px-3 bg-white border border-[#CBD5E1] rounded-lg text-sm sm:col-span-2"
          />
          <input
            type="text"
            dir="ltr"
            value={commercialReg}
            onChange={(e) => setCommercialReg(e.target.value)}
            placeholder="السجل التجاري (اختياري)"
            className="h-10 px-3 bg-white border border-[#CBD5E1] rounded-lg text-sm text-right"
          />
          <div className="flex items-center gap-2">
            <label htmlFor="prt-rate" className="text-xs text-[#4B5D70] whitespace-nowrap">
              النسبة %
            </label>
            <input
              id="prt-rate"
              type="number"
              min={0}
              max={50}
              step="0.5"
              value={commissionRate}
              onChange={(e) => setCommissionRate(Number(e.target.value))}
              className="w-full h-10 px-3 bg-white border border-[#CBD5E1] rounded-lg text-sm tabular-nums"
            />
          </div>
        </div>

        {!editingId && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              dir="ltr"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="اسم مستخدم للمعرض (اختياري)"
              className="h-10 px-3 bg-white border border-[#CBD5E1] rounded-lg text-sm text-right"
            />
            <input
              type="password"
              dir="ltr"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="كلمة المرور (8+ أحرف)"
              className="h-10 px-3 bg-white border border-[#CBD5E1] rounded-lg text-sm text-right"
            />
            <select
              value={regStatus}
              onChange={(e) => setRegStatus(e.target.value as RegistrationStatus)}
              className="h-10 px-3 bg-white border border-[#CBD5E1] rounded-lg text-sm cursor-pointer"
            >
              <option value="approved">معتمد ومفعّل فوراً</option>
              <option value="pending_review">بانتظار المراجعة</option>
            </select>
          </div>
        )}

        {editingId && (
          <div className="flex items-center gap-3">
            <label className="text-xs font-medium text-[#4B5D70]">حالة الاعتماد:</label>
            <select
              value={regStatus}
              onChange={(e) => setRegStatus(e.target.value as RegistrationStatus)}
              className="h-9 px-3 bg-white border border-[#CBD5E1] rounded-lg text-xs cursor-pointer"
            >
              <option value="approved">معتمد</option>
              <option value="pending_review">بانتظار المراجعة</option>
              <option value="rejected">مرفوض</option>
            </select>
          </div>
        )}

        {formError && (
          <p role="alert" className="text-xs text-[#B91C1C]">
            {formError}
          </p>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={formBusy}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#0E7490] hover:bg-[#155E75] rounded-lg cursor-pointer disabled:opacity-60"
          >
            {formBusy && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>{editingId ? 'حفظ التعديلات' : 'إضافة المعرض / الشريك'}</span>
          </button>
        </div>
      </form>

      {/* Partners Directory */}
      <div className="space-y-3">
        <h2 className="font-display text-base font-bold text-[#071A2F]">
          دليل المعارض ومحلات السباكة الشريكة ({partners.length})
        </h2>

        {partners.length === 0 ? (
          <div className="text-center py-8 text-sm text-[#4B5D70] border border-dashed border-[#CBD5E1] rounded-xl">
            لم يتم إضافة معارض أو محلات سباكة شريكة بعد.
          </div>
        ) : (
          <div className="divide-y divide-[#D8E4EE] border border-[#D8E4EE] rounded-xl px-4 bg-white">
            {partners.map((partner) => {
              const isBusy = busyId === partner.id;
              const isActivating = activatingPartnerId === partner.id;
              const partnerSum = summaryByPartner[partner.id] ?? {
                approvedCount: 0,
                totalSales: 0,
                totalApprovedCommission: 0,
                totalPaid: 0,
                remaining: 0,
              };
              return (
                <div key={partner.id} className="py-4 space-y-3">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span
                          className={`font-semibold ${
                            partner.registrationStatus === 'approved'
                              ? 'text-[#047857]'
                              : partner.registrationStatus === 'rejected'
                                ? 'text-[#B91C1C]'
                                : 'text-[#B45309]'
                          }`}
                        >
                          {REGISTRATION_STATUS_LABELS[partner.registrationStatus]}
                        </span>
                        <span className="text-[#CBD5E1]">·</span>
                        <span className="text-[#0E7490] font-semibold">
                          نسبة الشركة: {partner.commissionRate}%
                        </span>
                        {partner.username && (
                          <>
                            <span className="text-[#CBD5E1]">·</span>
                            <span dir="ltr" className="text-[#0284C7] font-semibold">
                              @{partner.username}
                            </span>
                          </>
                        )}
                      </div>
                      <h3 className="font-display text-sm sm:text-base font-bold text-[#071A2F]">
                        {partner.shopName} — أ/ {partner.ownerName}
                      </h3>
                      <p className="text-xs text-[#4B5D70]">
                        <span dir="ltr" className="tabular-nums">
                          {partner.phone}
                        </span>{' '}
                        · {partner.governorate} · {partner.address}
                      </p>
                      <p className="text-xs text-[#334155] tabular-nums flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span>
                          مبيعات معتمدة: {partnerSum.totalSales.toLocaleString('ar-EG')} ج.م ·
                          مستحق متبقٍ: {partnerSum.remaining.toLocaleString('ar-EG')} ج.م
                        </span>
                        {(() => {
                          const ms = merchantStatsByPartner[partner.id];
                          if (!ms) return null;
                          return (
                            <>
                              <span>·</span>
                              <span className="inline-flex items-center gap-1 text-[#B45309] font-bold">
                                <Star className="w-3.5 h-3.5 fill-[#B45309]" />
                                {ms.reviewCount > 0
                                  ? `${ms.avgRating} (${ms.reviewCount} تقييم)`
                                  : 'لا تقييمات'}
                              </span>
                              <span>·</span>
                              <span className="text-[#0A58CA] font-semibold">
                                طلبات المعرض: {ms.storeOrderCount}
                              </span>
                            </>
                          );
                        })()}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {partner.registrationStatus !== 'approved' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            void handleQuickUpdatePartner(partner, {
                              registrationStatus: 'approved',
                              accountActive: true,
                            })
                          }
                          className="h-9 px-3 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer"
                        >
                          اعتماد وتفعيل
                        </button>
                      )}

                      {!partner.authUid && (
                        <button
                          type="button"
                          onClick={() => {
                            setActivatingPartnerId(isActivating ? null : partner.id);
                            setActivateUser(partner.username ?? '');
                            setActivatePw('');
                            setActivateError(null);
                          }}
                          className="h-9 px-3 inline-flex items-center gap-1 text-xs font-semibold text-[#0284C7] bg-[#EFF6FF] hover:bg-[#DBEAFE] rounded-lg cursor-pointer"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          <span>تفعيل حساب دخول</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setAgreementPartner(partner)}
                        className="h-9 px-3 inline-flex items-center gap-1 text-xs font-medium text-[#071A2F] border border-[#CBD5E1] hover:bg-[#F4F8FC] rounded-lg cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>الاتفاقية</span>
                      </button>

                      <a
                        href={buildPartnerStatementWhatsAppUrl(partner, partnerSum)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="h-9 px-3 inline-flex items-center gap-1 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>كشف حساب</span>
                      </a>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void handleQuickUpdatePartner(partner, {
                            accountActive: partner.accountActive === false,
                          })
                        }
                        className="h-9 px-3 text-xs font-medium text-[#071A2F] border border-[#CBD5E1] hover:bg-[#F4F8FC] rounded-lg cursor-pointer"
                      >
                        {partner.accountActive === false ? 'تفعيل' : 'إيقاف'}
                      </button>

                      <button
                        type="button"
                        aria-label={`تعديل ${partner.shopName}`}
                        onClick={() => startEdit(partner)}
                        className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-[#4B5D70] hover:text-[#0284C7] hover:bg-[#EFF6FF] cursor-pointer"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>

                      {confirmDeletePartnerId === partner.id ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleDeletePartner(partner.id)}
                            className="h-9 px-2.5 text-xs font-semibold text-white bg-[#B91C1C] rounded-lg cursor-pointer"
                          >
                            حذف
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeletePartnerId(null)}
                            className="h-9 px-2 text-xs text-[#4B5D70] cursor-pointer"
                          >
                            إلغاء
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          aria-label={`حذف ${partner.shopName}`}
                          onClick={() => setConfirmDeletePartnerId(partner.id)}
                          className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-[#4B5D70] hover:text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {isActivating && (
                    <div className="p-3.5 rounded-xl bg-[#F4F8FC] border border-[#CBD5E1] flex flex-col sm:flex-row sm:items-center gap-2.5">
                      <input
                        type="text"
                        dir="ltr"
                        value={activateUser}
                        onChange={(e) => setActivateUser(e.target.value)}
                        placeholder="اسم المستخدم (إنجليزي)"
                        className="h-9 px-3 bg-white border border-[#CBD5E1] rounded-lg text-xs text-right flex-1"
                      />
                      <input
                        type="password"
                        dir="ltr"
                        value={activatePw}
                        onChange={(e) => setActivatePw(e.target.value)}
                        placeholder="كلمة المرور (8+ أحرف)"
                        className="h-9 px-3 bg-white border border-[#CBD5E1] rounded-lg text-xs text-right flex-1"
                      />
                      <button
                        type="button"
                        disabled={activateBusy}
                        onClick={() => void handleActivatePartnerAccount(partner)}
                        className="h-9 px-4 text-xs font-semibold text-white bg-[#0E7490] rounded-lg cursor-pointer whitespace-nowrap disabled:opacity-60"
                      >
                        {activateBusy ? 'جاري التفعيل...' : 'حفظ وتفعيل'}
                      </button>
                      {activateError && (
                        <span className="text-xs text-[#B91C1C]">{activateError}</span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Electronic Storefront Invoice Payments Verification */}
      {/* Direct Showroom Invoices Audit Section */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-base sm:text-lg font-bold text-[#071A2F] inline-flex items-center gap-2">
            <Printer className="w-4 h-4 text-[#0E7490]" aria-hidden="true" />
            <span>فواتير المعارض الصادرة والمطبوعة ({partnerInvoices.length})</span>
          </h2>
          {partnerInvoices.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="px-2.5 py-1 rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46] font-semibold tabular-nums">
                مطبوعة: {partnerInvoices.filter((inv) => inv.printedCount > 0).length}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-[#F4F8FC] border border-[#D8E4EE] text-[#071A2F] font-semibold tabular-nums">
                إجمالي المبيعات:{' '}
                {partnerInvoices
                  .reduce((sum, inv) => sum + inv.totalAmount, 0)
                  .toLocaleString('ar-EG')}{' '}
                ج.م
              </span>
            </div>
          )}
        </div>

        {partnerInvoices.length === 0 ? (
          <div className="text-center py-8 text-sm text-[#4B5D70] border border-dashed border-[#CBD5E1] rounded-xl bg-white">
            لم يُصدر أي معرض فواتير مباشرة للعملاء بعد. أي فاتورة يصدرها أو يطبعها المعرض ستظهر هنا فوراً.
          </div>
        ) : (
          <div className="divide-y divide-[#D8E4EE] border border-[#D8E4EE] rounded-xl px-4 bg-white">
            {partnerInvoices.map((inv) => {
              const printed = inv.printedCount > 0;
              const createdLabel = new Date(inv.createdAt).toLocaleString('ar-EG', {
                dateStyle: 'medium',
                timeStyle: 'short',
              });
              const lastPrintLabel = inv.lastPrintedAt
                ? new Date(inv.lastPrintedAt).toLocaleString('ar-EG', {
                    dateStyle: 'short',
                    timeStyle: 'short',
                  })
                : null;
              return (
                <div key={inv.id} className="py-4 space-y-2.5">
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#4B5D70]">
                        <span
                          dir="ltr"
                          className="font-bold text-[#0284C7] tabular-nums"
                        >
                          {inv.invoiceCode}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-[#0E7490]">
                          {inv.shopName}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{createdLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-[#334155]">
                          {STORE_PAYMENT_METHOD_LABELS[inv.paymentMethod]}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-display text-sm sm:text-base font-bold text-[#071A2F]">
                          العميل: {inv.customerName}
                        </h3>
                        {inv.customerPhone && (
                          <span
                            dir="ltr"
                            className="text-xs text-[#4B5D70] tabular-nums"
                          >
                            {inv.customerPhone}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] pt-0.5">
                        {inv.items.map((line, idx) => (
                          <span
                            key={`${inv.id}-${idx}`}
                            className="px-2 py-0.5 rounded-md bg-[#F4F8FC] border border-[#D8E4EE] text-[#334155]"
                          >
                            {line.title} × {line.quantity} {line.unit} (
                            {line.lineTotal.toLocaleString('ar-EG')} ج.م)
                          </span>
                        ))}
                      </div>
                      {inv.notes && (
                        <p className="text-xs text-[#64748B]">ملاحظة: {inv.notes}</p>
                      )}
                    </div>

                    <div className="flex flex-row lg:flex-col items-center lg:items-end justify-between gap-2 shrink-0">
                      <div className="text-right lg:text-left tabular-nums">
                        <div className="font-display text-base font-extrabold text-[#071A2F]">
                          {inv.totalAmount.toLocaleString('ar-EG')} ج.م
                        </div>
                        <div
                          className={`text-[11px] font-bold mt-0.5 ${
                            printed ? 'text-[#047857]' : 'text-[#B45309]'
                          }`}
                        >
                          {printed
                            ? `طُبعت ${inv.printedCount} ${inv.printedCount === 1 ? 'مرة' : 'مرات'}`
                            : 'لم تُطبع بعد'}
                        </div>
                        {lastPrintLabel && (
                          <div className="text-[10px] text-[#64748B]">
                            آخر طباعة: {lastPrintLabel}
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => setPreviewInvoice(inv)}
                        className="h-9 px-3 rounded-lg bg-[#0E7490] hover:bg-[#155E75] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>معاينة / طباعة</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {electronicOrderGroups.length > 0 && (
        <div className="bg-white border border-[#D7E2EE] rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Smartphone className="w-5 h-5 text-[#0A58CA]" />
              <div>
                <h3 className="text-sm sm:text-base font-extrabold text-[#0B2545]">
                  مراجعة مدفوعات فواتير المعرض (فودافون كاش / إنستاباي)
                </h3>
                <p className="text-[11px] text-[#4F637D]">
                  التحويلات المستلمة على حساب التطبيق:{' '}
                  <span dir="ltr" className="font-bold text-[#0B2545] tabular-nums">
                    {PAYMENT_WALLET_NUMBER}
                  </span>
                </p>
              </div>
            </div>
            <span className="text-xs font-bold text-[#B45309] bg-[#FFFBEB] border border-[#FDE68A] px-2.5 py-1 rounded-lg tabular-nums">
              {electronicOrderGroups.filter((g) => g.paymentStatus === 'awaiting_verification').length}{' '}
              بانتظار المراجعة
            </span>
          </div>

          {paymentFeedback && (
            <div className="text-xs font-bold text-[#047857] bg-[#ECFDF5] border border-[#A7F3D0] rounded-xl px-3.5 py-2.5">
              {paymentFeedback}
            </div>
          )}

          <div className="divide-y divide-[#D7E2EE] border border-[#D7E2EE] rounded-xl px-4">
            {electronicOrderGroups.map((group) => {
              const isBusy = reviewingInvoiceKey === group.key;
              const unrecordedCount = group.orders.filter(
                (o) => !o.saleRecorded && o.status !== 'cancelled'
              ).length;
              const allRecorded = unrecordedCount === 0;
              const statusTone =
                group.paymentStatus === 'verified'
                  ? 'text-[#047857] bg-[#ECFDF5] border-[#A7F3D0]'
                  : group.paymentStatus === 'rejected'
                  ? 'text-[#B91C1C] bg-[#FEF2F2] border-[#FECACA]'
                  : 'text-[#B45309] bg-[#FFFBEB] border-[#FDE68A]';
              return (
                <div
                  key={group.key}
                  className="py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                >
                  <div className="space-y-1 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span dir="ltr" className="font-extrabold text-[#0B2545] tabular-nums">
                        {group.invoiceCode || group.orders[0]?.referenceCode}
                      </span>
                      <span className="font-bold text-[#0A58CA]">
                        {STORE_PAYMENT_METHOD_LABELS[group.paymentMethod]}
                      </span>
                      <span className={`px-2 py-0.5 rounded-md border font-bold ${statusTone}`}>
                        {STORE_PAYMENT_STATUS_LABELS[group.paymentStatus]}
                      </span>
                      {group.paymentStatus === 'verified' && allRecorded && (
                        <span className="px-2 py-0.5 rounded-md bg-[#0A58CA]/10 text-[#0A58CA] font-bold">
                          تم الترحيل للمالية والنسب
                        </span>
                      )}
                      {group.paymentStatus === 'verified' && !allRecorded && (
                        <span className="px-2 py-0.5 rounded-md bg-[#FFFBEB] text-[#B45309] border border-[#FDE68A] font-bold">
                          لم يُرحّل بعد للمالية
                        </span>
                      )}
                    </div>
                    <div className="text-[#4F637D]">
                      العميل: <strong className="text-[#0B2545]">{group.customerName}</strong> ·{' '}
                      <span dir="ltr" className="tabular-nums">{group.phone}</span> ·{' '}
                      {group.orders.length} صنف · الإجمالي:{' '}
                      <strong className="text-[#0B2545] tabular-nums">
                        {group.totalAmount.toLocaleString('ar-EG')} ج.م
                      </strong>
                    </div>
                    {group.paymentRef && (
                      <div className="text-[#4F637D]">
                        الرقم المرجعي: <strong className="text-[#0B2545] tabular-nums">{group.paymentRef}</strong>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {group.paymentProofData && (
                      <button
                        type="button"
                        onClick={() => setPreviewProofSrc(group.paymentProofData ?? null)}
                        className="h-9 px-3 rounded-lg border border-[#D7E2EE] bg-[#F6F9FD] text-xs font-bold text-[#0B2545] inline-flex items-center gap-1 cursor-pointer hover:border-[#0A58CA]"
                      >
                        <Eye className="w-3.5 h-3.5 text-[#0A58CA]" />
                        <span>معاينة الإيصال</span>
                      </button>
                    )}
                    {group.paymentStatus === 'verified' && !allRecorded && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void handleReviewElectronicPayment(
                            group.key,
                            group.orders.map((o) => o.id),
                            'verified'
                          )
                        }
                        className="h-9 px-3 rounded-lg bg-[#B45309] hover:bg-[#92400E] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        {isBusy ? 'جاري...' : 'ترحيل للمالية والنسب'}
                      </button>
                    )}
                    {group.paymentStatus !== 'verified' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void handleReviewElectronicPayment(
                            group.key,
                            group.orders.map((o) => o.id),
                            'verified'
                          )
                        }
                        className="h-9 px-3 rounded-lg bg-[#0A58CA] hover:bg-[#084298] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        {isBusy ? 'جاري...' : 'اعتماد الدفع'}
                      </button>
                    )}
                    {group.paymentStatus !== 'rejected' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void handleReviewElectronicPayment(
                            group.key,
                            group.orders.map((o) => o.id),
                            'rejected'
                          )
                        }
                        className="h-9 px-3 rounded-lg border border-red-200 text-[#B91C1C] hover:bg-red-50 text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        رفض الإيصال
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {previewProofSrc && (
        <div
          className="fixed inset-0 z-50 bg-[#0B2545]/70 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setPreviewProofSrc(null)}
        >
          <div
            className="bg-white rounded-2xl p-4 max-w-md w-full space-y-3 border border-[#D7E2EE]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-extrabold text-[#0B2545]">صورة إيصال التحويل</h4>
              <button
                type="button"
                onClick={() => setPreviewProofSrc(null)}
                className="w-8 h-8 rounded-lg hover:bg-[#EEF4FB] flex items-center justify-center cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={previewProofSrc}
              alt="إيصال تحويل العميل"
              className="w-full max-h-[70vh] object-contain rounded-xl border border-[#D7E2EE] bg-[#F6F9FD]"
            />
          </div>
        </div>
      )}

      {agreementPartner && (
        <PartnerContractModal
          isOpen={Boolean(agreementPartner)}
          party={{
            shopName: agreementPartner.shopName,
            ownerName: agreementPartner.ownerName,
            phone: agreementPartner.phone,
            address: agreementPartner.address,
            governorate: agreementPartner.governorate,
            commercialReg: agreementPartner.commercialReg,
            commissionRate: agreementPartner.commissionRate,
          }}
          onClose={() => setAgreementPartner(null)}
        />
      )}

      <PrintablePartnerInvoiceModal
        invoice={previewInvoice}
        isAdminView
        onClose={() => setPreviewInvoice(null)}
        onInvoicePrinted={(invoiceId) => {
          const nowIso = new Date().toISOString();
          setPreviewInvoice((prev) =>
            prev && prev.id === invoiceId
              ? { ...prev, printedCount: prev.printedCount + 1, lastPrintedAt: nowIso }
              : prev
          );
          if (onPartnerInvoicesChanged) {
            onPartnerInvoicesChanged(
              partnerInvoices.map((item) =>
                item.id === invoiceId
                  ? {
                      ...item,
                      printedCount: item.printedCount + 1,
                      lastPrintedAt: nowIso,
                    }
                  : item
              )
            );
          }
        }}
      />
    </div>
  );
}
