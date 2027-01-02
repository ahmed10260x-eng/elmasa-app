export interface CommonIssuePriceItem {
  id: string;
  category: 'كشف وتسليك' | 'خلاطات ومحابس' | 'سخانات وفلاتر' | 'أطقم وتأسيس';
  title: string;
  priceFrom: number;
  priceTo: number;
  priceDisplayLabel?: string;
  unitLabel: string;
  warrantyLabel: string;
  note: string;
}

export const COMMON_ISSUE_CATEGORIES: Array<'الكل' | CommonIssuePriceItem['category']> = [
  'الكل',
  'كشف وتسليك',
  'خلاطات ومحابس',
  'سخانات وفلاتر',
  'أطقم وتأسيس',
];

export const COMMON_ISSUES_PRICES: CommonIssuePriceItem[] = [
  {
    id: 'thermal_leak',
    category: 'كشف وتسليك',
    title: 'كشف تسريبات المياه بالكاميرا الحرارية بدون تكسير',
    priceFrom: 700,
    priceTo: 700,
    priceDisplayLabel: 'يبدأ من 700 ج.م',
    unitLabel: 'للمناطق القريبة (+ الانتقال للبعيد)',
    warrantyLabel: 'إعادة فحص 14 يوماً',
    note: 'أقل سعر 700 ج.م للمناطق القريبة فقط، وللمناطق البعيدة تُضاف تكلفة الأجرة والمواصلات والتأخير حسب المسافة — يُؤكَّد السعر النهائي قبل الزيارة.',
  },
  {
    id: 'inspection_only',
    category: 'كشف وتسليك',
    title: 'معاينة فنية وفحص شامل لشبكة المياه والصرف',
    priceFrom: 150,
    priceTo: 250,
    unitLabel: 'للزيارة',
    warrantyLabel: 'تُخصم عند التنفيذ',
    note: 'داخل نطاق الغربية والدقهلية — يُحدد السعر النهائي قبل البدء.',
  },
  {
    id: 'drain_unclog',
    category: 'كشف وتسليك',
    title: 'تسليك بلاعة حمام أو مطبخ أو صفاية أرضية',
    priceFrom: 200,
    priceTo: 450,
    unitLabel: 'للنقطة',
    warrantyLabel: 'ضمان 30 يوماً',
    note: 'مصنعية فقط حسب شدة الانسداد وطول الخط.',
  },
  {
    id: 'main_pipe_unclog',
    category: 'كشف وتسليك',
    title: 'تسليك خط صرف رئيسي أو عمود عمل بالسوستة',
    priceFrom: 400,
    priceTo: 950,
    unitLabel: 'للخط',
    warrantyLabel: 'ضمان 30 يوماً',
    note: 'للمباني السكنية والمنازل — يُراجع قبل العمل.',
  },
  {
    id: 'mixer_cartridge',
    category: 'خلاطات ومحابس',
    title: 'إصلاح تنقيط خلاط أو تغيير قلب خلاط (هاند ميكسر)',
    priceFrom: 150,
    priceTo: 350,
    unitLabel: 'للخلاط',
    warrantyLabel: 'ضمان 30 يوماً',
    note: 'مصنعية فقط — سعر القلب حسب النوع والمقاس.',
  },
  {
    id: 'mixer_install',
    category: 'خلاطات ومحابس',
    title: 'تركيب أو استبدال خلاط حمام أو مطبخ أو شاور',
    priceFrom: 200,
    priceTo: 450,
    unitLabel: 'للقطعة',
    warrantyLabel: 'ضمان 90 يوماً',
    note: 'يشمل ضبط الجلب والاختبار ضد التسريب.',
  },
  {
    id: 'angle_valve',
    category: 'خلاطات ومحابس',
    title: 'تغيير محبس زاوية أو محبس شطاف أو لي مرن',
    priceFrom: 120,
    priceTo: 250,
    unitLabel: 'للقطعة',
    warrantyLabel: 'ضمان 30 يوماً',
    note: 'مصنعية فقط بدون ثمن القطعة أو بتوفير من معرضنا.',
  },
  {
    id: 'visible_leak_fix',
    category: 'خلاطات ومحابس',
    title: 'معالجة تسريب وصلة أو كوع أو جالون ظاهر',
    priceFrom: 200,
    priceTo: 500,
    unitLabel: 'للنقطة',
    warrantyLabel: 'ضمان 30 يوماً',
    note: 'يختلف السعر حسب مكان الوصلة وإمكانية الوصول.',
  },
  {
    id: 'heater_install',
    category: 'سخانات وفلاتر',
    title: 'تركيب أو صيانة سخان كهربائي مع اختبار الأمان',
    priceFrom: 300,
    priceTo: 600,
    unitLabel: 'للسخان',
    warrantyLabel: 'ضمان 90 يوماً',
    note: 'يشمل ضبط صمام الأمان والليات وتجربة التشغيل.',
  },
  {
    id: 'gas_heater',
    category: 'سخانات وفلاتر',
    title: 'صيانة وتوصيل سخان غاز وفحص ضغط المياه',
    priceFrom: 300,
    priceTo: 650,
    unitLabel: 'للسخان',
    warrantyLabel: 'ضمان 90 يوماً',
    note: 'فحص سريان المياه والمحابس والوصلات (بدون تعديل شبكة الغاز الرئيسية).',
  },
  {
    id: 'filter_install',
    category: 'سخانات وفلاتر',
    title: 'تركيب فلتر مياه (3 أو 5 أو 7 مراحل) أو تغيير شمعات',
    priceFrom: 180,
    priceTo: 500,
    unitLabel: 'للجهاز',
    warrantyLabel: 'ضمان 90 يوماً',
    note: 'تغيير الشمعات 180–250 ج.م، والتركيب الكامل حتى 500 ج.م.',
  },
  {
    id: 'flush_tank',
    category: 'أطقم وتأسيس',
    title: 'إصلاح أو تغيير ماكينة صندوق الطرد (سيفون / كومبنيشن)',
    priceFrom: 180,
    priceTo: 400,
    unitLabel: 'للصندوق',
    warrantyLabel: 'ضمان 60 يوماً',
    note: 'يعالج التسريب المستمر وهدر المياه داخل القاعدة.',
  },
  {
    id: 'sanitary_install',
    category: 'أطقم وتأسيس',
    title: 'تركيب قاعدة حمام أو حوض وجه أو وحدة حوض',
    priceFrom: 350,
    priceTo: 850,
    unitLabel: 'للقطعة',
    warrantyLabel: 'ضمان 90 يوماً',
    note: 'يشمل التثبيت والسيليكون واختبار الصرف ومنع الروائح.',
  },
  {
    id: 'rough_in_point',
    category: 'أطقم وتأسيس',
    title: 'تأسيس وتجديد شبكة سباكة كاملة مع اختبار الضغط',
    priceFrom: 3500,
    priceTo: 12000,
    unitLabel: 'للحمام / المطبخ',
    warrantyLabel: 'ضمان 12 شهراً',
    note: 'مصنعية فقط حسب عدد المخارج ونوع المواسير (استخدم الحاسبة لتقدير دقيق).',
  },
];

export interface WarrantyTier {
  id: string;
  duration: string;
  title: string;
  details: string;
}

export const WRITTEN_WARRANTY_TIERS: WarrantyTier[] = [
  {
    id: 'leak_report',
    duration: '14 يوماً',
    title: 'دقة فحص الكاميرا الحرارية',
    details: 'إعادة الفحص مجاناً إذا عاد نفس التسريب في نفس النقطة التي تم تحديدها بالتقرير.',
  },
  {
    id: 'maintenance',
    duration: '30 يوماً',
    title: 'الصيانة السريعة والتسليك وإصلاح التسريب',
    details: 'ضمان مكتوب على جودة المصنعية وإحكام الوصلات وعدم تكرار العطل لنفس السبب.',
  },
  {
    id: 'installation',
    duration: '90 يوماً',
    title: 'تركيب السخانات والفلاتر والخلاطات والأطقم',
    details: 'ضمان على سلامة التركيب والتثبيت وعدم وجود أي تسريب في الوصلات التي نفّذها الفني.',
  },
  {
    id: 'rough_in',
    duration: '12 شهراً',
    title: 'تأسيس السباكة الجديدة بعد اختبار الضغط',
    details: 'ضمان سنة كاملة على مصنعية التأسيس واللحامات بشرط اجتياز اختبار الضغط المعتمد وتوثيق الرقم المرجعي.',
  },
];

export const WARRANTY_COVERED_POINTS = [
  'جودة المصنعية وإحكام الوصلات واللحامات التي نفّذها فني الماسة المعتمد.',
  'معاينة الإصلاح مجاناً خلال مدة الضمان عند ظهور نفس العطل في نفس النقطة.',
  'توثيق كل خدمة برقم مرجعي واضح (MS-...) وتاريخ تنفيذ ومدة ضمان محددة.',
];

export const WARRANTY_EXCLUSION_POINTS = [
  'عيوب التصنيع في خامات اشتراها العميل من خارج المعارض المعتمدة لدينا (تخضع لضمان موردها).',
  'سوء الاستخدام أو الكسر الخارجي أو رمي مخلفات صلبة في خطوط الصرف.',
  'أي تعديل أو فك للوصلات بواسطة فني آخر غير تابع لمنصة الماسة بعد التسليم.',
  'تآكل القطع الاستهلاكية مثل الشمعات أو الجلود بعد عمرها الافتراضي.',
];

export const WARRANTY_DURATION_OPTIONS = [
  '14 يوماً (كشف تسريبات)',
  '30 يوماً (صيانة وتسليك)',
  '60 يوماً (صندوق طرد)',
  '90 يوماً (تركيب وتشطيب)',
  '12 شهراً (تأسيس جديد)',
] as const;
