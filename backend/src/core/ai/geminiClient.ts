import { GoogleGenAI, Type } from '@google/genai';

function createGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Set GEMINI_API_KEY in Settings > Secrets or backend/.env.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export interface ExtractedPrescriptionMedicine {
  name: string;
  dosage: string;
  frequency: string;
  duration: string;
  instructions: string;
  confidence: number;
}

export async function extractPrescriptionFromImage(
  imageBase64: string,
  mimeType: string
): Promise<{
  medicines: ExtractedPrescriptionMedicine[];
  diagnosisSummary: string;
  labOrders: string[];
}> {
  const ai = createGeminiClient();
  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: {
      parts: [
        {
          inlineData: {
            mimeType,
            data: imageBase64,
          },
        },
        {
          text:
            'You are a clinical medical transcription OCR assistant. Carefully read this handwritten or printed medical prescription image. ' +
            'Extract every prescribed medicine with name, dosage, frequency (e.g., 1-0-1), duration (e.g., 5D), instructions (e.g., After Food), and OCR confidence (0-100). ' +
            'Also extract a concise diagnosis summary and any ordered lab/radiology tests.',
        },
      ],
    },
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          diagnosisSummary: { type: Type.STRING },
          labOrders: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          medicines: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                dosage: { type: Type.STRING },
                frequency: { type: Type.STRING },
                duration: { type: Type.STRING },
                instructions: { type: Type.STRING },
                confidence: { type: Type.NUMBER },
              },
              required: ['name', 'dosage', 'frequency', 'duration', 'instructions', 'confidence'],
            },
          },
        },
        required: ['diagnosisSummary', 'labOrders', 'medicines'],
      },
    },
  });

  const text = (response.text ?? '{}').trim();
  const parsed = JSON.parse(text) as {
    medicines?: ExtractedPrescriptionMedicine[];
    diagnosisSummary?: string;
    labOrders?: string[];
  };

  return {
    diagnosisSummary: parsed.diagnosisSummary || 'Clinical Prescription Extracted',
    labOrders: Array.isArray(parsed.labOrders) ? parsed.labOrders : [],
    medicines: Array.isArray(parsed.medicines) ? parsed.medicines : [],
  };
}

export interface ColumnMappingItem {
  sourceColumn: string;
  targetField: string;
  confidence: number;
  rationale: string;
}

export async function mapLegacyColumnsWithGemini(
  headers: string[],
  sampleRows: Record<string, string>[]
): Promise<ColumnMappingItem[]> {
  const ai = createGeminiClient();
  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents:
      `You are a hospital HMS data migration engineer. Map each legacy CSV/Excel column header to the best MedOS Cloud canonical target field.\n` +
      `Canonical MedOS fields: Family Phone (+91 Key), Full Name (Individual UHID), Age / Gender, Relation, Blood Group, Pharmacy Batch # (FEFO), Expiry Date, Diagnosis / Notes, Consultation Fee, Ignore / Custom Metadata.\n\n` +
      `Headers: ${JSON.stringify(headers)}\n` +
      `Top 5 Sample Rows: ${JSON.stringify(sampleRows.slice(0, 5))}`,
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            sourceColumn: { type: Type.STRING },
            targetField: { type: Type.STRING },
            confidence: { type: Type.NUMBER },
            rationale: { type: Type.STRING },
          },
          required: ['sourceColumn', 'targetField', 'confidence', 'rationale'],
        },
      },
    },
  });

  const text = (response.text ?? '[]').trim();
  const parsed = JSON.parse(text) as ColumnMappingItem[];
  return Array.isArray(parsed) ? parsed : [];
}
