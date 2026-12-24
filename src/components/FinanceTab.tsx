import { useMemo, useState } from 'react';
import { CheckCircle2, Loader2, MessageCircle, Save, X } from 'lucide-react';
import {
  DEFAULT_COMMISSION_RATE,
  DEFAULT_PARTNER_COMMISSION_RATE,
  PARTNER_SALE_STATUS_LABELS,
  PartnerSale,
  PAYMENT_PROOF_STATUS_LABELS,
  PAYMENT_WALLET_NUMBER,
  PaymentProofStatus,
  ServiceRequest,
  STATUS_LABELS,
  STORE_PAYMENT_METHOD_LABELS,
  STORE_PAYMENT_STATUS_LABELS,
  StoreOrder,
  Technician,
} from '../data/services';
import {
  buildTechnicianStatementWhatsAppUrl,
  reviewTechnicianPaymentProof,
  updateOrderFinancialsInFirestore,
} from '../services/requestsApi';

interface FinanceTabProps {
  orders: ServiceRequest[];
  technicians: Technician[];
  partnerSales?: PartnerSale[];
  storeOrders?: StoreOrder[];
  onOrderFinancialUpdated: (
    orderId: string,
    patch: {
      jobAmount: number;
      commissionRate: number;
      companyShare: number;
      commissionPaid: boolean;
      paymentNote: string;
      paymentProofStatus?: PaymentProofStatus;
    }
  ) => void;
}

export function FinanceTab({
  orders,
  technicians,
  partnerSales = [],
  storeOrders = [],
  onOrderFinancialUpdated,
}: FinanceTabProps) {
  const [savingId, setSavingId] = useState<string | null>(null);
  const [proofBusyId, setProofBusyId] = useState<string | null>(null);
  const [previewProofImage, setPreviewProofImage] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<
    Record<
      string,
      {
        jobAmount: string;
        commissionRate: string;
        commissionPaid: boolean;
        paymentNote: string;
      }
    >
  >({});
  const [error, setError] = useState<string | null>(null);

  const getDraft = (order: ServiceRequest) => {
    const existing = drafts[order.id];
    if (existing) return existing;
    const assignedTech = technicians.find(
      (t) => t.id === order.assignedTechnicianId
    );
    return {
      jobAmount: String(order.jobAmount ?? 0),
      commissionRate: String(
        order.commissionRate ??
          assignedTech?.commissionRate ??
          DEFAULT_COMMISSION_RATE
      ),
      commissionPaid: Boolean(order.commissionPaid),
      paymentNote: order.paymentNote ?? '',
    };
  };

  const setDraftField = (
    order: ServiceRequest,
    patch: Partial<{
      jobAmount: string;
      commissionRate: string;
      commissionPaid: boolean;
      paymentNote: string;
    }>
  ) => {
    setDrafts((prev) => ({
      ...prev,
      [order.id]: { ...getDraft(order), ...patch },
    }));
  };

  const handleSaveOrder = async (order: ServiceRequest) => {
    const d = getDraft(order);
    const amount = Math.max(0, Number(d.jobAmount) || 0);
    const rate = Math.min(60, Math.max(0, Number(d.commissionRate) || 0));

    setSavingId(order.id);
    setError(null);
    try {
      const share = await updateOrderFinancialsInFirestore(order.id, {
        jobAmount: amount,
        commissionRate: rate,
        commissionPaid: d.commissionPaid,
        paymentNote: d.paymentNote,
      });
      onOrderFinancialUpdated(order.id, {
        jobAmount: amount,
        commissionRate: rate,
        companyShare: share,
        commissionPaid: d.commissionPaid,
        paymentNote: d.paymentNote,
      });
    } catch {
      setError('تعذر حفظ التسوية المالية. حاول مرة أخرى.');
    } finally {
      setSavingId(null);
    }
  };

  const handleReviewProof = async (
    order: ServiceRequest,
    decision: 'verified' | 'rejected'
  ) => {
    const note =
      decision === 'verified'
        ? 'تم التحقق من إيصال التحويل واعتماد السداد'
        : 'الصورة غير واضحة أو المبلغ غير مطابق — يرجى إعادة الرفع';
    const amount = Number(order.jobAmount ?? 0);
    const rate = Number(order.commissionRate ?? DEFAULT_COMMISSION_RATE);
    const share =
      typeof order.companyShare === 'number'
        ? order.companyShare
        : Math.round(((amount * rate) / 100) * 100) / 100;
    setProofBusyId(order.id);
    setError(null);
    try {
      await reviewTechnicianPaymentProof(order.id, decision, note);
      setDraftField(order, {
        commissionPaid: decision === 'verified',
        paymentNote: note,
      });
      onOrderFinancialUpdated(order.id, {
        jobAmount: amount,
        commissionRate: rate,
        companyShare: share,
        commissionPaid: decision === 'verified',
        paymentNote: note,
        paymentProofStatus: decision,
      });
    } catch {
      setError('تعذر تحديث حالة مراجعة الإيصال.');
    } finally {
      setProofBusyId(null);
    }
  };

  const totals = useMemo(() => {
    let totalBilled = 0;
    let totalCompanyDue = 0;
    let totalCollected = 0;

    for (const order of orders) {
      const amount = Number(order.jobAmount ?? 0);
      const rate = Number(order.commissionRate ?? DEFAULT_COMMISSION_RATE);
      const share =
        typeof order.companyShare === 'number'
          ? order.companyShare
          : Math.round(((amount * rate) / 100) * 100) / 100;

      totalBilled += amount;
      totalCompanyDue += share;
      if (order.commissionPaid) totalCollected += share;
    }

    return {
      totalBilled,
      totalCompanyDue,
      totalCollected,
      remaining: Math.max(0, totalCompanyDue - totalCollected),
    };
  }, [orders]);

  const perTechStatements = useMemo(() => {
    return technicians.map((tech) => {
      const techOrders = orders.filter((o) => o.assignedTechnicianId === tech.id);
      let completedCount = 0;
      let totalBilled = 0;
      let totalCommissionOwed = 0;
      let totalPaid = 0;

      for (const order of techOrders) {
        if (order.status === 'completed') completedCount += 1;
        const amount = Number(order.jobAmount ?? 0);
        const rate = Number(order.commissionRate ?? tech.commissionRate);
        const share =
          typeof order.companyShare === 'number'
            ? order.companyShare
            : Math.round(((amount * rate) / 100) * 100) / 100;
        totalBilled += amount;
        totalCommissionOwed += share;
        if (order.commissionPaid) totalPaid += share;
      }

      return {
        tech,
        orderCount: techOrders.length,
        completedCount,
        totalBilled,
        totalCommissionOwed,
        totalPaid,
        remaining: Math.max(0, totalCommissionOwed - totalPaid),
      };
    });
  }, [orders, technicians]);

  const partnerTotals = useMemo(() => {
    let totalSales = 0;
    let totalCompanyDue = 0;
    let totalCollected = 0;
    let netPayableToShops = 0;
    let pendingElectronicOrders = 0;
    let verifiedElectronicTotal = 0;

    for (const s of partnerSales) {
      if (s.status === 'rejected') continue;
      totalSales += s.saleAmount;
      totalCompanyDue += s.companyShare;
      if (s.status === 'paid') {
        totalCollected += s.companyShare;
      }
      if (s.adminNote && s.adminNote.includes('المستحق للمعرض')) {
        netPayableToShops += Math.max(0, s.saleAmount - s.companyShare);
      }
    }

    for (const o of storeOrders) {
      if (o.paymentMethod === 'vodafone_cash' || o.paymentMethod === 'instapay') {
        if (o.paymentStatus === 'awaiting_verification') {
          pendingElectronicOrders += 1;
        } else if (o.paymentStatus === 'verified') {
          verifiedElectronicTotal += o.totalAmount;
        }
      }
    }

    return {
      totalSales,
      totalCompanyDue,
      totalCollected,
      remaining: Math.max(0, totalCompanyDue - totalCollected),
      netPayableToShops,
      pendingElectronicOrders,
      verifiedElectronicTotal,
    };
  }, [partnerSales, storeOrders]);

  const combinedTotals = useMemo(() => {
    const totalBilled = totals.totalBilled + partnerTotals.totalSales;
    const totalCompanyDue = totals.totalCompanyDue + partnerTotals.totalCompanyDue;
    const totalCollected = totals.totalCollected + partnerTotals.totalCollected;
    return {
      totalBilled,
      totalCompanyDue,
      totalCollected,
      remaining: Math.max(0, totalCompanyDue - totalCollected),
    };
  }, [totals, partnerTotals]);

  const verifiedUnrecordedOrders = useMemo(
    () =>
      storeOrders.filter(
        (o) =>
          (o.paymentMethod === 'vodafone_cash' || o.paymentMethod === 'instapay') &&
          o.paymentStatus === 'verified' &&
          !o.saleRecorded &&
          o.status !== 'cancelled'
      ),
    [storeOrders]
  );

  return (
    <div className="space-y-8">
      {/* Combined Financial summary strip (Technicians + Showrooms) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl bg-[#FAF9F6] border border-[#E5E0D5]">
          <div className="text-xs text-[#5B6B6D]">إجمالي الأعمال والمبيعات</div>
          <div className="font-display text-xl sm:text-2xl font-extrabold text-[#0F2A2E] tabular-nums mt-1">
            {combinedTotals.totalBilled.toLocaleString('ar-EG')} ج.م
          </div>
          <div className="text-[11px] text-[#5B6B6D] mt-0.5 tabular-nums">
            فنيون: {totals.totalBilled.toLocaleString('ar-EG')} · معارض:{' '}
            {partnerTotals.totalSales.toLocaleString('ar-EG')}
          </div>
        </div>
        <div className="p-4 rounded-xl bg-[#FAF9F6] border border-[#E5E0D5]">
          <div className="text-xs text-[#5B6B6D]">إجمالي نسب الشركة</div>
          <div className="font-display text-xl sm:text-2xl font-extrabold text-[#0F766E] tabular-nums mt-1">
            {combinedTotals.totalCompanyDue.toLocaleString('ar-EG')} ج.م
          </div>
          <div className="text-[11px] text-[#5B6B6D] mt-0.5 tabular-nums">
            فنيون: {totals.totalCompanyDue.toLocaleString('ar-EG')} · معارض:{' '}
            {partnerTotals.totalCompanyDue.toLocaleString('ar-EG')}
          </div>
        </div>
        <div className="p-4 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0]">
          <div className="text-xs text-[#047857]">تم تحصيله فعلياً</div>
          <div className="font-display text-xl sm:text-2xl font-extrabold text-[#047857] tabular-nums mt-1">
            {combinedTotals.totalCollected.toLocaleString('ar-EG')} ج.م
          </div>
          <div className="text-[11px] text-[#047857]/80 mt-0.5 tabular-nums">
            فنيون: {totals.totalCollected.toLocaleString('ar-EG')} · معارض:{' '}
            {partnerTotals.totalCollected.toLocaleString('ar-EG')}
          </div>
        </div>
        <div className="p-4 rounded-xl bg-[#FFFBEB] border border-[#FDE68A]">
          <div className="text-xs text-[#92400E]">المتبقي للسداد</div>
          <div className="font-display text-xl sm:text-2xl font-extrabold text-[#B45309] tabular-nums mt-1">
            {combinedTotals.remaining.toLocaleString('ar-EG')} ج.م
          </div>
          <div className="text-[11px] text-[#92400E]/80 mt-0.5 tabular-nums">
            فنيون: {totals.remaining.toLocaleString('ar-EG')} · معارض:{' '}
            {partnerTotals.remaining.toLocaleString('ar-EG')}
          </div>
        </div>
      </div>

      {/* Showroom Electronic Payments & 10% Commissions Overview */}
      {(partnerSales.length > 0 || storeOrders.some((o) => o.paymentMethod === 'vodafone_cash' || o.paymentMethod === 'instapay')) && (
        <div className="space-y-3 bg-white border border-[#E5E0D5] rounded-2xl p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold text-[#0F2A2E]">
                مبيعات ونسب المعارض ({DEFAULT_PARTNER_COMMISSION_RATE}%) ومدفوعات {PAYMENT_WALLET_NUMBER}
              </h2>
              <p className="text-xs text-[#5B6B6D]">
                محصّل عبر فودافون كاش / إنستاباي:{' '}
                <strong className="text-[#0F766E] tabular-nums">
                  {partnerTotals.verifiedElectronicTotal.toLocaleString('ar-EG')} ج.م
                </strong>
                {partnerTotals.netPayableToShops > 0 && (
                  <>
                    {' · '}المستحق تحويله للمعارض بعد خصم النسبة:{' '}
                    <strong className="text-[#B45309] tabular-nums">
                      {partnerTotals.netPayableToShops.toLocaleString('ar-EG')} ج.م
                    </strong>
                  </>
                )}
              </p>
            </div>
            {partnerTotals.pendingElectronicOrders > 0 && (
              <span className="text-xs font-bold text-[#B45309] bg-[#FFFBEB] border border-[#FDE68A] px-2.5 py-1 rounded-lg">
                {partnerTotals.pendingElectronicOrders} تحويل بانتظار المراجعة في تبويب المعارض
              </span>
            )}
          </div>

          {verifiedUnrecordedOrders.length > 0 && (
            <div className="p-3 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-xs font-bold text-[#92400E]">
              يوجد {verifiedUnrecordedOrders.length} طلب إلكتروني معتمد لم يُرحّل بعد إلى سجل النسب — افتح تبويب «المعارض والشركاء» واضغط «ترحيل للمالية والنسب».
            </div>
          )}

          {partnerSales.length > 0 && (
            <div className="divide-y divide-[#E5E0D5] border border-[#E5E0D5] rounded-xl px-4">
              {partnerSales.map((sale) => {
                const netShop = Math.max(0, Math.round((sale.saleAmount - sale.companyShare) * 100) / 100);
                const statusColor =
                  sale.status === 'paid'
                    ? 'text-[#047857] bg-[#ECFDF5] border-[#A7F3D0]'
                    : sale.status === 'approved'
                    ? 'text-[#0F766E] bg-[#0F766E]/10 border-[#0F766E]/30'
                    : sale.status === 'rejected'
                    ? 'text-[#B91C1C] bg-[#FEF2F2] border-[#FECACA]'
                    : 'text-[#B45309] bg-[#FFFBEB] border-[#FDE68A]';
                return (
                  <div
                    key={sale.id}
                    className="py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-2 text-xs"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span dir="ltr" className="font-bold text-[#0F766E] tabular-nums">
                          {sale.referenceCode}
                        </span>
                        {sale.invoiceRef && (
                          <span dir="ltr" className="text-[#5B6B6D] tabular-nums">
                            ({sale.invoiceRef})
                          </span>
                        )}
                        <span className="font-extrabold text-[#0F2A2E]">{sale.shopName}</span>
                        <span className={`px-2 py-0.5 rounded-md border font-bold ${statusColor}`}>
                          {PARTNER_SALE_STATUS_LABELS[sale.status]}
                        </span>
                      </div>
                      <div className="text-[#5B6B6D]">
                        {sale.description} · العميل: <strong className="text-[#0F2A2E]">{sale.customerName}</strong>
                      </div>
                      {sale.adminNote && (
                        <div className="text-[11px] font-semibold text-[#0F766E]">{sale.adminNote}</div>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-3 shrink-0 tabular-nums">
                      <div>
                        <span className="text-[#5B6B6D]">قيمة البيع: </span>
                        <strong className="text-[#0F2A2E]">
                          {sale.saleAmount.toLocaleString('ar-EG')} ج.م
                        </strong>
                      </div>
                      <div>
                        <span className="text-[#5B6B6D]">حصة التطبيق ({sale.commissionRate}%): </span>
                        <strong className="text-[#0F766E]">
                          {sale.companyShare.toLocaleString('ar-EG')} ج.م
                        </strong>
                      </div>
                      <div>
                        <span className="text-[#5B6B6D]">صافي المعرض: </span>
                        <strong className="text-[#B45309]">
                          {netShop.toLocaleString('ar-EG')} ج.م
                        </strong>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {storeOrders.some((o) => o.paymentMethod === 'vodafone_cash' || o.paymentMethod === 'instapay') && (
            <div className="pt-2 space-y-2">
              <div className="text-xs font-extrabold text-[#0F2A2E]">
                سجل التحويلات الإلكترونية للمعرض ({PAYMENT_WALLET_NUMBER})
              </div>
              <div className="divide-y divide-[#E5E0D5] border border-[#E5E0D5] rounded-xl px-4 bg-[#FAF9F6]">
                {storeOrders
                  .filter((o) => o.paymentMethod === 'vodafone_cash' || o.paymentMethod === 'instapay')
                  .map((o) => (
                    <div
                      key={o.id}
                      className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span dir="ltr" className="font-bold text-[#0F2A2E] tabular-nums">
                          {o.invoiceCode || o.referenceCode}
                        </span>
                        <span className="text-[#0F766E] font-bold">
                          {STORE_PAYMENT_METHOD_LABELS[o.paymentMethod ?? 'instapay']}
                        </span>
                        <span className="text-[#5B6B6D]">
                          {o.productTitle} — {o.shopName}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 tabular-nums">
                        <strong className="text-[#0F2A2E]">
                          {o.totalAmount.toLocaleString('ar-EG')} ج.م
                        </strong>
                        <span className="font-bold text-[#5B6B6D]">
                          {STORE_PAYMENT_STATUS_LABELS[o.paymentStatus ?? 'awaiting_verification']}
                        </span>
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          )}
        </div>
      )}

      {error && (
        <p className="text-xs text-[#B91C1C]" role="alert">
          {error}
        </p>
      )}

      {/* Per-Technician Statement */}
      <div className="space-y-3">
        <h2 className="font-display text-base font-bold text-[#0B192C]">
          كشف حساب النسب لكل فني
        </h2>
        {perTechStatements.length === 0 ? (
          <p className="text-sm text-[#526071]">
            لا يوجد فنيون مسجلون لعرض كشف الحساب.
          </p>
        ) : (
          <div className="divide-y divide-[#E2E8F0] border border-[#E2E8F0] rounded-xl px-4">
            {perTechStatements.map((row) => (
              <div
                key={row.tech.id}
                className="py-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="font-display text-sm font-bold text-[#0B192C]">
                    {row.tech.name}{' '}
                    <span className="text-xs font-normal text-[#526071] tabular-nums">
                      (نسبة الشركة: {row.tech.commissionRate}%)
                    </span>
                  </div>
                  <div className="text-xs text-[#526071] flex flex-wrap gap-x-2 gap-y-1 tabular-nums">
                    <span>منفذ: {row.completedCount}</span>
                    <span>·</span>
                    <span>الأعمال: {row.totalBilled.toLocaleString('ar-EG')} ج.م</span>
                    <span>·</span>
                    <span>
                      المستحق: {row.totalCommissionOwed.toLocaleString('ar-EG')} ج.م
                    </span>
                    <span>·</span>
                    <span className="font-semibold text-[#B45309]">
                      متبقي: {row.remaining.toLocaleString('ar-EG')} ج.م
                    </span>
                  </div>
                </div>
                <a
                  href={buildTechnicianStatementWhatsAppUrl(row.tech, row)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg whitespace-nowrap shrink-0"
                >
                  <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>إرسال الكشف واتساب</span>
                </a>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Per-Order Financial Ledger */}
      <div className="space-y-3">
        <h2 className="font-display text-base font-bold text-[#0B192C]">
          تسجيل قيمة الطلبات ونسبة الشركة
        </h2>
        {orders.length === 0 ? (
          <p className="text-sm text-[#526071]">لا توجد طلبات مسجلة بعد.</p>
        ) : (
          <div className="divide-y divide-[#E2E8F0]">
            {orders.map((order) => {
              const d = getDraft(order);
              const amountNum = Number(d.jobAmount) || 0;
              const rateNum = Number(d.commissionRate) || 0;
              const sharePreview =
                Math.round(((amountNum * rateNum) / 100) * 100) / 100;
              const techNet = Math.max(0, amountNum - sharePreview);
              const busy = savingId === order.id;

              return (
                <div key={order.id} className="py-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#526071]">
                    <div>
                      <span className="font-semibold text-[#0369A1] tabular-nums" dir="ltr">
                        {order.referenceCode}
                      </span>
                      <span className="mx-1.5">·</span>
                      <strong className="text-[#0B192C]">{order.serviceTitle}</strong>
                      <span className="mx-1.5">·</span>
                      <span>
                        الفني: {order.assignedTechnicianName || 'غير موجه'}
                      </span>
                    </div>
                    <span>{STATUS_LABELS[order.status]}</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                    <div>
                      <label className="block text-[11px] text-[#526071] mb-1">
                        قيمة الخدمة (ج.م)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={d.jobAmount}
                        onChange={(e) =>
                          setDraftField(order, { jobAmount: e.target.value })
                        }
                        className="w-full h-10 px-3 bg-[#F7F8FA] border border-[#CBD5E1] rounded-lg text-sm tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#526071] mb-1">
                        نسبة الشركة (%)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={60}
                        value={d.commissionRate}
                        onChange={(e) =>
                          setDraftField(order, { commissionRate: e.target.value })
                        }
                        className="w-full h-10 px-3 bg-[#F7F8FA] border border-[#CBD5E1] rounded-lg text-sm tabular-nums"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] text-[#526071] mb-1">
                        ملاحظة سداد / رقم إيصال
                      </label>
                      <input
                        type="text"
                        maxLength={200}
                        value={d.paymentNote}
                        onChange={(e) =>
                          setDraftField(order, { paymentNote: e.target.value })
                        }
                        placeholder="مثال: تحويل فودافون كاش / انستاباي"
                        className="w-full h-10 px-3 bg-[#F7F8FA] border border-[#CBD5E1] rounded-lg text-xs sm:text-sm"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="flex flex-wrap items-center gap-4 tabular-nums">
                      <span>
                        حصة الشركة:{' '}
                        <strong className="text-[#0369A1]">
                          {sharePreview.toLocaleString('ar-EG')} ج.م
                        </strong>
                      </span>
                      <span>
                        صافي الفني:{' '}
                        <strong className="text-[#0B192C]">
                          {techNet.toLocaleString('ar-EG')} ج.م
                        </strong>
                      </span>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer text-[#334155]">
                        <input
                          type="checkbox"
                          checked={d.commissionPaid}
                          onChange={(e) =>
                            setDraftField(order, { commissionPaid: e.target.checked })
                          }
                          className="w-4 h-4 accent-[#15803D]"
                        />
                        <span>
                          {d.commissionPaid ? 'تم سداد النسبة' : 'لم تُسدد بعد'}
                        </span>
                      </label>
                    </div>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleSaveOrder(order)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0369A1] hover:bg-[#075985] rounded-lg cursor-pointer disabled:opacity-60"
                    >
                      {busy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Save className="w-3.5 h-3.5" />
                      )}
                      <span>حفظ التسوية</span>
                    </button>
                  </div>

                  {order.paymentProofData && (
                    <div className="p-3 rounded-xl bg-[#FFFBEB]/60 border border-[#FDE68A] flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewProofImage(order.paymentProofData ?? null)
                          }
                          className="rounded-lg overflow-hidden border border-[#FCD34D] shrink-0 cursor-pointer"
                          aria-label={`معاينة إيصال ${order.referenceCode}`}
                        >
                          <img
                            src={order.paymentProofData}
                            alt="إيصال تحويل النسبة"
                            className="w-14 h-14 object-cover"
                          />
                        </button>
                        <div className="text-xs space-y-0.5">
                          <div className="font-bold text-[#0B192C]">
                            {PAYMENT_PROOF_STATUS_LABELS[
                              order.paymentProofStatus ?? 'submitted'
                            ]}
                          </div>
                          {order.paymentProofNote && (
                            <div className="text-[#526071]">{order.paymentProofNote}</div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={proofBusyId === order.id}
                          onClick={() => void handleReviewProof(order, 'verified')}
                          className="h-8 px-3 inline-flex items-center gap-1 text-xs font-bold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>اعتماد الإيصال</span>
                        </button>
                        {order.paymentProofStatus !== 'rejected' && (
                          <button
                            type="button"
                            disabled={proofBusyId === order.id}
                            onClick={() => void handleReviewProof(order, 'rejected')}
                            className="h-8 px-3 text-xs font-bold text-[#B91C1C] bg-white border border-[#FECACA] hover:bg-[#FEF2F2] rounded-lg cursor-pointer disabled:opacity-50"
                          >
                            رفض
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {previewProofImage && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="معاينة إيصال التحويل"
          onClick={() => setPreviewProofImage(null)}
        >
          <div
            className="relative max-w-2xl w-full bg-white rounded-2xl p-2 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setPreviewProofImage(null)}
              aria-label="إغلاق المعاينة"
              className="absolute left-4 top-4 w-9 h-9 rounded-full bg-white/90 text-[#0B192C] inline-flex items-center justify-center shadow cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <img
              src={previewProofImage}
              alt="إيصال تحويل النسبة بالحجم الكامل"
              className="w-full max-h-[82vh] object-contain rounded-xl"
            />
          </div>
        </div>
      )}
    </div>
  );
}
