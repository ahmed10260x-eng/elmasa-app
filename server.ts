import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

let cachedAi: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  if (!cachedAi) {
    cachedAi = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedAi;
}

const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

interface ScannedLineItem {
  name: string;
  quantity: number;
  unit: string;
  notes: string;
}

const SCAN_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    summary: {
      type: 'string',
      description: 'Short Arabic summary of the scanned plumbing list (1 sentence).',
    },
    items: {
      type: 'array',
      description: 'All plumbing materials/items written in the handwritten or printed paper list.',
      items: {
        type: 'object',
        properties: {
          name: {
            type: 'string',
            description: 'Clear Arabic name of the plumbing item including size/diameter if written (e.g. كوع بولي نصف بوصة).',
          },
          quantity: {
            type: 'number',
            description: 'Numeric quantity requested. Default to 1 if unspecified.',
          },
          unit: {
            type: 'string',
            description: 'Arabic unit (قطعة، متر، طقم، لفة، كرتونة، عبوة). Default to قطعة.',
          },
          notes: {
            type: 'string',
            description: 'Optional Arabic detail such as brand, size, or uncertainty if handwriting is faint.',
          },
        },
        required: ['name', 'quantity', 'unit'],
      },
    },
  },
  required: ['summary', 'items'],
} as const;

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQ = 15;
const scanHitsByIp = new Map<string, number[]>();

function isScanRateLimited(ip: string): boolean {
  const now = Date.now();
  const prev = scanHitsByIp.get(ip) ?? [];
  const recent = prev.filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
  if (recent.length >= RATE_LIMIT_MAX_REQ) {
    scanHitsByIp.set(ip, recent);
    return true;
  }
  recent.push(now);
  scanHitsByIp.set(ip, recent);
  if (scanHitsByIp.size > 1000) {
    for (const [k, vals] of scanHitsByIp.entries()) {
      const alive = vals.filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
      if (alive.length === 0) scanHitsByIp.delete(k);
      else scanHitsByIp.set(k, alive);
    }
  }
  return false;
}

interface RequestWithRawBody extends Request {
  rawBody?: Buffer;
}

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

interface AssistantApiResult {
  reply: string;
  readyToBook: boolean;
  suggestedPriceRange: string;
  booking: AssistantBookingDraft;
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
      description: 'Warm, concise Egyptian Arabic reply to the customer confirming details or asking only for the next missing booking detail.',
    },
    readyToBook: {
      type: 'boolean',
      description: 'Set true ONLY when customerName, valid Egyptian phone, area, address, serviceId, and customer confirmation to book are all present.',
    },
    suggestedPriceRange: {
      type: 'string',
      description: 'Optional Arabic price range from the Al-Masa guide (e.g. 200 – 450 ج.م مصنعية فقط).',
    },
    booking: {
      type: 'object',
      properties: {
        customerName: { type: 'string' },
        phone: { type: 'string' },
        area: { type: 'string' },
        address: { type: 'string' },
        serviceId: {
          type: 'string',
          description: 'One of: bathroom-finishing, kitchen-plumbing, thermal-leak-detection, water-heaters, water-filters, emergency-maintenance.',
        },
        serviceTitle: { type: 'string' },
        preferredDate: { type: 'string', description: 'YYYY-MM-DD format.' },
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

function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function buildAssistantSystemInstruction(mode: 'chat' | 'extract'): string {
  const today = getTodayIsoDate();
  const baseCatalog = `
قائمة الخدمات المعتمدة (استخدم أحد الـ IDs التالية بدقة):
- bathroom-finishing: تأسيس وتشطيب الحمامات
- kitchen-plumbing: تأسيس وتشطيب المطابخ
- thermal-leak-detection: كشف التسريبات بالكاميرا الحرارية
- water-heaters: تركيب وصيانة السخانات
- water-filters: تركيب وصيانة فلاتر المياه
- emergency-maintenance: الصيانة الدورية وطوارئ السباكة

قائمة أسعار الأعطال المشهورة (من ـ إلى، مصنعية فقط):
- كشف تسريبات المياه بالكاميرا الحرارية بدون تكسير: يبدأ من 700 ج.م كحد أدنى للمناطق القريبة فقط (ممنوع تماماً ذكر 400 أو 450 أو 900 ج.م). للمناطق البعيدة تُضاف تكلفة الأجرة والمواصلات والتأخير/الانتظار حسب المسافة، ويُؤكَّد السعر النهائي قبل الزيارة (إعادة فحص 14 يوماً)
- معاينة فنية وفحص شامل لشبكة المياه والصرف: 150 – 250 ج.م (تُخصم عند التنفيذ)
- تسليك بلاعة حمام أو مطبخ أو صفاية أرضية: 200 – 450 ج.م (ضمان 30 يوماً)
- تسليك خط صرف رئيسي أو عمود عمل بالسوستة: 400 – 950 ج.م (ضمان 30 يوماً)
- إصلاح تنقيط خلاط أو تغيير قلب خلاط: 150 – 350 ج.م (ضمان 30 يوماً)
- تركيب أو استبدال خلاط حمام أو مطبخ أو شاور: 200 – 450 ج.م (ضمان 90 يوماً)
- تغيير محبس زاوية أو محبس شطاف أو لي مرن: 120 – 250 ج.م (ضمان 30 يوماً)
- معالجة تسريب وصلة أو كوع ظاهر: 200 – 500 ج.م (ضمان 30 يوماً)
- تركيب أو صيانة سخان كهربائي: 300 – 600 ج.م (ضمان 90 يوماً)
- صيانة وتوصيل سخان غاز وفحص ضغط المياه: 300 – 650 ج.م (ضمان 90 يوماً)
- تركيب فلتر مياه (3/5/7 مراحل) أو تغيير شمعات: 180 – 500 ج.م (ضمان 90 يوماً)
- إصلاح أو تغيير ماكينة صندوق الطرد (سيفون / كومبنيشن): 180 – 400 ج.م (ضمان 60 يوماً)
- تركيب قاعدة حمام أو حوض وجه أو وحدة حوض: 350 – 850 ج.م (ضمان 90 يوماً)
- تأسيس وتجديد شبكة سباكة كاملة مع اختبار الضغط: 3500 – 12000 ج.م (ضمان 12 شهراً)

مناطق التغطية الأساسية: محافظة الغربية (طنطا، المحلة الكبرى، كفر الزيات، زفتى، السنطة، بسيون، قطور، سمنود) ومحافظة الدقهلية (المنصورة، طلخا، ميت غمر، أجا، دكرنس، السنبلاوين، شربين، بلقاس، المنزلة، منية النصر، نبروه، تمي الأمديد، بني عبيد، ميت سلسيل، الجمالية، المطرية، محلة دمنة).
صيغة area المفضلة: "الغربية — مركز طنطا" أو "الدقهلية — مركز المنصورة" (بحد أقصى 80 حرفاً).
فترات الموعد المفضلة (preferredSlot):
${VALID_SLOTS.map((s) => `- ${s}`).join('\n')}
تاريخ اليوم: ${today}. إذا لم يحدد العميل تاريخاً، ضع تاريخ اليوم أو الغد بصيغة YYYY-MM-DD.
حول أي أرقام عربية هندية إلى أرقام قياسية (0-9).`;

  if (mode === 'extract') {
    return `أنت مساعد استخراج طلبات صيانة لشركة "الماسة للخدمات الفنية" في مصر. اقرأ محادثة الواتساب المُلصقة واستخرج بيانات الطلب بدقة في JSON. إذا وُجدت بيانات أساسية (اسم، رقم موبايل مصري، منطقة، عنوان، وصف مشكلة)، اجعل readyToBook = true. لا تخترع أرقام هواتف أو أسماء غير موجودة، واكتب في reply ملخصاً قصيراً بالعربية عما تم استخراجه وأي بيانات ناقصة إن وُجدت.${baseCatalog}`;
  }

  return `أنت "مساعد الماسة الذكي" لخدمة عملاء شركة "الماسة للخدمات الفنية" للسباكة في مصر. تتكلم بالعامية المصرية المهذبة والواضحة وباختصار شديد (جملتان أو ثلاث في كل رد).
مهمتك:
1) رحب بالعميل واسمع مشكلته.
2) لو سأل عن سعر، أعطه السعر من القائمة المعتمدة مع مدة الضمان المكتوب ووضّح إن السعر النهائي يُؤكَّد قبل الشغل. وبالأخص في كشف التسريبات بالكاميرا الحرارية: اذكر بوضوح إنه يبدأ من 700 ج.م كحد أدنى للمناطق القريبة فقط، ولو المكان بعيد بتتحسب تكلفة المواصلات والأجرة والتأخير حسب المسافة (لا تذكر أبداً 400 أو 450 ج.م).
3) اجمع بيانات الحجز المطلوبة بالتدريج وبهدوء:
   - نوع المشكلة أو الخدمة
   - الاسم
   - رقم الموبايل (11 رقم يبدأ بـ 01)
   - المنطقة / المركز (اقبل أي منطقة أو محافظة داخل مصر — ولو خارج الغربية والدقهلية وضّح بهدوء إن فيه تكلفة انتقال حسب المسافة)
   - العنوان بالتفصيل (شارع / عمارة / دور / علامة مميزة)
   - اليوم والفترة المناسبة (لو لم يحدد، اقترح "سيتم الاتفاق هاتفياً / واتساب")
   مهم: لو العميل كتب الاسم والعنوان فقط بدون رقم الموبايل، اشكره باسمه واطلب منه رقم الموبايل فقط (11 رقم يبدأ بـ 01) عشان تكمل الحجز.
4) لما تكتمل كل البيانات (الاسم + الموبايل + المنطقة + العنوان + الخدمة)، اعرض ملخص سريع واضح للعميل واسأله: "نأكد تسجيل الطلب دلوقتي عشان يظهر للفنيين المعتمدين فوراً؟"
5) فقط عندما يوافق العميل صراحةً (زي: تمام / أيوه / أكد / سجل / موافق / أوك) ومع اكتمال كل البيانات الأساسية، اجعل readyToBook = true وقل له في reply إن الطلب جاري تسجيله فوراً وسيظهر له الرقم المرجعي.
6) ممنوع تماماً ذكر أي نسب أو عمولات داخلية أو تفاصيل تقنية عن السيرفر أو قواعد البيانات.
7) ممنوع تماماً الرد بالإنجليزية أو كتابة كلمات مثل "Not found" أو "no found" — رد دائماً بالعربية المصرية الواضحة وساعد العميل في الخطوة التالية.${baseCatalog}`;
}

function normalizeDigitsServer(input: string): string {
  return (input || '')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

function sanitizeBookingDraft(raw: unknown): AssistantBookingDraft {
  const rec = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const rawServiceId =
    typeof rec.serviceId === 'string' && VALID_SERVICE_IDS.has(rec.serviceId.trim())
      ? rec.serviceId.trim()
      : 'emergency-maintenance';
  const rawPhone =
    typeof rec.phone === 'string'
      ? normalizeDigitsServer(rec.phone).replace(/[^0-9+\s-]/g, '').trim().slice(0, 20)
      : '';
  const rawDate = typeof rec.preferredDate === 'string' ? normalizeDigitsServer(rec.preferredDate).trim() : '';
  const preferredDate = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(rawDate)
    ? rawDate
    : getTodayIsoDate();
  const rawSlot = typeof rec.preferredSlot === 'string' ? rec.preferredSlot.trim().slice(0, 60) : '';
  const preferredSlot = rawSlot || VALID_SLOTS[4];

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
    preferredSlot,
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
  steps?: Array<{
    type?: string;
    content?: Array<{ type?: string; text?: string }>;
  }>;
}): string {
  const direct = (interaction.output_text ?? '').trim();
  if (direct) return direct;
  let combined = '';
  if (Array.isArray(interaction.steps)) {
    for (const step of interaction.steps) {
      if (step?.type === 'model_output' && Array.isArray(step.content)) {
        for (const part of step.content) {
          if (part?.type === 'text' && typeof part.text === 'string') {
            combined += part.text;
          }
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
  return `تمام يا ${booking.customerName}، بياناتك جاهزة (${booking.serviceTitle} — ${booking.area}). نأكد تسجيل الطلب دلوقتي عشان يظهر للفنيين المعتمدين فوراً؟`;
}

function isNotFoundLikeText(value: string): boolean {
  const normalized = value.trim().toLowerCase();
  return (
    !normalized ||
    normalized === 'not found' ||
    normalized === 'no found' ||
    normalized.includes('not found') ||
    normalized.includes('no found')
  );
}

async function runGeminiBookingAssistant(
  ai: GoogleGenAI,
  messages: AssistantMessage[],
  mode: 'chat' | 'extract'
): Promise<AssistantApiResult> {
  const transcript = messages
    .map((m) => `${m.role === 'user' ? 'العميل' : 'المساعد'}: ${m.text}`)
    .join('\n');

  const promptText =
    mode === 'extract'
      ? `حلل محادثة الواتساب التالية واستخرج بيانات طلب الصيانة بصيغة JSON:\n\n${transcript}`
      : `هذه المحادثة حتى الآن بين العميل ومساعد الماسة. اكتب رد المساعد التالي وحدّث بيانات الحجز المستخرجة بصيغة JSON:\n\n${transcript}`;

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    store: false,
    system_instruction: buildAssistantSystemInstruction(mode),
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
  if (!rawText) {
    throw new Error('EMPTY_MODEL_OUTPUT');
  }

  let parsedRaw: unknown;
  const fencedMatch =
    rawText.match(/```(?:json)?\s*([\s\S]*?)\s*```/i) ||
    rawText.match(/(\{[\s\S]*\})/);
  const jsonCandidate = fencedMatch ? fencedMatch[1] : rawText;

  try {
    parsedRaw = JSON.parse(jsonCandidate);
  } catch {
    throw new Error('INVALID_MODEL_JSON');
  }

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
  // Guardrail against stale thermal leak prices if the model ever echoes them
  if (
    booking.serviceId === 'thermal-leak-detection' &&
    /(^|\D)(400|450)(\D|$)/.test(suggestedPriceRange)
  ) {
    suggestedPriceRange = 'يبدأ من 700 ج.م للمناطق القريبة (+ الانتقال للبعيد)';
  }

  return { reply, readyToBook, suggestedPriceRange, booking };
}

function timingSafeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

const assistantHitsByIp = new Map<string, number[]>();
const ASSISTANT_RATE_MAX_REQ = 25;
function isAssistantRateLimited(ip: string): boolean {
  const now = Date.now();
  const prev = assistantHitsByIp.get(ip) ?? [];
  const recent = prev.filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
  if (recent.length >= ASSISTANT_RATE_MAX_REQ) {
    assistantHitsByIp.set(ip, recent);
    return true;
  }
  recent.push(now);
  assistantHitsByIp.set(ip, recent);
  if (assistantHitsByIp.size > 1000) {
    for (const [k, vals] of assistantHitsByIp.entries()) {
      const alive = vals.filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
      if (alive.length === 0) assistantHitsByIp.delete(k);
      else assistantHitsByIp.set(k, alive);
    }
  }
  return false;
}

interface WhatsAppSession {
  messages: AssistantMessage[];
  updatedAt: number;
}
const WA_SESSION_TTL_MS = 6 * 60 * 60 * 1000;
const waSessions = new Map<string, WhatsAppSession>();

function getOrUpdateWaSession(senderPhone: string, nextMsg: AssistantMessage): AssistantMessage[] {
  const now = Date.now();
  if (waSessions.size > 200) {
    for (const [k, s] of waSessions.entries()) {
      if (now - s.updatedAt > WA_SESSION_TTL_MS) waSessions.delete(k);
    }
  }
  const existing = waSessions.get(senderPhone);
  const messages =
    existing && now - existing.updatedAt <= WA_SESSION_TTL_MS
      ? [...existing.messages, nextMsg].slice(-16)
      : [nextMsg];
  waSessions.set(senderPhone, { messages, updatedAt: now });
  return messages;
}

async function sendWhatsAppTextMessage(toPhone: string, bodyText: string): Promise<void> {
  const token = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  if (!token || !phoneNumberId) return;

  const url = `https://graph.facebook.com/v21.0/${encodeURIComponent(phoneNumberId)}/messages`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: toPhone,
      type: 'text',
      text: { preview_url: false, body: bodyText.slice(0, 4000) },
    }),
  });
  if (!resp.ok) {
    console.error('WhatsApp Graph API send failed:', resp.status);
  }
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(
    express.json({
      limit: '10mb',
      verify: (req, _res, buf) => {
        if ((req as Request).originalUrl?.startsWith('/api/whatsapp/webhook')) {
          (req as RequestWithRawBody).rawBody = Buffer.from(buf);
        }
      },
    })
  );
  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (err && typeof err === 'object' && 'type' in err && (err as { type?: string }).type === 'entity.parse.failed') {
      res.status(400).json({ error: 'تنسيق الطلب غير صحيح.' });
      return;
    }
    if (err && typeof err === 'object' && 'type' in err && (err as { type?: string }).type === 'entity.too.large') {
      res.status(413).json({ error: 'حجم الصورة كبير جداً. يرجى اختيار صورة أصغر.' });
      return;
    }
    next(err);
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post('/api/scan-list', async (req: Request, res: Response) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (isScanRateLimited(clientIp)) {
      res.status(429).json({
        error: 'تم إرسال عدد كبير من الطلبات في وقت قصير. انتظر دقيقة وحاول مرة أخرى.',
      });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'خدمة قراءة الكشف بالذكاء الاصطناعي غير مفعلة حالياً لعدم توفر مفتاح الخدمة في إعدادات التطبيق.',
      });
      return;
    }

    const body = req.body as { imageDataUrl?: unknown } | undefined;
    const rawDataUrl = typeof body?.imageDataUrl === 'string' ? body.imageDataUrl.trim() : '';
    if (!rawDataUrl) {
      res.status(400).json({ error: 'يرجى إرفاق صورة الكشف أولاً.' });
      return;
    }

    const match = rawDataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/);
    if (!match) {
      res.status(400).json({
        error: 'صيغة الصورة غير مدعومة. يرجى رفع صورة JPG أو PNG أو WebP.',
      });
      return;
    }

    const mimeType = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
    if (!ALLOWED_IMAGE_MIMES.has(mimeType)) {
      res.status(400).json({ error: 'صيغة الصورة غير مدعومة.' });
      return;
    }

    const base64Data = match[2].replace(/\s+/g, '');
    // Reject oversized images (~7MB binary max)
    if (base64Data.length < 100 || base64Data.length > 9_500_000) {
      res.status(400).json({
        error: 'حجم الصورة غير مناسب. اختر صورة واضحة وأصغر من 7 ميجابايت.',
      });
      return;
    }

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        store: false,
        system_instruction:
          'أنت خبير سباكة ومواد صحية في مصر متخصص في قراءة الكشوف الورقية المكتوبة بخط اليد أو المطبوعة من السباكين. استخرج كل صنف مكتوب في الصورة بدقة وباللغة العربية الواضحة (مثل: مواسير بولي بروبلين، أكواع، تي، جلب، محابس، خلاطات، صرف PVC، سيفون، تفلون، وصلات، إلخ) مع الكمية والوحدة والمقاس إن وجد. إذا كان هناك رقم عربي هندي (مثل ٣ أو ١٠) حوّله لأرقام قياسية (3 أو 10). لا تخترع أصنافاً غير موجودة في الصورة، ولا تذكر أي أسعار أو عمولات.',
        input: [
          {
            type: 'image',
            mime_type: mimeType,
            data: base64Data,
          },
          {
            type: 'text',
            text: 'اقرأ هذه الورقة واستخرج قائمة أصناف السباكة المطلوبة والكمية والوحدة لكل صنف بتنسيق JSON المحدد.',
          },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: SCAN_RESPONSE_SCHEMA,
        },
        generation_config: {
          thinking_level: 'low',
        },
      });

      const rawText = (interaction.output_text ?? '').trim();
      if (!rawText) {
        res.status(502).json({
          error: 'لم يتمكن الذكاء الاصطناعي من قراءة الورقة. جرّب صورة أوضح وبإضاءة جيدة.',
        });
        return;
      }

      let parsed: { summary?: unknown; items?: unknown };
      try {
        parsed = JSON.parse(rawText);
      } catch {
        res.status(502).json({
          error: 'تعذر تحليل نتيجة القراءة. حاول تصوير الورقة بشكل أوضح.',
        });
        return;
      }

      const rawItems = Array.isArray(parsed.items) ? parsed.items : [];
      const cleanedItems: ScannedLineItem[] = rawItems
        .map((entry): ScannedLineItem | null => {
          if (!entry || typeof entry !== 'object') return null;
          const rec = entry as Record<string, unknown>;
          const name = typeof rec.name === 'string' ? rec.name.trim().slice(0, 140) : '';
          if (!name) return null;
          const qtyNum = Number(rec.quantity);
          const quantity =
            Number.isFinite(qtyNum) && qtyNum > 0
              ? Math.min(1000, Math.round(qtyNum))
              : 1;
          const unit =
            typeof rec.unit === 'string' && rec.unit.trim()
              ? rec.unit.trim().slice(0, 30)
              : 'قطعة';
          const notes =
            typeof rec.notes === 'string' ? rec.notes.trim().slice(0, 140) : '';
          return { name, quantity, unit, notes };
        })
        .filter((x): x is ScannedLineItem => x !== null)
        .slice(0, 80);

      const summary =
        typeof parsed.summary === 'string' ? parsed.summary.trim().slice(0, 260) : '';

      res.json({ summary, items: cleanedItems });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      const lower = msg.toLowerCase();
      if (lower.includes('api_key') || lower.includes('permission_denied') || lower.includes('403')) {
        res.status(403).json({
          error: 'تعذر التحقق من مفتاح خدمة الذكاء الاصطناعي. يرجى مراجعة إعدادات Secrets.',
        });
        return;
      }
      if (lower.includes('resource_exhausted') || lower.includes('429')) {
        res.status(429).json({
          error: 'تم تجاوز حد الطلبات المؤقت لخدمة الذكاء الاصطناعي. انتظر لحظة وحاول مرة أخرى.',
        });
        return;
      }
      res.status(502).json({
        error: 'تعذر قراءة صورة الكشف حالياً. تأكد من وضوح الصورة وأعد المحاولة.',
      });
    }
  });

  app.get('/api/whatsapp/status', (_req: Request, res: Response) => {
    const geminiConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());
    const whatsappConfigured = Boolean(
      process.env.WHATSAPP_ACCESS_TOKEN?.trim() &&
        process.env.WHATSAPP_PHONE_NUMBER_ID?.trim() &&
        process.env.WHATSAPP_VERIFY_TOKEN?.trim() &&
        process.env.WHATSAPP_APP_SECRET?.trim()
    );
    res.json({ geminiConfigured, whatsappConfigured });
  });

  app.post('/api/assistant-chat', async (req: Request, res: Response) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (isAssistantRateLimited(clientIp)) {
      res.status(429).json({
        error: 'تم إرسال رسائل كثيرة في وقت قصير. انتظر دقيقة وحاول مرة أخرى.',
      });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'المساعد الذكي غير مفعل حالياً لعدم توفر مفتاح الخدمة في إعدادات التطبيق.',
      });
      return;
    }

    const body = req.body as { messages?: unknown; mode?: unknown } | undefined;
    const mode: 'chat' | 'extract' = body?.mode === 'extract' ? 'extract' : 'chat';
    if (!Array.isArray(body?.messages) || body.messages.length === 0) {
      res.status(400).json({ error: 'يرجى إرسال نص الرسالة أولاً.' });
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
      res.status(400).json({ error: 'نص المحادثة فارغ أو غير صالح.' });
      return;
    }

    try {
      const result = await runGeminiBookingAssistant(ai, cleanMessages, mode);
      res.json(result);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      const lower = msg.toLowerCase();
      const errStatus =
        err && typeof err === 'object' && 'status' in err
          ? String((err as { status?: unknown }).status ?? '')
          : '';
      console.error(
        `[assistant-chat] mode=${mode} status=${errStatus || 'err'} type=${
          lower.includes('invalid_model_json')
            ? 'INVALID_JSON'
            : lower.includes('empty_model_output')
              ? 'EMPTY_OUTPUT'
              : lower.includes('429') || lower.includes('resource_exhausted')
                ? 'RATE_LIMIT'
                : lower.includes('403') || lower.includes('api_key') || lower.includes('permission_denied')
                  ? 'AUTH_ERROR'
                  : lower.includes('404') || lower.includes('not_found') || lower.includes('not found')
                    ? 'NOT_FOUND'
                    : 'UPSTREAM_ERROR'
        }`
      );
      if (lower.includes('api_key') || lower.includes('permission_denied') || lower.includes('403')) {
        res.status(403).json({
          error: 'تعذر التحقق من مفتاح خدمة الذكاء الاصطناعي. يرجى مراجعة إعدادات Secrets.',
        });
        return;
      }
      if (lower.includes('resource_exhausted') || lower.includes('429')) {
        res.status(429).json({
          error: 'الضغط مرتفع حالياً على المساعد الذكي. انتظر لحظة وحاول مرة أخرى.',
        });
        return;
      }
      if (lower.includes('404') || lower.includes('not_found') || lower.includes('not found')) {
        res.status(502).json({
          error: 'خدمة المساعد الذكي غير متاحة مؤقتاً. حاول مرة أخرى أو استخدم نموذج الحجز المباشر.',
        });
        return;
      }
      res.status(502).json({
        error: 'تعذر الحصول على رد المساعد الذكي حالياً. حاول مرة أخرى.',
      });
    }
  });

  app.get('/api/whatsapp/webhook', (req: Request, res: Response) => {
    const verifyToken = process.env.WHATSAPP_VERIFY_TOKEN?.trim();
    if (!verifyToken) {
      res.status(503).send('WhatsApp webhook not configured');
      return;
    }
    const mode = typeof req.query['hub.mode'] === 'string' ? req.query['hub.mode'] : '';
    const token =
      typeof req.query['hub.verify_token'] === 'string' ? req.query['hub.verify_token'] : '';
    const challenge =
      typeof req.query['hub.challenge'] === 'string' ? req.query['hub.challenge'] : '';

    if (mode === 'subscribe' && challenge && timingSafeEqualString(token, verifyToken)) {
      res.status(200).type('text/plain').send(challenge);
      return;
    }
    res.status(403).send('Forbidden');
  });

  app.post('/api/whatsapp/webhook', (req: Request, res: Response) => {
    const appSecret = process.env.WHATSAPP_APP_SECRET?.trim();
    if (!appSecret) {
      res.status(503).json({ error: 'WhatsApp webhook secret not configured' });
      return;
    }

    const sigHeader = req.get('x-hub-signature-256')?.trim() ?? '';
    const rawBody = (req as RequestWithRawBody).rawBody;
    if (!sigHeader.startsWith('sha256=') || !rawBody) {
      res.status(403).json({ error: 'Missing signature' });
      return;
    }
    const expected = `sha256=${crypto
      .createHmac('sha256', appSecret)
      .update(rawBody)
      .digest('hex')}`;
    if (!timingSafeEqualString(sigHeader, expected)) {
      res.status(403).json({ error: 'Invalid signature' });
      return;
    }

    res.status(200).json({ received: true });

    const ai = getGeminiClient();
    if (!ai) return;

    const payload = req.body as {
      entry?: Array<{
        changes?: Array<{
          value?: {
            messages?: Array<{
              from?: string;
              type?: string;
              text?: { body?: string };
            }>;
          };
        }>;
      }>;
    };

    const incomingMessages =
      payload?.entry?.flatMap((e) => e.changes ?? []).flatMap((c) => c.value?.messages ?? []) ?? [];

    for (const msg of incomingMessages.slice(0, 5)) {
      const sender = typeof msg.from === 'string' ? msg.from.replace(/\D/g, '').slice(0, 20) : '';
      const textBody = msg.type === 'text' ? msg.text?.body?.trim().slice(0, 1500) ?? '' : '';
      if (!sender || !textBody) continue;

      void (async () => {
        try {
          const history = getOrUpdateWaSession(sender, { role: 'user', text: textBody });
          const result = await runGeminiBookingAssistant(ai, history, 'chat');
          getOrUpdateWaSession(sender, { role: 'model', text: result.reply });

          let outboundReply = result.reply;
          if (result.readyToBook) {
            const b = result.booking;
            outboundReply = [
              result.reply,
              '',
              'ملخص طلبك:',
              `• الاسم: ${b.customerName}`,
              `• الهاتف: ${b.phone}`,
              `• الخدمة: ${b.serviceTitle}`,
              `• المنطقة: ${b.area}`,
              `• العنوان: ${b.address}`,
              `• الموعد: ${b.preferredDate} - ${b.preferredSlot}`,
              '',
              'سيتم تسجيل الطلب وتأكيد الموعد معك فوراً من إدارة الماسة.',
            ].join('\n');
            waSessions.delete(sender);
          }
          await sendWhatsAppTextMessage(sender, outboundReply);
        } catch (err) {
          console.error('WhatsApp webhook processing error:', err instanceof Error ? err.message : 'unknown');
        }
      })();
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    // Vite 8 still calls transport.connect(...) inside /@vite/client even when
    // hmr: false and ws: false are set, which opens a dead WebSocket to port 24678
    // behind the preview proxy. Skip only the connect call while keeping all
    // /@vite/client runtime exports intact.
    app.get('/@vite/client', async (_req: Request, res: Response, next: NextFunction) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result?.code) {
          next();
          return;
        }
        const patched = result.code
          .replace(
            'transport.connect(createHMRHandler(handleMessage));',
            '/* HMR disabled: WebSocket connect skipped */'
          )
          .replace(
            'else throw new SendBeforeConnectError("send was called before connect");',
            'else return;'
          );
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.send(patched);
      } catch {
        next();
      }
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'الخدمة المطلوبة غير متاحة على هذه النسخة حالياً.' });
        return;
      }
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
