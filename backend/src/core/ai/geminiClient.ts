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

function heuristicMapColumns(headers: string[]): ColumnMappingItem[] {
  return headers.map((header) => {
    const h = header.toLowerCase();
    if (/phone|mobile|contact|tel|whatsapp/.test(h)) {
      return { sourceColumn: header, targetField: 'Family Phone (+91 Key)', confidence: 98, rationale: 'Matched mobile/phone header pattern' };
    }
    if (/name|patient|pt_name|full_name/.test(h)) {
      return { sourceColumn: header, targetField: 'Full Name (Individual UHID)', confidence: 97, rationale: 'Matched patient name header pattern' };
    }
    if (/age|gender|sex|dob/.test(h)) {
      return { sourceColumn: header, targetField: 'Age / Gender', confidence: 95, rationale: 'Matched demographic header pattern' };
    }
    if (/relat/.test(h)) {
      return { sourceColumn: header, targetField: 'Relation', confidence: 94, rationale: 'Matched family relation header' };
    }
    if (/blood|bg/.test(h)) {
      return { sourceColumn: header, targetField: 'Blood Group', confidence: 95, rationale: 'Matched blood group header' };
    }
    if (/batch|lot/.test(h)) {
      return { sourceColumn: header, targetField: 'Pharmacy Batch # (FEFO)', confidence: 95, rationale: 'Matched pharmacy batch header' };
    }
    if (/exp|expiry/.test(h)) {
      return { sourceColumn: header, targetField: 'Expiry Date', confidence: 95, rationale: 'Matched expiry date header' };
    }
    if (/diag|note|complaint|rx/.test(h)) {
      return { sourceColumn: header, targetField: 'Diagnosis / Notes', confidence: 92, rationale: 'Matched clinical note header' };
    }
    if (/fee|amount|charge|bill/.test(h)) {
      return { sourceColumn: header, targetField: 'Consultation Fee', confidence: 93, rationale: 'Matched billing amount header' };
    }
    return { sourceColumn: header, targetField: 'Ignore / Custom Metadata', confidence: 85, rationale: 'Unmapped custom column preserved as metadata' };
  });
}

export async function mapLegacyColumnsWithGemini(
  headers: string[],
  sampleRows: Record<string, string>[]
): Promise<ColumnMappingItem[]> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return heuristicMapColumns(headers);
  }

  try {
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
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : heuristicMapColumns(headers);
  } catch (err) {
    console.warn('[MedOS Migration] Gemini API unavailable, falling back to local column mapper:', err);
    return heuristicMapColumns(headers);
  }
}

