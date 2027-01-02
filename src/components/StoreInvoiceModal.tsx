import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Banknote,
  Check,
  CheckCircle2,
  Copy,
  FileText,
  ImagePlus,
  Loader2,
  MessageCircle,
  Minus,
  Plus,
  Smartphone,
  Store,
  Trash2,
  X,
} from 'lucide-react';
import {
  MerchantProduct,
  PAYMENT_WALLET_NUMBER,
  SERVICE_AREAS,
  STORE_PAYMENT_METHOD_LABELS,
  StoreOrder,
  StorePaymentMethod,
} from '../data/services';
import {
  buildInvoicePaymentProofWhatsAppUrl,
  buildShopInvoiceWhatsAppUrl,
  compressReceiptImage,
  createStoreInvoiceOrders,
} from '../services/requestsApi';
import { AreaVillageSelect } from './AreaVillageSelect';

export interface StoreCartItem {
  product: MerchantProduct;
  quantity: number;
}

interface StoreInvoiceModalProps {
  isOpen: boolean;
  items: StoreCartItem[];
  onClose: () => void;
  onUpdateQty: (productId: string, nextQty: number) => void;
  onRemoveItem: (productId: string) => void;
  onClearCart: () => void;
  onTrackOrder: (code: string) => void;
}

interface InvoiceReceipt {
  invoiceCode: string;
  orders: StoreOrder[];
  grandTotal: number;
  paymentMethod: StorePaymentMethod;
  paymentRef?: string;
  customerName: string;
  shopPhoneFallbackMap: Record<string, string>;
}

export const StoreInvoiceModal: React.FC<StoreInvoiceModalProps> = ({
  isOpen,
  items,
  onClose,
  onUpdateQty,
  onRemoveItem,
  onClearCart,
  onTrackOrder,
}) => {
  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('');
  const [area, setArea] = useState(SERVICE_AREAS[0]);
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');

  const [paymentMethod, setPaymentMethod] = useState<StorePaymentMethod>('cod');
  const [paymentRef, setPaymentRef] = useState('');
  const [paymentProofData, setPaymentProofData] = useState<string>('');
  const [proofBusy, setProofBusy] = useState(false);
  const [proofError, setProofError] = useState('');
  const [copiedWallet, setCopiedWallet] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);

  const [approvedInvoice, setApprovedInvoice] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [receipt, setReceipt] = useState<InvoiceReceipt | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  const groupedByShop = useMemo(() => {
    const map = new Map<
      string,
      {
        partnerId: string;
        shopName: string;
        shopPhone?: string;
        items: StoreCartItem[];
        subtotal: number;
      }
    >();
    for (const item of items) {
      const existing = map.get(item.product.partnerId) ?? {
        partnerId: item.product.partnerId,
        shopName: item.product.shopName,
        shopPhone: item.product.shopPhone,
        items: [],
        subtotal: 0,
      };
      existing.items.push(item);
      existing.subtotal += Math.round(item.product.price * item.quantity);
      if (!existing.shopPhone && item.product.shopPhone) {
        existing.shopPhone = item.product.shopPhone;
      }
      map.set(item.product.partnerId, existing);
    }
    return Array.from(map.values());
  }, [items]);

  const grandTotal = useMemo(
    () => items.reduce((acc, item) => acc + Math.round(item.product.price * item.quantity), 0),
    [items]
  );

  const totalUnitsCount = useMemo(
    () => items.reduce((acc, item) => acc + item.quantity, 0),
    [items]
  );

  const receiptGroupedByShop = useMemo(() => {
    if (!receipt) return [];
    const map = new Map<
      string,
      { partnerId: string; shopName: string; orders: StoreOrder[]; subtotal: number }
    >();
    for (const order of receipt.orders) {
      const existing = map.get(order.partnerId) ?? {
        partnerId: order.partnerId,
        shopName: order.shopName,
        orders: [],
        subtotal: 0,
      };
      existing.orders.push(order);
      existing.subtotal += order.totalAmount;
      map.set(order.partnerId, existing);
    }
    return Array.from(map.values());
  }, [receipt]);

  if (!isOpen) return null;

  const isElectronicPayment =
    paymentMethod === 'vodafone_cash' || paymentMethod === 'instapay';

  const handleClose = () => {
    if (receipt) {
      setReceipt(null);
      setApprovedInvoice(false);
      setPaymentRef('');
      setPaymentProofData('');
      setProofError('');
      setFormError('');
    }
    onClose();
  };

  const handleCopyWallet = async () => {
    try {
      await navigator.clipboard.writeText(PAYMENT_WALLET_NUMBER);
      setCopiedWallet(true);
      setTimeout(() => setCopiedWallet(false), 2000);
    } catch {
      // Clipboard may be blocked in some browsers
    }
  };

  const handleProofFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setProofError('');
    if (!file.type.startsWith('image/')) {
      setProofError('يرجى اختيار صورة صحيحة لإيصال التحويل.');
      return;
    }
    setProofBusy(true);
    try {
      const compressed = await compressReceiptImage(file);
      setPaymentProofData(compressed);
    } catch {
      setProofError('تعذر ضغط الصورة. اختر صورة أصغر حجماً (JPG أو PNG).');
    } finally {
      setProofBusy(false);
    }
  };

  const handleCopyInvoiceSummary = async () => {
    if (!receipt) return;
    const lines = [
      `فاتورة طلبات الماسة — رقم: ${receipt.invoiceCode}`,
      `العميل: ${receipt.customerName}`,
      `طريقة الدفع: ${STORE_PAYMENT_METHOD_LABELS[receipt.paymentMethod]}`,
      ...(receipt.paymentRef ? [`الرقم المرجعي للتحويل: ${receipt.paymentRef}`] : []),
      '',
      ...receipt.orders.map(
        (o, i) =>
          `${i + 1}) ${o.productTitle} (${o.shopName}) — ${o.quantity} ${o.unit} = ${o.totalAmount.toLocaleString('ar-EG')} ج.م [${o.referenceCode}]`
      ),
      '',
      `الإجمالي الكلي: ${receipt.grandTotal.toLocaleString('ar-EG')} ج.م`,
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 2000);
    } catch {
      // Clipboard may be blocked
    }
  };

  const handleConfirmInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (items.length === 0) {
      setFormError('الفاتورة فارغة. أضف صنفاً واحداً على الأقل.');
      return;
    }
    if (customerName.trim().length < 2) {
      setFormError('يرجى إدخال اسمك الكامل.');
      return;
    }
    if (phone.replace(/\D/g, '').length < 10) {
      setFormError('يرجى إدخال رقم هاتف / واتساب صحيح.');
      return;
    }
    if (address.trim().length < 4) {
      setFormError('يرجى كتابة العنوان بالتفصيل.');
      return;
    }
    if (!approvedInvoice) {
      setFormError('يرجى الموافقة على تفاصيل الفاتورة والإجمالي قبل التأكيد.');
      return;
    }

    const fallbackPhones: Record<string, string> = {};
    for (const item of items) {
      if (item.product.shopPhone?.trim()) {
        fallbackPhones[item.product.partnerId] = item.product.shopPhone.trim();
      }
    }

    setSubmitting(true);
    try {
      const result = await createStoreInvoiceOrders({
        items,
        customerName: customerName.trim(),
        phone: phone.trim(),
        area,
        address: address.trim(),
        notes: notes.trim(),
        paymentMethod,
        paymentRef: isElectronicPayment ? paymentRef.trim() : undefined,
        paymentProofData: isElectronicPayment ? paymentProofData || undefined : undefined,
      });

      setReceipt({
        invoiceCode: result.invoiceCode,
        orders: result.orders,
        grandTotal: result.grandTotal,
        paymentMethod,
        paymentRef: isElectronicPayment && paymentRef.trim() ? paymentRef.trim() : undefined,
        customerName: customerName.trim(),
        shopPhoneFallbackMap: fallbackPhones,
      });
      onClearCart();
      setCustomerName('');
      setPhone('');
      setAddress('');
      setNotes('');
      setPaymentRef('');
      setPaymentProofData('');
      setApprovedInvoice(false);
    } catch {
      setFormError('حدث خطأ أثناء تأكيد الفاتورة. يرجى المحاولة مرة أخرى.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0B2545]/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="فاتورة طلبات المعرض"
      onClick={handleClose}
    >
      <div
        className="bg-white border border-[#D7E2EE] rounded-t-3xl sm:rounded-2xl w-full max-w-full sm:max-w-2xl max-h-[92dvh] overflow-y-auto overflow-x-hidden p-4 sm:p-6 shadow-xl box-border"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="w-10 h-1 rounded-full bg-[#D7E2EE] mx-auto mb-3 sm:hidden"
          aria-hidden="true"
        />

        {/* Header */}
        <div className="flex items-start justify-between gap-3 pb-3 mb-4 border-b border-[#D7E2EE]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#0A58CA]/10 text-[#0A58CA] flex items-center justify-center shrink-0">
              <FileText className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-extrabold text-[#0B2545] leading-snug">
                {receipt ? 'تم تأكيد فاتورة الطلبات بنجاح' : 'مراجعة فاتورة طلبات المعرض'}
              </h2>
              <p className="text-xs text-[#4F637D]">
                {receipt
                  ? 'احتفظ برقم الفاتورة وأكّد طلب كل معرض عبر واتساب المعرض مباشرة.'
                  : `${items.length} صنف (${totalUnitsCount} وحدة) من ${groupedByShop.length} معرض`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="w-9 h-9 rounded-lg hover:bg-[#EEF4FB] flex items-center justify-center text-[#4F637D] shrink-0 cursor-pointer"
            aria-label="إغلاق"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* RECEIPT VIEW */}
        {receipt ? (
          <div className="space-y-4">
            <div className="bg-[#0A58CA]/8 border border-[#0A58CA]/20 rounded-2xl p-4 text-center space-y-1.5">
              <CheckCircle2 className="w-10 h-10 text-[#0A58CA] mx-auto" />
              <p className="text-xs text-[#4F637D]">رقم الفاتورة الموحد</p>
              <p
                dir="ltr"
                className="text-xl font-extrabold text-[#0B2545] tracking-wide tabular-nums"
              >
                {receipt.invoiceCode}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1 text-xs">
                <span className="font-bold text-[#0B2545]">
                  الإجمالي:{' '}
                  <strong className="text-[#0A58CA] tabular-nums">
                    {receipt.grandTotal.toLocaleString('ar-EG')} ج.م
                  </strong>
                </span>
                <span className="text-[#D6D0C4]">·</span>
                <span className="font-semibold text-[#4F637D]">
                  طريقة الدفع: {STORE_PAYMENT_METHOD_LABELS[receipt.paymentMethod]}
                </span>
              </div>
              {receipt.paymentMethod !== 'cod' && (
                <p className="text-[11px] font-semibold text-[#92400E] bg-[#FFFBEB] border border-[#FDE68A] rounded-lg px-3 py-1.5 mt-2 inline-block">
                  سيتم مراجعة واعتماد التحويل المالي على الرقم {PAYMENT_WALLET_NUMBER} من قِبل الإدارة.
                </p>
              )}
            </div>

            {/* Electronic payment transfer proof button (separate from merchant WhatsApp!) */}
            {receipt.paymentMethod !== 'cod' && (
              <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-2xl p-3.5 space-y-2">
                <p className="text-xs font-extrabold text-[#92400E]">
                  إرسال إيصال التحويل ({STORE_PAYMENT_METHOD_LABELS[receipt.paymentMethod]}) لإدارة التطبيق
                </p>
                <p className="text-[11px] text-[#78350F] leading-relaxed">
                  هذا الزر مخصص فقط لإرسال تأكيد تحويل المبلغ إلى حساب التطبيق ({PAYMENT_WALLET_NUMBER}).
                </p>
                <a
                  href={buildInvoicePaymentProofWhatsAppUrl({
                    invoiceCode: receipt.invoiceCode,
                    totalAmount: receipt.grandTotal,
                    paymentMethod: receipt.paymentMethod,
                    customerName: receipt.customerName,
                    paymentRef: receipt.paymentRef,
                  })}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full h-11 px-3 rounded-xl bg-[#B45309] hover:bg-[#92400E] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <MessageCircle className="w-4 h-4 shrink-0" />
                  <span>إرسال إيصال التحويل لحساب التطبيق ({PAYMENT_WALLET_NUMBER})</span>
                </a>
              </div>
            )}

            {/* Per-showroom orders and strict merchant WhatsApp links */}
            <div className="space-y-3">
              <p className="text-xs font-extrabold text-[#0B2545]">
                تفاصيل الفاتورة حسب كل معرض (الإرسال لواتساب المعرض مباشرة):
              </p>
              {receiptGroupedByShop.map((group) => {
                const shopPhone =
                  group.orders[0]?.shopPhone ||
                  receipt.shopPhoneFallbackMap[group.partnerId] ||
                  '';
                const shopWaUrl = buildShopInvoiceWhatsAppUrl(group.orders, shopPhone);
                return (
                  <div
                    key={group.partnerId}
                    className="bg-[#F6F9FD] border border-[#D7E2EE] rounded-2xl p-3.5 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <Store className="w-4 h-4 text-[#0A58CA] shrink-0" />
                        <span className="text-sm font-extrabold text-[#0B2545] truncate">
                          {group.shopName}
                        </span>
                      </div>
                      <span className="text-sm font-extrabold text-[#0A58CA] tabular-nums shrink-0">
                        {group.subtotal.toLocaleString('ar-EG')} ج.م
                      </span>
                    </div>

                    <div className="divide-y divide-[#D7E2EE] bg-white border border-[#D7E2EE] rounded-xl px-3">
                      {group.orders.map((order) => (
                        <div
                          key={order.id}
                          className="py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-bold text-[#0B2545] truncate">
                              {order.productTitle} × {order.quantity} {order.unit}
                            </p>
                            <button
                              type="button"
                              onClick={() => {
                                const code = order.referenceCode;
                                handleClose();
                                onTrackOrder(code);
                              }}
                              className="text-[11px] font-semibold text-[#0A58CA] hover:underline tabular-nums cursor-pointer"
                              dir="ltr"
                            >
                              {order.referenceCode} (تتبع)
                            </button>
                          </div>
                          <span className="font-bold text-[#0B2545] tabular-nums shrink-0">
                            {order.totalAmount.toLocaleString('ar-EG')} ج.م
                          </span>
                        </div>
                      ))}
                    </div>

                    {shopWaUrl ? (
                      <div className="space-y-1">
                        <a
                          href={shopWaUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="w-full h-10 px-3 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors"
                        >
                          <MessageCircle className="w-4 h-4 shrink-0" />
                          <span>إرسال طلب {group.shopName} لواتساب المعرض</span>
                        </a>
                        {shopPhone && (
                          <p className="text-[11px] text-[#4F637D] text-center">
                            رقم واتساب المعرض المسجّل:{' '}
                            <span dir="ltr" className="font-bold text-[#0B2545] tabular-nums">
                              {shopPhone}
                            </span>
                          </p>
                        )}
                      </div>
                    ) : (
                      <div className="p-2.5 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-[11px] font-semibold text-[#92400E] text-center">
                        تم تسجيل الطلب مباشرة لدى «{group.shopName}» وسيتواصل معك المعرض هاتفياً لتأكيد الطلب.
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => void handleCopyInvoiceSummary()}
                className="h-11 px-4 rounded-xl bg-[#EEF4FB] hover:bg-[#D7E2EE] text-[#0B2545] text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                {copiedSummary ? (
                  <>
                    <Check className="w-4 h-4 text-[#15803D]" />
                    <span>تم نسخ ملخص الفاتورة</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    <span>نسخ ملخص الفاتورة</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleClose}
                className="h-11 px-4 rounded-xl bg-[#0A58CA] hover:bg-[#084298] text-white text-xs sm:text-sm font-bold transition-colors cursor-pointer"
              >
                العودة للمعرض
              </button>
            </div>
          </div>
        ) : items.length === 0 ? (
          <div className="py-10 text-center space-y-3">
            <FileText className="w-10 h-10 text-[#0A58CA]/40 mx-auto" />
            <p className="text-sm font-bold text-[#0B2545]">فاتورة الطلبات فارغة حالياً</p>
            <p className="text-xs text-[#4F637D]">
              أضف الأصناف من المعرض وسيتم حساب الإجمالي تلقائياً هنا.
            </p>
            <button
              type="button"
              onClick={handleClose}
              className="h-10 px-5 rounded-xl bg-[#0A58CA] text-white text-xs font-bold cursor-pointer"
            >
              تصفح المعرض
            </button>
          </div>
        ) : (
          /* REVIEW & CONFIRM FORM */
          <form onSubmit={(e) => void handleConfirmInvoice(e)} className="space-y-4 w-full min-w-0">
            {/* Grouped invoice items */}
            <div className="space-y-3">
              {groupedByShop.map((group) => (
                <div
                  key={group.partnerId}
                  className="bg-[#F6F9FD] border border-[#D7E2EE] rounded-2xl p-3 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#D7E2EE]">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Store className="w-4 h-4 text-[#0A58CA] shrink-0" />
                      <span className="text-xs sm:text-sm font-extrabold text-[#0B2545] truncate">
                        {group.shopName}
                      </span>
                    </div>
                    <span className="text-xs font-bold text-[#4F637D] tabular-nums shrink-0">
                      إجمالي المعرض:{' '}
                      <strong className="text-[#0B2545]">
                        {group.subtotal.toLocaleString('ar-EG')} ج.م
                      </strong>
                    </span>
                  </div>

                  <div className="space-y-2">
                    {group.items.map(({ product, quantity }) => {
                      const lineTotal = Math.round(product.price * quantity);
                      return (
                        <div
                          key={product.id}
                          className="bg-white border border-[#D7E2EE] rounded-xl p-2.5 flex items-center gap-2.5 min-w-0"
                        >
                          {product.imageData && (
                            <img
                              src={product.imageData}
                              alt={product.title}
                              className="w-11 h-11 rounded-lg object-cover border border-[#D7E2EE] shrink-0"
                            />
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="text-xs sm:text-sm font-bold text-[#0B2545] truncate">
                              {product.title}
                            </p>
                            <p className="text-[11px] text-[#4F637D] tabular-nums">
                              {product.price.toLocaleString('ar-EG')} ج.م / {product.unit}
                            </p>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              aria-label={`تقليل كمية ${product.title}`}
                              onClick={() =>
                                onUpdateQty(product.id, Math.max(1, quantity - 1))
                              }
                              className="w-7 h-7 rounded-lg bg-[#EEF4FB] hover:bg-[#D7E2EE] text-[#0B2545] flex items-center justify-center cursor-pointer"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="w-7 text-center text-xs font-extrabold text-[#0B2545] tabular-nums">
                              {quantity}
                            </span>
                            <button
                              type="button"
                              aria-label={`زيادة كمية ${product.title}`}
                              onClick={() =>
                                onUpdateQty(product.id, Math.min(1000, quantity + 1))
                              }
                              className="w-7 h-7 rounded-lg bg-[#EEF4FB] hover:bg-[#D7E2EE] text-[#0B2545] flex items-center justify-center cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="text-left shrink-0 min-w-[62px]">
                            <p className="text-xs font-extrabold text-[#0A58CA] tabular-nums">
                              {lineTotal.toLocaleString('ar-EG')} ج.م
                            </p>
                          </div>

                          <button
                            type="button"
                            aria-label={`حذف ${product.title}`}
                            onClick={() => onRemoveItem(product.id)}
                            className="w-7 h-7 rounded-lg text-[#4F637D] hover:text-red-700 hover:bg-red-50 flex items-center justify-center shrink-0 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}

              {/* Grand Total Bar */}
              <div className="bg-[#0B2545] text-white rounded-2xl px-4 py-3 flex items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] text-white/75">الإجمالي الكلي للفاتورة</p>
                  <p className="text-xs text-white/85">
                    {items.length} صنف · {totalUnitsCount} وحدة
                  </p>
                </div>
                <p className="text-xl font-extrabold tabular-nums">
                  {grandTotal.toLocaleString('ar-EG')} ج.م
                </p>
              </div>
            </div>

            {/* Customer Details */}
            <div className="space-y-3 pt-1">
              <p className="text-xs font-extrabold text-[#0B2545]">بيانات الاستلام والتوصيل</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full min-w-0">
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="الاسم الكامل"
                  className="w-full min-w-0 h-11 px-3 rounded-xl border border-[#D7E2EE] text-sm focus:outline-none focus:border-[#0A58CA] box-border"
                />
                <input
                  type="tel"
                  required
                  dir="ltr"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="01XXXXXXXXX"
                  className="w-full min-w-0 h-11 px-3 rounded-xl border border-[#D7E2EE] text-sm text-right focus:outline-none focus:border-[#0A58CA] box-border"
                />
              </div>

              <AreaVillageSelect
                idPrefix="inv-area"
                value={area}
                onChange={setArea}
                layout="row"
                labelClassName="block text-[11px] font-bold text-[#4F637D] mb-1"
                selectClassName="w-full min-w-0 h-11 px-3 rounded-xl border border-[#D7E2EE] bg-white text-sm text-[#0B2545] focus:outline-none focus:border-[#0A58CA] box-border"
              />

              <input
                type="text"
                required
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="العنوان بالتفصيل (الشارع، رقم العقار، الدور)"
                className="w-full min-w-0 h-11 px-3 rounded-xl border border-[#D7E2EE] text-sm focus:outline-none focus:border-[#0A58CA] box-border"
              />

              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="ملاحظات إضافية للتوصيل أو اللون/المقاس (اختياري)"
                className="w-full min-w-0 px-3 py-2 rounded-xl border border-[#D7E2EE] text-sm focus:outline-none focus:border-[#0A58CA] resize-none box-border"
              />
            </div>

            {/* Payment Method */}
            <div className="space-y-2.5 pt-1">
              <p className="text-xs font-extrabold text-[#0B2545]">طريقة الدفع</p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {(
                  [
                    { id: 'cod', label: 'عند الاستلام', icon: Banknote, desc: 'دفع نقدي للمندوب' },
                    {
                      id: 'vodafone_cash',
                      label: 'فودافون كاش',
                      icon: Smartphone,
                      desc: PAYMENT_WALLET_NUMBER,
                    },
                    {
                      id: 'instapay',
                      label: 'إنستاباي',
                      icon: Smartphone,
                      desc: PAYMENT_WALLET_NUMBER,
                    },
                  ] as const
                ).map((opt) => {
                  const Icon = opt.icon;
                  const active = paymentMethod === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setPaymentMethod(opt.id);
                        setProofError('');
                      }}
                      className={`p-3 rounded-xl border text-right transition-all cursor-pointer flex items-center gap-2.5 ${
                        active
                          ? 'bg-[#0A58CA]/8 border-[#0A58CA] ring-1 ring-[#0A58CA]/30'
                          : 'bg-[#F6F9FD] border-[#D7E2EE] hover:border-[#0A58CA]/40'
                      }`}
                    >
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          active ? 'text-[#0A58CA]' : 'text-[#4F637D]'
                        }`}
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-[#0B2545]">
                          {opt.label}
                        </div>
                        <div
                          className="text-[11px] text-[#4F637D] tabular-nums truncate"
                          dir={opt.id === 'cod' ? 'rtl' : 'ltr'}
                        >
                          {opt.desc}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {isElectronicPayment && (
                <div className="bg-[#F6F9FD] border border-[#0A58CA]/30 rounded-2xl p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-extrabold text-[#0B2545]">
                        حوّل مبلغ{' '}
                        <span className="text-[#0A58CA] tabular-nums">
                          {grandTotal.toLocaleString('ar-EG')} ج.م
                        </span>{' '}
                        عبر {STORE_PAYMENT_METHOD_LABELS[paymentMethod]}
                      </p>
                      <p className="text-[11px] text-[#4F637D] mt-0.5">
                        على حساب التطبيق المعتمد (فودافون كاش وإنستاباي):
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopyWallet()}
                      className="h-9 px-3 rounded-xl bg-white border border-[#0A58CA]/40 text-[#0A58CA] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer tabular-nums"
                    >
                      {copiedWallet ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-[#15803D]" />
                          <span>تم النسخ</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span dir="ltr">{PAYMENT_WALLET_NUMBER}</span>
                        </>
                      )}
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      value={paymentRef}
                      onChange={(e) => setPaymentRef(e.target.value)}
                      placeholder="رقم العملية أو الرقم المحوّل منه (اختياري)"
                      className="w-full min-w-0 h-10 px-3 rounded-xl border border-[#D7E2EE] bg-white text-xs focus:outline-none focus:border-[#0A58CA] box-border"
                    />
                    <div className="flex items-center gap-2">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        onChange={(e) => void handleProofFileChange(e)}
                        className="hidden"
                      />
                      <button
                        type="button"
                        disabled={proofBusy}
                        onClick={() => fileInputRef.current?.click()}
                        className="w-full h-10 px-3 rounded-xl bg-white border border-dashed border-[#0A58CA]/50 text-[#0A58CA] text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:bg-[#0A58CA]/5 cursor-pointer disabled:opacity-60"
                      >
                        {proofBusy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <ImagePlus className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {paymentProofData ? 'تغيير صورة الإيصال' : 'إرفاق صورة الإيصال (اختياري)'}
                        </span>
                      </button>
                    </div>
                  </div>

                  {proofError && (
                    <p className="text-[11px] font-bold text-red-700">{proofError}</p>
                  )}

                  {paymentProofData && (
                    <div className="flex items-center justify-between gap-2 bg-white border border-[#D7E2EE] rounded-xl p-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <img
                          src={paymentProofData}
                          alt="معاينة إيصال التحويل"
                          className="w-10 h-10 rounded-lg object-cover border border-[#D7E2EE] shrink-0"
                        />
                        <span className="text-xs font-semibold text-[#15803D] truncate">
                          تم إرفاق صورة إيصال التحويل بنجاح
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPaymentProofData('')}
                        className="text-xs font-bold text-red-700 hover:underline px-2 cursor-pointer"
                      >
                        حذف
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Mandatory approval checkbox */}
            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[#F6F9FD] border border-[#D7E2EE] text-xs sm:text-sm text-[#0B2545] cursor-pointer">
              <input
                type="checkbox"
                checked={approvedInvoice}
                onChange={(e) => setApprovedInvoice(e.target.checked)}
                className="w-4 h-4 mt-0.5 accent-[#0A58CA] shrink-0"
              />
              <span className="font-semibold leading-relaxed">
                أوافق على تفاصيل الفاتورة والإجمالي المذكور أعلاه (
                <strong className="text-[#0A58CA] tabular-nums">
                  {grandTotal.toLocaleString('ar-EG')} ج.م
                </strong>
                ) وأرغب في تأكيد الطلب.
              </span>
            </label>

            {formError && (
              <p className="text-xs font-bold text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                {formError}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting || !approvedInvoice}
              className="w-full h-12 rounded-xl bg-[#0A58CA] hover:bg-[#084298] disabled:opacity-55 text-white text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>
                {submitting
                  ? 'جاري تأكيد الفاتورة...'
                  : `تأكيد الفاتورة (${grandTotal.toLocaleString('ar-EG')} ج.م)`}
              </span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
