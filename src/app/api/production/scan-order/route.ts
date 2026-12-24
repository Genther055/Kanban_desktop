import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

let cachedWorkingModel: string | null = null;
const FAST_FALLBACK_MODELS = [
  "gemini-flash-lite-latest",
  "gemini-flash-latest",
  "gemini-2.5-flash-lite",
  "gemini-2.5-flash",
];

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user || user.username !== "it_dev") {
    return NextResponse.json({ error: "Доступ заборонено" }, { status: 403 });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "Не знайдено GEMINI_API_KEY у налаштуваннях Vercel." },
      { status: 500 }
    );
  }

  try {
    const formData = await request.formData();
    const file = formData.get("image");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Додайте фото наряду" }, { status: 400 });
    }

    const bytes = await file.arrayBuffer();
    const base64 = Buffer.from(bytes).toString("base64");
    const rawType = (file.type || "").toLowerCase();
    const mimeType = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"].includes(rawType)
      ? rawType
      : "image/jpeg";

    const prompt = `Ти помічник друкарні. Прочитай це фото паперового наряду (замовлення) і поверни ТІЛЬКИ валідний JSON без markdown-блоків у такому форматі:
{
  "order_number": "номер наряду або порожній рядок",
  "customer": "замовник або порожній рядок",
  "product": "назва продукції або порожній рядок",
  "amount": "тираж (число або текст з одиницями)",
  "designer": "дизайнер якщо вказаний або порожній рядок",
  "date_start": "дата прийому",
  "date_finish": "дата здачі",
  "materials": "матеріали / папір / друк коротко",
  "operations": [
    { "name": "назва операції", "amount": "кількість" }
  ]
}
Випиши всі операції з розділів ДОПЕЧАТНЫЙ ПРОЦЕСС та ПОСЛЕПЕЧАТНЫЙ ПРОЦЕСС (або аналогічних). Якщо щось не видно — залиш порожнім рядком.`;

    // Використовуємо закешовану робочу модель; список запитуємо лише один раз при холодному старті
    let modelNames: string[] = cachedWorkingModel
      ? [
          cachedWorkingModel,
          ...FAST_FALLBACK_MODELS.filter((m) => m !== cachedWorkingModel),
        ]
      : [...FAST_FALLBACK_MODELS];

    if (!cachedWorkingModel) {
      try {
        const listRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`,
          { signal: AbortSignal.timeout(4000) }
        );
        if (listRes.ok) {
          const listData = (await listRes.json()) as {
            models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
          };
          const available = (listData.models || [])
            .filter(
              (m) =>
                m.name &&
                (m.supportedGenerationMethods || []).includes("generateContent") &&
                /gemini/i.test(m.name) &&
                !/embedding|tts|imagen|veo|learnlm|aqa|robotics|thinking|audio|image/i.test(m.name)
            )
            .map((m) => String(m.name).replace(/^models\//, ""))
            .sort((a, b) => {
              const score = (n: string) =>
                /flash-lite-latest/i.test(n)
                  ? 0
                  : /flash-lite/i.test(n)
                    ? 1
                    : /flash-latest/i.test(n)
                      ? 2
                      : /flash/i.test(n)
                        ? 3
                        : 4;
              return score(a) - score(b);
            });
          if (available.length > 0) {
            modelNames = Array.from(new Set([...available, ...modelNames]));
          }
        }
      } catch {
        // використовуємо FAST_FALLBACK_MODELS
      }
    }

    let res: Response | null = null;
    let lastStatus = 0;

    for (const model of modelNames) {
      let attempt: Response;
      try {
        attempt = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: AbortSignal.timeout(9000),
            body: JSON.stringify({
              contents: [
                {
                  parts: [
                    { text: prompt },
                    { inline_data: { mime_type: mimeType, data: base64 } },
                  ],
                },
              ],
              generationConfig: {
                temperature: 0.1,
                responseMimeType: "application/json",
              },
            }),
          }
        );
      } catch {
        lastStatus = 504;
        continue;
      }
      lastStatus = attempt.status;
      if (attempt.ok) {
        cachedWorkingModel = model;
        res = attempt;
        break;
      }
      if (attempt.status !== 404 && attempt.status !== 429 && attempt.status !== 503) {
        const errText = await attempt.text();
        console.error(`Gemini scan error (${model}):`, attempt.status, errText);
        let detail = "";
        try {
          const parsedErr = JSON.parse(errText);
          detail = parsedErr?.error?.message ? `: ${parsedErr.error.message}` : "";
        } catch {
          detail = "";
        }
        return NextResponse.json(
          { error: `Помилка розпізнавання (${attempt.status}, ${model})${detail}` },
          { status: 502 }
        );
      }
    }

    if (!res) {
      return NextResponse.json(
        { error: `Помилка розпізнавання (${lastStatus}).` },
        { status: 502 }
      );
    }

    const data = await res.json();
    const rawText: string =
      data?.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
    const cleaned = rawText
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();

    const parsed = JSON.parse(cleaned);
    return NextResponse.json({ order: parsed });
  } catch (err) {
    console.error("Scan order error:", err);
    return NextResponse.json(
      { error: "Не вдалося розпізнати фото наряду. Спробуйте чіткіше фото." },
      { status: 500 }
    );
  }
}
