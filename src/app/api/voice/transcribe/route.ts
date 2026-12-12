import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";

export async function POST(request: Request) {
  try {
    const current = await getCurrentUser();
    if (!current) {
      return NextResponse.json({ error: "Не авторизовано" }, { status: 401 });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "GEMINI_API_KEY не налаштований на сервері" },
        { status: 503 }
      );
    }

    const formData = await request.formData();
    const audioFile = formData.get("audio") as Blob | null;
    const mode = String(formData.get("mode") || "single"); // "single" | "list"

    if (!audioFile || audioFile.size === 0) {
      return NextResponse.json(
        { error: "Аудіозапис порожній" },
        { status: 400 }
      );
    }

    const arrayBuffer = await audioFile.arrayBuffer();
    const base64Audio = Buffer.from(arrayBuffer).toString("base64");
    const rawMime = audioFile.type || "audio/webm";
    const mimeType = rawMime.split(";")[0];

    const users = await db.listUsers();
    const employeeNames = users
      .filter((u) => u.is_active)
      .map((u) => u.full_name)
      .join(", ");

    const prompt =
      mode === "list"
        ? `Ти помічник для української поліграфічної/виробничої компанії.
Прослухай аудіо українською (або суржиком/російською) і витягни ТІЛЬКИ конкретні робочі дії для списку задач на день.
ОБОВ'ЯЗКОВО виріж усі привітання («Доброго ранку», «Привіт», «Добрий день»), вступні фрази («для початку потрібно», «сьогодні мені треба», «хочу зробити»), слова-паразити («ну», «короче», «типу», «значить») та прощання («дякую», «це все»).
Формулюй кожну задачу коротко й чітко дієсловом (наприклад: «Прибрати робоче місце», «Запустити тираж у друк», «Переглянути з технологом», «Порізати замовлення», «Запакувати замовлення», «Віддати товар на доставку»).
Збережи всі номери замовлень, розміри, тиражі та імена.
Поверни ТІЛЬКИ валідний JSON без markdown-обгорток у форматі:
{"tasks": ["Задача 1", "Задача 2"]}`
        : `Ти помічник для української поліграфічної/виробничої компанії.
Список працівників: ${employeeNames}.
Прослухай аудіо і витягни ТІЛЬКИ конкретну робочу дію — виріж усі привітання («Доброго ранку», «Привіт»), вступні слова («треба», «потрібно», «ну», «короче») та воду.
Сформулюй одну чисту, коротку і зрозумілу робочу задачу українською мовою, зберігши номери замовлень, розміри й деталі.
Якщо людина каже «терміново» або «срочно» — постав priority "urgent", інакше "normal".
Якщо людина згадує кому передати/призначити задачу і це ім'я співпадає з кимось зі списку працівників — вкажи точне ПІБ у assigneeName, інакше null.
Поверни ТІЛЬКИ валідний JSON без markdown-обгорток у форматі:
{"title": "Коротка назва задачі", "description": "Додаткові деталі якщо є, або порожній рядок", "priority": "normal", "assigneeName": null}`;

    const geminiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: prompt },
                {
                  inline_data: {
                    mime_type: mimeType,
                    data: base64Audio,
                  },
                },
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

    if (!geminiRes.ok) {
      const errText = await geminiRes.text();
      console.error("Gemini API error:", geminiRes.status, errText);
      return NextResponse.json(
        { error: "Не вдалося розпізнати аудіо через ШІ" },
        { status: 502 }
      );
    }

    const geminiJson = await geminiRes.json();
    const rawText =
      geminiJson?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || "{}";
    const cleanedJson = rawText
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();

    const parsed = JSON.parse(cleanedJson);

    if (mode === "list") {
      const tasks: string[] = Array.isArray(parsed?.tasks)
        ? parsed.tasks
            .map((t: unknown) => String(t ?? "").trim())
            .filter(Boolean)
        : [];
      return NextResponse.json({ tasks });
    }

    let matchedAssigneeId: string | null = null;
    if (typeof parsed?.assigneeName === "string" && parsed.assigneeName.trim()) {
      const found = await db.getUserByIdentifier(parsed.assigneeName.trim());
      if (found) matchedAssigneeId = found.id;
    }

    return NextResponse.json({
      title: String(parsed?.title ?? "").trim(),
      description: String(parsed?.description ?? "").trim(),
      priority: parsed?.priority === "urgent" ? "urgent" : "normal",
      assigneeId: matchedAssigneeId,
    });
  } catch (err) {
    console.error("POST /api/voice/transcribe error:", err);
    return NextResponse.json(
      { error: "Помилка обробки голосу" },
      { status: 500 }
    );
  }
}
