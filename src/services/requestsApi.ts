import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  normalizeUsername,
  OperationType,
} from '../firebase';
import {
  AdminAccount,
  AdminPermissions,
  AdminRole,
  CONTRACT_VERSION,
  DEFAULT_COMMISSION_RATE,
  GovernorateOption,
  OrderTrackingInfo,
  RegistrationStatus,
  RequestSource,
  RequestStatus,
  ServiceRequest,
  STATUS_LABELS,
  Technician,
  TechnicianReview,
  WHATSAPP_INTL,
} from '../data/services';

const REQUESTS_COLLECTION = 'service_requests';
const TRACKING_COLLECTION = 'order_tracking';
const TECHNICIANS_COLLECTION = 'technicians';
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

export function formatEgyptIntl(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.startsWith('20') && digits.length >= 12) return digits;
  if (digits.startsWith('01') && digits.length === 11) return `2${digits}`;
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

  const currentUid = auth.currentUser?.uid;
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

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, REQUESTS_COLLECTION, cleanId), requestPayload);
    batch.set(doc(db, TRACKING_COLLECTION, refCode), trackingPayload);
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
  if (!/^MS-[0-9]{4}-[0-9]{4}$/.test(code)) {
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
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function assignTechnicianToRequestInFirestore(
  order: ServiceRequest,
  technician: Technician | null,
  nextStatus: RequestStatus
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

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, REQUESTS_COLLECTION, order.id), reqUpdate);
    batch.update(doc(db, TRACKING_COLLECTION, order.referenceCode), {
      status: nextStatus,
      assignedTechnicianId: technician ? clamp(technician.id, 128) : '',
      assignedTechnicianAuthUid: technician?.authUid
        ? clamp(technician.authUid, 128)
        : '',
      assignedTechnicianName: technician ? clamp(technician.name, 100) : '',
      updatedAt: serverTimestamp(),
    });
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
  const companyShare = Math.round(((amount * rate) / 100) * 100) / 100;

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
    if (/^MS-[0-9]{4}-[0-9]{4}$/.test(referenceCode)) {
      batch.delete(doc(db, TRACKING_COLLECTION, referenceCode));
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
