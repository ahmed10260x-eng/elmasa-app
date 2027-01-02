import type { IncomingMessage, ServerResponse } from 'node:http';
import { GoogleGenAI } from '@google/genai';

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
          name: { type: 'string' },
          quantity: { type: 'number' },
          unit: { type: 'string' },
          notes: { type: 'string' },
        },
        required: ['name', 'quantity', 'unit'],
      },
    },
  },
  required: ['summary', 'items'],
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

async function readJsonBody(req: IncomingMessage, maxBytes = 12 * 1024 * 1024): Promise<unknown> {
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

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    sendJson(res, 503, {
      error: 'ميزة قراءة كشف السباك غير مفعلة حالياً لعدم توفر GEMINI_API_KEY في Vercel.',
    });
    return;
  }

  let body: { imageData?: unknown };
  try {
    body = (await readJsonBody(req)) as { imageData?: unknown };
  } catch (err) {
    const tooLarge = err instanceof Error && err.message === 'PAYLOAD_TOO_LARGE';
    sendJson(res, tooLarge ? 413 : 400, {
      error: tooLarge
        ? 'حجم الصورة كبير جداً. اختر صورة أصغر وحاول مرة أخرى.'
        : 'تنسيق الطلب غير صحيح.',
    });
    return;
  }

  const imageData = body?.imageData;
  if (typeof imageData !== 'string' || !imageData.startsWith('data:image/')) {
    sendJson(res, 400, { error: 'يرجى إرفاق صورة الكشف أولاً.' });
    return;
  }

  const match = imageData.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
  if (!match) {
    sendJson(res, 400, {
      error: 'صيغة الصورة غير مدعومة. استخدم صورة بصيغة JPG أو PNG أو WEBP.',
    });
    return;
  }

  const rawMime = match[1].toLowerCase();
  const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
  if (!ALLOWED_IMAGE_MIMES.has(mimeType)) {
    sendJson(res, 400, { error: 'صيغة الصورة غير مدعومة.' });
    return;
  }

  const base64Data = match[2].replace(/\s+/g, '');
  if (base64Data.length < 100 || base64Data.length > 9_500_000) {
    sendJson(res, 400, {
      error: 'حجم الصورة غير مناسب. اختر صورة واضحة وأصغر من 7 ميجابايت.',
    });
    return;
  }

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      store: false,
      system_instruction:
        'أنت خبير سباكة ومواد صحية في مصر متخصص في قراءة الكشوف الورقية المكتوبة بخط اليد أو المطبوعة من السباكين. استخرج كل صنف مكتوب في الصورة بدقة وباللغة العربية الواضحة مع الكمية والوحدة والمقاس إن وجد. حوّل الأرقام العربية الهندية إلى أرقام قياسية (0-9). لا تخترع أصنافاً غير موجودة ولا تذكر أي أسعار أو عمولات.',
      input: [
        { type: 'image', mime_type: mimeType, data: base64Data },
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
      sendJson(res, 502, {
        error: 'لم يتمكن الذكاء الاصطناعي من قراءة الورقة. جرّب صورة أوضح وبإضاءة جيدة.',
      });
      return;
    }

    const fenced =
      rawText.match(/```(?:json)?\s*([\s\S]*?)\s*```/i) ||
      rawText.match(/(\{[\s\S]*\})/);
    const parsed = JSON.parse(fenced ? fenced[1] : rawText) as {
      summary?: unknown;
      items?: unknown;
    };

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
        const notes = typeof rec.notes === 'string' ? rec.notes.trim().slice(0, 140) : '';
        return { name, quantity, unit, notes };
      })
      .filter((x): x is ScannedLineItem => x !== null)
      .slice(0, 80);

    const summary =
      typeof parsed.summary === 'string' ? parsed.summary.trim().slice(0, 260) : '';

    sendJson(res, 200, { summary, items: cleanedItems });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    const lower = msg.toLowerCase();
    if (lower.includes('api_key') || lower.includes('permission_denied') || lower.includes('403')) {
      sendJson(res, 403, {
        error: 'تعذر التحقق من مفتاح GEMINI_API_KEY في إعدادات Vercel.',
      });
      return;
    }
    if (lower.includes('resource_exhausted') || lower.includes('429')) {
      sendJson(res, 429, {
        error: 'تم تجاوز حد الطلبات المؤقت. انتظر لحظة وحاول مرة أخرى.',
      });
      return;
    }
    sendJson(res, 502, {
      error: 'تعذر قراءة صورة الكشف حالياً. تأكد من وضوح الصورة وأعد المحاولة.',
    });
  }
}
