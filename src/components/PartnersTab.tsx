import { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  FileText,
  KeyRound,
  Loader2,
  MessageCircle,
  Pencil,
  Star,
  Store,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  DEFAULT_PARTNER_COMMISSION_RATE,
  GOVERNORATE_OPTIONS,
  GovernorateOption,
  MerchantReview,
  Partner,
  PARTNER_SALE_STATUS_LABELS,
  PartnerSale,
  PartnerSaleStatus,
  REGISTRATION_STATUS_LABELS,
  RegistrationStatus,
  StoreOrder,
} from '../data/services';
import {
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
  updatePartnerInFirestore,
  updatePartnerSaleStatusInFirestore,
} from '../services/requestsApi';
import { EmailPasswordSetupBanner } from './EmailPasswordSetupBanner';
import { PartnerContractModal } from './PartnerContractModal';

interface PartnersTabProps {
  partners: Partner[];
  partnerSales: PartnerSale[];
  merchantReviews?: MerchantReview[];
  storeOrders?: StoreOrder[];
  isSuperAdmin: boolean;
  onPartnersChanged: (next: Partner[]) => void;
  onPartnerSalesChanged: (next: PartnerSale[]) => void;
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
  merchantReviews = [],
  storeOrders = [],
  isSuperAdmin,
  onPartnersChanged,
  onPartnerSalesChanged,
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
        provisionedUid = await provisionAuthAccountWithoutSwitchingSession(
          cleanUser,
          password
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

    setActivateBusy(true);
    try {
      const uid = await provisionAuthAccountWithoutSwitchingSession(
        cleanUser,
        activatePw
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
      await deletePartnerFromFirestore(id);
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
                        نسبة الشركة ({sale.commissionRate}%):{' '}
                        {sale.companyShare.toLocaleString('ar-EG')} ج.م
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
                              <span className="text-[#0F766E] font-semibold">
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
    </div>
  );
}
