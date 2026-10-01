import { NextResponse, type NextRequest } from "next/server";

import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * LA VOZ DEL SORTEO: la app pide frases y el servidor las devuelve convertidas en audio.
 *
 * POR QUE EXISTE
 * La voz que se escucha en el canal tiene que ser un audio que pase por el motor de sonido. Antes se
 * generaba en el propio telefono y, si no estaba lista al salir al aire, el relato caia al respaldo del
 * aparato -que sale por el parlante y NO llega al canal-. De ahi el sorteo transmitido sin voz.
 * Ahora el audio ya viene hecho y solo hay que bajarlo.
 *
 * POR QUE PASA POR ACA Y NO VA DERECHO AL MOTOR
 * Porque una pagina `https` no puede pedir audio por `http` -el navegador lo bloquea por contenido
 * mixto- y porque la clave del motor de voz no tiene por que viajar al telefono: vive de este lado.
 *
 * QUE MANDA LA APP
 * Los TEXTOS, no el torneo. Los arma `piezasDelRelato`, que es la misma funcion que canta el relato en
 * cualquier formato -zonas, llaves, copa, liga, mundiales-. Este servidor no sabe nada de torneos:
 * convierte lo que le mandan. Asi la voz sigue al formato sin una segunda lista de frases que se pueda
 * desincronizar, y un formato nuevo funciona sin tocar nada de aca.
 *
 * LA CLAVE ES UNA SOLA POR PEDIDO Y NO VIAJA AL TELEFONO. El motor de voz contesta en el acto con las
 * frases que ya tiene y deja el resto en cola: por eso este pedido nunca se queda esperando minutos.
 */

/** Los mismos topes que el motor de voz, para no mandar algo que va a rechazar. */
const MAX_TEXTO = 400;
const MAX_PIEZAS = 120;

/** El motor contesta en el acto; esto es solo por si la red se cuelga. */
const TOPE_DE_ESPERA = 25000;

/**
 * COMPROBACION DE SALUD: sirve para saber, desde afuera, si la app puede hablar con el motor de voz.
 *
 * Por que existe: el camino de la voz cruza tres piezas -la app, esta ruta y el motor-, y cuando algo
 * falla no se ve cual. El sintoma de que falle la ultima pata es el peor: el sorteo sale al aire con el
 * respaldo del aparato y el canal queda sin voz. Con esto se pregunta desde afuera y se sabe en un
 * segundo: si `alcanzable` es `false`, el problema esta entre la app y el motor, y no en la voz.
 *
 * No devuelve la clave ni direcciones: solo si esta configurado y si el motor contesta. Se guarda unos
 * segundos para que nadie use esto como martillo contra el motor.
 */
let ultimaComprobacion = 0;
let ultimoResultado: { alcanzable: boolean; voz: string } = { alcanzable: false, voz: "" };

export async function GET() {
  const base = String(process.env.VOZ_URL ?? "").trim().replace(/\/+$/, "");
  const clave = String(process.env.VOZ_CLAVE ?? "").trim();
  if (!base || !clave) return NextResponse.json({ alcanzable: false, configurado: false });

  if (Date.now() - ultimaComprobacion > 30000) {
    try {
      const respuesta = await fetch(`${base}/salud`, { signal: AbortSignal.timeout(8000) });
      const datos = (await respuesta.json()) as { ok?: boolean; voz?: string };
      ultimoResultado = { alcanzable: respuesta.ok && Boolean(datos.ok), voz: datos.voz ?? "" };
    } catch {
      ultimoResultado = { alcanzable: false, voz: "" };
    }
    ultimaComprobacion = Date.now();
  }
  return NextResponse.json({ ...ultimoResultado, configurado: true });
}

export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Fulbito no esta configurado." }, { status: 500 });

  const { data: auth } = await supabase.auth.getUser();
  if (!auth?.user) return NextResponse.json({ error: "Entra con Google para transmitir." }, { status: 401 });

  const base = String(process.env.VOZ_URL ?? "").trim().replace(/\/+$/, "");
  const clave = String(process.env.VOZ_CLAVE ?? "").trim();
  if (!base || !clave) return NextResponse.json({ error: "El motor de voz no esta configurado." }, { status: 503 });

  let cuerpo: { textos?: unknown } = {};
  try {
    cuerpo = await request.json();
  } catch {
    cuerpo = {};
  }

  const crudos = Array.isArray(cuerpo.textos) ? cuerpo.textos : [];
  const textos = crudos
    .map((texto) => String(texto ?? "").trim())
    .filter((texto) => texto.length > 0 && texto.length <= MAX_TEXTO);
  if (!textos.length) return NextResponse.json({ error: "Faltan los textos." }, { status: 400 });
  if (textos.length > MAX_PIEZAS) {
    return NextResponse.json({ error: `Demasiadas frases (tope ${MAX_PIEZAS}).` }, { status: 400 });
  }

  try {
    const respuesta = await fetch(`${base}/decir`, {
      body: JSON.stringify({ textos }),
      headers: { "Content-Type": "application/json", "X-Clave": clave },
      method: "POST",
      signal: AbortSignal.timeout(TOPE_DE_ESPERA)
    });
    const texto = await respuesta.text();
    if (!respuesta.ok) {
      // Se devuelve el mismo estado del motor: si dice 401, el problema es la clave, no la red.
      return NextResponse.json(
        { detalle: texto.slice(0, 200), error: `El motor de voz contesto ${respuesta.status}.` },
        { status: 502 }
      );
    }
    const datos = JSON.parse(texto) as { faltan?: number; listas?: Record<string, string>; voz?: string };
    return NextResponse.json({
      faltan: datos.faltan ?? 0,
      listas: datos.listas ?? {},
      pedidas: textos.length,
      voz: datos.voz ?? ""
    });
  } catch (error) {
    return NextResponse.json(
      {
        detalle: error instanceof Error ? error.message : "",
        error: "No se pudo hablar con el motor de voz."
      },
      { status: 502 }
    );
  }
}
