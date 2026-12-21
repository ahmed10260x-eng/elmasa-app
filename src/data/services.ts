export type ServiceCategory = 'all' | 'leak' | 'construction' | 'maintenance';

export type PropertyType = 'apartment' | 'villa' | 'commercial';

export type FinishScope = 'rough_in' | 'full_finishing';

export type FinishTier = 'economy' | 'standard' | 'luxury';

export type RequestStatus =
  | 'pending'
  | 'assigned'
  | 'confirmed'
  | 'completed'
  | 'cancelled';

export type RegistrationStatus = 'pending_review' | 'approved' | 'rejected';

export type RequestSource = 'web' | 'estimator';

export type GovernorateOption = 'الغربية' | 'الدقهلية' | 'الغربية والدقهلية';

export type AppView =
  | 'booking'
  | 'calculator'
  | 'track'
  | 'technician_register'
  | 'technician_portal'
  | 'admin';

export type AdminRole = 'super_admin' | 'sub_admin';

export interface AdminPermissions {
  orders: boolean;
  technicians: boolean;
  finance: boolean;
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
export const SERVICE_COVERAGE_SHORT = 'الغربية والدقهلية · قريباً جميع المحافظات';
export const DEFAULT_COMMISSION_RATE = 15;
export const CONTRACT_VERSION = '2026-v1';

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
  ratingSubmitted: boolean;
  updatedAt: string;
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

export const SERVICE_AREAS = [
  'الغربية — طنطا',
  'الغربية — المحلة الكبرى',
  'الغربية — كفر الزيات',
  'الغربية — زفتى والسنطة',
  'الغربية — بسيون وقطور وسمنود',
  'الدقهلية — المنصورة وطلخا',
  'الدقهلية — ميت غمر وأجا',
  'الدقهلية — دكرنس والسنبلاوين',
  'الدقهلية — شربين وبلقاس والمنزلة',
  'محافظة أخرى (قريباً التغطية الكاملة)',
];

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
