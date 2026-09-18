import { NextResponse, type NextRequest } from "next/server";

export async function readJsonObject(request: NextRequest) {
  const text = await request.text();
  if (!text.trim()) {
    return {
      body: null,
      response: NextResponse.json({ error: "Faltan los datos de la solicitud." }, { status: 400 })
    };
  }

  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {
        body: null,
        response: NextResponse.json({ error: "El cuerpo de la solicitud debe ser un objeto JSON." }, { status: 400 })
      };
    }
    return { body: parsed as Record<string, unknown>, response: null };
  } catch {
    return {
      body: null,
      response: NextResponse.json({ error: "El JSON de la solicitud no es valido." }, { status: 400 })
    };
  }
}
