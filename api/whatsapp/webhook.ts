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
    const bookingLink = appBaseUrl ? `${appBaseUrl}/?ai=1` : '';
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
          system_instruction: `أنت "مساعد الماسة" لخدمة عملاء شركة "الماسة للخدمات الفنية" للسباكة في مصر. رد بالعامية المصرية المهذبة في جملتين أو ثلاث فقط.
- كشف تسريبات المياه بالكاميرا الحرارية بدون تكسير: يبدأ من 700 ج.م كحد أدنى للمناطق القريبة فقط (لا تذكر 400 أو 450 أو 900 أبداً)، وللمناطق البعيدة تُضاف المواصلات والأجرة والتأخير حسب المسافة.
- التسليك وإصلاح التنقيط: 150–450 ج.م (ضمان 30 يوماً)، تركيب السخان: 300–650 ج.م (ضمان 90 يوماً)، الفلاتر: 180–500 ج.م.
- ممنوع الرد بالإنجليزية أو كتابة "Not found".${bookingLink ? `\n- ادعُ العميل لإكمال الحجز الفوري وتسجيل الرقم المرجعي من هذا الرابط: ${bookingLink}` : ''}`,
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
