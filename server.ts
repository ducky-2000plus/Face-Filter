import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '15mb' }));

let geminiClient: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI {
  if (!geminiClient) {
    if (!process.env.GEMINI_API_KEY) {
      throw new Error('GEMINI_API_KEY is not configured on the server.');
    }
    geminiClient = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return geminiClient;
}

const VALID_FILTER_IDS = [
  'none',
  'golden-hour', 'velvet-35mm', 'glass-skin', 'y2k-chrome', 'sunset-halo', 'editorial-bw',
  'porcelain-soft', 'peach-blush', 'sun-kissed', 'rose-quartz', 'dewy-highlight', 'studio-sculpt',
  'warm-tungsten', 'daylight-crisp', 'nordic-cool', 'classic-sepia', 'kodak-portra', 'polaroid-instant',
  'pop-halftone', 'oil-impression', 'neon-duotone', 'watercolor-wash', 'charcoal-sketch', 'vintage-riso',
  'teal-orange', 'noir-1954', 'anamorphic', 'blade-dusk', 'wes-pastel', 'midnight-thriller',
  'dreamy-mist', 'lavender-haze', 'indie-grain', 'disposable-cam', 'retro-vhs', 'prism-leak',
  'big-eyes', 'tiny-face', 'fisheye-mirror', 'retro-pixel', 'dizzy-swirl', 'heart-eyes',
  'celestial-crown', 'fairy-aura', 'dragon-ember', 'ice-queen', 'cyber-visor', 'angel-halo',
];

const VALID_BACKGROUNDS = [
  'none', 'blur', 'bg-neon-city', 'bg-botanical', 'bg-marble-studio', 'bg-aurora',
  'grad-sunset', 'grad-obsidian', 'grad-rose', 'grad-ocean', 'solid-studio-white', 'solid-studio-black',
];

const VALID_PARTICLES = [
  'none', 'bokeh', 'sparkles', 'petals', 'snow', 'hearts', 'fireflies', 'dust',
];

const VALID_AR_PROPS = [
  'none', 'crown-gold', 'sunglasses-aviator', 'sunglasses-cat', 'glasses-round',
  'cat-ears', 'bunny-ears', 'angel-halo', 'devil-horns', 'flower-crown',
  'butterfly-crown', 'cyber-visor', 'blush-hearts', 'party-hat', 'mustache',
];

const RECIPE_SCHEMA = {
  type: 'object',
  properties: {
    lookName: { type: 'string', description: 'Short stylish title for this custom look (2-4 words).' },
    reasoning: { type: 'string', description: 'Brief 1-2 sentence explanation of lighting, mood, and styling choices.' },
    filterId: { type: 'string', enum: VALID_FILTER_IDS },
    filterIntensity: { type: 'number', description: '0 to 100' },
    customGrade: {
      type: 'object',
      properties: {
        brightness: { type: 'number', description: '-30 to 30' },
        contrast: { type: 'number', description: '-30 to 30' },
        saturation: { type: 'number', description: '-50 to 50' },
        warmth: { type: 'number', description: '-40 to 40' },
        fade: { type: 'number', description: '0 to 40' },
        vignette: { type: 'number', description: '0 to 60' },
        grain: { type: 'number', description: '0 to 40' },
        tintColor: { type: 'string', description: 'Hex color like #f59e0b' },
        tintStrength: { type: 'number', description: '0 to 35' },
      },
      required: ['brightness', 'contrast', 'saturation', 'warmth', 'fade', 'vignette', 'grain', 'tintColor', 'tintStrength'],
    },
    beauty: {
      type: 'object',
      properties: {
        smooth: { type: 'number', description: '0 to 100' },
        brighten: { type: 'number', description: '0 to 100' },
        glow: { type: 'number', description: '0 to 100' },
        evenTone: { type: 'number', description: '0 to 100' },
        eyeBrighten: { type: 'number', description: '0 to 100' },
        teethWhiten: { type: 'number', description: '0 to 100' },
      },
      required: ['smooth', 'brighten', 'glow', 'evenTone', 'eyeBrighten', 'teethWhiten'],
    },
    makeup: {
      type: 'object',
      properties: {
        lipEnabled: { type: 'boolean' },
        lipColor: { type: 'string', description: 'Hex color' },
        lipOpacity: { type: 'number', description: '0 to 100' },
        lipFinish: { type: 'string', enum: ['sheer', 'matte', 'gloss'] },
        blushEnabled: { type: 'boolean' },
        blushColor: { type: 'string', description: 'Hex color' },
        blushOpacity: { type: 'number', description: '0 to 100' },
        eyeshadowEnabled: { type: 'boolean' },
        eyeshadowColor: { type: 'string', description: 'Hex color' },
        eyeshadowOpacity: { type: 'number', description: '0 to 100' },
        highlighterEnabled: { type: 'boolean' },
        highlighterOpacity: { type: 'number', description: '0 to 100' },
      },
      required: [
        'lipEnabled', 'lipColor', 'lipOpacity', 'lipFinish',
        'blushEnabled', 'blushColor', 'blushOpacity',
        'eyeshadowEnabled', 'eyeshadowColor', 'eyeshadowOpacity',
        'highlighterEnabled', 'highlighterOpacity',
      ],
    },
    backgroundId: { type: 'string', enum: VALID_BACKGROUNDS },
    backgroundBlur: { type: 'number', description: '0 to 100' },
    particleId: { type: 'string', enum: VALID_PARTICLES },
    arPropId: { type: 'string', enum: VALID_AR_PROPS },
  },
  required: [
    'lookName', 'reasoning', 'filterId', 'filterIntensity',
    'customGrade', 'beauty', 'makeup',
    'backgroundId', 'backgroundBlur', 'particleId', 'arPropId',
  ],
};

const SYSTEM_INSTRUCTION = `You are Lumina Studio's senior portrait colorist, makeup artist, and creative director.
Design cohesive, flattering, high-craft face filter recipes tailored strictly to the user's request and (when provided) the lighting, skin tone, clothing, and mood of their portrait photo.
Rules:
- Keep beauty settings tasteful and natural unless the user explicitly asks for dramatic/fantasy styling.
- Pick matching hex colors for lipstick, blush, and eyeshadow that harmonize with the lighting and vibe.
- Only enable an arPropId when the user asks for fun, fantasy, cute, retro sunglasses, or editorial accessories; otherwise use "none".
- Only replace the background when it elevates the requested vibe; "blur" is a great realistic choice for portrait depth.
- Keep "reasoning" concise (1-2 natural sentences) with zero technical jargon or buzzwords.`;

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true, aiConfigured: Boolean(process.env.GEMINI_API_KEY) });
});

app.post('/api/ai/style-advisor', async (req: Request, res: Response) => {
  try {
    const { prompt, imageDataUrl, mode } = req.body as {
      prompt?: string;
      imageDataUrl?: string;
      mode?: 'analyze' | 'prompt';
    };

    const userPrompt = (prompt || '').trim();
    if (mode !== 'analyze' && !userPrompt) {
      res.status(400).json({ error: 'Please describe the look or style you want.' });
      return;
    }

    const ai = getGeminiClient();
    const inputParts: Array<
      | { type: 'image'; mime_type: string; data: string }
      | { type: 'text'; text: string }
    > = [];

    if (typeof imageDataUrl === 'string' && imageDataUrl.startsWith('data:image/')) {
      const match = imageDataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,(.+)$/);
      if (match) {
        inputParts.push({
          type: 'image',
          mime_type: match[1] === 'image/jpg' ? 'image/jpeg' : match[1],
          data: match[2],
        });
      }
    }

    if (mode === 'analyze') {
      inputParts.push({
        type: 'text',
        text: userPrompt
          ? `Analyze this portrait's lighting, colors, and expression, then create a custom filter recipe honoring the user's note: "${userPrompt}".`
          : 'Analyze this portrait’s lighting, framing, skin undertones, and mood, then design the single most flattering, studio-grade face filter, beauty enhancement, subtle makeup, and backdrop recipe.',
      });
    } else {
      inputParts.push({
        type: 'text',
        text: `Design a cohesive custom face filter, color grade, beauty retouch, makeup palette, backdrop, and optional animation/accessory recipe for: "${userPrompt}".${inputParts.length > 0 ? ' Adapt the colors harmoniously to the attached portrait.' : ''}`,
      });
    }

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: inputParts,
      system_instruction: SYSTEM_INSTRUCTION,
      generation_config: { thinking_level: 'low' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: RECIPE_SCHEMA,
      },
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      res.status(502).json({ error: 'The AI stylist returned an empty response. Please try again.' });
      return;
    }

    const recipe = JSON.parse(rawText);
    res.json({ recipe });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unable to reach AI stylist right now.';
    const lower = message.toLowerCase();
    const status =
      lower.includes('api_key') || lower.includes('permission_denied') || lower.includes('403')
        ? 403
        : lower.includes('429') || lower.includes('quota') || lower.includes('resource_exhausted')
        ? 429
        : 500;
    console.error('AI style advisor error:', message);
    res.status(status).json({ error: message });
  }
});

async function startServer() {
  const port = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  if (isProd) {
    const distDir = path.resolve(__dirname);
    const publicDir = fs.existsSync(path.join(distDir, 'index.html'))
      ? distDir
      : path.resolve(process.cwd(), 'dist');

    app.use(express.static(publicDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(publicDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Lumina Studio server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
