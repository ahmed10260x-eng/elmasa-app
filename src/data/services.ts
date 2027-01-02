export type ServiceCategory = 'all' | 'leak' | 'construction' | 'maintenance';

export type PropertyType = 'apartment' | 'villa' | 'commercial';

export type FinishScope = 'rough_in' | 'finishing_only' | 'full_finishing';

export type FinishTier = 'economy' | 'standard' | 'luxury';

export type RequestStatus =
  | 'pending'
  | 'assigned'
  | 'confirmed'
  | 'completed'
  | 'cancelled';

/**
 * Customers may cancel their own order strictly while it is still pending review.
 */
export function canCustomerCancelOrder(order: {
  status: RequestStatus;
  acceptedByTech?: boolean;
}): boolean {
  return order.status === 'pending';
}

export type RegistrationStatus = 'pending_review' | 'approved' | 'rejected';

export type RequestSource = 'web' | 'estimator';

export type GovernorateOption = 'الغربية' | 'الدقهلية' | 'الغربية والدقهلية';

export type AppView =
  | 'home'
  | 'guest'
  | 'store'
  | 'booking'
  | 'calculator'
  | 'track'
  | 'login'
  | 'register'
  | 'technician_register'
  | 'technician_portal'
  | 'partner_portal'
  | 'customer_portal'
  | 'admin';

export type AdminRole = 'super_admin' | 'sub_admin';

export interface AdminPermissions {
  orders: boolean;
  technicians: boolean;
  finance: boolean;
  partners?: boolean;
}

export interface AdminAccount {
  uid: string;
  username: string;
  displayName: string;
  phone: string;
  role: AdminRole;
  active: boolean;
  permissions: AdminPermissions;
  createdAt: string;
  updatedAt?: string;
}

export const WHATSAPP_DISPLAY = '01097482071';
export const WHATSAPP_INTL = '201097482071';
export const PHONE_HREF = 'tel:+201097482071';
export const PHONE_SECONDARY_DISPLAY = '01505454666';
export const PHONE_SECONDARY_HREF = 'tel:+201505454666';
export const PAYMENT_WALLET_NUMBER = '01097482071';
export const SERVICE_COVERAGE_SHORT = 'الغربية والدقهلية · قريباً جميع المحافظات';
export const DEFAULT_COMMISSION_RATE = 15;
export const DEFAULT_PARTNER_COMMISSION_RATE = 10;
export const CONTRACT_VERSION = '2026-v1';
export const PARTNER_AGREEMENT_VERSION = '2026-v1';

export interface CalculatorPricingConfig {
  bathroomRoughIn: number;
  bathroomFullFinishing: number;
  kitchenRoughIn: number;
  kitchenFullFinishing: number;
  apartmentMultiplier: number;
  villaMultiplier: number;
  commercialMultiplier: number;
  economyMultiplier: number;
  standardMultiplier: number;
  luxuryMultiplier: number;
  maxSpreadFactor: number;
  updatedAt?: string;
}

export const DEFAULT_CALCULATOR_PRICING: CalculatorPricingConfig = {
  bathroomRoughIn: 3200,
  bathroomFullFinishing: 7800,
  kitchenRoughIn: 2200,
  kitchenFullFinishing: 4800,
  apartmentMultiplier: 1,
  villaMultiplier: 1.2,
  commercialMultiplier: 1.28,
  economyMultiplier: 0.85,
  standardMultiplier: 1,
  luxuryMultiplier: 1.35,
  maxSpreadFactor: 1.22,
};

/**
 * Add-on markup pricing model:
 * Merchants and technicians enter their net price (100% stays with them).
 * The platform adds `rate%` on top to produce the final customer-facing price.
 */
export function calculateCustomerPriceWithMarkup(basePrice: number, rate: number): number {
  const cleanBase = Math.max(0, Number(basePrice) || 0);
  const cleanRate = Math.max(0, Number(rate) || 0);
  return Math.round(cleanBase * (1 + cleanRate / 100));
}

export function extractBaseAndMarkup(
  customerTotal: number,
  rate: number
): { baseAmount: number; appShare: number } {
  const cleanTotal = Math.max(0, Number(customerTotal) || 0);
  const cleanRate = Math.max(0, Number(rate) || 0);
  if (cleanRate <= 0) {
    return { baseAmount: cleanTotal, appShare: 0 };
  }
  const baseAmount = Math.round((cleanTotal / (1 + cleanRate / 100)) * 100) / 100;
  const appShare = Math.round((cleanTotal - baseAmount) * 100) / 100;
  return { baseAmount, appShare };
}

export type PartnerSaleStatus = 'pending_approval' | 'approved' | 'paid' | 'rejected';

export interface Partner {
  id: string;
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
  agreementVersion: string;
  createdAt: string;
  updatedAt?: string;
}

export interface PartnerSale {
  id: string;
  referenceCode: string;
  partnerId: string;
  partnerAuthUid?: string;
  shopName: string;
  ownerName: string;
  customerName: string;
  invoiceRef?: string;
  description: string;
  saleDate: string;
  saleAmount: number;
  commissionRate: number;
  companyShare: number;
  status: PartnerSaleStatus;
  adminNote?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface CustomerAccount {
  uid: string;
  username: string;
  name: string;
  phone: string;
  area: string;
  address: string;
  email?: string;
  authProvider?: 'password' | 'google';
  createdAt: string;
  updatedAt?: string;
}

export type ResolvedUserRole =
  | { kind: 'admin' }
  | { kind: 'technician'; profile: Technician }
  | { kind: 'partner'; profile: Partner }
  | { kind: 'customer'; profile: CustomerAccount }
  | { kind: 'unknown' };

export const PARTNER_SALE_STATUS_LABELS: Record<PartnerSaleStatus, string> = {
  pending_approval: 'بانتظار موافقة الإدارة',
  approved: 'معتمدة (مستحقة السداد)',
  paid: 'تم السداد',
  rejected: 'مرفوضة',
};

export interface ServiceItem {
  id: string;
  title: string;
  shortTitle: string;
  category: Exclude<ServiceCategory, 'all'>;
  hasCalculator: boolean;
  summary: string;
}

export interface BookingEstimate {
  serviceId: string;
  serviceTitle: string;
  summaryText: string;
  minPrice: number;
  maxPrice: number;
  estimatedTime: string;
}

export interface Technician {
  id: string;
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
  contractVersion: string;
  avgRating: number;
  ratingCount: number;
  createdAt: string;
  updatedAt?: string;
}

export interface TechnicianReview {
  id: string;
  referenceCode: string;
  technicianId: string;
  technicianAuthUid?: string;
  technicianName: string;
  score: number;
  comment: string;
  createdAt: string;
}

export interface OrderTrackingInfo {
  referenceCode: string;
  serviceTitle: string;
  area: string;
  preferredDate: string;
  preferredSlot: string;
  status: RequestStatus;
  assignedTechnicianId?: string;
  assignedTechnicianAuthUid?: string;
  assignedTechnicianName?: string;
  acceptedBidId?: string;
  agreedPrice?: number;
  acceptedByTech?: boolean;
  ratingSubmitted: boolean;
  updatedAt: string;
}

export type PaymentProofStatus =
  | 'none'
  | 'awaiting_transfer'
  | 'submitted'
  | 'verified'
  | 'rejected';

export const PAYMENT_PROOF_STATUS_LABELS: Record<PaymentProofStatus, string> = {
  none: 'لا يوجد',
  awaiting_transfer: 'بانتظار تحويل النسبة',
  submitted: 'تم رفع إيصال التحويل (قيد المراجعة)',
  verified: 'تم اعتماد التحويل',
  rejected: 'مرفوض — يرجى إعادة الرفع',
};

export interface PublicOrder {
  referenceCode: string;
  requestId: string;
  serviceTitle: string;
  area: string;
  preferredDate: string;
  preferredSlot: string;
  notes: string;
  estimateSummary?: string;
  status: RequestStatus;
  bidsCount: number;
  createdAt: string;
  updatedAt: string;
}

export type OrderBidStatus = 'pending' | 'accepted' | 'rejected';

export interface OrderBid {
  id: string;
  referenceCode: string;
  requestId: string;
  technicianId: string;
  technicianAuthUid: string;
  technicianName: string;
  specialty: string;
  avgRating: number;
  ratingCount: number;
  proposedPrice: number;
  message: string;
  status: OrderBidStatus;
  createdAt: string;
  updatedAt: string;
}

export type ProductCategory =
  | 'تأسيس'
  | 'تشطيب'
  | 'أطقم صحية'
  | 'خلاطات ومحابس'
  | 'سخانات وفلاتر'
  | 'أخرى';

export const PRODUCT_CATEGORIES: ProductCategory[] = [
  'تأسيس',
  'تشطيب',
  'أطقم صحية',
  'خلاطات ومحابس',
  'سخانات وفلاتر',
  'أخرى',
];

export const PRODUCT_UNITS = ['قطعة', 'طقم', 'متر', 'لفة', 'كرتونة', 'عبوة'];

export interface MerchantProduct {
  id: string;
  partnerId: string;
  partnerAuthUid: string;
  shopName: string;
  shopPhone?: string;
  governorate: GovernorateOption;
  category: ProductCategory;
  title: string;
  description: string;
  brand?: string;
  catalogKey?: string;
  unit: string;
  price: number;
  stockQuantity?: number;
  imageData?: string;
  available: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PartnerInvoiceLine {
  productId?: string;
  title: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface PartnerInvoice {
  id: string;
  invoiceCode: string;
  partnerId: string;
  partnerAuthUid: string;
  shopName: string;
  shopPhone?: string;
  customerName: string;
  customerPhone?: string;
  paymentMethod: StorePaymentMethod;
  notes: string;
  items: PartnerInvoiceLine[];
  totalAmount: number;
  saleId: string;
  printedCount: number;
  lastPrintedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type StoreOrderStatus = 'new' | 'confirmed' | 'delivered' | 'cancelled';

export const STORE_ORDER_STATUS_LABELS: Record<StoreOrderStatus, string> = {
  new: 'طلب جديد',
  confirmed: 'تم التأكيد والتجهيز',
  delivered: 'تم التسليم',
  cancelled: 'ملغي',
};

export type StorePaymentMethod = 'cod' | 'vodafone_cash' | 'instapay';

export const STORE_PAYMENT_METHOD_LABELS: Record<StorePaymentMethod, string> = {
  cod: 'الدفع عند الاستلام',
  vodafone_cash: 'فودافون كاش',
  instapay: 'إنستاباي (InstaPay)',
};

export type StorePaymentStatus =
  | 'pending'
  | 'awaiting_verification'
  | 'verified'
  | 'rejected';

export const STORE_PAYMENT_STATUS_LABELS: Record<StorePaymentStatus, string> = {
  pending: 'عند الاستلام',
  awaiting_verification: 'بانتظار مراجعة التحويل',
  verified: 'تم تأكيد الدفع',
  rejected: 'تم رفض الإيصال',
};

export function generateRefCode(prefix: 'MS' | 'ST' | 'PT' | 'INV'): string {
  const year = new Date().getFullYear();
  let num = 0;
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    num = 100000 + (arr[0] % 900000);
  } else {
    num = Math.floor(100000 + Math.random() * 900000);
  }
  return `${prefix}-${year}-${num}`;
}

export interface StoreOrder {
  id: string;
  referenceCode: string;
  invoiceCode?: string;
  partnerId: string;
  partnerAuthUid?: string;
  shopName: string;
  shopPhone?: string;
  productId: string;
  productTitle: string;
  unit: string;
  unitPrice: number;
  quantity: number;
  totalAmount: number;
  customerName: string;
  phone: string;
  area: string;
  address: string;
  notes: string;
  customerUid?: string;
  paymentMethod?: StorePaymentMethod;
  paymentStatus?: StorePaymentStatus;
  paymentRef?: string;
  paymentProofData?: string;
  status: StoreOrderStatus;
  saleRecorded: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface StoreOrderTracking {
  referenceCode: string;
  partnerId: string;
  partnerAuthUid?: string;
  shopName: string;
  productTitle: string;
  quantity: number;
  totalAmount: number;
  status: StoreOrderStatus;
  ratingSubmitted: boolean;
  updatedAt: string;
}

export interface MerchantReview {
  id: string;
  referenceCode: string;
  partnerId: string;
  partnerAuthUid?: string;
  shopName: string;
  reviewerName: string;
  score: number;
  comment: string;
  createdAt: string;
}

export interface ServiceRequest {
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
  status: RequestStatus;
  source?: RequestSource;
  createdAt: string;
  updatedAt?: string;
  estimateSummary?: string;
  customerUid?: string;
  assignedTechnicianId?: string;
  assignedTechnicianAuthUid?: string;
  assignedTechnicianName?: string;
  assignedTechnicianPhone?: string;
  jobAmount?: number;
  commissionRate?: number;
  companyShare?: number;
  commissionPaid?: boolean;
  paymentNote?: string;
  acceptedByTech?: boolean;
  paymentProofData?: string;
  paymentProofNote?: string;
  paymentProofStatus?: PaymentProofStatus;
  syncedToCloud?: boolean;
}

export const SERVICES: ServiceItem[] = [
  {
    id: 'bathroom-finishing',
    title: 'تأسيس وتشطيب الحمامات',
    shortTitle: 'تأسيس وتشطيب حمام',
    category: 'construction',
    hasCalculator: true,
    summary: 'تأسيس شبكات التغذية والصرف والعزل المائي وتشطيب الأطقم الصحية والخلاطات.',
  },
  {
    id: 'kitchen-plumbing',
    title: 'تأسيس وتشطيب المطابخ',
    shortTitle: 'تأسيس وتشطيب مطبخ',
    category: 'construction',
    hasCalculator: true,
    summary: 'تمديد خطوط الحوض والغسالات والفلتر بميول صرف قياسية ومحابس مستقلة.',
  },
  {
    id: 'thermal-leak-detection',
    title: 'كشف التسريبات بالكاميرا الحرارية',
    shortTitle: 'كشف تسريب حراري',
    category: 'leak',
    hasCalculator: false,
    summary: 'فحص دقيق بدون تكسير وتحديد نقطة التسريب خلف السيراميك وتحت الأرضيات.',
  },
  {
    id: 'water-heaters',
    title: 'تركيب وصيانة السخانات',
    shortTitle: 'السخانات',
    category: 'maintenance',
    hasCalculator: false,
    summary: 'تركيب وصيانة السخانات الكهربائية والفورية والغاز والمركزية.',
  },
  {
    id: 'water-filters',
    title: 'تركيب وصيانة فلاتر المياه',
    shortTitle: 'فلاتر المياه',
    category: 'maintenance',
    hasCalculator: false,
    summary: 'تركيب فلاتر RO متعددة المراحل وتغيير الشمعات وقياس نسبة الأملاح.',
  },
  {
    id: 'emergency-maintenance',
    title: 'الصيانة الدورية وطوارئ السباكة',
    shortTitle: 'صيانة وطوارئ',
    category: 'leak',
    hasCalculator: false,
    summary: 'معالجة الكسور المفاجئة، استبدال المحابس، وتسليك الصرف.',
  },
];

export interface ServiceCenter {
  id: string;
  governorate: 'الغربية' | 'الدقهلية' | 'أخرى';
  name: string;
  label: string;
  villages: string[];
}

export const SERVICE_CENTERS: ServiceCenter[] = [
  // محافظة الغربية (8 مراكز مستقلة)
  {
    id: 'gh-tanta',
    governorate: 'الغربية',
    name: 'طنطا',
    label: 'الغربية — مركز طنطا',
    villages: [
      'مدينة طنطا',
      'برما',
      'محلة مرحوم',
      'محلة روح',
      'شوبر',
      'دفرة',
      'الرجدية',
      'سبرباي',
      'نفيا',
      'أخناواي',
      'شبشير الحصة',
      'كفر عصام',
      'خرسيت',
      'ميت حبيش البحرية',
      'ميت حبيش القبلية',
      'قحافة',
      'تلبنت قيصر',
      'صناديد',
      'منشأة جنزور',
      'فيشا سليم',
    ],
  },
  {
    id: 'gh-mahalla',
    governorate: 'الغربية',
    name: 'المحلة الكبرى',
    label: 'الغربية — مركز المحلة الكبرى',
    villages: [
      'مدينة المحلة الكبرى',
      'صفط تراب',
      'محلة أبو علي القنطرة',
      'الهياتم',
      'محلة حسن',
      'شبرا بابل',
      'البنوان',
      'سامول',
      'بشبيش',
      'بلقينا',
      'دمرو',
      'الجابرية',
      'الشهيدي',
      'دنوشر',
      'سنبارة',
      'كفر حجازي',
      'العامرية',
      'ميت الليت هاشم',
      'نمرة البصل',
      'الأبشيط',
    ],
  },
  {
    id: 'gh-kafr-el-zayat',
    governorate: 'الغربية',
    name: 'كفر الزيات',
    label: 'الغربية — مركز كفر الزيات',
    villages: [
      'مدينة كفر الزيات',
      'إبيار',
      'الدلجمون',
      'كفور بلشاي',
      'دلبشان',
      'مشلة',
      'أبو الغر',
      'قصر بغداد',
      'أكوا الحصة',
      'منشأة الكردي',
      'إدشاي',
      'قسطا',
      'كفر يعقوب',
      'كفر ديما',
      'كفر حشاد',
      'كفر مشلة',
      'بنوفر',
      'النحارية',
    ],
  },
  {
    id: 'gh-zefta',
    governorate: 'الغربية',
    name: 'زفتى',
    label: 'الغربية — مركز زفتى',
    villages: [
      'مدينة زفتى',
      'شبراملس',
      'تفهنا العزب',
      'سنباط',
      'نهطاي',
      'شرشابة',
      'سندبسط',
      'سنبو الكبرى',
      'حانوت',
      'دهتورة',
      'الضبابشة',
      'كفر الديب',
      'كفر الجزيرة',
      'كفر الصارم البحري',
      'كفر الصارم القبلي',
      'كفر كلا الباب',
      'مسجد وصيف',
      'الغريب',
      'فرسيس',
      'ششتا',
    ],
  },
  {
    id: 'gh-santa',
    governorate: 'الغربية',
    name: 'السنطة',
    label: 'الغربية — مركز السنطة',
    villages: [
      'مدينة السنطة',
      'القرشية',
      'شنراق',
      'الجميزة',
      'ميت يزيد',
      'ميت حواي',
      'شبراقاص',
      'أشناواي',
      'الجعفرية',
      'مسهلة',
      'بلاي',
      'كفر كلا الباب',
      'كفر سالم النحال',
      'السنطة البلد',
      'شندلات',
      'تطاي',
      'ميت ميمون',
      'سحيم',
      'بندرة',
    ],
  },
  {
    id: 'gh-basyoun',
    governorate: 'الغربية',
    name: 'بسيون',
    label: 'الغربية — مركز بسيون',
    villages: [
      'مدينة بسيون',
      'صا الحجر',
      'كتامة',
      'قرانشو',
      'الفرستق',
      'أبو حمر',
      'كفر المنشي أبو حمر',
      'مشال',
      'شبرا تنا',
      'شبرا طو',
      'كنيسة شبرا طو',
      'القضابة',
      'سلامون الغبار',
      'الحداد',
      'بار الحمام',
      'كفر الحمام',
      'كفر جعفر',
      'كفر الدوار',
      'كفر سالم الهباب',
      'كوم النجار',
      'ميت شريف',
      'ميت الخير',
      'محلة اللبن',
      'أطواب',
      'شبرا بالتوم',
      'نجريج',
      'الحمراء',
      'عزبة بسيون',
    ],
  },
  {
    id: 'gh-qutour',
    governorate: 'الغربية',
    name: 'قطور',
    label: 'الغربية — مركز قطور',
    villages: [
      'مدينة قطور',
      'أبشواي الملق',
      'بلتاج',
      'الشين',
      'دماط',
      'شبرا نياص',
      'سجين الكوم',
      'سماتاي',
      'محلة مسير',
      'العمة',
      'العتوة القبلية',
      'العتوة البحرية',
      'أميوط',
      'خباطة',
      'حوين',
      'نشيل',
      'الريانية',
      'كفر محلة مسير',
      'شبرا بلولة',
      'إبشواي',
    ],
  },
  {
    id: 'gh-samanoud',
    governorate: 'الغربية',
    name: 'سمنود',
    label: 'الغربية — مركز سمنود',
    villages: [
      'مدينة سمنود',
      'محلة زياد',
      'ميت عساس',
      'بهبيت الحجارة',
      'الناصرية',
      'ميت بدر حلاوة',
      'طليمة',
      'ميت حبيب الشرقية',
      'ميت هاشم',
      'أبو صير بنا',
      'العزيزية',
      'كفر العزيزية',
      'الراهبين',
      'كفر حسان',
      'كفر الثعبانية',
      'محلة خلف',
      'كفر الصارم',
      'كفر الشراقوة',
      'منشأة نظيف',
      'بنا أبو صير',
      'الناوية',
    ],
  },

  // محافظة الدقهلية (مراكز مستقلة)
  {
    id: 'dk-mansoura',
    governorate: 'الدقهلية',
    name: 'المنصورة',
    label: 'الدقهلية — مركز المنصورة',
    villages: [
      'مدينة المنصورة',
      'أويش الحجر',
      'بدين',
      'شبرا بدين',
      'برق العز',
      'المنصورية',
      'البقلية',
      'بدواي',
      'البرامون',
      'طناح',
      'منية سندوب',
      'سندوب',
      'نقيطة',
      'كوم الدربي',
      'تلبانة',
      'شاوة',
      'منية بدواي',
    ],
  },
  {
    id: 'dk-talkha',
    governorate: 'الدقهلية',
    name: 'طلخا',
    label: 'الدقهلية — مركز طلخا',
    villages: [
      'مدينة طلخا',
      'دميرة',
      'بطرة',
      'جوجر',
      'الطويلة',
      'بساط',
      'ميت الكرماء',
      'ميت عنتر',
      'كفر دميرة الجديد',
      'كفر دميرة القديم',
      'المنيل',
      'كتامة الشرقية',
      'ديسط',
    ],
  },
  {
    id: 'dk-mit-ghamr',
    governorate: 'الدقهلية',
    name: 'ميت غمر',
    label: 'الدقهلية — مركز ميت غمر',
    villages: [
      'مدينة ميت غمر',
      'دقادوس',
      'صهرجت الكبرى',
      'صهرجت الصغرى',
      'بشلا',
      'أتميدة',
      'ميت العامل',
      'سنتماي',
      'كوم النور',
      'ميت الفرماوي',
      'ميت يعيش',
      'أوليلة',
      'تفهنا الأشراف',
      'دنديط',
    ],
  },
  {
    id: 'dk-aga',
    governorate: 'الدقهلية',
    name: 'أجا',
    label: 'الدقهلية — مركز أجا',
    villages: [
      'مدينة أجا',
      'منية سمنود',
      'نوسا البحر',
      'نوسا الغيط',
      'شنشا',
      'سنجيد',
      'ميت أبو الحارث',
      'طنامل',
      'ديرب بقطارس',
      'بقطارس',
      'ميت فضالة',
      'صهرجت',
      'ميت معاند',
      'البيلوق',
    ],
  },
  {
    id: 'dk-dikirnis',
    governorate: 'الدقهلية',
    name: 'دكرنس',
    label: 'الدقهلية — مركز دكرنس',
    villages: [
      'مدينة دكرنس',
      'دموه',
      'ميت شرف',
      'منشأة عبد الرحمن',
      'ديمشلت',
      'كفر أبو علي',
      'الربيعات',
      'ميت ضافر',
      'ميت سودان',
      'القباب الكبرى',
      'القباب الصغرى',
      'أشمون الرمان',
    ],
  },
  {
    id: 'dk-sinbillawein',
    governorate: 'الدقهلية',
    name: 'السنبلاوين',
    label: 'الدقهلية — مركز السنبلاوين',
    villages: [
      'مدينة السنبلاوين',
      'برهمتوش',
      'المقاطعة',
      'طماي الزهايرة',
      'البوها',
      'الزريقي',
      'طاروط',
      'ميت غريطة',
      'ميت غزال',
      'كفر غنام',
      'غزالة',
      'بني سالم',
      'البيضاء',
    ],
  },
  {
    id: 'dk-shirbin',
    governorate: 'الدقهلية',
    name: 'شربين',
    label: 'الدقهلية — مركز شربين',
    villages: [
      'مدينة شربين',
      'رأس الخليج',
      'بساط كريم الدين',
      'الحصص',
      'كفر الأطرش',
      'أبو جلال',
      'الضهرية',
      'الأحمدية',
      'دنجواي',
      'كفر الشيخ عطية',
      'محلة إنجاق',
    ],
  },
  {
    id: 'dk-belqas',
    governorate: 'الدقهلية',
    name: 'بلقاس',
    label: 'الدقهلية — مركز بلقاس',
    villages: [
      'مدينة بلقاس',
      'المعصرة',
      'الستاموني',
      'الحفير والأمل',
      'الجوادية',
      'بلقاس خامس',
      'زيان',
      'الشوامي',
      'أبو ماضي',
      'قلابشو',
      'جمصة',
    ],
  },
  {
    id: 'dk-manzala',
    governorate: 'الدقهلية',
    name: 'المنزلة',
    label: 'الدقهلية — مركز المنزلة',
    villages: [
      'مدينة المنزلة',
      'البصراط',
      'المواجد',
      'ميت شريف',
      'العزازنة',
      'العزيزة',
      'الفروسات',
      'الحوتة',
      'النسيمية',
    ],
  },
  {
    id: 'dk-minyit-el-nasr',
    governorate: 'الدقهلية',
    name: 'منية النصر',
    label: 'الدقهلية — مركز منية النصر',
    villages: [
      'مدينة منية النصر',
      'ميت تمامة',
      'برمبال الجديدة',
      'برمبال القديمة',
      'الرياض',
      'منشأة عاصم',
      'كفر علام',
    ],
  },
  {
    id: 'dk-nabaroh',
    governorate: 'الدقهلية',
    name: 'نبروه',
    label: 'الدقهلية — مركز نبروه',
    villages: [
      'مدينة نبروه',
      'بهوت',
      'درين',
      'نشا',
      'كفر بهوت',
      'الطيبية',
      'المقطم',
    ],
  },
  {
    id: 'dk-tami-el-amdeed',
    governorate: 'الدقهلية',
    name: 'تمي الأمديد',
    label: 'الدقهلية — مركز تمي الأمديد',
    villages: [
      'مدينة تمي الأمديد',
      'الربع',
      'ظفر',
      'الكمال',
      'تاج العز',
      'صدقا',
      'أبو داوود',
    ],
  },
  {
    id: 'dk-bani-ebaid',
    governorate: 'الدقهلية',
    name: 'بني عبيد',
    label: 'الدقهلية — مركز بني عبيد',
    villages: [
      'مدينة بني عبيد',
      'ميت سويد',
      'العمادية',
      'الصلاحات',
      'اليوسيفية',
      'ميت فارس',
    ],
  },
  {
    id: 'dk-mit-salseel',
    governorate: 'الدقهلية',
    name: 'ميت سلسيل',
    label: 'الدقهلية — مركز ميت سلسيل',
    villages: ['مدينة ميت سلسيل', 'الكفر الجديد', 'اتميدة ميت سلسيل', 'الجمايلة'],
  },
  {
    id: 'dk-gamaliya',
    governorate: 'الدقهلية',
    name: 'الجمالية',
    label: 'الدقهلية — مركز الجمالية',
    villages: ['مدينة الجمالية', 'ميت مرجا سلسيل', 'الحرية', 'العزيزة الجمالية'],
  },
  {
    id: 'dk-matareya',
    governorate: 'الدقهلية',
    name: 'المطرية',
    label: 'الدقهلية — مركز المطرية',
    villages: ['مدينة المطرية', 'العصافرة', 'أولاد صبور'],
  },
  {
    id: 'dk-mahalet-damana',
    governorate: 'الدقهلية',
    name: 'محلة دمنة',
    label: 'الدقهلية — مركز محلة دمنة',
    villages: ['مدينة محلة دمنة', 'كفر الباز', 'منشأة السلام', 'ميت شداد'],
  },
  {
    id: 'other',
    governorate: 'أخرى',
    name: 'محافظة أخرى',
    label: 'محافظة أخرى (قريباً التغطية الكاملة)',
    villages: [],
  },
];

export const SERVICE_AREAS: string[] = SERVICE_CENTERS.map((c) => c.label);

export const OTHER_VILLAGE_OPTION = 'قرية / منطقة أخرى (اكتبها في العنوان)';

export function formatAreaValue(centerId: string, village: string): string {
  const center = SERVICE_CENTERS.find((c) => c.id === centerId) ?? SERVICE_CENTERS[0];
  if (center.governorate === 'أخرى') {
    return center.label.slice(0, 80);
  }
  const cleanVillage = village.trim();
  if (
    !cleanVillage ||
    cleanVillage === OTHER_VILLAGE_OPTION ||
    cleanVillage === center.villages[0]
  ) {
    return `${center.governorate} — مركز ${center.name}`.slice(0, 80);
  }
  return `${center.governorate} — ${center.name} — ${cleanVillage}`.slice(0, 80);
}

export function parseAreaValue(area: string): { centerId: string; village: string } {
  const clean = (area || '').trim();
  if (!clean) {
    return { centerId: SERVICE_CENTERS[0].id, village: '' };
  }
  for (const center of SERVICE_CENTERS) {
    if (clean === center.label) {
      return { centerId: center.id, village: '' };
    }
    if (center.governorate !== 'أخرى' && clean.includes(center.name)) {
      const parts = clean.split('—').map((p) => p.trim());
      if (parts.length >= 3) {
        const villagePart = parts.slice(2).join(' — ');
        if (center.villages.includes(villagePart)) {
          return { centerId: center.id, village: villagePart };
        }
      }
      return { centerId: center.id, village: '' };
    }
  }
  return { centerId: SERVICE_CENTERS[0].id, village: '' };
}

export const TIME_SLOTS = [
  'صباحاً (9:00 ص – 12:00 م)',
  'ظهراً (12:00 م – 3:00 م)',
  'عصراً (3:00 م – 6:00 م)',
  'مساءً (6:00 م – 9:00 م)',
  'سيتم الاتفاق هاتفياً / واتساب',
];

export const TECHNICIAN_SPECIALTIES = [
  'سباكة وتأسيس وتشطيب',
  'كشف تسريبات بالكاميرا الحرارية',
  'سخانات وفلاتر مياه',
  'صيانة عامة وطوارئ',
  'شامل جميع الخدمات',
];

export const GOVERNORATE_OPTIONS: GovernorateOption[] = [
  'الغربية',
  'الدقهلية',
  'الغربية والدقهلية',
];

export const PROPERTY_LABELS: Record<PropertyType, string> = {
  apartment: 'شقة سكنية',
  villa: 'فيلا أو دوبلكس',
  commercial: 'مكتب أو محل تجاري',
};

export const FINISH_SCOPE_LABELS: Record<FinishScope, string> = {
  rough_in: 'تأسيس فقط',
  finishing_only: 'تشطيب فقط',
  full_finishing: 'تأسيس وتشطيب كامل',
};

export const FINISH_TIER_LABELS: Record<FinishTier, string> = {
  economy: 'اقتصادي',
  standard: 'متوسط',
  luxury: 'فاخر',
};

export const STATUS_LABELS: Record<RequestStatus, string> = {
  pending: 'قيد المراجعة',
  assigned: 'تم التوجيه لفني',
  confirmed: 'تم التأكيد',
  completed: 'تم التنفيذ',
  cancelled: 'ملغي',
};

export const REGISTRATION_STATUS_LABELS: Record<RegistrationStatus, string> = {
  pending_review: 'طلب انضمام جديد',
  approved: 'معتمد',
  rejected: 'مرفوض',
};

// نسبة طلبات الفنيين: لحد 600 ج (سعر الفني) رسوم ثابتة 50 ج، وفوق كده بالنسبة المئوية
export const TECH_FLAT_LIMIT = 600;
export const TECH_FLAT_FEE = 50;

export function techCustomerPrice(net: number, rate: number): number {
  if (rate <= 0 || net <= 0) return Math.max(0, Math.round(net));
  return net <= TECH_FLAT_LIMIT
    ? Math.round(net + TECH_FLAT_FEE)
    : calculateCustomerPriceWithMarkup(net, rate);
}

// العكس: من المبلغ اللي العميل دفعه إلى صافي الفني ونصيب التطبيق
export function techSplit(total: number, rate: number): { baseAmount: number; appShare: number } {
  const clean = Math.max(0, Number(total) || 0);
  if (rate > 0) {
    if (clean <= TECH_FLAT_LIMIT + TECH_FLAT_FEE) {
      const appShare = Math.min(TECH_FLAT_FEE, clean);
      return { baseAmount: clean - appShare, appShare };
    }
    if (clean <= TECH_FLAT_LIMIT * (1 + rate / 100)) {
      return { baseAmount: TECH_FLAT_LIMIT, appShare: clean - TECH_FLAT_LIMIT };
    }
  }
  return extractBaseAndMarkup(clean, rate);
}

// الحسابات بتبدأ من التاريخ ده. اللي قبله محفوظ ومش داخل في الفلوس
export const ACCOUNTS_START = '2027-01-01';
export const isCounted = (r: { createdAt: string }) => r.createdAt >= ACCOUNTS_START;
