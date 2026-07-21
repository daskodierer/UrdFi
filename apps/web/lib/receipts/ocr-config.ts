import { normalizeModelReceiptOutput } from "@/lib/receipts/parser";
import type { ReceiptScanResult } from "@/lib/receipts/schema";

export const DEFAULT_GEMINI_API_KEY = "";
export const DEFAULT_RECEIPT_OCR_MODEL = "gemini-3.1-flash-lite";

const GEMINI_API_ROOT = "https://generativelanguage.googleapis.com/v1beta";

const RECEIPT_EXTRACTION_PROMPT = `
Extract this receipt into JSON for UrdFi.

Return only JSON with this shape:
{
  "currency": "USD",
  "merchant": "string",
  "date": "YYYY-MM-DD",
  "time": "HH:mm",
  "subtotal": 0,
  "tax": 0,
  "serviceCharge": 0,
  "fees": 0,
  "globalDiscount": 0,
  "receipts": [
    { "tag": "R1", "merchant": "string", "date": "YYYY-MM-DD", "time": "HH:mm", "grandTotal": 0 }
  ],
  "items": [
    {
      "receiptTag": "R1",
      "name": "string",
      "quantity": 1,
      "grossLineTotal": 0,
      "lineDiscount": 0,
      "assignments": [
        { "personName": "Me", "mode": "equal", "value": 1 }
      ]
    }
  ]
}

Rules:
- Use numbers, not formatted currency strings.
- Omit uncertain optional fields instead of inventing values.
- Put receipt-level discounts into globalDiscount and item discounts into lineDiscount.
- If there are multiple receipt images, merge them and tag items by receipt.
- Default item assignments to Me with equal mode unless the receipt text clearly names people.
`;

export type ReceiptOcrImage = {
  dataUrl: string;
  mimeType: string;
};

type GeminiTextPart = {
  text: string;
};

type GeminiInlinePart = {
  inline_data: {
    data: string;
    mime_type: string;
  };
};

function requireApiKey(apiKey: string) {
  const trimmed = apiKey.trim();

  if (!trimmed) {
    throw new Error("A Gemini API key is required.");
  }

  return trimmed;
}

function dataUrlToBase64(dataUrl: string) {
  const marker = ";base64,";
  const markerIndex = dataUrl.indexOf(marker);

  if (markerIndex === -1) {
    return dataUrl;
  }

  return dataUrl.slice(markerIndex + marker.length);
}

function extractCandidateText(response: unknown) {
  const record =
    response && typeof response === "object"
      ? (response as Record<string, unknown>)
      : {};
  const candidates = Array.isArray(record.candidates) ? record.candidates : [];
  const first = candidates[0] as Record<string, unknown> | undefined;
  const content =
    first?.content && typeof first.content === "object"
      ? (first.content as Record<string, unknown>)
      : {};
  const parts = Array.isArray(content.parts) ? content.parts : [];

  return parts
    .map((part) =>
      part && typeof part === "object"
        ? (part as Record<string, unknown>).text
        : undefined,
    )
    .find(
      (text): text is string =>
        typeof text === "string" && text.trim().length > 0,
    );
}

function parseJsonText(text: string) {
  const trimmed = text
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```$/i, "")
    .trim();

  return JSON.parse(trimmed) as unknown;
}

export async function validateReceiptOcrModel(input: {
  apiKey: string;
  model: string;
}) {
  const apiKey = requireApiKey(input.apiKey);
  const model = input.model.trim();
  const response = await fetch(`${GEMINI_API_ROOT}/models`, {
    headers: {
      "x-goog-api-key": apiKey,
    },
  });

  if (!response.ok) {
    throw new Error("Could not load Gemini models.");
  }

  const body = (await response.json()) as {
    models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
  };

  return Boolean(
    body.models?.some(
      (candidate) =>
        candidate.name?.endsWith(`/${model}`) &&
        candidate.supportedGenerationMethods?.includes("generateContent"),
    ),
  );
}

export async function extractReceiptWithGemini(input: {
  apiKey: string;
  images: ReceiptOcrImage[];
  model: string;
  signal?: AbortSignal;
}): Promise<{ rawModelResponse: unknown; scan: ReceiptScanResult }> {
  const apiKey = requireApiKey(input.apiKey);
  const model = input.model.trim() || DEFAULT_RECEIPT_OCR_MODEL;
  const imageParts: GeminiInlinePart[] = input.images.map((image) => ({
    inline_data: {
      data: dataUrlToBase64(image.dataUrl),
      mime_type: image.mimeType || "image/jpeg",
    },
  }));
  const parts: Array<GeminiTextPart | GeminiInlinePart> = [
    { text: RECEIPT_EXTRACTION_PROMPT },
    ...imageParts,
  ];
  const response = await fetch(
    `${GEMINI_API_ROOT}/models/${encodeURIComponent(model)}:generateContent`,
    {
      body: JSON.stringify({
        contents: [{ parts }],
        generationConfig: {
          responseMimeType: "application/json",
        },
      }),
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      method: "POST",
      signal: input.signal,
    },
  );

  if (!response.ok) {
    throw new Error("Gemini could not parse the receipt.");
  }

  const rawModelResponse = await response.json();
  const text = extractCandidateText(rawModelResponse);

  if (!text) {
    throw new Error("Gemini returned no receipt JSON.");
  }

  return {
    rawModelResponse,
    scan: normalizeModelReceiptOutput(parseJsonText(text)),
  };
}
