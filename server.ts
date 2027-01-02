import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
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

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '10mb' }));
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
        res.status(404).json({ error: 'Not found' });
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
