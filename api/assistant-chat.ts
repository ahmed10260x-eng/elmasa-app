import type { IncomingMessage, ServerResponse } from 'node:http';
import { GoogleGenAI } from '@google/genai';

interface AssistantMessage {
  role: 'user' | 'model';
  text: string;
}

interface AssistantBookingDraft {
  customerName: string;
  phone: string;
  area: string;
  address: string;
  serviceId: string;
  serviceTitle: string;
  preferredDate: string;
  preferredSlot: string;
  notes: string;
}

const VALID_SERVICE_IDS = new Set([
  'bathroom-finishing',
  'kitchen-plumbing',
  'thermal-leak-detection',
  'water-heaters',
  'water-filters',
  'emergency-maintenance',
]);

const SERVICE_TITLES_BY_ID: Record<string, string> = {
  'bathroom-finishing': 'تأسيس وتشطيب الحمامات',
  'kitchen-plumbing': 'تأسيس وتشطيب المطابخ',
  'thermal-leak-detection': 'كشف التسريبات بالكاميرا الحرارية',
  'water-heaters': 'تركيب وصيانة السخانات',
  'water-filters': 'تركيب وصيانة فلاتر المياه',
  'emergency-maintenance': 'الصيانة الدورية وطوارئ السباكة',
};

const VALID_SLOTS = [
  'صباحاً (9:00 ص – 12:00 م)',
  'ظهراً (12:00 م – 3:00 م)',
  'عصراً (3:00 م – 6:00 م)',
  'مساءً (6:00 م – 9:00 م)',
  'سيتم الاتفاق هاتفياً / واتساب',
];

const ASSISTANT_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    reply: {
      type: 'string',
      description: 'Concise Egyptian Arabic reply confirming details or asking only for the next missing field.',
    },
    readyToBook: {
      type: 'boolean',
      description: 'True ONLY when customerName, valid Egyptian phone, area, address, serviceId, and confirmation are present.',
    },
    suggestedPriceRange: {
      type: 'string',
      description: 'Optional Arabic price guide.',
    },
    booking: {
      type: 'object',
      properties: {
        customerName: { type: 'string' },
        phone: { type: 'string' },
        area: { type: 'string' },
        address: { type: 'string' },
        serviceId: { type: 'string' },
        serviceTitle: { type: 'string' },
        preferredDate: { type: 'string' },
        preferredSlot: { type: 'string' },
        notes: { type: 'string' },
      },
      required: [
        'customerName',
        'phone',
        'area',
        'address',
        'serviceId',
        'serviceTitle',
        'preferredDate',
        'preferredSlot',
        'notes',
      ],
    },
  },
  required: ['reply', 'readyToBook', 'suggestedPriceRange', 'booking'],
} as const;

let cachedAi: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  if (!cachedAi) {
    cachedAi = new GoogleGenAI({ apiKey });
  }
  return cachedAi;
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(payload);
}

async function readJsonBody(req: IncomingMessage, maxBytes = 64 * 1024): Promise<unknown> {
  const existingBody = (req as IncomingMessage & { body?: unknown }).body;
  if (existingBody && typeof existingBody === 'object') return existingBody;
  if (typeof existingBody === 'string') return JSON.parse(existingBody);

  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) throw new Error('PAYLOAD_TOO_LARGE');
    chunks.push(buf);
  }
  if (total === 0) return {};
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

function normalizeDigits(input: string): string {
  return (input || '')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

function getTodayIsoDate(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function buildSystemInstruction(mode: 'chat' | 'extract'): string {
  const today = getTodayIsoDate();
  const baseCatalog = `
الخدمات المعتمدة (استخدم أحد الـ IDs بدقة):
- bathroom-finishing: تأسيس وتشطيب الحمامات
- kitchen-plumbing: تأسيس وتشطيب المطابخ
- thermal-leak-detection: كشف التسريبات بالكاميرا الحرارية
- water-heaters: تركيب وصيانة السخانات
- water-filters: تركيب وصيانة فلاتر المياه
- emergency-maintenance: الصيانة الدورية وطوارئ السباكة

قائمة الأسعار الاسترشادية (مصنعية فقط):
- كشف تسريبات المياه بالكاميرا الحرارية بدون تكسير: يبدأ من 700 ج.م كحد أدنى للمناطق القريبة فقط (ممنوع تماماً ذكر 400 أو 450 أو 900 ج.م). للمناطق البعيدة تُضاف تكلفة الأجرة والمواصلات والتأخير/الانتظار حسب المسافة، ويُؤكَّد السعر النهائي قبل الزيارة (إعادة فحص 14 يوماً)
- معاينة فنية وفحص شامل: 150 – 250 ج.م (تُخصم عند التنفيذ)
- تسليك بلاعة حمام أو مطبخ أو صفاية: 200 – 450 ج.م (ضمان 30 يوماً)
- تسليك خط صرف رئيسي بالسوستة: 400 – 950 ج.م (ضمان 30 يوماً)
- إصلاح تنقيط خلاط أو تغيير قلب خلاط: 150 – 350 ج.م (ضمان 30 يوماً)
- تركيب أو استبدال خلاط: 200 – 450 ج.م (ضمان 90 يوماً)
- تغيير محبس زاوية أو شطاف أو لي: 120 – 250 ج.م (ضمان 30 يوماً)
- معالجة تسريب وصلة ظاهرة: 200 – 500 ج.م (ضمان 30 يوماً)
- تركيب أو صيانة سخان كهربائي: 300 – 600 ج.م (ضمان 90 يوماً)
- صيانة وتوصيل سخان غاز: 300 – 650 ج.م (ضمان 90 يوماً)
- تركيب فلتر مياه (3/5/7 مراحل) أو تغيير شمعات: 180 – 500 ج.م (ضمان 90 يوماً)
- إصلاح ماكينة صندوق الطرد: 180 – 400 ج.م (ضمان 60 يوماً)
- تركيب قاعدة حمام أو حوض وجه: 350 – 850 ج.م (ضمان 90 يوماً)
- تأسيس وتجديد شبكة سباكة كاملة: 3500 – 12000 ج.م (ضمان 12 شهراً)

مناطق التغطية الأساسية: الغربية والدقهلية (ويُقبل أي عنوان داخل مصر مع توضيح تكلفة الانتقال للمناطق البعيدة).
فترات الموعد: ${VALID_SLOTS.join(' | ')}
تاريخ اليوم: ${today}. حوّل الأرقام العربية الهندية إلى (0-9).`;

  if (mode === 'extract') {
    return `أنت مساعد استخراج طلبات صيانة لشركة "الماسة للخدمات الفنية" في مصر. اقرأ محادثة الواتساب واستخرج بيانات الطلب بدقة في JSON. لا تخترع أرقاماً أو أسماء غير موجودة.${baseCatalog}`;
  }

  return `أنت "مساعد الماسة الذكي" لشركة "الماسة للخدمات الفنية" للسباكة في مصر. تتكلم بالعامية المصرية المهذبة وباختصار شديد (جملتان في كل رد).
1) اسمع المشكلة، ولو سأل عن السعر أعطه السعر المعتمد مع الضمان ووضّح إن السعر النهائي يُؤكَّد قبل الشغل. وبالأخص في كشف التسريبات الحرارية: يبدأ من 700 ج.م كحد أدنى للمناطق القريبة فقط، وللمناطق البعيدة تُضاف المواصلات والأجرة والتأخير حسب المسافة (لا تذكر 400 أو 450 أو 900 أبداً).
2) اجمع البيانات بالتدريج: الخدمة، الاسم، رقم الموبايل (11 رقم يبدأ بـ 01)، المنطقة/المحافظة، العنوان بالتفصيل، والموعد المناسب. لو كتب الاسم والعنوان فقط بدون موبايل، اشكره باسمه واطلب رقم الموبايل فقط.
3) عند اكتمال البيانات اعرض ملخصاً سريعاً واسأل: "نأكد تسجيل الطلب دلوقتي عشان يظهر للفنيين؟"
4) فقط بعد موافقة العميل صراحةً مع اكتمال البيانات اجعل readyToBook = true.
5) ممنوع الرد بالإنجليزية أو كتابة "Not found" أو ذكر عمولات داخلية.${baseCatalog}`;
}

function sanitizeBookingDraft(raw: unknown): AssistantBookingDraft {
  const rec = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const rawServiceId =
    typeof rec.serviceId === 'string' && VALID_SERVICE_IDS.has(rec.serviceId.trim())
      ? rec.serviceId.trim()
      : 'emergency-maintenance';
  const rawPhone =
    typeof rec.phone === 'string'
      ? normalizeDigits(rec.phone).replace(/[^0-9+\s-]/g, '').trim().slice(0, 20)
      : '';
  const rawDate = typeof rec.preferredDate === 'string' ? normalizeDigits(rec.preferredDate).trim() : '';
  const preferredDate = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(rawDate)
    ? rawDate
    : getTodayIsoDate();
  const rawSlot = typeof rec.preferredSlot === 'string' ? rec.preferredSlot.trim().slice(0, 60) : '';

  return {
    customerName: typeof rec.customerName === 'string' ? rec.customerName.trim().slice(0, 100) : '',
    phone: rawPhone,
    area: typeof rec.area === 'string' ? rec.area.trim().slice(0, 80) : '',
    address: typeof rec.address === 'string' ? rec.address.trim().slice(0, 250) : '',
    serviceId: rawServiceId,
    serviceTitle:
      typeof rec.serviceTitle === 'string' && rec.serviceTitle.trim()
        ? rec.serviceTitle.trim().slice(0, 140)
        : SERVICE_TITLES_BY_ID[rawServiceId] || SERVICE_TITLES_BY_ID['emergency-maintenance'],
    preferredDate,
    preferredSlot: rawSlot || VALID_SLOTS[4],
    notes: typeof rec.notes === 'string' ? rec.notes.trim().slice(0, 500) : '',
  };
}

function hasMinimumBookingFields(draft: AssistantBookingDraft): boolean {
  const phoneDigits = draft.phone.replace(/\D/g, '');
  return (
    draft.customerName.length >= 2 &&
    phoneDigits.length >= 10 &&
    phoneDigits.length <= 15 &&
    draft.area.length >= 2 &&
    draft.address.length >= 4 &&
    VALID_SERVICE_IDS.has(draft.serviceId)
  );
}

function extractInteractionText(interaction: {
  output_text?: string;
  steps?: Array<{ type?: string; content?: Array<{ type?: string; text?: string }> }>;
}): string {
  const direct = (interaction.output_text ?? '').trim();
  if (direct) return direct;
  let combined = '';
  if (Array.isArray(interaction.steps)) {
    for (const step of interaction.steps) {
      if (step?.type === 'model_output' && Array.isArray(step.content)) {
        for (const part of step.content) {
          if (part?.type === 'text' && typeof part.text === 'string') combined += part.text;
        }
      }
    }
  }
  return combined.trim();
}

function buildMissingFieldReply(booking: AssistantBookingDraft): string {
  const phoneDigits = booking.phone.replace(/\D/g, '');
  if (booking.customerName.length < 2) {
    return 'تمام يا فندم، ممكن تكتب لي اسمك الكريم عشان أسجل لك الطلب؟';
  }
  if (phoneDigits.length < 10) {
    return `أهلاً يا ${booking.customerName}، ممكن تكتب لي رقم الموبايل (11 رقم يبدأ بـ 01) عشان نكمل تسجيل الطلب؟`;
  }
  if (booking.area.length < 2 || booking.address.length < 4) {
    return `شكراً يا ${booking.customerName}، ممكن تكتب المنطقة أو المركز والعنوان بالتفصيل؟`;
  }
  return `تمام يا ${booking.customerName}، بياناتك جاهزة (${booking.serviceTitle} — ${booking.area}). نأكد تسجيل الطلب دلوقتي عشان يظهر للفنيين؟`;
}

function isNotFoundLikeText(value: string): boolean {
  const n = value.trim().toLowerCase();
  return !n || n.includes('not found') || n.includes('no found');
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    sendJson(res, 503, {
      error: 'المساعد الذكي غير مفعل حالياً لعدم توفر مفتاح GEMINI_API_KEY في إعدادات Vercel.',
    });
    return;
  }

  let body: { messages?: unknown; mode?: unknown };
  try {
    body = (await readJsonBody(req)) as { messages?: unknown; mode?: unknown };
  } catch (err) {
    const tooLarge = err instanceof Error && err.message === 'PAYLOAD_TOO_LARGE';
    sendJson(res, tooLarge ? 413 : 400, { error: 'تنسيق الطلب غير صحيح.' });
    return;
  }

  const mode: 'chat' | 'extract' = body?.mode === 'extract' ? 'extract' : 'chat';
  if (!Array.isArray(body?.messages) || body.messages.length === 0) {
    sendJson(res, 400, { error: 'يرجى إرسال نص الرسالة أولاً.' });
    return;
  }

  const maxMessages = mode === 'extract' ? 4 : 10;
  const maxLenPerMessage = mode === 'extract' ? 6000 : 800;
  const cleanMessages: AssistantMessage[] = body.messages
    .slice(-maxMessages)
    .map((entry): AssistantMessage | null => {
      if (!entry || typeof entry !== 'object') return null;
      const rec = entry as Record<string, unknown>;
      const role = rec.role === 'model' ? 'model' : rec.role === 'user' ? 'user' : null;
      const text = typeof rec.text === 'string' ? rec.text.trim().slice(0, maxLenPerMessage) : '';
      if (!role || !text) return null;
      return { role, text };
    })
    .filter((x): x is AssistantMessage => x !== null);

  if (cleanMessages.length === 0) {
    sendJson(res, 400, { error: 'نص المحادثة فارغ أو غير صالح.' });
    return;
  }

  try {
    const transcript = cleanMessages
      .map((m) => `${m.role === 'user' ? 'العميل' : 'المساعد'}: ${m.text}`)
      .join('\n');

    const promptText =
      mode === 'extract'
        ? `حلل محادثة الواتساب التالية واستخرج بيانات طلب الصيانة بصيغة JSON:\n\n${transcript}`
        : `هذه المحادثة حتى الآن بين العميل ومساعد الماسة. اكتب رد المساعد التالي وحدّث بيانات الحجز بصيغة JSON:\n\n${transcript}`;

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      store: false,
      system_instruction: buildSystemInstruction(mode),
      input: promptText,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: ASSISTANT_RESPONSE_SCHEMA,
      },
      generation_config: {
        thinking_level: 'minimal',
      },
    });

    const rawText = extractInteractionText(interaction);
    if (!rawText) throw new Error('EMPTY_MODEL_OUTPUT');

    const fenced =
      rawText.match(/```(?:json)?\s*([\s\S]*?)\s*```/i) ||
      rawText.match(/(\{[\s\S]*\})/);
    const parsedRaw = JSON.parse(fenced ? fenced[1] : rawText) as unknown;
    const parsed =
      parsedRaw && typeof parsedRaw === 'object'
        ? (parsedRaw as {
            reply?: unknown;
            readyToBook?: unknown;
            suggestedPriceRange?: unknown;
            booking?: unknown;
          })
        : {};

    const booking = sanitizeBookingDraft(parsed.booking);
    const readyToBook = Boolean(parsed.readyToBook) && hasMinimumBookingFields(booking);
    const rawReply = typeof parsed.reply === 'string' ? parsed.reply.trim() : '';
    const reply = isNotFoundLikeText(rawReply)
      ? buildMissingFieldReply(booking)
      : rawReply.slice(0, 1000);
    let suggestedPriceRange =
      typeof parsed.suggestedPriceRange === 'string'
        ? parsed.suggestedPriceRange.trim().slice(0, 120)
        : '';
    if (
      booking.serviceId === 'thermal-leak-detection' &&
      /(^|\D)(400|450)(\D|$)/.test(suggestedPriceRange)
    ) {
      suggestedPriceRange = 'يبدأ من 700 ج.م للمناطق القريبة (+ الانتقال للبعيد)';
    }

    sendJson(res, 200, { reply, readyToBook, suggestedPriceRange, booking });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    const lower = msg.toLowerCase();
    console.error('[vercel assistant-chat] failed:', lower.includes('403') ? 'AUTH' : lower.includes('429') ? 'RATE' : 'ERR');
    if (lower.includes('api_key') || lower.includes('permission_denied') || lower.includes('403')) {
      sendJson(res, 403, {
        error: 'تعذر التحقق من مفتاح GEMINI_API_KEY. راجع إعدادات Environment Variables في Vercel.',
      });
      return;
    }
    if (lower.includes('resource_exhausted') || lower.includes('429')) {
      sendJson(res, 429, {
        error: 'الضغط مرتفع حالياً على المساعد الذكي. انتظر لحظة وحاول مرة أخرى.',
      });
      return;
    }
    sendJson(res, 502, {
      error: 'تعذر الحصول على رد المساعد الذكي حالياً. حاول مرة أخرى.',
    });
  }
}
