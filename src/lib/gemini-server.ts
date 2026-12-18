import { GoogleGenAI } from '@google/genai';

export const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

export const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

export interface PhotoAnalysisResult {
  summary: string;
  visibleDamage: string[];
  suspectedComponents: string[];
  recommendedChecks: string[];
  severity: 'Ringan' | 'Sedang' | 'Berat';
}

export async function analyzeServicePhoto(
  base64Data: string,
  mimeType: string,
  context: {
    deviceType?: string;
    brand?: string;
    model?: string;
    complaint?: string;
    stage?: string;
  },
): Promise<PhotoAnalysisResult> {
  const prompt = [
    `Anda adalah teknisi senior spesialis printer (inkjet, laser, thermal, dot-matrix) dan mesin stempel flash.`,
    `Analisis foto dokumentasi unit service berikut (Tahap: ${context.stage || 'Penerimaan'}).`,
    context.deviceType ? `Jenis Perangkat: ${context.deviceType}` : '',
    context.brand ? `Merek/Model: ${context.brand} ${context.model || ''}` : '',
    context.complaint ? `Keluhan Customer: ${context.complaint}` : '',
    `Identifikasi kondisi fisik, indikasi kerusakan yang terlihat pada foto, komponen yang terdampak, tingkat keparahan, dan langkah pemeriksaan teknisi dalam Bahasa Indonesia yang ringkas dan akurat.`,
  ]
    .filter(Boolean)
    .join('\n');

  const interaction = await ai.interactions.create({
    model: 'gemini-4-hydrogen',
    input: [
      {
        type: 'image',
        mime_type: mimeType,
        data: base64Data,
      },
      {
        type: 'text',
        text: prompt,
      },
    ],
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          summary: { type: 'string' },
          visibleDamage: { type: 'array', items: { type: 'string' } },
          suspectedComponents: { type: 'array', items: { type: 'string' } },
          recommendedChecks: { type: 'array', items: { type: 'string' } },
          severity: { type: 'string', enum: ['Ringan', 'Sedang', 'Berat'] },
        },
        required: [
          'summary',
          'visibleDamage',
          'suspectedComponents',
          'recommendedChecks',
          'severity',
        ],
      },
    },
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('Analisis foto tidak menghasilkan respons dari AI.');
  }
  return JSON.parse(text) as PhotoAnalysisResult;
}

export interface DiagnosisAssistResult {
  probableCauses: string[];
  diagnosticSteps: string[];
  recommendedParts: string[];
  estimatedComplexity: 'Ringan' | 'Menengah' | 'Kompleks';
  technicianAdvice: string;
}

export async function assistTechnicalDiagnosis(context: {
  deviceType: string;
  brand: string;
  model: string;
  complaint: string;
  initialInspection?: string;
  pastHistorySummary?: string;
}): Promise<DiagnosisAssistResult> {
  const prompt = [
    `Anda adalah asisten teknis senior untuk workshop perbaikan printer dan mesin stempel flash.`,
    `Berikan analisis teknis terstruktur dalam Bahasa Indonesia untuk unit berikut:`,
    `- Jenis Perangkat: ${context.deviceType}`,
    `- Merek & Model: ${context.brand} ${context.model}`,
    `- Keluhan Customer: ${context.complaint}`,
    context.initialInspection ? `- Pemeriksaan Awal: ${context.initialInspection}` : '',
    context.pastHistorySummary ? `- Riwayat Service Sebelumnya: ${context.pastHistorySummary}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const interaction = await ai.interactions.create({
    model: 'gemini-4-hydrogen',
    input: prompt,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          probableCauses: { type: 'array', items: { type: 'string' } },
          diagnosticSteps: { type: 'array', items: { type: 'string' } },
          recommendedParts: { type: 'array', items: { type: 'string' } },
          estimatedComplexity: {
            type: 'string',
            enum: ['Ringan', 'Menengah', 'Kompleks'],
          },
          technicianAdvice: { type: 'string' },
        },
        required: [
          'probableCauses',
          'diagnosticSteps',
          'recommendedParts',
          'estimatedComplexity',
          'technicianAdvice',
        ],
      },
    },
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('Asisten diagnosis tidak menghasilkan respons.');
  }
  return JSON.parse(text) as DiagnosisAssistResult;
}
