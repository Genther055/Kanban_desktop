import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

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
    const mimeType = file.type || "image/jpeg";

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

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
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
          },
        }),
      }
    );

    if (!res.ok) {
      const errText = await res.text();
      console.error("Gemini scan error:", res.status, errText);
      return NextResponse.json(
        { error: `Помилка розпізнавання (${res.status}). Перевірте GEMINI_API_KEY.` },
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
