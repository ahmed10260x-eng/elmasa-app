import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  ADMIN_EMAIL,
  auth,
  db,
  ensureAnonymousUser,
  handleFirestoreError,
  normalizeUsername,
  OperationType,
} from '../firebase';
import { User } from 'firebase/auth';
import { decodeMeta, encodeMeta, titleWithBrand } from '../data/productMeta';
import {
  AdminAccount,
  AdminPermissions,
  AdminRole,
  CalculatorPricingConfig,
  canCustomerCancelOrder,
  CONTRACT_VERSION,
  CustomerAccount,
  DEFAULT_CALCULATOR_PRICING,
  DEFAULT_COMMISSION_RATE,
  DEFAULT_PARTNER_COMMISSION_RATE,
  extractBaseAndMarkup,
  generateRefCode,
  GovernorateOption,
  MerchantProduct,
  MerchantReview,
  OrderBid,
  OrderBidStatus,
  OrderTrackingInfo,
  Partner,
  PARTNER_AGREEMENT_VERSION,
  PartnerInvoice,
  PartnerInvoiceLine,
  PartnerSale,
  PartnerSaleStatus,
  PAYMENT_WALLET_NUMBER,
  PaymentProofStatus,
  ProductCategory,
  PublicOrder,
  RegistrationStatus,
  RequestSource,
  RequestStatus,
  ResolvedUserRole,
  ServiceRequest,
  STATUS_LABELS,
  STORE_ORDER_STATUS_LABELS,
  STORE_PAYMENT_METHOD_LABELS,
  StoreOrder,
  StoreOrderStatus,
  StoreOrderTracking,
  StorePaymentMethod,
  StorePaymentStatus,
  Technician,
  TechnicianReview,
  WHATSAPP_INTL,
} from '../data/services';

const REQUESTS_COLLECTION = 'service_requests';
const TRACKING_COLLECTION = 'order_tracking';
const PUBLIC_ORDERS_COLLECTION = 'public_orders';
const MERCHANT_PRODUCTS_COLLECTION = 'merchant_products';
const STORE_ORDERS_COLLECTION = 'store_orders';
const STORE_TRACKING_COLLECTION = 'store_order_tracking';
const MERCHANT_REVIEWS_COLLECTION = 'merchant_reviews';
const TECHNICIANS_COLLECTION = 'technicians';
const PARTNERS_COLLECTION = 'partners';
const PARTNER_SALES_COLLECTION = 'partner_sales';
const PARTNER_INVOICES_COLLECTION = 'partner_invoices';
const CUSTOMERS_COLLECTION = 'customers';
const REVIEWS_COLLECTION = 'technician_reviews';
const ADMINS_COLLECTION = 'admins';

export interface CreateRequestInput {
  id: string;
  referenceCode: string;
  customerName: string;
  phone: string;
  area: string;
  address: string;
  serviceId: string;
  serviceTitle: string;
  preferredDate: string;
  preferredSlot: string;
  notes: string;
  source: RequestSource;
  estimateSummary?: string;
}

export interface UpsertTechnicianInput {
  name: string;
  phone: string;
  nationalId?: string;
  username?: string;
  authUid?: string;
  accountActive?: boolean;
  specialty: string;
  governorate: GovernorateOption;
  yearsExperience?: number;
  available: boolean;
  registrationStatus: RegistrationStatus;
  commissionRate: number;
  contractAccepted: boolean;
}

export interface RegisterApplicantInput {
  name: string;
  phone: string;
  nationalId?: string;
  username?: string;
  authUid?: string;
  specialty: string;
  governorate: GovernorateOption;
  yearsExperience: number;
}

export interface UpdateOrderFinancialsInput {
  jobAmount: number;
  commissionRate: number;
  commissionPaid: boolean;
  paymentNote: string;
}

function clamp(value: string, maxLength: number): string {
  return value.trim().slice(0, maxLength);
}

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string') {
    return val;
  }
  return new Date().toISOString();
}

function normalizeDigits(input: string): string {
  return (input || '')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

function normalizePhoneForStorage(phone: string): string {
  return clamp(normalizeDigits(phone).replace(/[^0-9+\s-]/g, '').trim(), 20);
}

export function formatEgyptIntl(phone: string): string {
  let digits = normalizeDigits(phone).replace(/\D/g, '');
  if (digits.startsWith('0020') && digits.length >= 14) digits = digits.slice(2);
  if (digits.startsWith('20') && digits.length >= 12) return digits;
  if (digits.startsWith('01') && digits.length === 11) return `2${digits}`;
  if (/^1[0125][0-9]{8}$/.test(digits)) return `20${digits}`;
  return digits;
}

export function buildOrderMessage(
  req: Pick<
    ServiceRequest,
    | 'referenceCode'
    | 'serviceTitle'
    | 'customerName'
    | 'phone'
    | 'area'
    | 'address'
    | 'preferredDate'
    | 'preferredSlot'
    | 'notes'
    | 'estimateSummary'
  >
): string {
  const lines = [
    'السلام عليكم شركة الماسة للخدمات الفنية،',
    'تم تسجيل طلب خدمة جديد:',
    '',
    `رقم الطلب: ${req.referenceCode}`,
    `الخدمة: ${req.serviceTitle}`,
    `الاسم: ${req.customerName}`,
    `رقم الهاتف: ${req.phone}`,
    `المنطقة: ${req.area}`,
    `العنوان: ${req.address}`,
    `الموعد: ${req.preferredDate} - ${req.preferredSlot}`,
  ];

  if (req.estimateSummary) {
    lines.push(`التقدير المبدئي (تأسيس/تشطيب): ${req.estimateSummary}`);
  }
  if (req.notes && req.notes.trim().length > 0) {
    lines.push(`ملاحظات: ${req.notes.trim()}`);
  }

  return lines.join('\n');
}

export function buildWhatsAppOrderUrl(
  req: Pick<
    ServiceRequest,
    | 'referenceCode'
    | 'serviceTitle'
    | 'customerName'
    | 'phone'
    | 'area'
    | 'address'
    | 'preferredDate'
    | 'preferredSlot'
    | 'notes'
    | 'estimateSummary'
  >
): string {
  return `https://wa.me/${WHATSAPP_INTL}?text=${encodeURIComponent(
    buildOrderMessage(req)
  )}`;
}

export function buildWhatsAppDirectUrl(message?: string): string {
  const defaultMsg =
    message ??
    'السلام عليكم شركة الماسة للخدمات الفنية، أرغب في الاستفسار وتحديد الموعد والتكلفة.';
  return `https://wa.me/${WHATSAPP_INTL}?text=${encodeURIComponent(defaultMsg)}`;
}

/**
 * Opens WhatsApp without a fixed recipient so the customer can save their
 * reference code inside their own "You / Saved Messages" chat.
 */
export function buildSaveReferenceWhatsAppUrl(
  req: Pick<
    ServiceRequest,
    'referenceCode' | 'serviceTitle' | 'area' | 'preferredDate' | 'preferredSlot'
  >
): string {
  const lines = [
    '📌 بيانات طلبي — الماسة للخدمات الفنية',
    `الرقم المرجعي: ${req.referenceCode}`,
    `الخدمة: ${req.serviceTitle}`,
    `المنطقة: ${req.area}`,
    `الموعد: ${req.preferredDate} - ${req.preferredSlot}`,
    '',
    'احتفظ بهذا الرقم لمتابعة أو إلغاء الطلب من صفحة "متابعة الطلب".',
  ];
  return `https://wa.me/?text=${encodeURIComponent(lines.join('\n'))}`;
}

export function buildServiceInquiryWhatsAppUrl(serviceTitle: string): string {
  const msg = `السلام عليكم شركة الماسة للخدمات الفنية، أحتاج خدمة: ${serviceTitle}، وأرغب في تحديد الموعد والتكلفة.`;
  return `https://wa.me/${WHATSAPP_INTL}?text=${encodeURIComponent(msg)}`;
}

export function buildCustomerWhatsAppUrl(phone: string, req: ServiceRequest): string {
  const intl = formatEgyptIntl(phone);
  const techLine = req.assignedTechnicianName
    ? `\nتم توجيه الفني: ${req.assignedTechnicianName} (${req.assignedTechnicianPhone ?? ''})`
    : '';
  const text = encodeURIComponent(
    `مرحباً أ/ ${req.customerName}، نتواصل معكم من شركة الماسة للخدمات الفنية بخصوص طلبكم رقم ${req.referenceCode} (${req.serviceTitle}). حالة الطلب: ${STATUS_LABELS[req.status]}.${techLine}`
  );
  return `https://wa.me/${intl}?text=${text}`;
}

export function buildTechnicianDispatchWhatsAppUrl(
  technicianPhone: string,
  technicianName: string,
  req: ServiceRequest
): string {
  const intl = formatEgyptIntl(technicianPhone);
  const lines = [
    `مرحباً أ/ ${technicianName} — تكليف عمل جديد من إدارة الماسة للخدمات الفنية:`,
    '',
    `رقم الطلب: ${req.referenceCode}`,
    `الخدمة: ${req.serviceTitle}`,
    `اسم العميل: ${req.customerName}`,
    `رقم العميل: ${req.phone}`,
    `المنطقة: ${req.area}`,
    `العنوان: ${req.address}`,
    `الموعد المطلوب: ${req.preferredDate} - ${req.preferredSlot}`,
  ];
  if (req.estimateSummary) {
    lines.push(`التقدير المبدئي: ${req.estimateSummary}`);
  }
  if (req.notes && req.notes.trim().length > 0) {
    lines.push(`ملاحظات: ${req.notes.trim()}`);
  }
  lines.push('', 'يرجى تأكيد الاستلام والتواصل مع العميل.');
  return `https://wa.me/${intl}?text=${encodeURIComponent(lines.join('\n'))}`;
}

export function buildTechnicianStatementWhatsAppUrl(
  tech: Technician,
  summary: {
    completedCount: number;
    totalBilled: number;
    totalCommissionOwed: number;
    totalPaid: number;
    remaining: number;
  }
): string {
  const intl = formatEgyptIntl(tech.phone);
  const lines = [
    `كشف حساب مالي — شركة الماسة للخدمات الفنية`,
    `الفني: ${tech.name}`,
    `النسبة المتفق عليها للشركة: ${tech.commissionRate}%`,
    '',
    `عدد الطلبات المنفذة: ${summary.completedCount}`,
    `إجمالي قيمة الأعمال: ${summary.totalBilled.toLocaleString('ar-EG')} ج.م`,
    `إجمالي نسبة الشركة المستحقة: ${summary.totalCommissionOwed.toLocaleString('ar-EG')} ج.م`,
    `المسدد: ${summary.totalPaid.toLocaleString('ar-EG')} ج.م`,
    `المتبقي للسداد: ${summary.remaining.toLocaleString('ar-EG')} ج.م`,
    '',
    'يرجى مراجعة الكشف والتأكيد على التسوية.',
  ];
  return `https://wa.me/${intl}?text=${encodeURIComponent(lines.join('\n'))}`;
}

export function buildPlainWhatsAppUrl(phone: string, text: string): string {
  return `https://wa.me/${formatEgyptIntl(phone)}?text=${encodeURIComponent(text)}`;
}

export function buildAccountCredentialsWhatsAppUrl(
  phone: string,
  name: string,
  roleLabel: string,
  username: string,
  password: string
): string {
  const lines = [
    `مرحباً أ/ ${name}،`,
    `تم تفعيل حسابك (${roleLabel}) في تطبيق شركة الماسة للخدمات الفنية:`,
    '',
    `اسم المستخدم: ${username}`,
    `كلمة المرور: ${password}`,
    '',
    'احتفظ بالبيانات في مكان آمن ولا تشاركها مع أحد.',
  ];
  return `https://wa.me/${formatEgyptIntl(phone)}?text=${encodeURIComponent(lines.join('\n'))}`;
}

// Atomic creation of full booking + non-PII public order_tracking record
export async function saveServiceRequestToFirestore(
  input: CreateRequestInput
): Promise<ServiceRequest> {
  const cleanId = input.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  const refCode = clamp(input.referenceCode, 24);
  const reqPath = `${REQUESTS_COLLECTION}/${cleanId}`;

  const requestPayload: Record<string, unknown> = {
    referenceCode: refCode,
    customerName: clamp(input.customerName, 100),
    phone: clamp(input.phone, 20),
    area: clamp(input.area, 80),
    address: clamp(input.address, 250),
    serviceId: clamp(input.serviceId, 64),
    serviceTitle: clamp(input.serviceTitle, 140),
    preferredDate: clamp(input.preferredDate, 10),
    preferredSlot: clamp(input.preferredSlot, 60),
    notes: clamp(input.notes, 600),
    status: 'pending' as RequestStatus,
    source: input.source,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (input.estimateSummary && input.estimateSummary.trim().length > 0) {
    requestPayload.estimateSummary = clamp(input.estimateSummary, 200);
  }

  const user = await ensureAnonymousUser();
  const currentUid = user?.uid;
  if (currentUid && /^[a-zA-Z0-9_-]{1,128}$/.test(currentUid)) {
    requestPayload.customerUid = currentUid;
  }

  const trackingPayload = {
    referenceCode: refCode,
    serviceTitle: clamp(input.serviceTitle, 140),
    area: clamp(input.area, 80),
    preferredDate: clamp(input.preferredDate, 10),
    preferredSlot: clamp(input.preferredSlot, 60),
    status: 'pending' as RequestStatus,
    ratingSubmitted: false,
    updatedAt: serverTimestamp(),
  };

  const publicOrderPayload: Record<string, unknown> = {
    referenceCode: refCode,
    requestId: cleanId,
    serviceTitle: clamp(input.serviceTitle, 140),
    area: clamp(input.area, 80),
    preferredDate: clamp(input.preferredDate, 10),
    preferredSlot: clamp(input.preferredSlot, 60),
    notes: clamp(input.notes, 600),
    status: 'pending' as RequestStatus,
    bidsCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (input.estimateSummary && input.estimateSummary.trim().length > 0) {
    publicOrderPayload.estimateSummary = clamp(input.estimateSummary, 200);
  }

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, REQUESTS_COLLECTION, cleanId), requestPayload);
    batch.set(doc(db, TRACKING_COLLECTION, refCode), trackingPayload);
    batch.set(doc(db, PUBLIC_ORDERS_COLLECTION, refCode), publicOrderPayload);
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, reqPath);
  }

  return {
    id: cleanId,
    referenceCode: refCode,
    customerName: requestPayload.customerName as string,
    phone: requestPayload.phone as string,
    area: requestPayload.area as string,
    address: requestPayload.address as string,
    serviceId: requestPayload.serviceId as string,
    serviceTitle: requestPayload.serviceTitle as string,
    preferredDate: requestPayload.preferredDate as string,
    preferredSlot: requestPayload.preferredSlot as string,
    notes: requestPayload.notes as string,
    estimateSummary: requestPayload.estimateSummary as string | undefined,
    status: 'pending',
    source: input.source,
    customerUid: currentUid,
    createdAt: new Date().toISOString(),
    syncedToCloud: true,
  };
}

// Public exact-code tracking lookup (non-PII doc)
export async function fetchOrderTracking(
  referenceCode: string
): Promise<OrderTrackingInfo | null> {
  const code = referenceCode.trim().toUpperCase();
  if (!/^MS-[0-9]{4}-[0-9]{4,8}$/.test(code)) {
    return null;
  }
  const path = `${TRACKING_COLLECTION}/${code}`;
  try {
    const snap = await getDoc(doc(db, TRACKING_COLLECTION, code));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      referenceCode: String(data.referenceCode ?? code),
      serviceTitle: String(data.serviceTitle ?? ''),
      area: String(data.area ?? ''),
      preferredDate: String(data.preferredDate ?? ''),
      preferredSlot: String(data.preferredSlot ?? ''),
      status: (data.status as RequestStatus) ?? 'pending',
      assignedTechnicianId: data.assignedTechnicianId
        ? String(data.assignedTechnicianId)
        : undefined,
      assignedTechnicianAuthUid: data.assignedTechnicianAuthUid
        ? String(data.assignedTechnicianAuthUid)
        : undefined,
      assignedTechnicianName: data.assignedTechnicianName
        ? String(data.assignedTechnicianName)
        : undefined,
      acceptedBidId: data.acceptedBidId ? String(data.acceptedBidId) : undefined,
      agreedPrice:
        typeof data.agreedPrice === 'number' ? data.agreedPrice : undefined,
      acceptedByTech: Boolean(data.acceptedByTech),
      ratingSubmitted: Boolean(data.ratingSubmitted),
      updatedAt: toIsoString(data.updatedAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

// Atomic customer rating submission for a completed order
export async function submitTechnicianReview(input: {
  referenceCode: string;
  technicianId: string;
  technicianAuthUid?: string;
  technicianName: string;
  score: number;
  comment: string;
}): Promise<void> {
  const code = input.referenceCode.trim().toUpperCase();
  const path = `${REVIEWS_COLLECTION}/${code}`;
  const reviewPayload: Record<string, unknown> = {
    referenceCode: code,
    technicianId: clamp(input.technicianId, 128),
    technicianName: clamp(input.technicianName, 100),
    score: Math.min(5, Math.max(1, Math.round(input.score))),
    comment: clamp(input.comment, 400),
    createdAt: serverTimestamp(),
  };
  if (input.technicianAuthUid && input.technicianAuthUid.trim().length > 0) {
    reviewPayload.technicianAuthUid = clamp(input.technicianAuthUid, 128);
  }
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, REVIEWS_COLLECTION, code), reviewPayload);
    batch.update(doc(db, TRACKING_COLLECTION, code), {
      ratingSubmitted: true,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchAllServiceRequestsForAdmin(): Promise<ServiceRequest[]> {
  try {
    const q = query(
      collection(db, REQUESTS_COLLECTION),
      orderBy('createdAt', 'desc'),
      limit(150)
    );
    const snapshot = await getDocs(q);
    return snapshot.docs.map((docSnap) => {
      const data = docSnap.data();
      return {
        id: docSnap.id,
        referenceCode: String(data.referenceCode ?? ''),
        customerName: String(data.customerName ?? ''),
        phone: String(data.phone ?? ''),
        area: String(data.area ?? ''),
        address: String(data.address ?? ''),
        serviceId: String(data.serviceId ?? ''),
        serviceTitle: String(data.serviceTitle ?? ''),
        preferredDate: String(data.preferredDate ?? ''),
        preferredSlot: String(data.preferredSlot ?? ''),
        notes: String(data.notes ?? ''),
        estimateSummary: data.estimateSummary ? String(data.estimateSummary) : undefined,
        status: (data.status as RequestStatus) ?? 'pending',
        source: (data.source as RequestSource) ?? 'web',
        customerUid: data.customerUid ? String(data.customerUid) : undefined,
        assignedTechnicianId: data.assignedTechnicianId
          ? String(data.assignedTechnicianId)
          : undefined,
        assignedTechnicianAuthUid: data.assignedTechnicianAuthUid
          ? String(data.assignedTechnicianAuthUid)
          : undefined,
        assignedTechnicianName: data.assignedTechnicianName
          ? String(data.assignedTechnicianName)
          : undefined,
        assignedTechnicianPhone: data.assignedTechnicianPhone
          ? String(data.assignedTechnicianPhone)
          : undefined,
        jobAmount: typeof data.jobAmount === 'number' ? data.jobAmount : undefined,
        commissionRate:
          typeof data.commissionRate === 'number' ? data.commissionRate : undefined,
        companyShare:
          typeof data.companyShare === 'number' ? data.companyShare : undefined,
        commissionPaid:
          typeof data.commissionPaid === 'boolean' ? data.commissionPaid : false,
        paymentNote: data.paymentNote ? String(data.paymentNote) : '',
        acceptedByTech: Boolean(data.acceptedByTech),
        paymentProofData: data.paymentProofData
          ? String(data.paymentProofData)
          : undefined,
        paymentProofNote: data.paymentProofNote
          ? String(data.paymentProofNote)
          : '',
        paymentProofStatus:
          (data.paymentProofStatus as PaymentProofStatus) ?? 'none',
        createdAt: toIsoString(data.createdAt),
        updatedAt: data.updatedAt ? toIsoString(data.updatedAt) : undefined,
        syncedToCloud: true,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, REQUESTS_COLLECTION);
  }
}

export async function updateServiceRequestStatusInFirestore(
  order: ServiceRequest,
  status: RequestStatus
): Promise<void> {
  const path = `${REQUESTS_COLLECTION}/${order.id}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, REQUESTS_COLLECTION, order.id), {
      status,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, TRACKING_COLLECTION, order.referenceCode), {
      status,
      updatedAt: serverTimestamp(),
    });
    try {
      const pubRef = doc(db, PUBLIC_ORDERS_COLLECTION, order.referenceCode);
      const pubSnap = await getDoc(pubRef);
      if (pubSnap.exists()) {
        batch.update(pubRef, {
          status,
          updatedAt: serverTimestamp(),
        });
      }
    } catch {
      // Legacy orders may not have a public_orders doc
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function assignTechnicianToRequestInFirestore(
  order: ServiceRequest,
  technician: Technician | null,
  nextStatus: RequestStatus,
  agreedPrice?: number
): Promise<void> {
  const path = `${REQUESTS_COLLECTION}/${order.id}`;
  const reqUpdate: Record<string, unknown> = {
    assignedTechnicianId: technician ? clamp(technician.id, 128) : '',
    assignedTechnicianAuthUid: technician?.authUid
      ? clamp(technician.authUid, 128)
      : '',
    assignedTechnicianName: technician ? clamp(technician.name, 100) : '',
    assignedTechnicianPhone: technician ? clamp(technician.phone, 20) : '',
    status: nextStatus,
    updatedAt: serverTimestamp(),
  };

  if (technician && typeof order.commissionRate !== 'number') {
    reqUpdate.commissionRate = technician.commissionRate;
  }

  if (typeof agreedPrice === 'number' && agreedPrice > 0) {
    const rate = technician?.commissionRate ?? order.commissionRate ?? DEFAULT_COMMISSION_RATE;
    const clampedRate = Math.min(60, Math.max(0, rate));
    const { appShare: share } = extractBaseAndMarkup(agreedPrice, clampedRate);
    reqUpdate.jobAmount = agreedPrice;
    reqUpdate.commissionRate = clampedRate;
    reqUpdate.companyShare = share;
  }

  const trackingUpdate: Record<string, unknown> = {
    status: nextStatus,
    assignedTechnicianId: technician ? clamp(technician.id, 128) : '',
    assignedTechnicianAuthUid: technician?.authUid
      ? clamp(technician.authUid, 128)
      : '',
    assignedTechnicianName: technician ? clamp(technician.name, 100) : '',
    updatedAt: serverTimestamp(),
  };
  if (typeof agreedPrice === 'number' && agreedPrice > 0) {
    trackingUpdate.agreedPrice = agreedPrice;
  }

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, REQUESTS_COLLECTION, order.id), reqUpdate);
    batch.update(doc(db, TRACKING_COLLECTION, order.referenceCode), trackingUpdate);
    try {
      const pubRef = doc(db, PUBLIC_ORDERS_COLLECTION, order.referenceCode);
      const pubSnap = await getDoc(pubRef);
      if (pubSnap.exists()) {
        batch.update(pubRef, {
          status: nextStatus,
          updatedAt: serverTimestamp(),
        });
      }
    } catch {
      // Legacy orders may not have a public_orders doc
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateOrderFinancialsInFirestore(
  orderId: string,
  input: UpdateOrderFinancialsInput
): Promise<number> {
  const path = `${REQUESTS_COLLECTION}/${orderId}`;
  const amount = Math.max(0, Number(input.jobAmount) || 0);
  const rate = Math.min(60, Math.max(0, Number(input.commissionRate) || 0));
  const { appShare: companyShare } = extractBaseAndMarkup(amount, rate);

  try {
    await updateDoc(doc(db, REQUESTS_COLLECTION, orderId), {
      jobAmount: amount,
      commissionRate: rate,
      companyShare,
      commissionPaid: Boolean(input.commissionPaid),
      paymentNote: clamp(input.paymentNote, 200),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
  return companyShare;
}

export async function deleteServiceRequestFromFirestore(
  id: string,
  referenceCode: string
): Promise<void> {
  const path = `${REQUESTS_COLLECTION}/${id}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, REQUESTS_COLLECTION, id));
    if (/^MS-[0-9]{4}-[0-9]{4,8}$/.test(referenceCode)) {
      batch.delete(doc(db, TRACKING_COLLECTION, referenceCode));
      batch.delete(doc(db, PUBLIC_ORDERS_COLLECTION, referenceCode));
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// Public self-registration for technicians (must accept contract, defaults to pending_review)
export async function registerTechnicianApplicant(
  input: RegisterApplicantInput
): Promise<{ id: string }> {
  const cleanId = `tech_${Date.now()}_${Math.floor(100 + Math.random() * 900)}`;
  const path = `${TECHNICIANS_COLLECTION}/${cleanId}`;
  const payload: Record<string, unknown> = {
    name: clamp(input.name, 100),
    phone: clamp(input.phone, 20),
    specialty: clamp(input.specialty, 100),
    governorate: input.governorate,
    yearsExperience: Math.min(60, Math.max(0, Number(input.yearsExperience) || 0)),
    available: false,
    registrationStatus: 'pending_review' as RegistrationStatus,
    commissionRate: DEFAULT_COMMISSION_RATE,
    contractAccepted: true,
    contractVersion: CONTRACT_VERSION,
    avgRating: 0,
    ratingCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (input.nationalId && input.nationalId.trim().length > 0) {
    payload.nationalId = clamp(input.nationalId, 20);
  }
  if (input.username && input.username.trim().length >= 3) {
    payload.username = normalizeUsername(input.username).slice(0, 32);
  }
  if (input.authUid && input.authUid.trim().length > 0) {
    payload.authUid = clamp(input.authUid, 128);
    payload.accountActive = true;
  }

  try {
    await setDoc(doc(db, TECHNICIANS_COLLECTION, cleanId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return { id: cleanId };
}

function mapTechnicianDoc(id: string, data: Record<string, unknown>): Technician {
  return {
    id,
    name: String(data.name ?? ''),
    phone: String(data.phone ?? ''),
    nationalId: data.nationalId ? String(data.nationalId) : undefined,
    username: data.username ? String(data.username) : undefined,
    authUid: data.authUid ? String(data.authUid) : undefined,
    accountActive:
      typeof data.accountActive === 'boolean' ? data.accountActive : true,
    specialty: String(data.specialty ?? ''),
    governorate: (data.governorate as GovernorateOption) ?? 'الغربية والدقهلية',
    yearsExperience:
      typeof data.yearsExperience === 'number' ? data.yearsExperience : 0,
    available: Boolean(data.available),
    registrationStatus:
      (data.registrationStatus as RegistrationStatus) ?? 'approved',
    commissionRate:
      typeof data.commissionRate === 'number'
        ? data.commissionRate
        : DEFAULT_COMMISSION_RATE,
    contractAccepted: Boolean(data.contractAccepted),
    contractVersion: String(data.contractVersion ?? CONTRACT_VERSION),
    avgRating: typeof data.avgRating === 'number' ? data.avgRating : 0,
    ratingCount: typeof data.ratingCount === 'number' ? data.ratingCount : 0,
    createdAt: toIsoString(data.createdAt),
    updatedAt: data.updatedAt ? toIsoString(data.updatedAt) : undefined,
  };
}

export async function fetchAllTechnicians(): Promise<Technician[]> {
  try {
    const q = query(
      collection(db, TECHNICIANS_COLLECTION),
      orderBy('createdAt', 'desc'),
      limit(100)
    );
    const snapshot = await getDocs(q);
    return snapshot.docs.map((docSnap) =>
      mapTechnicianDoc(docSnap.id, docSnap.data())
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, TECHNICIANS_COLLECTION);
  }
}

export async function fetchTechnicianProfileByAuthUid(
  authUid: string
): Promise<Technician | null> {
  try {
    const q = query(
      collection(db, TECHNICIANS_COLLECTION),
      where('authUid', '==', authUid),
      limit(1)
    );
    const snapshot = await getDocs(q);
    if (snapshot.empty) return null;
    const docSnap = snapshot.docs[0];
    return mapTechnicianDoc(docSnap.id, docSnap.data());
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, TECHNICIANS_COLLECTION);
  }
}

export async function fetchOrdersForTechnician(
  authUid: string
): Promise<ServiceRequest[]> {
  try {
    const q = query(
      collection(db, REQUESTS_COLLECTION),
      where('assignedTechnicianAuthUid', '==', authUid),
      limit(100)
    );
    const snapshot = await getDocs(q);
    const rows = snapshot.docs.map((docSnap) => {
      const data = docSnap.data();
      return {
        id: docSnap.id,
        referenceCode: String(data.referenceCode ?? ''),
        customerName: String(data.customerName ?? ''),
        phone: String(data.phone ?? ''),
        area: String(data.area ?? ''),
        address: String(data.address ?? ''),
        serviceId: String(data.serviceId ?? ''),
        serviceTitle: String(data.serviceTitle ?? ''),
        preferredDate: String(data.preferredDate ?? ''),
        preferredSlot: String(data.preferredSlot ?? ''),
        notes: String(data.notes ?? ''),
        estimateSummary: data.estimateSummary ? String(data.estimateSummary) : undefined,
        status: (data.status as RequestStatus) ?? 'assigned',
        source: (data.source as RequestSource) ?? 'web',
        assignedTechnicianId: data.assignedTechnicianId
          ? String(data.assignedTechnicianId)
          : undefined,
        assignedTechnicianAuthUid: data.assignedTechnicianAuthUid
          ? String(data.assignedTechnicianAuthUid)
          : undefined,
        assignedTechnicianName: data.assignedTechnicianName
          ? String(data.assignedTechnicianName)
          : undefined,
        assignedTechnicianPhone: data.assignedTechnicianPhone
          ? String(data.assignedTechnicianPhone)
          : undefined,
        jobAmount: typeof data.jobAmount === 'number' ? data.jobAmount : undefined,
        commissionRate:
          typeof data.commissionRate === 'number' ? data.commissionRate : undefined,
        companyShare:
          typeof data.companyShare === 'number' ? data.companyShare : undefined,
        commissionPaid:
          typeof data.commissionPaid === 'boolean' ? data.commissionPaid : false,
        paymentNote: data.paymentNote ? String(data.paymentNote) : '',
        acceptedByTech: Boolean(data.acceptedByTech),
        paymentProofData: data.paymentProofData
          ? String(data.paymentProofData)
          : undefined,
        paymentProofNote: data.paymentProofNote
          ? String(data.paymentProofNote)
          : '',
        paymentProofStatus:
          (data.paymentProofStatus as PaymentProofStatus) ?? 'none',
        createdAt: toIsoString(data.createdAt),
        updatedAt: data.updatedAt ? toIsoString(data.updatedAt) : undefined,
        syncedToCloud: true,
      };
    });
    return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, REQUESTS_COLLECTION);
  }
}

export async function fetchReviewsForTechnician(
  authUid: string
): Promise<TechnicianReview[]> {
  try {
    const q = query(
      collection(db, REVIEWS_COLLECTION),
      where('technicianAuthUid', '==', authUid),
      limit(100)
    );
    const snapshot = await getDocs(q);
    const rows = snapshot.docs.map((docSnap) => {
      const data = docSnap.data();
      return {
        id: docSnap.id,
        referenceCode: String(data.referenceCode ?? docSnap.id),
        technicianId: String(data.technicianId ?? ''),
        technicianAuthUid: data.technicianAuthUid
          ? String(data.technicianAuthUid)
          : undefined,
        technicianName: String(data.technicianName ?? ''),
        score: Number(data.score ?? 0),
        comment: String(data.comment ?? ''),
        createdAt: toIsoString(data.createdAt),
      };
    });
    return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, REVIEWS_COLLECTION);
  }
}

export async function toggleTechnicianOwnAvailability(
  technicianId: string,
  available: boolean
): Promise<void> {
  const path = `${TECHNICIANS_COLLECTION}/${technicianId}`;
  try {
    await updateDoc(doc(db, TECHNICIANS_COLLECTION, technicianId), {
      available,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createTechnicianInFirestore(
  input: UpsertTechnicianInput
): Promise<Technician> {
  const cleanId = `tech_${Date.now()}_${Math.floor(100 + Math.random() * 900)}`;
  const path = `${TECHNICIANS_COLLECTION}/${cleanId}`;
  const payload: Record<string, unknown> = {
    name: clamp(input.name, 100),
    phone: clamp(input.phone, 20),
    specialty: clamp(input.specialty, 100),
    governorate: input.governorate,
    yearsExperience: Math.min(60, Math.max(0, Number(input.yearsExperience) || 0)),
    available: Boolean(input.available),
    registrationStatus: input.registrationStatus,
    commissionRate: Math.min(60, Math.max(0, Number(input.commissionRate) || 0)),
    contractAccepted: Boolean(input.contractAccepted),
    contractVersion: CONTRACT_VERSION,
    avgRating: 0,
    ratingCount: 0,
    accountActive: input.accountActive ?? true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (input.nationalId && input.nationalId.trim().length > 0) {
    payload.nationalId = clamp(input.nationalId, 20);
  }
  if (input.username && input.username.trim().length >= 3) {
    payload.username = normalizeUsername(input.username).slice(0, 32);
  }
  if (input.authUid && input.authUid.trim().length > 0) {
    payload.authUid = clamp(input.authUid, 128);
  }

  try {
    await setDoc(doc(db, TECHNICIANS_COLLECTION, cleanId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return {
    id: cleanId,
    name: payload.name as string,
    phone: payload.phone as string,
    nationalId: payload.nationalId as string | undefined,
    username: payload.username as string | undefined,
    authUid: payload.authUid as string | undefined,
    accountActive: payload.accountActive as boolean,
    specialty: payload.specialty as string,
    governorate: payload.governorate as GovernorateOption,
    yearsExperience: payload.yearsExperience as number,
    available: payload.available as boolean,
    registrationStatus: payload.registrationStatus as RegistrationStatus,
    commissionRate: payload.commissionRate as number,
    contractAccepted: payload.contractAccepted as boolean,
    contractVersion: CONTRACT_VERSION,
    avgRating: 0,
    ratingCount: 0,
    createdAt: new Date().toISOString(),
  };
}

export async function updateTechnicianInFirestore(
  id: string,
  input: UpsertTechnicianInput
): Promise<void> {
  const path = `${TECHNICIANS_COLLECTION}/${id}`;
  const payload: Record<string, unknown> = {
    name: clamp(input.name, 100),
    phone: clamp(input.phone, 20),
    specialty: clamp(input.specialty, 100),
    governorate: input.governorate,
    yearsExperience: Math.min(60, Math.max(0, Number(input.yearsExperience) || 0)),
    available: Boolean(input.available),
    registrationStatus: input.registrationStatus,
    commissionRate: Math.min(60, Math.max(0, Number(input.commissionRate) || 0)),
    contractAccepted: Boolean(input.contractAccepted),
    contractVersion: CONTRACT_VERSION,
    accountActive: input.accountActive ?? true,
    updatedAt: serverTimestamp(),
  };
  if (input.nationalId && input.nationalId.trim().length > 0) {
    payload.nationalId = clamp(input.nationalId, 20);
  }
  if (input.username && input.username.trim().length >= 3) {
    payload.username = normalizeUsername(input.username).slice(0, 32);
  }
  if (input.authUid && input.authUid.trim().length > 0) {
    payload.authUid = clamp(input.authUid, 128);
  }
  try {
    await updateDoc(doc(db, TECHNICIANS_COLLECTION, id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTechnicianFromFirestore(id: string): Promise<void> {
  const path = `${TECHNICIANS_COLLECTION}/${id}`;
  try {
    await deleteDoc(doc(db, TECHNICIANS_COLLECTION, id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchAllReviewsForAdmin(): Promise<TechnicianReview[]> {
  try {
    const q = query(
      collection(db, REVIEWS_COLLECTION),
      orderBy('createdAt', 'desc'),
      limit(100)
    );
    const snapshot = await getDocs(q);
    return snapshot.docs.map((docSnap) => {
      const data = docSnap.data();
      return {
        id: docSnap.id,
        referenceCode: String(data.referenceCode ?? docSnap.id),
        technicianId: String(data.technicianId ?? ''),
        technicianAuthUid: data.technicianAuthUid
          ? String(data.technicianAuthUid)
          : undefined,
        technicianName: String(data.technicianName ?? ''),
        score: Number(data.score ?? 0),
        comment: String(data.comment ?? ''),
        createdAt: toIsoString(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, REVIEWS_COLLECTION);
  }
}

// =====================================
// Admin Accounts (Super Admin & Sub-Admins)
// =====================================

function mapAdminDoc(uid: string, data: Record<string, unknown>): AdminAccount {
  const perms = (data.permissions as Partial<AdminPermissions> | undefined) ?? {};
  return {
    uid,
    username: String(data.username ?? ''),
    displayName: String(data.displayName ?? ''),
    phone: String(data.phone ?? ''),
    role: data.role === 'super_admin' ? 'super_admin' : 'sub_admin',
    active: Boolean(data.active),
    permissions: {
      orders: Boolean(perms.orders),
      technicians: Boolean(perms.technicians),
      finance: Boolean(perms.finance),
      partners: Boolean(perms.partners),
    },
    createdAt: toIsoString(data.createdAt),
    updatedAt: data.updatedAt ? toIsoString(data.updatedAt) : undefined,
  };
}

export async function fetchAdminAccountByUid(
  uid: string
): Promise<AdminAccount | null> {
  const path = `${ADMINS_COLLECTION}/${uid}`;
  try {
    const snap = await getDoc(doc(db, ADMINS_COLLECTION, uid));
    if (!snap.exists()) return null;
    return mapAdminDoc(snap.id, snap.data());
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function fetchAllAdminAccounts(): Promise<AdminAccount[]> {
  try {
    const q = query(
      collection(db, ADMINS_COLLECTION),
      orderBy('createdAt', 'desc'),
      limit(100)
    );
    const snapshot = await getDocs(q);
    return snapshot.docs.map((docSnap) => mapAdminDoc(docSnap.id, docSnap.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, ADMINS_COLLECTION);
  }
}

export async function createAdminAccountInFirestore(input: {
  uid: string;
  username: string;
  displayName: string;
  phone: string;
  role: AdminRole;
  permissions: AdminPermissions;
}): Promise<AdminAccount> {
  const cleanUid = clamp(input.uid, 128);
  const cleanUsername = normalizeUsername(input.username).slice(0, 32);
  const path = `${ADMINS_COLLECTION}/${cleanUid}`;
  const payload = {
    username: cleanUsername,
    displayName: clamp(input.displayName, 100),
    phone: clamp(input.phone, 20),
    role: input.role,
    active: true,
    permissions: {
      orders: Boolean(input.permissions.orders),
      technicians: Boolean(input.permissions.technicians),
      finance: Boolean(input.permissions.finance),
      partners: Boolean(input.permissions.partners),
    },
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, ADMINS_COLLECTION, cleanUid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return {
    uid: cleanUid,
    username: cleanUsername,
    displayName: payload.displayName,
    phone: payload.phone,
    role: input.role,
    active: true,
    permissions: payload.permissions,
    createdAt: new Date().toISOString(),
  };
}

export async function updateAdminAccountInFirestore(
  uid: string,
  patch: {
    displayName: string;
    phone: string;
    role: AdminRole;
    active: boolean;
    permissions: AdminPermissions;
  }
): Promise<void> {
  const path = `${ADMINS_COLLECTION}/${uid}`;
  try {
    await updateDoc(doc(db, ADMINS_COLLECTION, uid), {
      displayName: clamp(patch.displayName, 100),
      phone: clamp(patch.phone, 20),
      role: patch.role,
      active: Boolean(patch.active),
      permissions: {
        orders: Boolean(patch.permissions.orders),
        technicians: Boolean(patch.permissions.technicians),
        finance: Boolean(patch.permissions.finance),
        partners: Boolean(patch.permissions.partners),
      },
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteAdminAccountFromFirestore(uid: string): Promise<void> {
  const path = `${ADMINS_COLLECTION}/${uid}`;
  try {
    await deleteDoc(doc(db, ADMINS_COLLECTION, uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// =====================================
// Partners (Plumbing Shops & Showrooms)
// =====================================

export interface UpsertPartnerInput {
  shopName: string;
  ownerName: string;
  phone: string;
  address: string;
  governorate: GovernorateOption;
  commercialReg?: string;
  username?: string;
  authUid?: string;
  accountActive?: boolean;
  registrationStatus: RegistrationStatus;
  commissionRate: number;
  agreementAccepted: boolean;
}

export interface RegisterPartnerInput {
  shopName: string;
  ownerName: string;
  phone: string;
  address: string;
  governorate: GovernorateOption;
  commercialReg?: string;
  username?: string;
  authUid?: string;
}

function mapPartnerDoc(id: string, data: Record<string, unknown>): Partner {
  return {
    id,
    shopName: String(data.shopName ?? ''),
    ownerName: String(data.ownerName ?? ''),
    phone: String(data.phone ?? ''),
    address: String(data.address ?? ''),
    governorate: (data.governorate as GovernorateOption) ?? 'الغربية والدقهلية',
    commercialReg: data.commercialReg ? String(data.commercialReg) : undefined,
    username: data.username ? String(data.username) : undefined,
    authUid: data.authUid ? String(data.authUid) : undefined,
    accountActive:
      typeof data.accountActive === 'boolean' ? data.accountActive : true,
    registrationStatus:
      (data.registrationStatus as RegistrationStatus) ?? 'pending_review',
    commissionRate:
      typeof data.commissionRate === 'number'
        ? data.commissionRate
        : DEFAULT_PARTNER_COMMISSION_RATE,
    agreementAccepted: Boolean(data.agreementAccepted),
    agreementVersion: String(data.agreementVersion ?? PARTNER_AGREEMENT_VERSION),
    createdAt: toIsoString(data.createdAt),
    updatedAt: data.updatedAt ? toIsoString(data.updatedAt) : undefined,
  };
}

function mapPartnerSaleDoc(id: string, data: Record<string, unknown>): PartnerSale {
  return {
    id,
    referenceCode: String(data.referenceCode ?? ''),
    partnerId: String(data.partnerId ?? ''),
    partnerAuthUid: data.partnerAuthUid ? String(data.partnerAuthUid) : undefined,
    shopName: String(data.shopName ?? ''),
    ownerName: String(data.ownerName ?? ''),
    customerName: String(data.customerName ?? ''),
    invoiceRef: data.invoiceRef ? String(data.invoiceRef) : undefined,
    description: String(data.description ?? ''),
    saleDate: String(data.saleDate ?? ''),
    saleAmount: Number(data.saleAmount ?? 0),
    commissionRate: Number(data.commissionRate ?? DEFAULT_PARTNER_COMMISSION_RATE),
    companyShare: Number(data.companyShare ?? 0),
    status: (data.status as PartnerSaleStatus) ?? 'pending_approval',
    adminNote: data.adminNote ? String(data.adminNote) : '',
    createdAt: toIsoString(data.createdAt),
    updatedAt: data.updatedAt ? toIsoString(data.updatedAt) : undefined,
  };
}

export function buildPartnerStatementWhatsAppUrl(
  partner: Partner,
  summary: {
    approvedCount: number;
    totalSales: number;
    totalApprovedCommission: number;
    totalPaid: number;
    remaining: number;
  }
): string {
  const lines = [
    'كشف حساب مبيعات الشراكة — شركة الماسة للخدمات الفنية',
    `المعرض / المحل: ${partner.shopName}`,
    `المالك: أ/ ${partner.ownerName}`,
    `نسبة الشركة المتفق عليها: ${partner.commissionRate}%`,
    '',
    `عدد العمليات المعتمدة: ${summary.approvedCount}`,
    `إجمالي المبيعات المعتمدة: ${summary.totalSales.toLocaleString('ar-EG')} ج.م`,
    `إجمالي عمولة الشركة: ${summary.totalApprovedCommission.toLocaleString('ar-EG')} ج.م`,
    `المسدد: ${summary.totalPaid.toLocaleString('ar-EG')} ج.م`,
    `المتبقي للسداد: ${summary.remaining.toLocaleString('ar-EG')} ج.م`,
    '',
    'يرجى مراجعة الكشف وتأكيد التسوية.',
  ];
  return `https://wa.me/${formatEgyptIntl(partner.phone)}?text=${encodeURIComponent(lines.join('\n'))}`;
}

export async function registerPartnerApplicant(
  input: RegisterPartnerInput
): Promise<{ id: string }> {
  const cleanId = `prt_${Date.now()}_${Math.floor(100 + Math.random() * 900)}`;
  const path = `${PARTNERS_COLLECTION}/${cleanId}`;
  const payload: Record<string, unknown> = {
    shopName: clamp(input.shopName, 120),
    ownerName: clamp(input.ownerName, 100),
    phone: clamp(input.phone, 20),
    address: clamp(input.address, 220),
    governorate: input.governorate,
    registrationStatus: 'pending_review' as RegistrationStatus,
    commissionRate: DEFAULT_PARTNER_COMMISSION_RATE,
    agreementAccepted: true,
    agreementVersion: PARTNER_AGREEMENT_VERSION,
    accountActive: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (input.commercialReg && input.commercialReg.trim().length > 0) {
    payload.commercialReg = clamp(input.commercialReg, 40);
  }
  if (input.username && input.username.trim().length >= 3) {
    payload.username = normalizeUsername(input.username).slice(0, 32);
  }
  if (input.authUid && input.authUid.trim().length > 0) {
    payload.authUid = clamp(input.authUid, 128);
  }

  try {
    await setDoc(doc(db, PARTNERS_COLLECTION, cleanId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
  return { id: cleanId };
}

export async function fetchAllPartners(): Promise<Partner[]> {
  try {
    const q = query(
      collection(db, PARTNERS_COLLECTION),
      orderBy('createdAt', 'desc'),
      limit(100)
    );
    const snapshot = await getDocs(q);
    return snapshot.docs.map((docSnap) => mapPartnerDoc(docSnap.id, docSnap.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, PARTNERS_COLLECTION);
  }
}

export async function fetchPartnerProfileByAuthUid(
  authUid: string
): Promise<Partner | null> {
  try {
    const q = query(
      collection(db, PARTNERS_COLLECTION),
      where('authUid', '==', authUid),
      limit(1)
    );
    const snapshot = await getDocs(q);
    if (snapshot.empty) return null;
    const docSnap = snapshot.docs[0];
    return mapPartnerDoc(docSnap.id, docSnap.data());
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, PARTNERS_COLLECTION);
  }
}

export async function createPartnerInFirestore(
  input: UpsertPartnerInput
): Promise<Partner> {
  const cleanId = `prt_${Date.now()}_${Math.floor(100 + Math.random() * 900)}`;
  const path = `${PARTNERS_COLLECTION}/${cleanId}`;
  const payload: Record<string, unknown> = {
    shopName: clamp(input.shopName, 120),
    ownerName: clamp(input.ownerName, 100),
    phone: clamp(input.phone, 20),
    address: clamp(input.address, 220),
    governorate: input.governorate,
    registrationStatus: input.registrationStatus,
    commissionRate: Math.min(50, Math.max(0, Number(input.commissionRate) || 0)),
    agreementAccepted: Boolean(input.agreementAccepted),
    agreementVersion: PARTNER_AGREEMENT_VERSION,
    accountActive: input.accountActive ?? true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (input.commercialReg && input.commercialReg.trim().length > 0) {
    payload.commercialReg = clamp(input.commercialReg, 40);
  }
  if (input.username && input.username.trim().length >= 3) {
    payload.username = normalizeUsername(input.username).slice(0, 32);
  }
  if (input.authUid && input.authUid.trim().length > 0) {
    payload.authUid = clamp(input.authUid, 128);
  }

  try {
    await setDoc(doc(db, PARTNERS_COLLECTION, cleanId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return {
    id: cleanId,
    shopName: payload.shopName as string,
    ownerName: payload.ownerName as string,
    phone: payload.phone as string,
    address: payload.address as string,
    governorate: payload.governorate as GovernorateOption,
    commercialReg: payload.commercialReg as string | undefined,
    username: payload.username as string | undefined,
    authUid: payload.authUid as string | undefined,
    accountActive: payload.accountActive as boolean,
    registrationStatus: payload.registrationStatus as RegistrationStatus,
    commissionRate: payload.commissionRate as number,
    agreementAccepted: payload.agreementAccepted as boolean,
    agreementVersion: PARTNER_AGREEMENT_VERSION,
    createdAt: new Date().toISOString(),
  };
}

export async function updatePartnerInFirestore(
  id: string,
  input: UpsertPartnerInput
): Promise<void> {
  const path = `${PARTNERS_COLLECTION}/${id}`;
  const payload: Record<string, unknown> = {
    shopName: clamp(input.shopName, 120),
    ownerName: clamp(input.ownerName, 100),
    phone: clamp(input.phone, 20),
    address: clamp(input.address, 220),
    governorate: input.governorate,
    registrationStatus: input.registrationStatus,
    commissionRate: Math.min(50, Math.max(0, Number(input.commissionRate) || 0)),
    agreementAccepted: Boolean(input.agreementAccepted),
    agreementVersion: PARTNER_AGREEMENT_VERSION,
    accountActive: input.accountActive ?? true,
    updatedAt: serverTimestamp(),
  };
  if (input.commercialReg && input.commercialReg.trim().length > 0) {
    payload.commercialReg = clamp(input.commercialReg, 40);
  }
  if (input.username && input.username.trim().length >= 3) {
    payload.username = normalizeUsername(input.username).slice(0, 32);
  }
  if (input.authUid && input.authUid.trim().length > 0) {
    payload.authUid = clamp(input.authUid, 128);
  }

  try {
    await updateDoc(doc(db, PARTNERS_COLLECTION, id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deletePartnerFromFirestore(id: string): Promise<void> {
  const path = `${PARTNERS_COLLECTION}/${id}`;
  try {
    await deleteDoc(doc(db, PARTNERS_COLLECTION, id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createPartnerSale(input: {
  partner: Partner;
  customerName: string;
  invoiceRef?: string;
  description: string;
  saleDate: string;
  saleAmount: number;
  status?: PartnerSaleStatus;
}): Promise<PartnerSale> {
  const referenceCode = generateRefCode('PT');
  const suffix = referenceCode.split('-')[2] ?? String(Math.floor(100000 + Math.random() * 900000));
  const saleId = `ps_${Date.now()}_${suffix}`;
  const path = `${PARTNER_SALES_COLLECTION}/${saleId}`;
  const amount = Math.max(0, Math.min(10000000, Number(input.saleAmount) || 0));
  const rate = Math.min(50, Math.max(0, input.partner.commissionRate));
  const { appShare: companyShare } = extractBaseAndMarkup(amount, rate);
  const status: PartnerSaleStatus = input.status ?? 'pending_approval';

  const payload: Record<string, unknown> = {
    referenceCode,
    partnerId: input.partner.id,
    shopName: clamp(input.partner.shopName, 120),
    ownerName: clamp(input.partner.ownerName, 100),
    customerName: clamp(input.customerName, 100),
    description: clamp(input.description, 400),
    saleDate: clamp(input.saleDate, 10),
    saleAmount: amount,
    commissionRate: rate,
    companyShare,
    status,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (input.partner.authUid) {
    payload.partnerAuthUid = clamp(input.partner.authUid, 128);
  }
  if (input.invoiceRef && input.invoiceRef.trim().length > 0) {
    payload.invoiceRef = clamp(input.invoiceRef, 60);
  }

  try {
    await setDoc(doc(db, PARTNER_SALES_COLLECTION, saleId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return {
    id: saleId,
    referenceCode,
    partnerId: input.partner.id,
    partnerAuthUid: input.partner.authUid,
    shopName: input.partner.shopName,
    ownerName: input.partner.ownerName,
    customerName: payload.customerName as string,
    invoiceRef: payload.invoiceRef as string | undefined,
    description: payload.description as string,
    saleDate: payload.saleDate as string,
    saleAmount: amount,
    commissionRate: rate,
    companyShare,
    status,
    createdAt: new Date().toISOString(),
  };
}

export async function fetchAllPartnerSalesForAdmin(): Promise<PartnerSale[]> {
  try {
    const q = query(
      collection(db, PARTNER_SALES_COLLECTION),
      orderBy('createdAt', 'desc'),
      limit(150)
    );
    const snapshot = await getDocs(q);
    return snapshot.docs.map((docSnap) =>
      mapPartnerSaleDoc(docSnap.id, docSnap.data())
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, PARTNER_SALES_COLLECTION);
  }
}

export async function fetchSalesForPartner(authUid: string): Promise<PartnerSale[]> {
  try {
    const q = query(
      collection(db, PARTNER_SALES_COLLECTION),
      where('partnerAuthUid', '==', authUid),
      limit(100)
    );
    const snapshot = await getDocs(q);
    const rows = snapshot.docs.map((docSnap) =>
      mapPartnerSaleDoc(docSnap.id, docSnap.data())
    );
    return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, PARTNER_SALES_COLLECTION);
  }
}

export async function updatePartnerSaleStatusInFirestore(
  saleId: string,
  patch: {
    status: PartnerSaleStatus;
    adminNote?: string;
    saleAmount?: number;
    commissionRate?: number;
  }
): Promise<number | undefined> {
  const path = `${PARTNER_SALES_COLLECTION}/${saleId}`;
  const updatePayload: Record<string, unknown> = {
    status: patch.status,
    updatedAt: serverTimestamp(),
  };
  if (typeof patch.adminNote === 'string') {
    updatePayload.adminNote = clamp(patch.adminNote, 250);
  }
  let nextShare: number | undefined;
  if (
    typeof patch.saleAmount === 'number' &&
    typeof patch.commissionRate === 'number'
  ) {
    const amt = Math.max(0, Math.min(10000000, patch.saleAmount));
    const rate = Math.max(0, Math.min(50, patch.commissionRate));
    nextShare = extractBaseAndMarkup(amt, rate).appShare;
    updatePayload.saleAmount = amt;
    updatePayload.commissionRate = rate;
    updatePayload.companyShare = nextShare;
  }

  try {
    await updateDoc(doc(db, PARTNER_SALES_COLLECTION, saleId), updatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
  return nextShare;
}

export async function deletePartnerSaleFromFirestore(saleId: string): Promise<void> {
  const path = `${PARTNER_SALES_COLLECTION}/${saleId}`;
  try {
    await deleteDoc(doc(db, PARTNER_SALES_COLLECTION, saleId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// =====================================
// Registered Customer Accounts
// =====================================

export async function createCustomerAccountInFirestore(input: {
  uid: string;
  username: string;
  name: string;
  phone: string;
  area: string;
  address: string;
  email?: string;
  authProvider?: 'password' | 'google';
}): Promise<CustomerAccount> {
  const cleanUid = clamp(input.uid, 128);
  const cleanUsername = normalizeUsername(input.username).slice(0, 32);
  const path = `${CUSTOMERS_COLLECTION}/${cleanUid}`;
  const payload: Record<string, unknown> = {
    username: cleanUsername,
    name: clamp(input.name, 100),
    phone: clamp(input.phone, 20),
    area: clamp(input.area, 80),
    address: clamp(input.address, 220),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (input.email && input.email.trim().length > 0) {
    payload.email = clamp(input.email, 120);
  }
  if (input.authProvider === 'google' || input.authProvider === 'password') {
    payload.authProvider = input.authProvider;
  }

  try {
    await setDoc(doc(db, CUSTOMERS_COLLECTION, cleanUid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return {
    uid: cleanUid,
    username: cleanUsername,
    name: payload.name as string,
    phone: payload.phone as string,
    area: payload.area as string,
    address: payload.address as string,
    email: payload.email ? (payload.email as string) : undefined,
    authProvider: payload.authProvider as 'password' | 'google' | undefined,
    createdAt: new Date().toISOString(),
  };
}

export async function fetchCustomerAccountByUid(
  uid: string
): Promise<CustomerAccount | null> {
  const path = `${CUSTOMERS_COLLECTION}/${uid}`;
  try {
    const snap = await getDoc(doc(db, CUSTOMERS_COLLECTION, uid));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      uid: snap.id,
      username: String(data.username ?? ''),
      name: String(data.name ?? ''),
      phone: String(data.phone ?? ''),
      area: String(data.area ?? ''),
      address: String(data.address ?? ''),
      email: data.email ? String(data.email) : undefined,
      authProvider:
        data.authProvider === 'google' || data.authProvider === 'password'
          ? data.authProvider
          : undefined,
      createdAt: toIsoString(data.createdAt),
      updatedAt: data.updatedAt ? toIsoString(data.updatedAt) : undefined,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function fetchOrdersForCustomer(
  customerUid: string
): Promise<ServiceRequest[]> {
  try {
    const q = query(
      collection(db, REQUESTS_COLLECTION),
      where('customerUid', '==', customerUid),
      limit(100)
    );
    const snapshot = await getDocs(q);
    const rows = snapshot.docs.map((docSnap) => {
      const data = docSnap.data();
      return {
        id: docSnap.id,
        referenceCode: String(data.referenceCode ?? ''),
        customerName: String(data.customerName ?? ''),
        phone: String(data.phone ?? ''),
        area: String(data.area ?? ''),
        address: String(data.address ?? ''),
        serviceId: String(data.serviceId ?? ''),
        serviceTitle: String(data.serviceTitle ?? ''),
        preferredDate: String(data.preferredDate ?? ''),
        preferredSlot: String(data.preferredSlot ?? ''),
        notes: String(data.notes ?? ''),
        estimateSummary: data.estimateSummary ? String(data.estimateSummary) : undefined,
        status: (data.status as RequestStatus) ?? 'pending',
        source: (data.source as RequestSource) ?? 'web',
        customerUid: data.customerUid ? String(data.customerUid) : undefined,
        assignedTechnicianId: data.assignedTechnicianId
          ? String(data.assignedTechnicianId)
          : undefined,
        assignedTechnicianName: data.assignedTechnicianName
          ? String(data.assignedTechnicianName)
          : undefined,
        assignedTechnicianPhone: data.assignedTechnicianPhone
          ? String(data.assignedTechnicianPhone)
          : undefined,
        acceptedByTech: Boolean(data.acceptedByTech),
        createdAt: toIsoString(data.createdAt),
        updatedAt: data.updatedAt ? toIsoString(data.updatedAt) : undefined,
        syncedToCloud: true,
      };
    });
    return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, REQUESTS_COLLECTION);
  }
}

export function subscribeOrdersForCustomer(
  customerUid: string,
  onData: (orders: ServiceRequest[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const q = query(
    collection(db, REQUESTS_COLLECTION),
    where('customerUid', '==', customerUid),
    limit(100)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const rows = snapshot.docs.map((docSnap) => {
        const data = docSnap.data();
        return {
          id: docSnap.id,
          referenceCode: String(data.referenceCode ?? ''),
          customerName: String(data.customerName ?? ''),
          phone: String(data.phone ?? ''),
          area: String(data.area ?? ''),
          address: String(data.address ?? ''),
          serviceId: String(data.serviceId ?? ''),
          serviceTitle: String(data.serviceTitle ?? ''),
          preferredDate: String(data.preferredDate ?? ''),
          preferredSlot: String(data.preferredSlot ?? ''),
          notes: String(data.notes ?? ''),
          estimateSummary: data.estimateSummary ? String(data.estimateSummary) : undefined,
          status: (data.status as RequestStatus) ?? 'pending',
          source: (data.source as RequestSource) ?? 'web',
          customerUid: data.customerUid ? String(data.customerUid) : undefined,
          assignedTechnicianId: data.assignedTechnicianId
            ? String(data.assignedTechnicianId)
            : undefined,
          assignedTechnicianName: data.assignedTechnicianName
            ? String(data.assignedTechnicianName)
            : undefined,
          assignedTechnicianPhone: data.assignedTechnicianPhone
            ? String(data.assignedTechnicianPhone)
            : undefined,
          acceptedByTech: Boolean(data.acceptedByTech),
          createdAt: toIsoString(data.createdAt),
          updatedAt: data.updatedAt ? toIsoString(data.updatedAt) : undefined,
          syncedToCloud: true,
        };
      });
      onData(rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
    },
    (err) => onError?.(err)
  );
}

/**
 * Verifies ownership of an order by exact referenceCode strictly scoped
 * to the currently authenticated UID (registered or anonymous).
 * Never queries or reveals orders by phone number.
 */
export async function fetchOwnedOrderByRefCode(
  referenceCode: string,
  customerUid: string
): Promise<ServiceRequest | null> {
  const cleanCode = referenceCode.trim().toUpperCase();
  if (!/^MS-[0-9]{4}-[0-9]{4,8}$/.test(cleanCode) || !customerUid) {
    return null;
  }
  const orders = await fetchOrdersForCustomer(customerUid);
  return orders.find((o) => o.referenceCode.toUpperCase() === cleanCode) ?? null;
}

// =====================================
// Unified Role Resolver (Single Sign-In)
// =====================================

export async function resolveUserRole(user: User): Promise<ResolvedUserRole> {
  if (user.isAnonymous) {
    return { kind: 'unknown' };
  }

  if (
    user.emailVerified &&
    user.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase()
  ) {
    return { kind: 'admin' };
  }

  const admin = await fetchAdminAccountByUid(user.uid).catch(() => null);
  if (admin && admin.active) {
    return { kind: 'admin' };
  }

  const tech = await fetchTechnicianProfileByAuthUid(user.uid).catch(() => null);
  if (tech) {
    return { kind: 'technician', profile: tech };
  }

  const partner = await fetchPartnerProfileByAuthUid(user.uid).catch(() => null);
  if (partner) {
    return { kind: 'partner', profile: partner };
  }

  const customer = await fetchCustomerAccountByUid(user.uid).catch(() => null);
  if (customer) {
    return { kind: 'customer', profile: customer };
  }

  return { kind: 'unknown' };
}

// =====================================
// Open Order Board & Technician Bidding
// =====================================

function mapPublicOrderDoc(data: Record<string, unknown>, fallbackRef: string): PublicOrder {
  return {
    referenceCode: String(data.referenceCode ?? fallbackRef),
    requestId: String(data.requestId ?? ''),
    serviceTitle: String(data.serviceTitle ?? ''),
    area: String(data.area ?? ''),
    preferredDate: String(data.preferredDate ?? ''),
    preferredSlot: String(data.preferredSlot ?? ''),
    notes: String(data.notes ?? ''),
    estimateSummary: data.estimateSummary ? String(data.estimateSummary) : undefined,
    status: (data.status as RequestStatus) ?? 'pending',
    bidsCount: typeof data.bidsCount === 'number' ? data.bidsCount : 0,
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

function mapOrderBidDoc(id: string, data: Record<string, unknown>): OrderBid {
  return {
    id,
    referenceCode: String(data.referenceCode ?? ''),
    requestId: String(data.requestId ?? ''),
    technicianId: String(data.technicianId ?? ''),
    technicianAuthUid: String(data.technicianAuthUid ?? ''),
    technicianName: String(data.technicianName ?? ''),
    specialty: String(data.specialty ?? ''),
    avgRating: typeof data.avgRating === 'number' ? data.avgRating : 0,
    ratingCount: typeof data.ratingCount === 'number' ? data.ratingCount : 0,
    proposedPrice: typeof data.proposedPrice === 'number' ? data.proposedPrice : 0,
    message: String(data.message ?? ''),
    status: (data.status as OrderBidStatus) ?? 'pending',
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

export async function fetchOpenPublicOrders(): Promise<PublicOrder[]> {
  try {
    const q = query(
      collection(db, PUBLIC_ORDERS_COLLECTION),
      where('status', '==', 'pending'),
      limit(80)
    );
    const snapshot = await getDocs(q);
    const rows = snapshot.docs.map((d) => mapPublicOrderDoc(d.data(), d.id));
    return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, PUBLIC_ORDERS_COLLECTION);
  }
}

export async function fetchBidsForOrder(referenceCode: string): Promise<OrderBid[]> {
  const code = referenceCode.trim().toUpperCase();
  if (!/^MS-[0-9]{4}-[0-9]{4,8}$/.test(code)) return [];
  const path = `${TRACKING_COLLECTION}/${code}/bids`;
  try {
    const q = query(collection(db, TRACKING_COLLECTION, code, 'bids'), limit(50));
    const snapshot = await getDocs(q);
    const rows = snapshot.docs.map((d) => mapOrderBidDoc(d.id, d.data()));
    return rows.sort((a, b) => a.proposedPrice - b.proposedPrice);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function submitTechnicianBid(input: {
  publicOrder: PublicOrder;
  technician: Technician;
  proposedPrice: number;
  message: string;
  existingBid?: OrderBid | null;
}): Promise<OrderBid> {
  const code = input.publicOrder.referenceCode.trim().toUpperCase();
  const authUid = input.technician.authUid ?? auth.currentUser?.uid ?? '';
  const bidId = input.existingBid?.id ?? `bid_${authUid.slice(0, 16)}_${Date.now()}`;
  const price = Math.max(1, Math.min(5000000, Math.round(Number(input.proposedPrice) || 0)));
  const cleanMsg = clamp(input.message, 400);
  const bidRef = doc(db, TRACKING_COLLECTION, code, 'bids', bidId);

  try {
    if (input.existingBid) {
      await updateDoc(bidRef, {
        proposedPrice: price,
        message: cleanMsg,
        updatedAt: serverTimestamp(),
      });
      return {
        ...input.existingBid,
        proposedPrice: price,
        message: cleanMsg,
        updatedAt: new Date().toISOString(),
      };
    }

    const batch = writeBatch(db);
    batch.set(bidRef, {
      referenceCode: code,
      requestId: clamp(input.publicOrder.requestId, 128),
      technicianId: clamp(input.technician.id, 128),
      technicianAuthUid: clamp(authUid, 128),
      technicianName: clamp(input.technician.name, 100),
      specialty: clamp(input.technician.specialty, 100),
      avgRating: Number(input.technician.avgRating || 0),
      ratingCount: Number(input.technician.ratingCount || 0),
      proposedPrice: price,
      message: cleanMsg,
      status: 'pending' as OrderBidStatus,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, PUBLIC_ORDERS_COLLECTION, code), {
      bidsCount: (input.publicOrder.bidsCount ?? 0) + 1,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${TRACKING_COLLECTION}/${code}/bids/${bidId}`);
  }

  return {
    id: bidId,
    referenceCode: code,
    requestId: input.publicOrder.requestId,
    technicianId: input.technician.id,
    technicianAuthUid: authUid,
    technicianName: input.technician.name,
    specialty: input.technician.specialty,
    avgRating: input.technician.avgRating,
    ratingCount: input.technician.ratingCount,
    proposedPrice: price,
    message: cleanMsg,
    status: 'pending',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

export async function acceptTechnicianBid(input: {
  referenceCode: string;
  bid: OrderBid;
  allBids: OrderBid[];
}): Promise<void> {
  const code = input.referenceCode.trim().toUpperCase();
  const path = `${TRACKING_COLLECTION}/${code}`;
  try {
    const agreedPrice = Math.max(1, Number(input.bid.proposedPrice) || 0);
    const batch = writeBatch(db);
    batch.update(doc(db, TRACKING_COLLECTION, code), {
      status: 'assigned' as RequestStatus,
      assignedTechnicianId: clamp(input.bid.technicianId, 128),
      assignedTechnicianAuthUid: clamp(input.bid.technicianAuthUid, 128),
      assignedTechnicianName: clamp(input.bid.technicianName, 100),
      acceptedBidId: clamp(input.bid.id, 128),
      agreedPrice,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, TRACKING_COLLECTION, code, 'bids', input.bid.id), {
      status: 'accepted' as OrderBidStatus,
      updatedAt: serverTimestamp(),
    });
    for (const other of input.allBids) {
      if (other.id !== input.bid.id && other.status === 'pending') {
        batch.update(doc(db, TRACKING_COLLECTION, code, 'bids', other.id), {
          status: 'rejected' as OrderBidStatus,
          updatedAt: serverTimestamp(),
        });
      }
    }
    if (input.bid.requestId && /^[a-zA-Z0-9_-]{1,128}$/.test(input.bid.requestId)) {
      batch.update(doc(db, REQUESTS_COLLECTION, input.bid.requestId), {
        status: 'assigned' as RequestStatus,
        assignedTechnicianId: clamp(input.bid.technicianId, 128),
        assignedTechnicianAuthUid: clamp(input.bid.technicianAuthUid, 128),
        assignedTechnicianName: clamp(input.bid.technicianName, 100),
        jobAmount: agreedPrice,
        updatedAt: serverTimestamp(),
      });
    }
    const pubRef = doc(db, PUBLIC_ORDERS_COLLECTION, code);
    const pubSnap = await getDoc(pubRef);
    if (pubSnap.exists() && pubSnap.data().status === 'pending') {
      batch.update(pubRef, {
        status: 'assigned' as RequestStatus,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function syncTechnicianRatingsInFirestore(
  technicians: Technician[],
  reviews: TechnicianReview[]
): Promise<number> {
  let updatedCount = 0;
  for (const tech of technicians) {
    const matching = reviews.filter(
      (r) => r.technicianId === tech.id || (tech.authUid && r.technicianAuthUid === tech.authUid)
    );
    const count = matching.length;
    const avg =
      count > 0
        ? Math.round((matching.reduce((sum, r) => sum + r.score, 0) / count) * 10) / 10
        : 0;
    if (count !== tech.ratingCount || avg !== tech.avgRating) {
      try {
        await updateDoc(doc(db, TECHNICIANS_COLLECTION, tech.id), {
          avgRating: avg,
          ratingCount: count,
          updatedAt: serverTimestamp(),
        });
        updatedCount += 1;
      } catch {
        // Ignore single doc error during batch sync
      }
    }
  }
  return updatedCount;
}

// =====================================
// Merchant Storefront (Products, Orders, Reviews)
// =====================================

function mapMerchantProductDoc(id: string, data: Record<string, unknown>): MerchantProduct {
  return {
    id,
    partnerId: String(data.partnerId ?? ''),
    partnerAuthUid: String(data.partnerAuthUid ?? ''),
    shopName: String(data.shopName ?? ''),
    shopPhone: data.shopPhone ? String(data.shopPhone) : undefined,
    governorate: (data.governorate as GovernorateOption) ?? 'الغربية والدقهلية',
    category: (data.category as ProductCategory) ?? 'أخرى',
    title: String(data.title ?? ''),
    ...decodeMeta(data.description),
    unit: String(data.unit ?? 'قطعة'),
    price: typeof data.price === 'number' ? data.price : 0,
    stockQuantity:
      typeof data.stockQuantity === 'number' ? data.stockQuantity : undefined,
    imageData: data.imageData ? String(data.imageData) : undefined,
    available: Boolean(data.available),
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

function mapStoreOrderDoc(id: string, data: Record<string, unknown>): StoreOrder {
  return {
    id,
    referenceCode: String(data.referenceCode ?? ''),
    invoiceCode: data.invoiceCode ? String(data.invoiceCode) : undefined,
    partnerId: String(data.partnerId ?? ''),
    partnerAuthUid: data.partnerAuthUid ? String(data.partnerAuthUid) : undefined,
    shopName: String(data.shopName ?? ''),
    shopPhone: data.shopPhone ? String(data.shopPhone) : undefined,
    productId: String(data.productId ?? ''),
    productTitle: String(data.productTitle ?? ''),
    unit: String(data.unit ?? 'قطعة'),
    unitPrice: typeof data.unitPrice === 'number' ? data.unitPrice : 0,
    quantity: typeof data.quantity === 'number' ? data.quantity : 1,
    totalAmount: typeof data.totalAmount === 'number' ? data.totalAmount : 0,
    customerName: String(data.customerName ?? ''),
    phone: String(data.phone ?? ''),
    area: String(data.area ?? ''),
    address: String(data.address ?? ''),
    notes: String(data.notes ?? ''),
    customerUid: data.customerUid ? String(data.customerUid) : undefined,
    paymentMethod: data.paymentMethod ? (data.paymentMethod as StorePaymentMethod) : undefined,
    paymentStatus: data.paymentStatus ? (data.paymentStatus as StorePaymentStatus) : undefined,
    paymentRef: data.paymentRef ? String(data.paymentRef) : undefined,
    paymentProofData: data.paymentProofData ? String(data.paymentProofData) : undefined,
    status: (data.status as StoreOrderStatus) ?? 'new',
    saleRecorded: Boolean(data.saleRecorded),
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

function mapMerchantReviewDoc(id: string, data: Record<string, unknown>): MerchantReview {
  return {
    id,
    referenceCode: String(data.referenceCode ?? id),
    partnerId: String(data.partnerId ?? ''),
    partnerAuthUid: data.partnerAuthUid ? String(data.partnerAuthUid) : undefined,
    shopName: String(data.shopName ?? ''),
    reviewerName: String(data.reviewerName ?? ''),
    score: typeof data.score === 'number' ? data.score : 0,
    comment: String(data.comment ?? ''),
    createdAt: toIsoString(data.createdAt),
  };
}

export async function fetchPublicMerchantProducts(): Promise<MerchantProduct[]> {
  try {
    const q = query(
      collection(db, MERCHANT_PRODUCTS_COLLECTION),
      orderBy('createdAt', 'desc'),
      limit(200)
    );
    const snapshot = await getDocs(q);
    return snapshot.docs.map((d) => mapMerchantProductDoc(d.id, d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, MERCHANT_PRODUCTS_COLLECTION);
  }
}

export async function fetchProductsByPartner(partnerAuthUid: string): Promise<MerchantProduct[]> {
  try {
    const q = query(
      collection(db, MERCHANT_PRODUCTS_COLLECTION),
      where('partnerAuthUid', '==', partnerAuthUid),
      limit(150)
    );
    const snapshot = await getDocs(q);
    const rows = snapshot.docs.map((d) => mapMerchantProductDoc(d.id, d.data()));
    return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, MERCHANT_PRODUCTS_COLLECTION);
  }
}

export async function createMerchantProduct(input: {
  partner: Partner;
  category: ProductCategory;
  title: string;
  description: string;
  brand?: string;
  catalogKey?: string;
  unit: string;
  price: number;
  stockQuantity?: number;
  imageData?: string;
  available?: boolean;
}): Promise<MerchantProduct> {
  const cleanId = `prd_${Date.now()}_${Math.floor(100 + Math.random() * 900)}`;
  const path = `${MERCHANT_PRODUCTS_COLLECTION}/${cleanId}`;
  const authUid = input.partner.authUid ?? auth.currentUser?.uid ?? '';
  const price = Math.max(1, Math.min(5000000, Math.round(Number(input.price) || 0)));
  const cleanShopPhone = normalizePhoneForStorage(input.partner.phone ?? '');
  const cleanQty =
    typeof input.stockQuantity === 'number' && Number.isFinite(input.stockQuantity)
      ? Math.max(0, Math.min(100000, Math.round(input.stockQuantity)))
      : undefined;
  const payload: Record<string, unknown> = {
    partnerId: clamp(input.partner.id, 128),
    partnerAuthUid: clamp(authUid, 128),
    shopName: clamp(input.partner.shopName, 120),
    governorate: input.partner.governorate,
    category: input.category,
    title: clamp(input.title, 140),
    description: encodeMeta(input.description, input.brand, input.catalogKey),
    unit: clamp(input.unit, 40) || 'قطعة',
    price,
    available: input.available ?? true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (cleanQty !== undefined) {
    payload.stockQuantity = cleanQty;
  }
  if (cleanShopPhone.replace(/\D/g, '').length >= 8) {
    payload.shopPhone = cleanShopPhone;
  }
  if (input.imageData && input.imageData.startsWith('data:image/')) {
    payload.imageData = input.imageData;
  }

  try {
    await setDoc(doc(db, MERCHANT_PRODUCTS_COLLECTION, cleanId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return {
    id: cleanId,
    partnerId: payload.partnerId as string,
    partnerAuthUid: payload.partnerAuthUid as string,
    shopName: payload.shopName as string,
    shopPhone: payload.shopPhone ? (payload.shopPhone as string) : undefined,
    governorate: payload.governorate as GovernorateOption,
    category: payload.category as ProductCategory,
    title: payload.title as string,
    ...decodeMeta(payload.description),
    unit: payload.unit as string,
    price,
    stockQuantity: cleanQty,
    imageData: payload.imageData ? (payload.imageData as string) : undefined,
    available: Boolean(payload.available),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

export async function updateMerchantProduct(
  productId: string,
  patch: {
    category: ProductCategory;
    title: string;
    description: string;
    brand?: string;
    catalogKey?: string;
    unit: string;
    price: number;
    stockQuantity?: number | null;
    available: boolean;
    shopPhone?: string;
    imageData?: string | null;
  }
): Promise<void> {
  const path = `${MERCHANT_PRODUCTS_COLLECTION}/${productId}`;
  const updatePayload: Record<string, unknown> = {
    category: patch.category,
    title: clamp(patch.title, 140),
    description: encodeMeta(patch.description, patch.brand, patch.catalogKey),
    unit: clamp(patch.unit, 40) || 'قطعة',
    price: Math.max(1, Math.min(5000000, Math.round(Number(patch.price) || 0))),
    available: Boolean(patch.available),
    updatedAt: serverTimestamp(),
  };
  if (patch.stockQuantity === null) {
    updatePayload.stockQuantity = deleteField();
  } else if (
    typeof patch.stockQuantity === 'number' &&
    Number.isFinite(patch.stockQuantity)
  ) {
    updatePayload.stockQuantity = Math.max(
      0,
      Math.min(100000, Math.round(patch.stockQuantity))
    );
  }
  if (patch.shopPhone !== undefined) {
    const cleanPhone = normalizePhoneForStorage(patch.shopPhone);
    if (cleanPhone.replace(/\D/g, '').length >= 8) {
      updatePayload.shopPhone = cleanPhone;
    }
  }
  if (patch.imageData === null) {
    updatePayload.imageData = deleteField();
  } else if (patch.imageData && patch.imageData.startsWith('data:image/')) {
    updatePayload.imageData = patch.imageData;
  }
  try {
    await updateDoc(doc(db, MERCHANT_PRODUCTS_COLLECTION, productId), updatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export interface BatchUpsertMerchantProductItem {
  existingProductId?: string;
  category: ProductCategory;
  title: string;
  description?: string;
  unit: string;
  price: number;
  stockQuantity?: number;
  available: boolean;
}

export async function batchUpsertMerchantProducts(
  partner: Partner,
  items: BatchUpsertMerchantProductItem[]
): Promise<{ created: MerchantProduct[]; updated: Array<Pick<MerchantProduct, 'id' | 'category' | 'title' | 'unit' | 'price' | 'stockQuantity' | 'available' | 'shopPhone' | 'updatedAt'>> }> {
  if (items.length === 0) return { created: [], updated: [] };
  const authUid = partner.authUid ?? auth.currentUser?.uid ?? '';
  const cleanShopPhone = normalizePhoneForStorage(partner.phone ?? '');
  const hasValidPhone = cleanShopPhone.replace(/\D/g, '').length >= 8;
  const nowIso = new Date().toISOString();
  const created: MerchantProduct[] = [];
  const updated: Array<
    Pick<
      MerchantProduct,
      'id' | 'category' | 'title' | 'unit' | 'price' | 'stockQuantity' | 'available' | 'shopPhone' | 'updatedAt'
    >
  > = [];

  const CHUNK_SIZE = 40;
  try {
    for (let i = 0; i < items.length; i += CHUNK_SIZE) {
      const chunk = items.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (let j = 0; j < chunk.length; j++) {
        const entry = chunk[j];
        const cleanPrice = Math.max(1, Math.min(5000000, Math.round(Number(entry.price) || 0)));
        const cleanQty =
          typeof entry.stockQuantity === 'number' && Number.isFinite(entry.stockQuantity)
            ? Math.max(0, Math.min(100000, Math.round(entry.stockQuantity)))
            : undefined;
        const cleanTitle = clamp(entry.title, 140);
        const cleanUnit = clamp(entry.unit, 40) || 'قطعة';
        const cleanDesc = clamp(entry.description ?? '', 400);

        if (entry.existingProductId) {
          const updatePayload: Record<string, unknown> = {
            category: entry.category,
            title: cleanTitle,
            unit: cleanUnit,
            price: cleanPrice,
            available: Boolean(entry.available),
            updatedAt: serverTimestamp(),
          };
          if (cleanQty !== undefined) {
            updatePayload.stockQuantity = cleanQty;
          }
          if (hasValidPhone) {
            updatePayload.shopPhone = cleanShopPhone;
          }
          batch.update(doc(db, MERCHANT_PRODUCTS_COLLECTION, entry.existingProductId), updatePayload);
          updated.push({
            id: entry.existingProductId,
            category: entry.category,
            title: cleanTitle,
            unit: cleanUnit,
            price: cleanPrice,
            stockQuantity: cleanQty,
            available: Boolean(entry.available),
            shopPhone: hasValidPhone ? cleanShopPhone : undefined,
            updatedAt: nowIso,
          });
        } else {
          const cleanId = `prd_${Date.now()}_${i + j}_${Math.floor(100 + Math.random() * 900)}`;
          const payload: Record<string, unknown> = {
            partnerId: clamp(partner.id, 128),
            partnerAuthUid: clamp(authUid, 128),
            shopName: clamp(partner.shopName, 120),
            governorate: partner.governorate,
            category: entry.category,
            title: cleanTitle,
            description: cleanDesc,
            unit: cleanUnit,
            price: cleanPrice,
            available: Boolean(entry.available),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          if (cleanQty !== undefined) {
            payload.stockQuantity = cleanQty;
          }
          if (hasValidPhone) {
            payload.shopPhone = cleanShopPhone;
          }
          batch.set(doc(db, MERCHANT_PRODUCTS_COLLECTION, cleanId), payload);
          created.push({
            id: cleanId,
            partnerId: payload.partnerId as string,
            partnerAuthUid: payload.partnerAuthUid as string,
            shopName: payload.shopName as string,
            shopPhone: hasValidPhone ? cleanShopPhone : undefined,
            governorate: partner.governorate,
            category: entry.category,
            title: cleanTitle,
            description: cleanDesc,
            unit: cleanUnit,
            price: cleanPrice,
            stockQuantity: cleanQty,
            available: Boolean(entry.available),
            createdAt: nowIso,
            updatedAt: nowIso,
          });
        }
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, MERCHANT_PRODUCTS_COLLECTION);
  }
  return { created, updated };
}

export async function syncPartnerShopPhoneToProducts(
  partner: Pick<Partner, 'id' | 'phone' | 'shopName' | 'authUid'>
): Promise<number> {
  const cleanPhone = normalizePhoneForStorage(partner.phone ?? '');
  if (cleanPhone.replace(/\D/g, '').length < 8) return 0;
  try {
    const docsToCheck = new Map<string, { ref: ReturnType<typeof doc>; data: Record<string, unknown> }>();

    const byPartnerId = await getDocs(
      query(
        collection(db, MERCHANT_PRODUCTS_COLLECTION),
        where('partnerId', '==', partner.id),
        limit(150)
      )
    );
    for (const snapDoc of byPartnerId.docs) {
      docsToCheck.set(snapDoc.id, { ref: snapDoc.ref, data: snapDoc.data() });
    }

    if (partner.authUid) {
      const byAuthUid = await getDocs(
        query(
          collection(db, MERCHANT_PRODUCTS_COLLECTION),
          where('partnerAuthUid', '==', partner.authUid),
          limit(150)
        )
      );
      for (const snapDoc of byAuthUid.docs) {
        docsToCheck.set(snapDoc.id, { ref: snapDoc.ref, data: snapDoc.data() });
      }
    }

    if (docsToCheck.size === 0) return 0;
    const cleanShopName = clamp(partner.shopName, 120);
    const batch = writeBatch(db);
    let count = 0;
    for (const entry of docsToCheck.values()) {
      if (entry.data.shopPhone !== cleanPhone || entry.data.shopName !== cleanShopName) {
        batch.update(entry.ref, {
          shopPhone: cleanPhone,
          shopName: cleanShopName,
          updatedAt: serverTimestamp(),
        });
        count += 1;
      }
    }
    if (count > 0) {
      await batch.commit();
    }
    return count;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, MERCHANT_PRODUCTS_COLLECTION);
  }
}

export async function syncAllPartnersShopPhonesToProducts(
  partners: Partner[]
): Promise<{ updatedProducts: number; syncedPartners: number }> {
  let updatedProducts = 0;
  let syncedPartners = 0;
  for (const partner of partners) {
    const cleanPhone = normalizePhoneForStorage(partner.phone ?? '');
    if (cleanPhone.replace(/\D/g, '').length < 8) continue;
    const count = await syncPartnerShopPhoneToProducts(partner);
    if (count > 0) {
      updatedProducts += count;
      syncedPartners += 1;
    }
  }
  return { updatedProducts, syncedPartners };
}

export async function compressProductImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('READ_FAILED'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('IMAGE_INVALID'));
      img.onload = () => {
        const maxDim = 720;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('CANVAS_FAILED'));
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        let quality = 0.68;
        let dataUrl = canvas.toDataURL('image/jpeg', quality);
        while (dataUrl.length > 240000 && quality > 0.35) {
          quality -= 0.1;
          dataUrl = canvas.toDataURL('image/jpeg', quality);
        }
        if (dataUrl.length > 350000) {
          reject(new Error('IMAGE_TOO_LARGE'));
          return;
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export async function deleteMerchantProduct(productId: string): Promise<void> {
  const path = `${MERCHANT_PRODUCTS_COLLECTION}/${productId}`;
  try {
    await deleteDoc(doc(db, MERCHANT_PRODUCTS_COLLECTION, productId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// Public customer order for a merchant product (strictly zero commission fields!)
export async function createStoreOrder(input: {
  product: MerchantProduct;
  quantity: number;
  customerName: string;
  phone: string;
  area: string;
  address: string;
  notes: string;
  invoiceCode?: string;
  paymentMethod?: StorePaymentMethod;
  paymentRef?: string;
  paymentProofData?: string;
}): Promise<StoreOrder> {
  const referenceCode = generateRefCode('ST');
  const suffix = referenceCode.split('-')[2] ?? String(Math.floor(100000 + Math.random() * 900000));
  const orderId = `sto_${Date.now()}_${suffix}`;
  const qty = Math.max(1, Math.min(1000, Math.round(Number(input.quantity) || 1)));
  const totalAmount = Math.round(input.product.price * qty);
  const cleanShopPhone = normalizePhoneForStorage(input.product.shopPhone ?? '');
  const paymentMethod: StorePaymentMethod = input.paymentMethod ?? 'cod';
  const paymentStatus: StorePaymentStatus =
    paymentMethod === 'cod' ? 'pending' : 'awaiting_verification';

  const orderPayload: Record<string, unknown> = {
    referenceCode,
    partnerId: clamp(input.product.partnerId, 128),
    partnerAuthUid: clamp(input.product.partnerAuthUid, 128),
    shopName: clamp(input.product.shopName, 120),
    productId: clamp(input.product.id, 128),
    productTitle: clamp(titleWithBrand(input.product), 140),
    unit: clamp(input.product.unit, 40),
    unitPrice: input.product.price,
    quantity: qty,
    totalAmount,
    customerName: clamp(input.customerName, 100),
    phone: clamp(input.phone, 20),
    area: clamp(input.area, 80),
    address: clamp(input.address, 250),
    notes: clamp(input.notes, 400),
    paymentMethod,
    paymentStatus,
    status: 'new' as StoreOrderStatus,
    saleRecorded: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (input.invoiceCode) {
    orderPayload.invoiceCode = input.invoiceCode;
  }
  if (input.paymentRef && input.paymentRef.trim()) {
    orderPayload.paymentRef = clamp(input.paymentRef, 80);
  }
  if (input.paymentProofData && input.paymentProofData.startsWith('data:image/')) {
    orderPayload.paymentProofData = input.paymentProofData;
  }
  if (cleanShopPhone.replace(/\D/g, '').length >= 8) {
    orderPayload.shopPhone = cleanShopPhone;
  }

  const user = await ensureAnonymousUser();
  const currentUid = user?.uid;
  if (currentUid && /^[a-zA-Z0-9_-]{1,128}$/.test(currentUid)) {
    orderPayload.customerUid = currentUid;
  }

  const trackingPayload: Record<string, unknown> = {
    referenceCode,
    partnerId: clamp(input.product.partnerId, 128),
    partnerAuthUid: clamp(input.product.partnerAuthUid, 128),
    shopName: clamp(input.product.shopName, 120),
    productTitle: clamp(titleWithBrand(input.product), 140),
    quantity: qty,
    totalAmount,
    status: 'new' as StoreOrderStatus,
    ratingSubmitted: false,
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, STORE_ORDERS_COLLECTION, orderId), orderPayload);
    batch.set(doc(db, STORE_TRACKING_COLLECTION, referenceCode), trackingPayload);
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${STORE_ORDERS_COLLECTION}/${orderId}`);
  }

  return {
    id: orderId,
    referenceCode,
    invoiceCode: input.invoiceCode,
    partnerId: orderPayload.partnerId as string,
    partnerAuthUid: orderPayload.partnerAuthUid as string,
    shopName: orderPayload.shopName as string,
    shopPhone: orderPayload.shopPhone ? (orderPayload.shopPhone as string) : undefined,
    productId: orderPayload.productId as string,
    productTitle: orderPayload.productTitle as string,
    unit: orderPayload.unit as string,
    unitPrice: input.product.price,
    quantity: qty,
    totalAmount,
    customerName: orderPayload.customerName as string,
    phone: orderPayload.phone as string,
    area: orderPayload.area as string,
    address: orderPayload.address as string,
    notes: orderPayload.notes as string,
    customerUid: currentUid,
    paymentMethod,
    paymentStatus,
    paymentRef: orderPayload.paymentRef ? (orderPayload.paymentRef as string) : undefined,
    paymentProofData: orderPayload.paymentProofData
      ? (orderPayload.paymentProofData as string)
      : undefined,
    status: 'new',
    saleRecorded: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

// Create multi-item storefront invoice atomically (1 store_order per item sharing invoiceCode)
export async function createStoreInvoiceOrders(input: {
  items: Array<{ product: MerchantProduct; quantity: number }>;
  customerName: string;
  phone: string;
  area: string;
  address: string;
  notes: string;
  paymentMethod: StorePaymentMethod;
  paymentRef?: string;
  paymentProofData?: string;
}): Promise<{ invoiceCode: string; orders: StoreOrder[]; grandTotal: number }> {
  if (input.items.length === 0) {
    throw new Error('EMPTY_INVOICE');
  }
  const invoiceCode = generateRefCode('INV');
  const paymentStatus: StorePaymentStatus =
    input.paymentMethod === 'cod' ? 'pending' : 'awaiting_verification';
  const user = await ensureAnonymousUser();
  const currentUid = user?.uid;
  const hasValidUid = Boolean(currentUid && /^[a-zA-Z0-9_-]{1,128}$/.test(currentUid));
  const cleanPaymentRef = input.paymentRef?.trim() ? clamp(input.paymentRef, 80) : undefined;
  const proofData =
    input.paymentProofData && input.paymentProofData.startsWith('data:image/')
      ? input.paymentProofData
      : undefined;

  const batch = writeBatch(db);
  const createdOrders: StoreOrder[] = [];
  const usedRefs = new Set<string>();
  const nowIso = new Date().toISOString();
  const baseTs = Date.now();
  let grandTotal = 0;

  input.items.forEach((item, idx) => {
    let referenceCode = generateRefCode('ST');
    while (usedRefs.has(referenceCode)) {
      referenceCode = generateRefCode('ST');
    }
    usedRefs.add(referenceCode);
    const suffix = referenceCode.split('-')[2] ?? String(idx);
    const orderId = `sto_${baseTs}_${idx}_${suffix}`;
    const qty = Math.max(1, Math.min(1000, Math.round(Number(item.quantity) || 1)));
    const totalAmount = Math.round(item.product.price * qty);
    grandTotal += totalAmount;
    const cleanShopPhone = normalizePhoneForStorage(item.product.shopPhone ?? '');

    const orderPayload: Record<string, unknown> = {
      referenceCode,
      invoiceCode,
      partnerId: clamp(item.product.partnerId, 128),
      partnerAuthUid: clamp(item.product.partnerAuthUid, 128),
      shopName: clamp(item.product.shopName, 120),
      productId: clamp(item.product.id, 128),
      productTitle: clamp(titleWithBrand(item.product), 140),
      unit: clamp(item.product.unit, 40),
      unitPrice: item.product.price,
      quantity: qty,
      totalAmount,
      customerName: clamp(input.customerName, 100),
      phone: clamp(input.phone, 20),
      area: clamp(input.area, 80),
      address: clamp(input.address, 250),
      notes: clamp(input.notes, 400),
      paymentMethod: input.paymentMethod,
      paymentStatus,
      status: 'new' as StoreOrderStatus,
      saleRecorded: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (cleanPaymentRef) {
      orderPayload.paymentRef = cleanPaymentRef;
    }
    // Attach receipt proof to first order in invoice so Firestore payload stays compact
    if (idx === 0 && proofData) {
      orderPayload.paymentProofData = proofData;
    }
    if (cleanShopPhone.replace(/\D/g, '').length >= 8) {
      orderPayload.shopPhone = cleanShopPhone;
    }
    if (hasValidUid && currentUid) {
      orderPayload.customerUid = currentUid;
    }

    const trackingPayload: Record<string, unknown> = {
      referenceCode,
      partnerId: clamp(item.product.partnerId, 128),
      partnerAuthUid: clamp(item.product.partnerAuthUid, 128),
      shopName: clamp(item.product.shopName, 120),
      productTitle: clamp(titleWithBrand(item.product), 140),
      quantity: qty,
      totalAmount,
      status: 'new' as StoreOrderStatus,
      ratingSubmitted: false,
      updatedAt: serverTimestamp(),
    };

    batch.set(doc(db, STORE_ORDERS_COLLECTION, orderId), orderPayload);
    batch.set(doc(db, STORE_TRACKING_COLLECTION, referenceCode), trackingPayload);

    createdOrders.push({
      id: orderId,
      referenceCode,
      invoiceCode,
      partnerId: orderPayload.partnerId as string,
      partnerAuthUid: orderPayload.partnerAuthUid as string,
      shopName: orderPayload.shopName as string,
      shopPhone: orderPayload.shopPhone ? (orderPayload.shopPhone as string) : undefined,
      productId: orderPayload.productId as string,
      productTitle: orderPayload.productTitle as string,
      unit: orderPayload.unit as string,
      unitPrice: item.product.price,
      quantity: qty,
      totalAmount,
      customerName: orderPayload.customerName as string,
      phone: orderPayload.phone as string,
      area: orderPayload.area as string,
      address: orderPayload.address as string,
      notes: orderPayload.notes as string,
      customerUid: hasValidUid ? currentUid : undefined,
      paymentMethod: input.paymentMethod,
      paymentStatus,
      paymentRef: cleanPaymentRef,
      paymentProofData: idx === 0 ? proofData : undefined,
      status: 'new',
      saleRecorded: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${STORE_ORDERS_COLLECTION}/${invoiceCode}`);
  }

  return { invoiceCode, orders: createdOrders, grandTotal };
}

export async function reviewStoreOrderPayment(
  orderIds: string[],
  decision: 'verified' | 'rejected',
  options?: {
    orders?: StoreOrder[];
    partners?: Partner[];
    existingSales?: PartnerSale[];
    recordSales?: boolean;
  }
): Promise<{ createdSales: PartnerSale[]; recordedOrderIds: string[] }> {
  if (orderIds.length === 0) {
    return { createdSales: [], recordedOrderIds: [] };
  }
  const createdSales: PartnerSale[] = [];
  const recordedOrderIds: string[] = [];

  try {
    const batch = writeBatch(db);
    const shouldRecordSales = decision === 'verified' && options?.recordSales !== false;
    const orderById = new Map((options?.orders ?? []).map((o) => [o.id, o]));
    const partnerById = new Map((options?.partners ?? []).map((p) => [p.id, p]));
    const existingSaleIds = new Set((options?.existingSales ?? []).map((s) => s.id));
    const existingInvoiceRefs = new Set(
      (options?.existingSales ?? [])
        .map((s) => (s.invoiceRef ?? '').trim())
        .filter(Boolean)
    );
    const todayStr = new Date().toISOString().slice(0, 10);

    for (const id of orderIds) {
      const order = orderById.get(id);
      const orderUpdate: Record<string, unknown> = {
        paymentStatus: decision,
        updatedAt: serverTimestamp(),
      };

      if (shouldRecordSales && order && order.status !== 'cancelled') {
        const deterministicSaleId = `ps_sto_${order.id}`;
        const saleRef = doc(db, PARTNER_SALES_COLLECTION, deterministicSaleId);
        let alreadyInSales =
          order.saleRecorded ||
          existingSaleIds.has(deterministicSaleId) ||
          Array.from(existingInvoiceRefs).some((ref) => ref.includes(order.referenceCode));

        if (!alreadyInSales) {
          try {
            const existingSnap = await getDoc(saleRef);
            if (existingSnap.exists()) {
              alreadyInSales = true;
              existingSaleIds.add(deterministicSaleId);
            }
          } catch {
            // Proceed to create if get check is unavailable
          }
        }

        if (!alreadyInSales) {
          const partner = partnerById.get(order.partnerId);
          const rate = Math.min(
            50,
            Math.max(0, partner?.commissionRate ?? DEFAULT_PARTNER_COMMISSION_RATE)
          );
          const saleAmount = Math.max(0, Math.min(10000000, Number(order.totalAmount) || 0));
          const { baseAmount: netToShop, appShare: companyShare } = extractBaseAndMarkup(
            saleAmount,
            rate
          );
          const methodLabel =
            order.paymentMethod === 'instapay'
              ? 'إنستاباي'
              : order.paymentMethod === 'vodafone_cash'
              ? 'فودافون كاش'
              : 'دفع إلكتروني';
          const referenceCode = generateRefCode('PT');
          const invoiceRef = clamp(
            order.invoiceCode ? `${order.invoiceCode}/${order.referenceCode}` : order.referenceCode,
            60
          );
          const adminNote = clamp(
            `تحصيل عبر ${methodLabel} على ${PAYMENT_WALLET_NUMBER} — المستحق للمعرض (سعره كاملاً): ${netToShop.toLocaleString('ar-EG')} ج.م`,
            250
          );
          const description = clamp(
            `${order.productTitle} × ${order.quantity} ${order.unit} (${methodLabel})`,
            400
          );
          const rawShopName = clamp(partner?.shopName || order.shopName || 'المعرض', 120);
          const shopName = rawShopName.length >= 2 ? rawShopName : 'المعرض';
          const rawOwnerName = clamp(partner?.ownerName || shopName, 100);
          const ownerName = rawOwnerName.length >= 2 ? rawOwnerName : 'المعرض';
          const rawCustomerName = clamp(order.customerName || 'عميل', 100);
          const customerName = rawCustomerName.length >= 2 ? rawCustomerName : 'عميل';
          const partnerAuthUid = partner?.authUid || order.partnerAuthUid;

          const salePayload: Record<string, unknown> = {
            referenceCode,
            partnerId: clamp(order.partnerId, 128),
            shopName,
            ownerName,
            customerName,
            invoiceRef,
            description,
            saleDate: todayStr,
            saleAmount,
            commissionRate: rate,
            companyShare,
            status: 'paid' as PartnerSaleStatus,
            adminNote,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          if (partnerAuthUid && partnerAuthUid.trim().length > 0) {
            salePayload.partnerAuthUid = clamp(partnerAuthUid, 128);
          }

          batch.set(saleRef, salePayload);
          existingSaleIds.add(deterministicSaleId);
          existingInvoiceRefs.add(invoiceRef);

          createdSales.push({
            id: deterministicSaleId,
            referenceCode,
            partnerId: salePayload.partnerId as string,
            partnerAuthUid: salePayload.partnerAuthUid as string | undefined,
            shopName,
            ownerName,
            customerName,
            invoiceRef,
            description,
            saleDate: todayStr,
            saleAmount,
            commissionRate: rate,
            companyShare,
            status: 'paid',
            adminNote,
            createdAt: new Date().toISOString(),
          });
        }

        orderUpdate.saleRecorded = true;
        recordedOrderIds.push(order.id);
        if (order.status === 'new') {
          orderUpdate.status = 'confirmed' as StoreOrderStatus;
          const trackingRef = doc(db, STORE_TRACKING_COLLECTION, order.referenceCode);
          try {
            const trackingSnap = await getDoc(trackingRef);
            if (trackingSnap.exists()) {
              batch.update(trackingRef, {
                status: 'confirmed' as StoreOrderStatus,
                updatedAt: serverTimestamp(),
              });
            }
          } catch {
            // Skip tracking update if unreachable so sale recording still succeeds
          }
        }
      }

      batch.update(doc(db, STORE_ORDERS_COLLECTION, id), orderUpdate);
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${STORE_ORDERS_COLLECTION}/${orderIds[0]}`);
  }

  return { createdSales, recordedOrderIds };
}

export async function fetchStoreOrderTracking(
  referenceCode: string
): Promise<StoreOrderTracking | null> {
  const code = referenceCode.trim().toUpperCase();
  if (!/^ST-[0-9]{4}-[0-9]{4,8}$/.test(code)) return null;
  const path = `${STORE_TRACKING_COLLECTION}/${code}`;
  try {
    const snap = await getDoc(doc(db, STORE_TRACKING_COLLECTION, code));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      referenceCode: String(data.referenceCode ?? code),
      partnerId: String(data.partnerId ?? ''),
      partnerAuthUid: data.partnerAuthUid ? String(data.partnerAuthUid) : undefined,
      shopName: String(data.shopName ?? ''),
      productTitle: String(data.productTitle ?? ''),
      quantity: typeof data.quantity === 'number' ? data.quantity : 1,
      totalAmount: typeof data.totalAmount === 'number' ? data.totalAmount : 0,
      status: (data.status as StoreOrderStatus) ?? 'new',
      ratingSubmitted: Boolean(data.ratingSubmitted),
      updatedAt: toIsoString(data.updatedAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function fetchStoreOrdersForPartner(partnerAuthUid: string): Promise<StoreOrder[]> {
  try {
    const q = query(
      collection(db, STORE_ORDERS_COLLECTION),
      where('partnerAuthUid', '==', partnerAuthUid),
      limit(150)
    );
    const snapshot = await getDocs(q);
    const rows = snapshot.docs.map((d) => mapStoreOrderDoc(d.id, d.data()));
    return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, STORE_ORDERS_COLLECTION);
  }
}

export async function fetchAllStoreOrdersForAdmin(): Promise<StoreOrder[]> {
  try {
    const q = query(
      collection(db, STORE_ORDERS_COLLECTION),
      orderBy('createdAt', 'desc'),
      limit(150)
    );
    const snapshot = await getDocs(q);
    return snapshot.docs.map((d) => mapStoreOrderDoc(d.id, d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, STORE_ORDERS_COLLECTION);
  }
}

export async function updateStoreOrderStatus(
  order: StoreOrder,
  status: StoreOrderStatus
): Promise<void> {
  const path = `${STORE_ORDERS_COLLECTION}/${order.id}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, STORE_ORDERS_COLLECTION, order.id), {
      status,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, STORE_TRACKING_COLLECTION, order.referenceCode), {
      status,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  // إلغاء طلب كان مقبولاً: رجّع الكمية للمخزون
  if (status === 'cancelled' && order.status !== 'cancelled' && order.saleRecorded) {
    await adjustProductStock(order.productId, order.quantity);
  }
}

export async function setProductStock(productId: string, qty: number, add: boolean): Promise<number> {
  const productRef = doc(db, MERCHANT_PRODUCTS_COLLECTION, productId);
  return runTransaction(db, async (tx) => {
    const current = Number((await tx.get(productRef)).data()?.stockQuantity) || 0;
    const next = Math.max(0, Math.min(100000, Math.round(add ? current + qty : qty)));
    tx.update(productRef, { stockQuantity: next, updatedAt: serverTimestamp() });
    return next;
  });
}

async function adjustProductStock(productId: string, delta: number): Promise<void> {
  try {
    const productRef = doc(db, MERCHANT_PRODUCTS_COLLECTION, productId);
    await runTransaction(db, async (tx) => {
      const stock = (await tx.get(productRef)).data()?.stockQuantity;
      if (typeof stock !== 'number') return;
      tx.update(productRef, {
        stockQuantity: Math.max(0, Math.min(100000, stock + delta)),
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    // حالة الطلب اتحفظت بالفعل، فلا نُفشل العملية بسبب المخزون
    console.warn('Stock update failed', error);
  }
}

export async function confirmStoreOrderAndRecordSale(
  order: StoreOrder,
  partner: Partner
): Promise<PartnerSale | null> {
  const orderRef = doc(db, STORE_ORDERS_COLLECTION, order.id);
  const trackingRef = doc(db, STORE_TRACKING_COLLECTION, order.referenceCode);
  const deterministicSaleId = `ps_sto_${order.id}`;
  const saleRef = doc(db, PARTNER_SALES_COLLECTION, deterministicSaleId);

  let alreadyRecorded = order.saleRecorded;
  let saleAlreadyExists = false;
  let alreadyConfirmed = order.status === 'confirmed';

  try {
    const [orderSnap, saleSnap] = await Promise.all([
      getDoc(orderRef),
      getDoc(saleRef),
    ]);
    if (orderSnap.exists()) {
      const data = orderSnap.data();
      if (data.saleRecorded === true) {
        alreadyRecorded = true;
      }
      if (data.status === 'confirmed') {
        alreadyConfirmed = true;
      }
    }
    if (saleSnap.exists()) {
      saleAlreadyExists = true;
    }
  } catch {
    // Proceed to atomic batch; deterministic sale ID prevents duplicate creation under rules
  }

  if (alreadyRecorded && alreadyConfirmed) {
    return null;
  }

  let createdSale: PartnerSale | null = null;
  try {
    const batch = writeBatch(db);

    if (!alreadyRecorded && !saleAlreadyExists) {
      const referenceCode = generateRefCode('PT');
      const saleDate = new Date().toISOString().slice(0, 10);
      const amount = Math.max(0, Math.min(10000000, Number(order.totalAmount) || 0));
      const rate = Math.min(50, Math.max(0, partner.commissionRate));
      const { appShare: companyShare } = extractBaseAndMarkup(amount, rate);
      const rawShopName = clamp(partner.shopName, 120);
      const rawOwnerName = clamp(partner.ownerName, 100);
      const rawCustomerName = clamp(order.customerName, 100);
      const description = clamp(`${order.productTitle} × ${order.quantity} ${order.unit}`, 400);
      const invoiceRef = clamp(order.referenceCode, 60);

      const salePayload: Record<string, unknown> = {
        referenceCode,
        partnerId: partner.id,
        shopName: rawShopName.length >= 2 ? rawShopName : 'المعرض',
        ownerName: rawOwnerName.length >= 2 ? rawOwnerName : 'المعرض',
        customerName: rawCustomerName.length >= 2 ? rawCustomerName : 'عميل',
        invoiceRef,
        description,
        saleDate,
        saleAmount: amount,
        commissionRate: rate,
        companyShare,
        status: 'pending_approval' as PartnerSaleStatus,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (partner.authUid) {
        salePayload.partnerAuthUid = clamp(partner.authUid, 128);
      }

      batch.set(saleRef, salePayload);

      createdSale = {
        id: deterministicSaleId,
        referenceCode,
        partnerId: partner.id,
        partnerAuthUid: partner.authUid,
        shopName: salePayload.shopName as string,
        ownerName: salePayload.ownerName as string,
        customerName: salePayload.customerName as string,
        invoiceRef,
        description,
        saleDate,
        saleAmount: amount,
        commissionRate: rate,
        companyShare,
        status: 'pending_approval',
        createdAt: new Date().toISOString(),
      };
    }

    batch.update(orderRef, {
      status: 'confirmed' as StoreOrderStatus,
      saleRecorded: true,
      updatedAt: serverTimestamp(),
    });
    batch.update(trackingRef, {
      status: 'confirmed' as StoreOrderStatus,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${STORE_ORDERS_COLLECTION}/${order.id}`);
  }

  // خصم الكمية المباعة من المخزون مرة واحدة فقط (عند التسجيل الفعلي الأول)
  if (createdSale) {
    await adjustProductStock(order.productId, -order.quantity);
  }
  return createdSale;
}

export async function fetchPublicMerchantReviews(): Promise<MerchantReview[]> {
  try {
    const q = query(
      collection(db, MERCHANT_REVIEWS_COLLECTION),
      orderBy('createdAt', 'desc'),
      limit(200)
    );
    const snapshot = await getDocs(q);
    return snapshot.docs.map((d) => mapMerchantReviewDoc(d.id, d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, MERCHANT_REVIEWS_COLLECTION);
  }
}

export async function submitMerchantReview(input: {
  referenceCode: string;
  partnerId: string;
  partnerAuthUid?: string;
  shopName: string;
  reviewerName: string;
  score: number;
  comment: string;
}): Promise<void> {
  const code = input.referenceCode.trim().toUpperCase();
  const path = `${MERCHANT_REVIEWS_COLLECTION}/${code}`;
  const reviewPayload: Record<string, unknown> = {
    referenceCode: code,
    partnerId: clamp(input.partnerId, 128),
    shopName: clamp(input.shopName, 120),
    reviewerName: clamp(input.reviewerName, 80) || 'عميل',
    score: Math.min(5, Math.max(1, Math.round(input.score))),
    comment: clamp(input.comment, 400),
    createdAt: serverTimestamp(),
  };
  if (input.partnerAuthUid && input.partnerAuthUid.trim().length > 0) {
    reviewPayload.partnerAuthUid = clamp(input.partnerAuthUid, 128);
  }
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, MERCHANT_REVIEWS_COLLECTION, code), reviewPayload);
    batch.update(doc(db, STORE_TRACKING_COLLECTION, code), {
      ratingSubmitted: true,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function buildStoreOrderWhatsAppUrl(
  order: StoreOrder,
  fallbackShopPhone?: string
): string | null {
  const rawPhone = normalizePhoneForStorage(order.shopPhone || fallbackShopPhone || '');
  const digits = formatEgyptIntl(rawPhone);
  if (digits.length < 10) {
    // Strictly never redirect storefront orders to the app's own WhatsApp number
    return null;
  }

  const lines = [
    `السلام عليكم ${order.shopName}،`,
    'أرغب في تأكيد طلب شراء من معرض التجار:',
    '',
    ...(order.invoiceCode ? [`رقم الفاتورة: ${order.invoiceCode}`] : []),
    `رقم الطلب: ${order.referenceCode}`,
    `المعرض: ${order.shopName}`,
    `الصنف: ${order.productTitle}`,
    `الكمية: ${order.quantity} ${order.unit}`,
    `الإجمالي: ${order.totalAmount.toLocaleString('ar-EG')} ج.م`,
    ...(order.paymentMethod
      ? [`طريقة الدفع: ${STORE_PAYMENT_METHOD_LABELS[order.paymentMethod]}`]
      : []),
    `العميل: ${order.customerName}`,
    `الهاتف: ${order.phone}`,
    `المنطقة: ${order.area}`,
    `العنوان: ${order.address}`,
  ];
  if (order.notes.trim()) {
    lines.push(`ملاحظات: ${order.notes.trim()}`);
  }
  return `https://wa.me/${digits}?text=${encodeURIComponent(lines.join('\n'))}`;
}

export function buildShopInvoiceWhatsAppUrl(
  orders: StoreOrder[],
  fallbackShopPhone?: string
): string | null {
  if (orders.length === 0) return null;
  const first = orders[0];
  const rawPhone = normalizePhoneForStorage(first.shopPhone || fallbackShopPhone || '');
  const digits = formatEgyptIntl(rawPhone);
  if (digits.length < 10) {
    // Strictly never redirect storefront orders to the app's own WhatsApp number
    return null;
  }

  const shopTotal = orders.reduce((acc, o) => acc + o.totalAmount, 0);
  const lines = [
    `السلام عليكم ${first.shopName}،`,
    'أرغب في تأكيد فاتورة طلبات شراء من معرضكم:',
    '',
    ...(first.invoiceCode ? [`رقم الفاتورة: ${first.invoiceCode}`] : []),
    ...orders.map(
      (o, i) =>
        `${i + 1}) ${o.productTitle} — ${o.quantity} ${o.unit} × ${o.unitPrice.toLocaleString('ar-EG')} = ${o.totalAmount.toLocaleString('ar-EG')} ج.م (كود: ${o.referenceCode})`
    ),
    '',
    `إجمالي المعرض: ${shopTotal.toLocaleString('ar-EG')} ج.م`,
    ...(first.paymentMethod
      ? [`طريقة الدفع: ${STORE_PAYMENT_METHOD_LABELS[first.paymentMethod]}`]
      : []),
    `العميل: ${first.customerName}`,
    `الهاتف: ${first.phone}`,
    `المنطقة: ${first.area}`,
    `العنوان: ${first.address}`,
  ];
  if (first.notes.trim()) {
    lines.push(`ملاحظات: ${first.notes.trim()}`);
  }
  return `https://wa.me/${digits}?text=${encodeURIComponent(lines.join('\n'))}`;
}

// Strictly for sending Vodafone Cash / InstaPay transfer proof to the app's wallet (01097482071)
export function buildInvoicePaymentProofWhatsAppUrl(input: {
  invoiceCode: string;
  totalAmount: number;
  paymentMethod: Exclude<StorePaymentMethod, 'cod'>;
  customerName: string;
  paymentRef?: string;
}): string {
  const lines = [
    'السلام عليكم إدارة الماسة للخدمات الفنية،',
    `أرفق لكم تأكيد تحويل قيمة فاتورة المعرض عبر ${STORE_PAYMENT_METHOD_LABELS[input.paymentMethod]} على رقم ${PAYMENT_WALLET_NUMBER}:`,
    '',
    `رقم الفاتورة: ${input.invoiceCode}`,
    `العميل: ${input.customerName}`,
    `الإجمالي المحوّل: ${input.totalAmount.toLocaleString('ar-EG')} ج.م`,
    ...(input.paymentRef?.trim() ? [`الرقم المرجعي للتحويل: ${input.paymentRef.trim()}`] : []),
    '',
    '(سأرفق صورة إيصال التحويل في الرسالة التالية إن وجدت)',
  ];
  return `https://wa.me/${WHATSAPP_INTL}?text=${encodeURIComponent(lines.join('\n'))}`;
}

export function buildStoreOrderCustomerWhatsAppUrl(order: StoreOrder): string {
  const text = `مرحباً أ/ ${order.customerName}، نتواصل معكم من ${order.shopName} بخصوص طلبكم رقم ${order.referenceCode} (${order.productTitle} × ${order.quantity}). حالة الطلب: ${STORE_ORDER_STATUS_LABELS[order.status]}.`;
  return `https://wa.me/${formatEgyptIntl(order.phone)}?text=${encodeURIComponent(text)}`;
}

// =====================================
// Technician Acceptance, Invoice & Payment Proof
// =====================================

export async function acceptAssignedOrderByTechnician(
  order: ServiceRequest
): Promise<void> {
  const path = `${REQUESTS_COLLECTION}/${order.id}`;
  const nextStatus: RequestStatus =
    order.status === 'completed' ? 'completed' : 'confirmed';
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, REQUESTS_COLLECTION, order.id), {
      acceptedByTech: true,
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, TRACKING_COLLECTION, order.referenceCode), {
      acceptedByTech: true,
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function completeOrderByTechnician(
  order: ServiceRequest,
  jobAmount: number,
  commissionRate: number
): Promise<{ jobAmount: number; commissionRate: number; companyShare: number }> {
  const path = `${REQUESTS_COLLECTION}/${order.id}`;
  const cleanAmount = Math.max(0, Math.min(5000000, Math.round(Number(jobAmount) || 0)));
  const cleanRate =
    typeof order.commissionRate === 'number'
      ? order.commissionRate
      : Math.min(60, Math.max(0, Number(commissionRate) || DEFAULT_COMMISSION_RATE));
  const { appShare: companyShare } = extractBaseAndMarkup(cleanAmount, cleanRate);

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, REQUESTS_COLLECTION, order.id), {
      status: 'completed' as RequestStatus,
      acceptedByTech: true,
      jobAmount: cleanAmount,
      commissionRate: cleanRate,
      companyShare,
      paymentProofStatus:
        order.paymentProofStatus === 'submitted' ||
        order.paymentProofStatus === 'verified'
          ? order.paymentProofStatus
          : ('awaiting_transfer' as PaymentProofStatus),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, TRACKING_COLLECTION, order.referenceCode), {
      status: 'completed' as RequestStatus,
      acceptedByTech: true,
      updatedAt: serverTimestamp(),
    });
    try {
      const pubRef = doc(db, PUBLIC_ORDERS_COLLECTION, order.referenceCode);
      const pubSnap = await getDoc(pubRef);
      if (pubSnap.exists()) {
        batch.update(pubRef, {
          status: 'completed' as RequestStatus,
          updatedAt: serverTimestamp(),
        });
      }
    } catch {
      // Ignore if legacy order has no public_orders doc
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  return { jobAmount: cleanAmount, commissionRate: cleanRate, companyShare };
}

export async function submitTechnicianPaymentProof(
  orderId: string,
  proofDataUrl: string,
  proofNote: string
): Promise<void> {
  const path = `${REQUESTS_COLLECTION}/${orderId}`;
  try {
    await updateDoc(doc(db, REQUESTS_COLLECTION, orderId), {
      paymentProofData: proofDataUrl,
      paymentProofNote: clamp(proofNote, 200),
      paymentProofStatus: 'submitted' as PaymentProofStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function reviewTechnicianPaymentProof(
  orderId: string,
  decision: 'verified' | 'rejected',
  adminNote: string
): Promise<void> {
  const path = `${REQUESTS_COLLECTION}/${orderId}`;
  try {
    await updateDoc(doc(db, REQUESTS_COLLECTION, orderId), {
      paymentProofStatus: decision as PaymentProofStatus,
      commissionPaid: decision === 'verified',
      paymentNote: clamp(adminNote, 200),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// Client-side receipt image compression to keep base64 data URL well under Firestore 1MB limit
export async function compressReceiptImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('READ_FAILED'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('IMAGE_INVALID'));
      img.onload = () => {
        const maxDim = 900;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('CANVAS_FAILED'));
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        let quality = 0.72;
        let dataUrl = canvas.toDataURL('image/jpeg', quality);
        while (dataUrl.length > 360000 && quality > 0.35) {
          quality -= 0.1;
          dataUrl = canvas.toDataURL('image/jpeg', quality);
        }
        if (dataUrl.length > 395000) {
          reject(new Error('IMAGE_TOO_LARGE'));
          return;
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

// Customer-facing WhatsApp invoice (strictly zero mention of internal commissions!)
export function buildTechnicianInvoiceWhatsAppUrl(
  order: ServiceRequest,
  technicianName: string,
  amount: number,
  extraNotes?: string
): string {
  const dateLabel = new Date().toLocaleDateString('ar-EG');
  const lines = [
    '🧾 *فاتورة خدمة — الماسة للخدمات الفنية*',
    '━━━━━━━━━━━━━━',
    `رقم الطلب: ${order.referenceCode}`,
    `التاريخ: ${dateLabel}`,
    `العميل: أ/ ${order.customerName}`,
    `الخدمة: ${order.serviceTitle}`,
    `المنطقة: ${order.area}`,
    `الفني المنفّذ: ${technicianName}`,
    '━━━━━━━━━━━━━━',
    `إجمالي التكلفة: *${amount.toLocaleString('ar-EG')} ج.م*`,
  ];
  if (extraNotes && extraNotes.trim().length > 0) {
    lines.push(`تفاصيل / ملاحظات: ${extraNotes.trim()}`);
  }
  lines.push(
    '',
    'شكراً لاختياركم الماسة للخدمات الفنية! 🌟',
    'يمكنكم تقييم الخدمة عبر صفحة «متابعة الطلب» باستخدام رقم الطلب أعلاه.'
  );
  return `https://wa.me/${formatEgyptIntl(order.phone)}?text=${encodeURIComponent(lines.join('\n'))}`;
}

// =====================================
// Direct Printable Showroom Invoices
// =====================================

function mapPartnerInvoiceDoc(
  id: string,
  data: Record<string, unknown>
): PartnerInvoice {
  const rawItems = Array.isArray(data.items) ? data.items : [];
  const items: PartnerInvoiceLine[] = rawItems.map((entry) => {
    const rec = (entry ?? {}) as Record<string, unknown>;
    return {
      productId: rec.productId ? String(rec.productId) : undefined,
      title: String(rec.title ?? ''),
      unit: String(rec.unit ?? 'قطعة'),
      quantity: typeof rec.quantity === 'number' ? rec.quantity : 1,
      unitPrice: typeof rec.unitPrice === 'number' ? rec.unitPrice : 0,
      lineTotal: typeof rec.lineTotal === 'number' ? rec.lineTotal : 0,
    };
  });
  return {
    id,
    invoiceCode: String(data.invoiceCode ?? ''),
    partnerId: String(data.partnerId ?? ''),
    partnerAuthUid: String(data.partnerAuthUid ?? ''),
    shopName: String(data.shopName ?? ''),
    shopPhone: data.shopPhone ? String(data.shopPhone) : undefined,
    customerName: String(data.customerName ?? ''),
    customerPhone: data.customerPhone ? String(data.customerPhone) : undefined,
    paymentMethod: (data.paymentMethod as StorePaymentMethod) ?? 'cod',
    notes: String(data.notes ?? ''),
    items,
    totalAmount: typeof data.totalAmount === 'number' ? data.totalAmount : 0,
    saleId: String(data.saleId ?? ''),
    printedCount: typeof data.printedCount === 'number' ? data.printedCount : 0,
    lastPrintedAt: data.lastPrintedAt ? toIsoString(data.lastPrintedAt) : undefined,
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

function generatePartnerInvoiceCode(): string {
  const year = new Date().getFullYear();
  const suffix = String(Math.floor(100000 + Math.random() * 900000));
  return `INV-${year}-${suffix}`;
}

export async function createPartnerInvoiceAndSale(input: {
  partner: Partner;
  customerName: string;
  customerPhone?: string;
  paymentMethod: StorePaymentMethod;
  notes?: string;
  items: PartnerInvoiceLine[];
}): Promise<{ invoice: PartnerInvoice; sale: PartnerSale }> {
  const invId = `pinv_${Date.now()}_${Math.floor(100 + Math.random() * 900)}`;
  const saleId = `ps_inv_${invId}`;
  const invoiceCode = generatePartnerInvoiceCode();
  const saleRefCode = generateRefCode('PT');
  const authUid = input.partner.authUid ?? auth.currentUser?.uid ?? '';
  const cleanShopPhone = normalizePhoneForStorage(input.partner.phone ?? '');
  const cleanCustPhone = normalizePhoneForStorage(input.customerPhone ?? '');
  const cleanCustName = clamp(input.customerName, 100);
  const cleanShopName = clamp(input.partner.shopName, 120);
  const cleanOwnerName = clamp(input.partner.ownerName, 100);
  const cleanNotes = clamp(input.notes ?? '', 400);

  const cleanedItems: PartnerInvoiceLine[] = input.items.slice(0, 60).map((line) => {
    const qty = Math.max(1, Math.min(1000, Math.round(Number(line.quantity) || 1)));
    const unitPrice = Math.max(1, Math.min(5000000, Math.round(Number(line.unitPrice) || 0)));
    const item: PartnerInvoiceLine = {
      title: clamp(line.title, 140),
      unit: clamp(line.unit, 40) || 'قطعة',
      quantity: qty,
      unitPrice,
      lineTotal: Math.round(qty * unitPrice),
    };
    if (line.productId) item.productId = clamp(line.productId, 128);
    return item;
  });

  const totalAmount = cleanedItems.reduce((sum, item) => sum + item.lineTotal, 0);
  const rate = Math.min(50, Math.max(0, Number(input.partner.commissionRate) || DEFAULT_PARTNER_COMMISSION_RATE));
  const { appShare: companyShare } = extractBaseAndMarkup(totalAmount, rate);
  const todayIso = new Date().toISOString().slice(0, 10);
  const nowIso = new Date().toISOString();

  const saleDescription = clamp(
    cleanedItems
      .map((item) => `${item.title} ×${item.quantity}`)
      .join('، '),
    400
  );

  const invoicePayload: Record<string, unknown> = {
    invoiceCode,
    partnerId: clamp(input.partner.id, 128),
    partnerAuthUid: clamp(authUid, 128),
    shopName: cleanShopName,
    customerName: cleanCustName,
    paymentMethod: input.paymentMethod,
    notes: cleanNotes,
    items: cleanedItems,
    totalAmount,
    saleId,
    printedCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (cleanShopPhone.replace(/\D/g, '').length >= 8) {
    invoicePayload.shopPhone = cleanShopPhone;
  }
  if (cleanCustPhone.replace(/\D/g, '').length >= 8) {
    invoicePayload.customerPhone = cleanCustPhone;
  }

  const salePayload: Record<string, unknown> = {
    referenceCode: saleRefCode,
    partnerId: clamp(input.partner.id, 128),
    partnerAuthUid: clamp(authUid, 128),
    shopName: cleanShopName,
    ownerName: cleanOwnerName,
    customerName: cleanCustName,
    invoiceRef: invoiceCode,
    description: saleDescription,
    saleDate: todayIso,
    saleAmount: totalAmount,
    commissionRate: rate,
    companyShare,
    status: 'pending_approval' as PartnerSaleStatus,
    adminNote: `فاتورة مباشرة صادرة من المعرض (${invoiceCode})`,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, PARTNER_INVOICES_COLLECTION, invId), invoicePayload);
    batch.set(doc(db, PARTNER_SALES_COLLECTION, saleId), salePayload);
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${PARTNER_INVOICES_COLLECTION}/${invId}`);
  }

  const invoice: PartnerInvoice = {
    id: invId,
    invoiceCode,
    partnerId: invoicePayload.partnerId as string,
    partnerAuthUid: invoicePayload.partnerAuthUid as string,
    shopName: cleanShopName,
    shopPhone: invoicePayload.shopPhone ? (invoicePayload.shopPhone as string) : undefined,
    customerName: cleanCustName,
    customerPhone: invoicePayload.customerPhone ? (invoicePayload.customerPhone as string) : undefined,
    paymentMethod: input.paymentMethod,
    notes: cleanNotes,
    items: cleanedItems,
    totalAmount,
    saleId,
    printedCount: 0,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const sale: PartnerSale = {
    id: saleId,
    referenceCode: saleRefCode,
    partnerId: salePayload.partnerId as string,
    partnerAuthUid: salePayload.partnerAuthUid as string,
    shopName: cleanShopName,
    ownerName: cleanOwnerName,
    customerName: cleanCustName,
    invoiceRef: invoiceCode,
    description: saleDescription,
    saleDate: todayIso,
    saleAmount: totalAmount,
    commissionRate: rate,
    companyShare,
    status: 'pending_approval',
    adminNote: salePayload.adminNote as string,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  // فاتورة المحل بتخصم من المخزون
  for (const line of input.items) {
    if (line.productId) await adjustProductStock(line.productId, -line.quantity);
  }

  return { invoice, sale };
}

export async function markPartnerInvoicePrinted(invoiceId: string): Promise<void> {
  const path = `${PARTNER_INVOICES_COLLECTION}/${invoiceId}`;
  try {
    await updateDoc(doc(db, PARTNER_INVOICES_COLLECTION, invoiceId), {
      printedCount: increment(1),
      lastPrintedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchPartnerInvoicesForPartner(
  partnerAuthUid: string
): Promise<PartnerInvoice[]> {
  try {
    const q = query(
      collection(db, PARTNER_INVOICES_COLLECTION),
      where('partnerAuthUid', '==', partnerAuthUid),
      limit(150)
    );
    const snapshot = await getDocs(q);
    return snapshot.docs
      .map((d) => mapPartnerInvoiceDoc(d.id, d.data()))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, PARTNER_INVOICES_COLLECTION);
  }
}

export async function fetchAllPartnerInvoicesForAdmin(): Promise<PartnerInvoice[]> {
  try {
    const q = query(
      collection(db, PARTNER_INVOICES_COLLECTION),
      orderBy('createdAt', 'desc'),
      limit(200)
    );
    const snapshot = await getDocs(q);
    return snapshot.docs.map((d) => mapPartnerInvoiceDoc(d.id, d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, PARTNER_INVOICES_COLLECTION);
  }
}

export function buildPartnerInvoiceWhatsAppUrl(invoice: PartnerInvoice): string {
  const dateLabel = new Date(invoice.createdAt).toLocaleDateString('ar-EG');
  const lines = [
    `🧾 *فاتورة شراء — ${invoice.shopName}*`,
    `عبر منصة الماسة للخدمات الفنية`,
    '━━━━━━━━━━━━━━',
    `رقم الفاتورة: ${invoice.invoiceCode}`,
    `التاريخ: ${dateLabel}`,
    `العميل: أ/ ${invoice.customerName}`,
    `طريقة الدفع: ${STORE_PAYMENT_METHOD_LABELS[invoice.paymentMethod]}`,
    '━━━━━━━━━━━━━━',
    ...invoice.items.map(
      (item, idx) =>
        `${idx + 1}) ${item.title} — ${item.quantity} ${item.unit} × ${item.unitPrice.toLocaleString('ar-EG')} = ${item.lineTotal.toLocaleString('ar-EG')} ج.م`
    ),
    '━━━━━━━━━━━━━━',
    `الإجمالي الكلي: *${invoice.totalAmount.toLocaleString('ar-EG')} ج.م*`,
    ...(invoice.notes ? [`ملاحظات: ${invoice.notes}`] : []),
    '',
    'شكراً لتعاملكم معنا! 🌟',
  ];
  const target = invoice.customerPhone?.replace(/\D/g, '') ?? '';
  if (target.length >= 8) {
    return `https://wa.me/${formatEgyptIntl(target)}?text=${encodeURIComponent(lines.join('\n'))}`;
  }
  return `https://wa.me/?text=${encodeURIComponent(lines.join('\n'))}`;
}

// =====================================
// Real-Time Firestore Listeners (onSnapshot)
// =====================================

function mapServiceRequestDoc(id: string, data: Record<string, unknown>): ServiceRequest {
  return {
    id,
    referenceCode: String(data.referenceCode ?? ''),
    customerName: String(data.customerName ?? ''),
    phone: String(data.phone ?? ''),
    area: String(data.area ?? ''),
    address: String(data.address ?? ''),
    serviceId: String(data.serviceId ?? ''),
    serviceTitle: String(data.serviceTitle ?? ''),
    preferredDate: String(data.preferredDate ?? ''),
    preferredSlot: String(data.preferredSlot ?? ''),
    notes: String(data.notes ?? ''),
    estimateSummary: data.estimateSummary ? String(data.estimateSummary) : undefined,
    status: (data.status as RequestStatus) ?? 'pending',
    source: (data.source as RequestSource) ?? 'web',
    customerUid: data.customerUid ? String(data.customerUid) : undefined,
    assignedTechnicianId: data.assignedTechnicianId ? String(data.assignedTechnicianId) : undefined,
    assignedTechnicianAuthUid: data.assignedTechnicianAuthUid
      ? String(data.assignedTechnicianAuthUid)
      : undefined,
    assignedTechnicianName: data.assignedTechnicianName
      ? String(data.assignedTechnicianName)
      : undefined,
    assignedTechnicianPhone: data.assignedTechnicianPhone
      ? String(data.assignedTechnicianPhone)
      : undefined,
    jobAmount: typeof data.jobAmount === 'number' ? data.jobAmount : undefined,
    commissionRate: typeof data.commissionRate === 'number' ? data.commissionRate : undefined,
    companyShare: typeof data.companyShare === 'number' ? data.companyShare : undefined,
    commissionPaid: typeof data.commissionPaid === 'boolean' ? data.commissionPaid : false,
    paymentNote: data.paymentNote ? String(data.paymentNote) : '',
    acceptedByTech: Boolean(data.acceptedByTech),
    paymentProofData: data.paymentProofData ? String(data.paymentProofData) : undefined,
    paymentProofNote: data.paymentProofNote ? String(data.paymentProofNote) : '',
    paymentProofStatus: (data.paymentProofStatus as PaymentProofStatus) ?? 'none',
    createdAt: toIsoString(data.createdAt),
    updatedAt: data.updatedAt ? toIsoString(data.updatedAt) : undefined,
    syncedToCloud: true,
  };
}

export function subscribeTechnicianProfile(
  authUid: string,
  onData: (tech: Technician | null) => void,
  onError?: (err: unknown) => void
): () => void {
  const q = query(
    collection(db, TECHNICIANS_COLLECTION),
    where('authUid', '==', authUid),
    limit(1)
  );
  return onSnapshot(
    q,
    (snap) => {
      if (snap.empty) onData(null);
      else onData(mapTechnicianDoc(snap.docs[0].id, snap.docs[0].data()));
    },
    (err) => onError?.(err)
  );
}

export function subscribeOrdersForTechnician(
  authUid: string,
  onData: (orders: ServiceRequest[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const q = query(
    collection(db, REQUESTS_COLLECTION),
    where('assignedTechnicianAuthUid', '==', authUid),
    limit(150)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapServiceRequestDoc(d.id, d.data()))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(list);
    },
    (err) => onError?.(err)
  );
}

export function subscribeOpenPublicOrders(
  onData: (orders: PublicOrder[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const q = query(
    collection(db, PUBLIC_ORDERS_COLLECTION),
    where('status', '==', 'pending'),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapPublicOrderDoc(d.data(), d.id))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(list);
    },
    (err) => onError?.(err)
  );
}

export function subscribePartnerProfile(
  authUid: string,
  onData: (partner: Partner | null) => void,
  onError?: (err: unknown) => void
): () => void {
  const q = query(
    collection(db, PARTNERS_COLLECTION),
    where('authUid', '==', authUid),
    limit(1)
  );
  return onSnapshot(
    q,
    (snap) => {
      if (snap.empty) onData(null);
      else onData(mapPartnerDoc(snap.docs[0].id, snap.docs[0].data()));
    },
    (err) => onError?.(err)
  );
}

export function subscribePartnerStoreOrders(
  authUid: string,
  onData: (orders: StoreOrder[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const q = query(
    collection(db, STORE_ORDERS_COLLECTION),
    where('partnerAuthUid', '==', authUid),
    limit(150)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapStoreOrderDoc(d.id, d.data()))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(list);
    },
    (err) => onError?.(err)
  );
}

export function subscribePartnerSales(
  authUid: string,
  onData: (sales: PartnerSale[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const q = query(
    collection(db, PARTNER_SALES_COLLECTION),
    where('partnerAuthUid', '==', authUid),
    limit(150)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapPartnerSaleDoc(d.id, d.data()))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(list);
    },
    (err) => onError?.(err)
  );
}

export function subscribePartnerProducts(
  authUid: string,
  onData: (products: MerchantProduct[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const q = query(
    collection(db, MERCHANT_PRODUCTS_COLLECTION),
    where('partnerAuthUid', '==', authUid),
    limit(150)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapMerchantProductDoc(d.id, d.data()))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(list);
    },
    (err) => onError?.(err)
  );
}

export function subscribePartnerInvoices(
  authUid: string,
  onData: (invoices: PartnerInvoice[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const q = query(
    collection(db, PARTNER_INVOICES_COLLECTION),
    where('partnerAuthUid', '==', authUid),
    limit(150)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapPartnerInvoiceDoc(d.id, d.data()))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(list);
    },
    (err) => onError?.(err)
  );
}

export function subscribeAllServiceRequestsForAdmin(
  onData: (orders: ServiceRequest[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const q = query(
    collection(db, REQUESTS_COLLECTION),
    orderBy('createdAt', 'desc'),
    limit(200)
  );
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => mapServiceRequestDoc(d.id, d.data()))),
    (err) => onError?.(err)
  );
}

export function subscribeAllStoreOrdersForAdmin(
  onData: (orders: StoreOrder[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const q = query(
    collection(db, STORE_ORDERS_COLLECTION),
    orderBy('createdAt', 'desc'),
    limit(200)
  );
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => mapStoreOrderDoc(d.id, d.data()))),
    (err) => onError?.(err)
  );
}

export function subscribeAllPartnerSalesForAdmin(
  onData: (sales: PartnerSale[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const q = query(
    collection(db, PARTNER_SALES_COLLECTION),
    orderBy('createdAt', 'desc'),
    limit(200)
  );
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => mapPartnerSaleDoc(d.id, d.data()))),
    (err) => onError?.(err)
  );
}

export function subscribeAllPartnerInvoicesForAdmin(
  onData: (invoices: PartnerInvoice[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const q = query(
    collection(db, PARTNER_INVOICES_COLLECTION),
    orderBy('createdAt', 'desc'),
    limit(200)
  );
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => mapPartnerInvoiceDoc(d.id, d.data()))),
    (err) => onError?.(err)
  );
}

// =====================================
// Customer Self-Cancellation (Owner Only)
// =====================================

export async function cancelServiceRequestByCustomer(
  order: Pick<
    ServiceRequest,
    'id' | 'referenceCode' | 'customerUid' | 'status' | 'acceptedByTech'
  >
): Promise<void> {
  try {
    await auth.authStateReady();
  } catch {
    // Proceed to check currentUser
  }
  const activeUser = auth.currentUser;
  const uid = activeUser?.uid;
  if (!activeUser || !uid) {
    throw new Error('AUTH_REQUIRED');
  }
  if (!order.customerUid || order.customerUid !== uid) {
    throw new Error('NOT_OWNER');
  }
  if (!canCustomerCancelOrder(order)) {
    throw new Error('CANNOT_CANCEL_STARTED');
  }
  try {
    await activeUser.getIdToken();
  } catch {
    // Let Firestore SDK handle token refresh
  }
  const path = `${REQUESTS_COLLECTION}/${order.id}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, REQUESTS_COLLECTION, order.id), {
      status: 'cancelled' as RequestStatus,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, TRACKING_COLLECTION, order.referenceCode), {
      status: 'cancelled' as RequestStatus,
      updatedAt: serverTimestamp(),
    });
    try {
      const pubRef = doc(db, PUBLIC_ORDERS_COLLECTION, order.referenceCode);
      const pubSnap = await getDoc(pubRef);
      if (pubSnap.exists()) {
        batch.update(pubRef, {
          status: 'cancelled' as RequestStatus,
          updatedAt: serverTimestamp(),
        });
      }
    } catch {
      // Legacy orders may not have a public_orders doc
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// =====================================
// Dynamic Calculator Pricing (Firestore: app_settings/calculator_pricing)
// =====================================

const APP_SETTINGS_COLLECTION = 'app_settings';
const CALCULATOR_PRICING_DOC_ID = 'calculator_pricing';

function clampNumber(val: unknown, fallback: number, min: number, max: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function mapCalculatorPricingDoc(data?: Record<string, unknown>): CalculatorPricingConfig {
  if (!data) return { ...DEFAULT_CALCULATOR_PRICING };
  const d = DEFAULT_CALCULATOR_PRICING;
  return {
    bathroomRoughIn: Math.round(clampNumber(data.bathroomRoughIn, d.bathroomRoughIn, 100, 1_000_000)),
    bathroomFullFinishing: Math.round(clampNumber(data.bathroomFullFinishing, d.bathroomFullFinishing, 100, 1_000_000)),
    kitchenRoughIn: Math.round(clampNumber(data.kitchenRoughIn, d.kitchenRoughIn, 100, 1_000_000)),
    kitchenFullFinishing: Math.round(clampNumber(data.kitchenFullFinishing, d.kitchenFullFinishing, 100, 1_000_000)),
    apartmentMultiplier: Math.round(clampNumber(data.apartmentMultiplier, d.apartmentMultiplier, 0.5, 5) * 100) / 100,
    villaMultiplier: Math.round(clampNumber(data.villaMultiplier, d.villaMultiplier, 0.5, 5) * 100) / 100,
    commercialMultiplier: Math.round(clampNumber(data.commercialMultiplier, d.commercialMultiplier, 0.5, 5) * 100) / 100,
    economyMultiplier: Math.round(clampNumber(data.economyMultiplier, d.economyMultiplier, 0.5, 5) * 100) / 100,
    standardMultiplier: Math.round(clampNumber(data.standardMultiplier, d.standardMultiplier, 0.5, 5) * 100) / 100,
    luxuryMultiplier: Math.round(clampNumber(data.luxuryMultiplier, d.luxuryMultiplier, 0.5, 5) * 100) / 100,
    maxSpreadFactor: Math.round(clampNumber(data.maxSpreadFactor, d.maxSpreadFactor, 1, 3) * 100) / 100,
    updatedAt: data.updatedAt ? toIsoString(data.updatedAt) : undefined,
  };
}

export async function fetchCalculatorPricing(): Promise<CalculatorPricingConfig> {
  try {
    const snap = await getDoc(doc(db, APP_SETTINGS_COLLECTION, CALCULATOR_PRICING_DOC_ID));
    if (!snap.exists()) return { ...DEFAULT_CALCULATOR_PRICING };
    return mapCalculatorPricingDoc(snap.data());
  } catch {
    return { ...DEFAULT_CALCULATOR_PRICING };
  }
}

export function subscribeCalculatorPricing(
  onData: (config: CalculatorPricingConfig) => void,
  onError?: (err: unknown) => void
): () => void {
  const ref = doc(db, APP_SETTINGS_COLLECTION, CALCULATOR_PRICING_DOC_ID);
  return onSnapshot(
    ref,
    (snap) => {
      onData(snap.exists() ? mapCalculatorPricingDoc(snap.data()) : { ...DEFAULT_CALCULATOR_PRICING });
    },
    (err) => onError?.(err)
  );
}

export async function saveCalculatorPricing(
  config: Omit<CalculatorPricingConfig, 'updatedAt'>
): Promise<CalculatorPricingConfig> {
  const normalized = mapCalculatorPricingDoc(config as unknown as Record<string, unknown>);
  const path = `${APP_SETTINGS_COLLECTION}/${CALCULATOR_PRICING_DOC_ID}`;
  const payload = {
    bathroomRoughIn: normalized.bathroomRoughIn,
    bathroomFullFinishing: normalized.bathroomFullFinishing,
    kitchenRoughIn: normalized.kitchenRoughIn,
    kitchenFullFinishing: normalized.kitchenFullFinishing,
    apartmentMultiplier: normalized.apartmentMultiplier,
    villaMultiplier: normalized.villaMultiplier,
    commercialMultiplier: normalized.commercialMultiplier,
    economyMultiplier: normalized.economyMultiplier,
    standardMultiplier: normalized.standardMultiplier,
    luxuryMultiplier: normalized.luxuryMultiplier,
    maxSpreadFactor: normalized.maxSpreadFactor,
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, APP_SETTINGS_COLLECTION, CALCULATOR_PRICING_DOC_ID), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
  return {
    ...normalized,
    updatedAt: new Date().toISOString(),
  };
}



