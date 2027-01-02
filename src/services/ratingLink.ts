function formatEgyptIntl(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.startsWith('00')) return digits.slice(2);
  if (digits.startsWith('20')) return digits;
  if (digits.startsWith('0')) return `2${digits}`;
  return `20${digits}`;
}

export function buildCustomerRatingPageUrl(referenceCode: string): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://ais-pre-xhdrmvvlcqlwshfu465lr5-1052945470922.europe-west2.run.app';
  return `${origin}/?track=${encodeURIComponent(referenceCode.trim().toUpperCase())}&rate=1`;
}

export function buildCustomerRatingWhatsAppUrl(input: {
  phone: string;
  customerName: string;
  referenceCode: string;
  serviceTitle: string;
  technicianName?: string;
}): string {
  const ratingUrl = buildCustomerRatingPageUrl(input.referenceCode);
  const techLine = input.technicianName
    ? `والفني *${input.technicianName}*`
    : 'والخدمة المقدّمة';
  const lines = [
    `أهلاً أ/ ${input.customerName} 🌟`,
    `شكراً لاختيارك *الماسة للخدمات الفنية* لتنفيذ خدمة (${input.serviceTitle}).`,
    `رقم الطلب المرجعي: ${input.referenceCode}`,
    '',
    `رأيك يهمنا جداً! اضغط على الرابط التالي لتقييم الخدمة ${techLine} خلال ثوانٍ:`,
    ratingUrl,
    '',
    'احتفظ بالرقم المرجعي للاستفادة من الضمان المكتوب 🛡️',
  ];
  const target = formatEgyptIntl(input.phone);
  return `https://wa.me/${target}?text=${encodeURIComponent(lines.join('\n'))}`;
}
