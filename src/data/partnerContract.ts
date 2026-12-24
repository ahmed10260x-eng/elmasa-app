import {
  DEFAULT_PARTNER_COMMISSION_RATE,
  PARTNER_AGREEMENT_VERSION,
  PHONE_SECONDARY_DISPLAY,
  WHATSAPP_DISPLAY,
} from './services';

export interface PartnerAgreementData {
  shopName: string;
  ownerName: string;
  phone: string;
  address: string;
  governorate: string;
  commercialReg?: string;
  commissionRate?: number;
  date?: string;
}

export interface ContractClause {
  title: string;
  body: string;
}

export function buildPartnerAgreementClauses(
  party: PartnerAgreementData
): ContractClause[] {
  const rate = party.commissionRate ?? DEFAULT_PARTNER_COMMISSION_RATE;
  const shop = party.shopName.trim() || '........................';
  const owner = party.ownerName.trim() || '........................';

  return [
    {
      title: 'البند الأول: نطاق الشراكة والتعاون',
      body: `يتفق الطرف الأول (شركة الماسة للخدمات الفنية) مع الطرف الثاني (معرض/محل: ${shop}، ويمثله أ/ ${owner}) على التعاون التجاري في توريد خامات السباكة والأدوات الصحية وإحالة العملاء المتبادلين داخل نطاق (${party.governorate}).`,
    },
    {
      title: 'البند الثاني: إضافة نسبة التطبيق فوق سعر المعرض',
      body: `يحدد الطرف الثاني سعره الصافي لكل صنف (المستحق له كاملاً دون أي خصم)، وتُضاف نسبة التطبيق (${rate}%) تلقائياً فوق السعر الأساسي ليظهر السعر النهائي للعميل. وعند التحصيل يحتفظ الطرف الثاني بكامل سعره الصافي وتؤول قيمة الإضافة فقط إلى شركة الماسة.`,
    },
    {
      title: 'البند الثالث: آلية التسجيل والموافقة',
      body: 'يُسجّل الطرف الثاني تفاصيل كل عملية بيع (اسم العميل، رقم الفاتورة إن وجد، الوصف، وقيمة البيع) عبر بوابة الشركاء بالتطبيق، وتخضع كل عملية لمراجعة وموافقة إدارة شركة الماسة لضمان الشفافية وحفظ حقوق الطرفين.',
    },
    {
      title: 'البند الرابع: حقوق المعرض / التاجر (الطرف الثاني)',
      body: 'تلتزم شركة الماسة بتوجيه عملائها وفنييها المعتمدين للتعامل مع المعرض في منطقته، وتوفير كشوف حساب دقيقة وموثقة توضح إجمالي المبيعات والنسب المعتمدة والمسددة والمتبقية دون أي رسوم خفية.',
    },
    {
      title: 'البند الخامس: الجودة والأمانة والأسعار',
      body: 'يلتزم الطرف الثاني بتوفير خامات ومنتجات أصلية ومطابقة للمواصفات وبأسعار عادلة لعملاء الشركة، وعدم إخفاء أو التلاعب في قيمة أي عملية بيع مشمولة بالاتفاقية.',
    },
    {
      title: 'البند السادس: التسوية والسداد',
      body: 'يتم توريد العمولات المستحقة للشركة أسبوعياً أو شهرياً أو عند إتمام كل عملية وفق الاتفاق، ويُثبَّت السداد رسمياً داخل لوحة التحكم ببصمة حالة «تم السداد».',
    },
    {
      title: 'البند السابع: إنهاء الشراكة وتسوية المستحقات',
      body: 'يحق لأي من الطرفين إنهاء الاتفاقية بإخطار خطي أو عبر واتساب مع الالتزام الكامل بتسوية جميع النسب والالتزامات المالية السابقة لتاريخ الإنهاء.',
    },
  ];
}

export function buildPartnerAgreementPlainText(
  party: PartnerAgreementData
): string {
  const rate = party.commissionRate ?? DEFAULT_PARTNER_COMMISSION_RATE;
  const dateLabel = party.date ?? new Date().toLocaleDateString('ar-EG');
  const clauses = buildPartnerAgreementClauses(party);

  const lines = [
    'اتفاقية شراكة وتوريد — شركة الماسة للخدمات الفنية',
    `نسخة الاتفاقية: ${PARTNER_AGREEMENT_VERSION} | التاريخ: ${dateLabel}`,
    '',
    `الطرف الأول: شركة الماسة للخدمات الفنية (${WHATSAPP_DISPLAY} / ${PHONE_SECONDARY_DISPLAY})`,
    `الطرف الثاني: معرض/محل ${party.shopName || '......'} — المالك: ${party.ownerName || '......'}`,
    `الهاتف: ${party.phone || '......'} | العنوان: ${party.address || '......'}`,
    party.commercialReg ? `السجل التجاري: ${party.commercialReg}` : '',
    `نسبة التطبيق المضافة فوق سعر المعرض: ${rate}% (دون أي خصم من سعر المعرض الصافي)`,
    '',
    ...clauses.flatMap((c) => [c.title, c.body, '']),
    'توقيع الطرف الأول (الشركة): شركة الماسة للخدمات الفنية',
    `توقيع الطرف الثاني (المعرض): ${party.ownerName || '..............'}`,
  ];

  return lines.filter((line, idx, arr) => !(line === '' && arr[idx - 1] === '')).join('\n');
}
