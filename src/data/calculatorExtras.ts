// إضافات الحاسبة: price = null معناها السعر بعد المعاينة. اكتب الرقم مكان null لما تحدد سعرك.
export const CALC_ADDONS: { id: string; label: string; price: number | null }[] = [
  { id: 'heater', label: 'تركيب سخان', price: null },
  { id: 'filter', label: 'تركيب فلتر مياه', price: null },
  { id: 'pump', label: 'تركيب موتور مياه', price: null },
  { id: 'tank', label: 'تركيب خزان مياه', price: null },
];

// نقاط السباكة. سعر النقطة = سعر الحمام ÷ 4، أو سعر المطبخ ÷ 2
export const CALC_POINTS: { id: string; label: string; room: 'bathroom' | 'kitchen' }[] = [
  { id: 'basin', label: 'حوض حمام', room: 'bathroom' },
  { id: 'toilet', label: 'قاعدة', room: 'bathroom' },
  { id: 'shower', label: 'دش أو بانيو', room: 'bathroom' },
  { id: 'shattaf', label: 'شطاف', room: 'bathroom' },
  { id: 'sink', label: 'حوض مطبخ', room: 'kitchen' },
  { id: 'washer', label: 'غسالة', room: 'kitchen' },
];

// كميات تقريبية للوحدة الواحدة (رقم الصنف من القائمة الجاهزة). راجعها حسب شغلك.
export const CALC_MATERIALS: { key: string; phase: 'rough' | 'finish'; bath: number; kitchen: number }[] = [
  { key: 'cat_ppr_20', phase: 'rough', bath: 16, kitchen: 10 },
  { key: 'cat_ppr_25', phase: 'rough', bath: 6, kitchen: 4 },
  { key: 'cat_ppr_elbow_20', phase: 'rough', bath: 20, kitchen: 10 },
  { key: 'cat_ppr_tee_20', phase: 'rough', bath: 8, kitchen: 4 },
  { key: 'cat_pvc_50', phase: 'rough', bath: 4, kitchen: 3 },
  { key: 'cat_pvc_110', phase: 'rough', bath: 3, kitchen: 0 },
  { key: 'cat_floor_drain', phase: 'rough', bath: 1, kitchen: 1 },
  { key: 'cat_teflon', phase: 'finish', bath: 3, kitchen: 2 },
  { key: 'cat_flex_hose', phase: 'finish', bath: 3, kitchen: 2 },
  { key: 'cat_bath_suite', phase: 'finish', bath: 1, kitchen: 0 },
  { key: 'cat_mixer_basin', phase: 'finish', bath: 1, kitchen: 0 },
  { key: 'cat_shataf_kit', phase: 'finish', bath: 1, kitchen: 0 },
  { key: 'cat_kitchen_sink_1', phase: 'finish', bath: 0, kitchen: 1 },
  { key: 'cat_mixer_kitchen', phase: 'finish', bath: 0, kitchen: 1 },
];
