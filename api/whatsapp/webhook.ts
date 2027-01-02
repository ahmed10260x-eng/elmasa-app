import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { GoogleGenAI } from '@google/genai';

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(payload);
}

function timingSafeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

async function readRawBody(req: IncomingMessage, maxBytes = 1024 * 1024): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) throw new Error('PAYLOAD_TOO_LARGE');
    chunks.push(buf);
  }
  return Buffer.concat(chunks);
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
    console.error('[vercel whatsapp-webhook] Graph API send failed:', resp.status);
  }
}

// الأسعار والمناطق اللي الإدارة حفظتها من التطبيق، ولو مش متاحة فالافتراضية
async function loadBotConfig(): Promise<{ areas: string; prices: string[][] }> {
  const fallback = {
    areas: 'المحلة الكبرى وسمنود',
    prices: [
      ['كشف تسريب بالكاميرا الحرارية', 'يبدأ من 800'], ['إصلاح تسريب', '300 - 900'],
      ['تسليك انسداد', '200 - 500'], ['تغيير خلاط أو محبس', '150 - 300'], ['تركيب سخان', '350 - 700'],
      ['صيانة سخان', '250 - 600'], ['صيانة موتور', '250 - 700'], ['فلتر', '200 - 500'],
    ],
  };
  try {
    const resp = await fetch('https://firestore.googleapis.com/v1/projects/magnificent-resource-f4flp/databases/ai-studio-309b5851-01f9-4dbd-9629-9c07d4c022e8/documents/bot_config/main?key=AIzaSyBaaMrqGrYScJLXk78P5A3Y1DdF2faQxOw');
    if (!resp.ok) return fallback;
    const doc = (await resp.json()) as { fields?: { data?: { stringValue?: string } } };
    const saved = JSON.parse(doc.fields?.data?.stringValue ?? '');
    return saved.areas && Array.isArray(saved.prices) ? saved : fallback;
  } catch {
    return fallback;
  }
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method === 'GET') {
    const verifyToken = process.env.WHATSAPP_VERIFY_TOKEN?.trim();
    if (!verifyToken) {
      res.statusCode = 503;
      res.end('WhatsApp webhook not configured');
      return;
    }
    const url = new URL(req.url ?? '/', 'https://localhost');
    const mode = url.searchParams.get('hub.mode') ?? '';
    const token = url.searchParams.get('hub.verify_token') ?? '';
    const challenge = url.searchParams.get('hub.challenge') ?? '';

    if (mode === 'subscribe' && challenge && timingSafeEqualString(token, verifyToken)) {
      res.statusCode = 200;
      res.setHeader('Content-Type', 'text/plain');
      res.end(challenge);
      return;
    }
    res.statusCode = 403;
    res.end('Forbidden');
    return;
  }

  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  const appSecret = process.env.WHATSAPP_APP_SECRET?.trim();
  if (!appSecret) {
    sendJson(res, 503, { error: 'WhatsApp webhook secret not configured' });
    return;
  }

  let rawBody: Buffer;
  try {
    rawBody = await readRawBody(req);
  } catch {
    sendJson(res, 413, { error: 'Payload too large' });
    return;
  }

  const sigHeader = String(req.headers['x-hub-signature-256'] ?? '').trim();
  if (!sigHeader.startsWith('sha256=') || rawBody.length === 0) {
    sendJson(res, 403, { error: 'Missing signature' });
    return;
  }

  const expected = `sha256=${crypto
    .createHmac('sha256', appSecret)
    .update(rawBody)
    .digest('hex')}`;
  if (!timingSafeEqualString(sigHeader, expected)) {
    sendJson(res, 403, { error: 'Invalid signature' });
    return;
  }

  let payload: {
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
  try {
    payload = JSON.parse(rawBody.toString('utf8'));
  } catch {
    sendJson(res, 400, { error: 'Invalid JSON' });
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (apiKey) {
    const ai = new GoogleGenAI({ apiKey });
    const appBaseUrl = (process.env.APP_URL || '').replace(/\/+$/, '');
    const bookingLink = appBaseUrl ? `${appBaseUrl}/#booking` : '';
    const config = await loadBotConfig();
    const priceList = config.prices.map(([name, price]) => `${name}: ${price} ج.`).join(' ');
    const incomingMessages =
      payload?.entry?.flatMap((e) => e.changes ?? []).flatMap((c) => c.value?.messages ?? []) ?? [];

    for (const msg of incomingMessages.slice(0, 3)) {
      const sender = typeof msg.from === 'string' ? msg.from.replace(/\D/g, '').slice(0, 20) : '';
      const textBody = msg.type === 'text' ? msg.text?.body?.trim().slice(0, 800) ?? '' : '';
      if (!sender || !textBody) continue;

      try {
        const interaction = await ai.interactions.create({
          model: 'gemini-helium',
          store: false,
          system_instruction: `أنت موظف استقبال في "الماسة للسباكة". رد بالعامية المصرية المهذبة في جملتين أو ثلاث.
- نخدم ${config.areas} فقط. لو منطقة العميل غير معروفة اسأل عنها أولاً. لو خارج المنطقة اعتذر ولا تعرض ميعاداً ولا سعراً.
- كل رسالة منفصلة ولا تتذكر ما قبلها، فاطلب من العميل أن يرسل في رسالة واحدة: المنطقة، العطل، الاسم، العنوان، الوقت المناسب.
- أسعار المصنعية تقريبية (من - إلى) وبدون خامات، والسعر النهائي بعد المعاينة:
  ${priceList}
- لا تؤكد أي ميعاد. قل: "هنكلمك نأكد الميعاد". لا تؤلف أسعاراً أو ضمانات غير المذكورة.
- لو ذكر ريحة غاز: يقفل المحبس ويفتح الشبابيك ويتصل بطوارئ الغاز 129.${bookingLink ? `\n- رابط تسجيل الطلب: ${bookingLink}` : ''}`,
          input: textBody,
          generation_config: {
            thinking_level: 'minimal',
          },
        });
        const replyText = (interaction.output_text ?? '').trim();
        if (replyText && !replyText.toLowerCase().includes('not found')) {
          await sendWhatsAppTextMessage(sender, replyText);
        }
      } catch (err) {
        console.error('[vercel whatsapp-webhook] AI reply failed:', err instanceof Error ? err.name : 'err');
      }
    }
  }

  sendJson(res, 200, { received: true });
}
