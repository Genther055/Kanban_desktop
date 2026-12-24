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

    const prompt = `Ти помічник друкарні. Прочитай фото паперового наряду і поверни ТІЛЬКИ валідний JSON без markdown-блоків:
{
  "order_number": "номер наряду",
  "customer": "замовник",
  "product": "продукція",
  "amount": "тираж",
  "designer": "дизайнер",
  "date_start": "дата прийому",
  "date_finish": "дата здачі",
  "materials": [
    { "name": "назва матеріалу", "amount": "кількість", "unit": "од. вим. (шт./л.)" }
  ],
  "print_rows": [
    {
      "equipment": "обладнання",
      "paper_gsm": "бумага г/м",
      "paper_size": "розмір мм",
      "colors": "фарбовість (напр. 1+0)",
      "sheets_single": "к-ть однотипних листів",
      "sheets_print": "к-ть друк. листів",
      "makeready": "приладка"
    }
  ],
  "prepress_ops": [
    { "name": "назва додрукарської операції", "amount": "к-ть" }
  ],
  "postpress_ops": [
    { "name": "назва післядрукарської операції", "amount": "к-ть" }
  ],
  "operations": [
    { "name": "назва операції", "amount": "к-ть" }
  ]
}
У "print_rows" ОБОВ'ЯЗКОВО випиши всі рядки з таблиці ПЕЧАТЬ (обладнання типу ДОМИНАНТ, РИЗОГРАФ, MINOLTA тощо). У "operations" об'єднай усі операції з prepress_ops та postpress_ops і ВПОРЯДКУЙ їх у логічній послідовності друкарні: 1) додрукарський процес / підготовка, 2) порізка паперу до друку (якщо є), 3) порізка надрукованого матеріалу / підрізка, 4) післядрукарська обробка (ламінація, фальцювання, перфорація, підборка, зшивання, проклейка, обжим, рахунок/контроль і в самому кінці — упаковка). Якщо поля порожні — залишай "".`;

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
