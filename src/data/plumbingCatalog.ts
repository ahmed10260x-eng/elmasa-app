import { ProductCategory } from './services';

export interface CatalogTemplateItem {
  id: string;
  title: string;
  category: ProductCategory;
  unit: string;
}

/**
 * Normalize Arabic product title for reliable matching between
 * the pre-built catalog checklist and the merchant's existing Firestore items.
 */
export function normalizeCatalogTitle(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ');
}

export const PLUMBING_CATALOG_TEMPLATES: CatalogTemplateItem[] = [
  // === تأسيس ===
  { id: 'cat_ppr_20', title: 'ماسورة بولي بروبلين ½ بوصة (20 مم)', category: 'تأسيس', unit: 'متر' },
  { id: 'cat_ppr_25', title: 'ماسورة بولي بروبلين ¾ بوصة (25 مم)', category: 'تأسيس', unit: 'متر' },
  { id: 'cat_ppr_32', title: 'ماسورة بولي بروبلين 1 بوصة (32 مم)', category: 'تأسيس', unit: 'متر' },
  { id: 'cat_ppr_elbow_20', title: 'كوع بولي بروبلين ½ بوصة', category: 'تأسيس', unit: 'قطعة' },
  { id: 'cat_ppr_elbow_25', title: 'كوع بولي بروبلين ¾ بوصة', category: 'تأسيس', unit: 'قطعة' },
  { id: 'cat_ppr_tee_20', title: 'تي (مشترك) بولي بروبلين ½ بوصة', category: 'تأسيس', unit: 'قطعة' },
  { id: 'cat_ppr_tee_25', title: 'تي (مشترك) بولي بروبلين ¾ بوصة', category: 'تأسيس', unit: 'قطعة' },
  { id: 'cat_ppr_coupler_20', title: 'جلبة لحام بولي بروبلين ½ بوصة', category: 'تأسيس', unit: 'قطعة' },
  { id: 'cat_ppr_coupler_25', title: 'جلبة لحام بولي بروبلين ¾ بوصة', category: 'تأسيس', unit: 'قطعة' },
  { id: 'cat_ppr_male_elbow', title: 'كوع بسن خارجي بولي ½ بوصة', category: 'تأسيس', unit: 'قطعة' },
  { id: 'cat_ppr_female_elbow', title: 'كوع بسن داخلي بولي ½ بوصة', category: 'تأسيس', unit: 'قطعة' },
  { id: 'cat_ppr_test_plug', title: 'طبة اختبار ضغط بولي ½ بوصة', category: 'تأسيس', unit: 'قطعة' },
  { id: 'cat_pvc_50', title: 'ماسورة صرف PVC قطر 2 بوصة (50 مم)', category: 'تأسيس', unit: 'متر' },
  { id: 'cat_pvc_75', title: 'ماسورة صرف PVC قطر 3 بوصة (75 مم)', category: 'تأسيس', unit: 'متر' },
  { id: 'cat_pvc_110', title: 'ماسورة صرف PVC قطر 4 بوصة (110 مم)', category: 'تأسيس', unit: 'متر' },
  { id: 'cat_pvc_elbow_50', title: 'كوع صرف PVC مفتوح 2 بوصة', category: 'تأسيس', unit: 'قطعة' },
  { id: 'cat_pvc_elbow_110', title: 'كوع صرف PVC مفتوح 4 بوصة', category: 'تأسيس', unit: 'قطعة' },
  { id: 'cat_pvc_y_110', title: 'مشترك واي (Y) صرف 4 بوصة', category: 'تأسيس', unit: 'قطعة' },
  { id: 'cat_floor_drain', title: 'بلاعة / سيفون أرضية صرف متعدد المخارج', category: 'تأسيس', unit: 'قطعة' },
  { id: 'cat_teflon', title: 'شريط تفلون عازل للسنون', category: 'تأسيس', unit: 'لفة' },
  { id: 'cat_pvc_glue', title: 'غراء مواسير صرف PVC', category: 'تأسيس', unit: 'عبوة' },

  // === تشطيب ===
  { id: 'cat_heater_hoses', title: 'طقم وصلات سخان نيكل (بارد / ساخن)', category: 'تشطيب', unit: 'طقم' },
  { id: 'cat_flex_hose', title: 'لي وصلة خلاط / سيفون نيكل 40 سم', category: 'تشطيب', unit: 'قطعة' },
  { id: 'cat_wc_screws', title: 'طقم مسامير تثبيت قاعدة أو حوض', category: 'تشطيب', unit: 'طقم' },
  { id: 'cat_drain_cover', title: 'وش بلاعة ستانلس مانع للرائحة 15×15', category: 'تشطيب', unit: 'قطعة' },
  { id: 'cat_sanitary_silicone', title: 'سيليكون صحي مقاوم للفطريات', category: 'تشطيب', unit: 'عبوة' },
  { id: 'cat_shataf_kit', title: 'شطاف خارجي كامل باللي والحامل', category: 'تشطيب', unit: 'طقم' },
  { id: 'cat_wc_seat', title: 'غطاء قعدة إفرنجي هيدروليك (سوفت كلوز)', category: 'تشطيب', unit: 'قطعة' },
  { id: 'cat_flush_machine', title: 'ماكينة طرد سيفون (صندوق طرد)', category: 'تشطيب', unit: 'قطعة' },
  { id: 'cat_bath_acc_set', title: 'طقم إكسسوارات حمام كامل', category: 'تشطيب', unit: 'طقم' },
  { id: 'cat_bath_mirror', title: 'مرآة حمام كاملة بالتثبيت', category: 'تشطيب', unit: 'قطعة' },
  { id: 'cat_shower_cabin', title: 'كابينة شاور زجاج سيكوريت', category: 'تشطيب', unit: 'طقم' },

  // === أطقم صحية ===
  { id: 'cat_bath_suite', title: 'طقم حمام كامل (قاعدة + حوض بعمود)', category: 'أطقم صحية', unit: 'طقم' },
  { id: 'cat_wc_floor', title: 'قاعدة تواليت إفرنجي أرضي', category: 'أطقم صحية', unit: 'قطعة' },
  { id: 'cat_wc_wall', title: 'قاعدة تواليت إفرنجي معلقة', category: 'أطقم صحية', unit: 'قطعة' },
  { id: 'cat_concealed_tank', title: 'صندوق طرد دفن بالشاسيه', category: 'أطقم صحية', unit: 'طقم' },
  { id: 'cat_basin_pedestal', title: 'حوض حمام بعمود', category: 'أطقم صحية', unit: 'طقم' },
  { id: 'cat_basin_counter', title: 'حوض حمام فوق الرخامة (بيضاوي / مربع)', category: 'أطقم صحية', unit: 'قطعة' },
  { id: 'cat_kitchen_sink_1', title: 'حوض مطبخ ستانلس عين واحدة', category: 'أطقم صحية', unit: 'قطعة' },
  { id: 'cat_kitchen_sink_2', title: 'حوض مطبخ ستانلس عينين', category: 'أطقم صحية', unit: 'قطعة' },
  { id: 'cat_bathtub_150', title: 'بانيو أكريليك مقاس 150 سم', category: 'أطقم صحية', unit: 'قطعة' },
  { id: 'cat_bathtub_170', title: 'بانيو أكريليك مقاس 170 سم', category: 'أطقم صحية', unit: 'قطعة' },
  { id: 'cat_shower_tray', title: 'حوض قدم شاور أكريليك', category: 'أطقم صحية', unit: 'قطعة' },

  // === خلاطات ومحابس ===
  { id: 'cat_mixer_basin', title: 'خلاط حوض حمام (قلب سيراميك)', category: 'خلاطات ومحابس', unit: 'قطعة' },
  { id: 'cat_mixer_kitchen', title: 'خلاط مطبخ رقبة عالية / متحركة', category: 'خلاطات ومحابس', unit: 'قطعة' },
  { id: 'cat_mixer_shower', title: 'خلاط بانيو / دش كامل', category: 'خلاطات ومحابس', unit: 'قطعة' },
  { id: 'cat_shower_column', title: 'طقم مسطرة دش كاملة (هاند + هيد)', category: 'خلاطات ومحابس', unit: 'طقم' },
  { id: 'cat_shower_head', title: 'سماعة دش باللي والحامل', category: 'خلاطات ومحابس', unit: 'طقم' },
  { id: 'cat_angle_valve', title: 'محبس زاوية نحاس / كروم ½ بوصة', category: 'خلاطات ومحابس', unit: 'قطعة' },
  { id: 'cat_gate_valve_25', title: 'محبس بوابة / بلية رئيسي ¾ بوصة', category: 'خلاطات ومحابس', unit: 'قطعة' },
  { id: 'cat_concealed_valve_25', title: 'محبس دفن بولي / نحاس ¾ بوصة', category: 'خلاطات ومحابس', unit: 'قطعة' },
  { id: 'cat_concealed_valve_32', title: 'محبس دفن بولي / نحاس 1 بوصة', category: 'خلاطات ومحابس', unit: 'قطعة' },
  { id: 'cat_washer_valve', title: 'محبس غسالة كروم ½×¾ بوصة', category: 'خلاطات ومحابس', unit: 'قطعة' },
  { id: 'cat_garden_tap', title: 'حنفية بلدي / حديقة نحاس', category: 'خلاطات ومحابس', unit: 'قطعة' },
  { id: 'cat_check_valve', title: 'رداد مياه نحاس (شيك بلف)', category: 'خلاطات ومحابس', unit: 'قطعة' },

  // === سخانات وفلاتر ===
  { id: 'cat_heater_el_30', title: 'سخان كهرباء 30 لتر', category: 'سخانات وفلاتر', unit: 'قطعة' },
  { id: 'cat_heater_el_50', title: 'سخان كهرباء 50 لتر', category: 'سخانات وفلاتر', unit: 'قطعة' },
  { id: 'cat_heater_el_80', title: 'سخان كهرباء 80 لتر', category: 'سخانات وفلاتر', unit: 'قطعة' },
  { id: 'cat_heater_gas_6', title: 'سخان غاز 6 لتر', category: 'سخانات وفلاتر', unit: 'قطعة' },
  { id: 'cat_heater_gas_10', title: 'سخان غاز 10 لتر', category: 'سخانات وفلاتر', unit: 'قطعة' },
  { id: 'cat_filter_3', title: 'فلتر مياه 3 مراحل', category: 'سخانات وفلاتر', unit: 'طقم' },
  { id: 'cat_filter_5', title: 'فلتر مياه 5 مراحل', category: 'سخانات وفلاتر', unit: 'طقم' },
  { id: 'cat_filter_7', title: 'فلتر مياه 7 مراحل بالتناضح العكسي (RO)', category: 'سخانات وفلاتر', unit: 'طقم' },
  { id: 'cat_filter_candles_3', title: 'طقم شمعات فلتر 3 مراحل', category: 'سخانات وفلاتر', unit: 'طقم' },
  { id: 'cat_pump_half', title: 'موتور مياه نصف حصان', category: 'سخانات وفلاتر', unit: 'قطعة' },
  { id: 'cat_pump_1hp', title: 'موتور مياه 1 حصان', category: 'سخانات وفلاتر', unit: 'قطعة' },
  { id: 'cat_flowmac', title: 'جهاز فلوماك تحكم أوتوماتيك للموتور', category: 'سخانات وفلاتر', unit: 'قطعة' },

  // === أخرى ===
  { id: 'cat_submersible_pump', title: 'طلمبة صرف غاطسة', category: 'أخرى', unit: 'قطعة' },
  { id: 'cat_water_meter', title: 'عداد مياه منزلي معتمد', category: 'أخرى', unit: 'قطعة' },
  { id: 'cat_washer_drain_hose', title: 'لي صرف غسالة أوتوماتيك', category: 'أخرى', unit: 'قطعة' },
  { id: 'cat_basin_waste', title: 'هراب حوض (ستريت / كباية)', category: 'أخرى', unit: 'قطعة' },
  { id: 'cat_flex_siphon', title: 'سيفونة صرف حوض مرنة', category: 'أخرى', unit: 'قطعة' },
];
