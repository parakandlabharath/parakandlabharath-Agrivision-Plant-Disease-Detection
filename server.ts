import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { GoogleGenAI } from '@google/genai';
import {
  CLASS_NAMES,
  getClassIndex,
  getPlantClassProfile,
} from './src/data/plantClasses';
import {
  clamp01,
  formatConfidencePercent,
  isLowResolutionImage,
  parseClassName,
  sanitizeAttentionRegions,
} from './src/utils/diagnostics';
import type { PredictionResult, SeverityLevel, TopPrediction } from './src/types/agrivision';

const PORT = Number(process.env.PORT) || 3000;
const MODEL_NAME = 'gemini-helium';
const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);
const VALID_SEVERITIES = new Set<SeverityLevel>(['None', 'Low', 'Moderate', 'High', 'Critical']);

const ai = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

const PREDICTION_SCHEMA = {
  type: 'object',
  properties: {
    is_plant_leaf: {
      type: 'boolean',
      description: 'True if the uploaded image clearly depicts a plant leaf or crop foliage.',
    },
    class_name: {
      type: 'string',
      description: 'Best matching exact identifier from the 38 PlantVillage CLASS_NAMES list.',
    },
    confidence: {
      type: 'number',
      description: 'Estimated classification confidence from 0.0 to 1.0.',
    },
    top_predictions: {
      type: 'array',
      description: 'Top 3 ranked candidate classes from CLASS_NAMES with descending probabilities.',
      items: {
        type: 'object',
        properties: {
          class_name: { type: 'string' },
          confidence: { type: 'number' },
        },
        required: ['class_name', 'confidence'],
      },
    },
    attention_regions: {
      type: 'array',
      description:
        'Normalized bounding boxes (0.0 to 1.0) highlighting actual visible symptomatic lesions, pustules, spots, or healthy reference zones on the leaf image.',
      items: {
        type: 'object',
        properties: {
          x: { type: 'number', description: 'Left coordinate (0..1)' },
          y: { type: 'number', description: 'Top coordinate (0..1)' },
          w: { type: 'number', description: 'Box width (0.05..1)' },
          h: { type: 'number', description: 'Box height (0.05..1)' },
          intensity: { type: 'number', description: 'Attention importance weight (0.2..1.0)' },
          label: { type: 'string', description: 'Concise visual feature description in this box' },
        },
        required: ['x', 'y', 'w', 'h', 'intensity', 'label'],
      },
    },
    explanation: {
      type: 'string',
      description:
        'Clear, scientific Explainable AI explanation describing the exact visual patterns visible on this leaf image and why they support the diagnosis.',
    },
    severity: {
      type: 'string',
      enum: ['None', 'Low', 'Moderate', 'High', 'Critical'],
      description: 'Disease severity assessment for this leaf (None if healthy).',
    },
    severity_percent: {
      type: 'number',
      description: 'Estimated percentage (0 to 100) of visible leaf surface affected.',
    },
    causes: {
      type: 'array',
      items: { type: 'string' },
      description: '2-4 specific causes or environmental drivers if diseased; empty array if healthy.',
    },
    remedies: {
      type: 'array',
      items: { type: 'string' },
      description: '3-5 concrete, actionable treatment steps if diseased; empty array if healthy.',
    },
    precautions: {
      type: 'array',
      items: { type: 'string' },
      description: '2-3 practical safety/spread precautions if diseased; empty array if healthy.',
    },
    prevention_tips: {
      type: 'array',
      items: { type: 'string' },
      description: '3-4 preventive agronomic practices.',
    },
    maintenance: {
      type: 'array',
      items: { type: 'string' },
      description: '3-4 routine care steps if healthy; empty array if diseased.',
    },
    common_threats: {
      type: 'array',
      items: { type: 'string' },
      description: '3-4 crop-specific threats to monitor if healthy; empty array if diseased.',
    },
    seasonal_care: {
      type: 'string',
      description: 'Concise season-by-season care calendar paragraph tailored to this crop.',
    },
  },
  required: [
    'is_plant_leaf',
    'class_name',
    'confidence',
    'top_predictions',
    'attention_regions',
    'explanation',
    'severity',
    'severity_percent',
    'causes',
    'remedies',
    'precautions',
    'prevention_tips',
    'maintenance',
    'common_threats',
    'seasonal_care',
  ],
};

function sanitizeStringArray(value: unknown, fallback: string[]): string[] {
  if (!Array.isArray(value)) return fallback;
  const cleaned = value
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .map((item) => item.trim());
  return cleaned.length > 0 ? cleaned : fallback;
}

function resolveClassName(candidate: unknown): (typeof CLASS_NAMES)[number] {
  if (typeof candidate === 'string') {
    const exact = CLASS_NAMES.find((c) => c === candidate.trim());
    if (exact) return exact;
    const lowered = candidate.trim().toLowerCase();
    const fuzzy = CLASS_NAMES.find((c) => c.toLowerCase() === lowered);
    if (fuzzy) return fuzzy;
  }
  return 'Tomato___healthy';
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '16mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'healthy',
      model_loaded: Boolean(ai),
      model: MODEL_NAME,
      num_classes: CLASS_NAMES.length,
    });
  });

  app.get('/api/classes', (_req: Request, res: Response) => {
    res.json({
      count: CLASS_NAMES.length,
      classes: CLASS_NAMES,
    });
  });

  app.post('/api/predict', async (req: Request, res: Response) => {
    const startedAt = Date.now();
    try {
      const body = req.body as {
        imageBase64?: unknown;
        mimeType?: unknown;
        fileName?: unknown;
        imageWidth?: unknown;
        imageHeight?: unknown;
      };

      const mimeType = typeof body.mimeType === 'string' ? body.mimeType.toLowerCase().trim() : '';
      if (!ALLOWED_MIME.has(mimeType)) {
        res.status(400).json({
          error: 'Invalid file format. Please upload JPEG, PNG, or WebP.',
        });
        return;
      }

      const rawBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
      const cleanBase64 = rawBase64.includes(',') ? rawBase64.split(',')[1] ?? '' : rawBase64;
      if (!cleanBase64 || cleanBase64.length < 32) {
        res.status(400).json({
          error: 'Image payload is empty or invalid.',
        });
        return;
      }

      if (!ai) {
        res.status(503).json({
          error: 'GEMINI_API_KEY is not configured on the server. Please check Settings > Secrets.',
        });
        return;
      }

      const fileName =
        typeof body.fileName === 'string' && body.fileName.trim().length > 0
          ? body.fileName.trim().slice(0, 120)
          : 'uploaded_leaf.jpg';
      const imageWidth =
        typeof body.imageWidth === 'number' && Number.isFinite(body.imageWidth)
          ? Math.max(0, Math.round(body.imageWidth))
          : 0;
      const imageHeight =
        typeof body.imageHeight === 'number' && Number.isFinite(body.imageHeight)
          ? Math.max(0, Math.round(body.imageHeight))
          : 0;

      const systemInstruction = `You are Agrivision, an expert plant pathologist and computer-vision diagnostic engine modeled around the 38 PlantVillage crop disease classes.
Analyze the provided image carefully:
1. Determine if the image shows a plant leaf (is_plant_leaf).
2. Map the diagnosis to the single closest EXACT identifier from this 38-class list:
${CLASS_NAMES.map((c, i) => `${i}: ${c}`).join('\n')}
3. Provide accurate normalized bounding boxes (x, y, w, h in [0, 1]) in attention_regions pointing directly at the ACTUAL visible symptomatic lesions, concentric rings, fungal spots, rust pustules, chlorosis halos, or — for healthy leaves — representative intact lamina regions. Be spatially precise relative to the image frame.
4. Provide top_predictions with 3 distinct exact class names from the list and calibrated probabilities summing near 1.0.
5. Be practical, concise, and scientifically accurate in explanation, causes, remedies, precautions, prevention_tips, maintenance, common_threats, and seasonal_care. Use plain, clear agronomic language and human-readable crop/disease names (not raw underscore class IDs) inside prose fields.`;

      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        system_instruction: systemInstruction,
        input: [
          {
            type: 'image',
            mime_type: mimeType as 'image/jpeg' | 'image/png' | 'image/webp',
            data: cleanBase64,
          },
          {
            type: 'text',
            text: `Classify this plant specimen (${fileName}) across the 38 PlantVillage classes, localize key symptomatic regions for the XAI attention heatmap, and return the complete structured JSON diagnostic report.`,
          },
        ],
        generation_config: {
          thinking_level: 'low',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: PREDICTION_SCHEMA,
        },
        store: false,
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({
          error: 'The diagnostic model returned an empty response. Please try again.',
        });
        return;
      }

      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(rawText) as Record<string, unknown>;
      } catch {
        const match = rawText.match(/\{[\s\S]*\}/);
        if (!match) {
          res.status(502).json({
            error: 'The diagnostic model returned malformed JSON. Please retry.',
          });
          return;
        }
        parsed = JSON.parse(match[0]) as Record<string, unknown>;
      }

      const resolvedClass = resolveClassName(parsed.class_name);
      const classIndex = getClassIndex(resolvedClass);
      const kb = getPlantClassProfile(resolvedClass);
      const parsedMeta = parseClassName(resolvedClass);
      const isPlantLeaf = parsed.is_plant_leaf !== false;
      const confidence = clamp01(
        typeof parsed.confidence === 'number' && Number.isFinite(parsed.confidence)
          ? parsed.confidence
          : 0.85,
      );

      // Normalize top predictions
      const rawTop = Array.isArray(parsed.top_predictions) ? parsed.top_predictions : [];
      const seenClasses = new Set<string>();
      const topPredictions: TopPrediction[] = [];
      for (const item of rawTop) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as { class_name?: unknown; confidence?: unknown };
        const cname = resolveClassName(rec.class_name);
        if (seenClasses.has(cname)) continue;
        seenClasses.add(cname);
        const cprob = clamp01(
          typeof rec.confidence === 'number' && Number.isFinite(rec.confidence)
            ? rec.confidence
            : 0.05,
        );
        topPredictions.push({ class_name: cname, confidence: cprob });
      }
      if (!seenClasses.has(resolvedClass)) {
        topPredictions.unshift({ class_name: resolvedClass, confidence });
      }
      topPredictions.sort((a, b) => b.confidence - a.confidence);
      const finalTop = topPredictions.slice(0, 3);

      const rawRegions = Array.isArray(parsed.attention_regions)
        ? (parsed.attention_regions as Array<{
            x: number;
            y: number;
            w: number;
            h: number;
            intensity: number;
            label: string;
          }>)
        : [];
      const attentionRegions = sanitizeAttentionRegions(rawRegions);

      const rawSeverity = typeof parsed.severity === 'string' ? parsed.severity : '';
      const severity: SeverityLevel = VALID_SEVERITIES.has(rawSeverity as SeverityLevel)
        ? (rawSeverity as SeverityLevel)
        : parsedMeta.isHealthy
          ? 'None'
          : kb?.severity ?? 'Moderate';

      const severityPercent = Math.round(
        clamp01(
          (typeof parsed.severity_percent === 'number' && Number.isFinite(parsed.severity_percent)
            ? parsed.severity_percent
            : parsedMeta.isHealthy
              ? 0
              : 24) / 100,
        ) * 100,
      );

      const isHealthy = parsedMeta.isHealthy || severity === 'None';
      const hasAiExplanation =
        typeof parsed.explanation === 'string' && parsed.explanation.trim().length > 20;

      const result: PredictionResult = {
        id: randomUUID(),
        timestamp: new Date().toISOString(),
        fileName,
        imageWidth,
        imageHeight,
        isLowResolution: isLowResolutionImage(imageWidth, imageHeight),
        isPlantLeaf,
        class_index: classIndex,
        class_name: resolvedClass,
        crop: parsedMeta.crop,
        condition: parsedMeta.condition,
        confidence,
        confidence_percent: formatConfidencePercent(confidence),
        top_predictions: finalTop,
        attention_regions: attentionRegions,
        xai: {
          is_healthy: isHealthy,
          source: hasAiExplanation ? 'ai_generated' : 'knowledge_base',
          explanation: hasAiExplanation
            ? (parsed.explanation as string).trim()
            : kb?.explanation ?? 'Visual analysis completed across the PlantVillage taxonomy.',
          severity: isHealthy ? 'None' : severity,
          severity_percent: isHealthy ? 0 : severityPercent,
          causes: isHealthy ? [] : sanitizeStringArray(parsed.causes, kb?.causes ?? []),
          remedies: isHealthy ? [] : sanitizeStringArray(parsed.remedies, kb?.remedies ?? []),
          precautions: isHealthy
            ? []
            : sanitizeStringArray(parsed.precautions, kb?.precautions ?? []),
          prevention_tips: sanitizeStringArray(parsed.prevention_tips, kb?.prevention_tips ?? []),
          maintenance: isHealthy
            ? sanitizeStringArray(parsed.maintenance, kb?.maintenance ?? [])
            : [],
          common_threats: isHealthy
            ? sanitizeStringArray(parsed.common_threats, kb?.common_threats ?? [])
            : [],
          seasonal_care:
            typeof parsed.seasonal_care === 'string' && parsed.seasonal_care.trim().length > 10
              ? parsed.seasonal_care.trim()
              : kb?.seasonal_care ?? 'Monitor foliage seasonally and maintain dry-leaf irrigation.',
        },
        latencyMs: Date.now() - startedAt,
      };

      res.json(result);
    } catch (error) {
      console.error('Prediction error:', error);
      const message =
        error instanceof Error ? error.message : 'Unexpected server error during image analysis.';
      if (message.includes('API_KEY_INVALID') || message.includes('PERMISSION_DENIED')) {
        res.status(401).json({
          error: 'API key validation failed. Please verify the key in Settings > Secrets.',
        });
        return;
      }
      if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
        res.status(429).json({
          error: 'Rate limit or quota reached. Please wait a moment and try again.',
        });
        return;
      }
      res.status(500).json({
        error: `Analysis failed: ${message}`,
      });
    }
  });

  // Serve Vite middleware in dev or built static dist in production
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.resolve('dist'));
  if (isProd) {
    app.use(express.static(path.resolve('dist')));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve('dist/index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Agrivision server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Agrivision server:', err);
  process.exit(1);
});
