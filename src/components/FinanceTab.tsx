import { useMemo, useState } from 'react';
import { CheckCircle2, Loader2, MessageCircle, Save, X } from 'lucide-react';
import {
  DEFAULT_COMMISSION_RATE,
  PAYMENT_PROOF_STATUS_LABELS,
  PaymentProofStatus,
  ServiceRequest,
  STATUS_LABELS,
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

  return (
    <div className="space-y-8">
      {/* Financial summary strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl bg-[#F7F8FA] border border-[#E2E8F0]">
          <div className="text-xs text-[#526071]">إجمالي قيمة الأعمال</div>
          <div className="font-display text-xl sm:text-2xl font-extrabold text-[#0B192C] tabular-nums mt-1">
            {totals.totalBilled.toLocaleString('ar-EG')} ج.م
          </div>
        </div>
        <div className="p-4 rounded-xl bg-[#F7F8FA] border border-[#E2E8F0]">
          <div className="text-xs text-[#526071]">إجمالي نسب الشركة</div>
          <div className="font-display text-xl sm:text-2xl font-extrabold text-[#0369A1] tabular-nums mt-1">
            {totals.totalCompanyDue.toLocaleString('ar-EG')} ج.م
          </div>
        </div>
        <div className="p-4 rounded-xl bg-[#F7F8FA] border border-[#E2E8F0]">
          <div className="text-xs text-[#526071]">تم تحصيله من الفنيين</div>
          <div className="font-display text-xl sm:text-2xl font-extrabold text-[#047857] tabular-nums mt-1">
            {totals.totalCollected.toLocaleString('ar-EG')} ج.م
          </div>
        </div>
        <div className="p-4 rounded-xl bg-[#F7F8FA] border border-[#E2E8F0]">
          <div className="text-xs text-[#526071]">المتبقي للسداد</div>
          <div className="font-display text-xl sm:text-2xl font-extrabold text-[#B45309] tabular-nums mt-1">
            {totals.remaining.toLocaleString('ar-EG')} ج.م
          </div>
        </div>
      </div>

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
