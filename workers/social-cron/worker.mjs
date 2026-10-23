/**
 * EL RELOJ QUE NO GASTA MINUTOS (23/10/2026, v2).
 *
 * POR QUÉ CAMBIÓ. La v1 disparaba `workflow_dispatch` cada 15 minutos, pasara lo que pasara: 96
 * corridas de GitHub por día para que el 95% de las veces el script contestara "todavía no". Con el
 * repo privado, eso son ~1.300 minutos al mes de los 2.000 gratuitos.
 *
 * QUÉ HACE AHORA. La decisión se toma acá, en Cloudflare, que no cuesta minutos de GitHub. El Worker
 * lee dos archivos chicos del repo (`calendario.json` y `publicado.json`), calcula la hora argentina y
 * solo golpea la puerta de GitHub en el momento justo:
 *
 *   - no hay pieza para hoy  → dispara `preparar` (una vez pasadas las 00:05 ART)
 *   - hay pieza y no salió   → dispara `publicar` recién cuando llegó su hora
 *   - ya salió               → no hace nada
 *
 * Resultado: GitHub pasa de ~96 corridas por día a 1. El cron de Cloudflare corre cada 5 minutos
 * (288 por día) y eso no consume nada del plan gratuito.
 *
 * LA HORA NO SE PREGUNTA, YA SE SABE. El horario se sortea una sola vez, cuando se genera la pieza, y
 * queda escrito en `calendario.json`. Por eso acá no hay sondeo de "¿será la hora?": hay comparación
 * de dos números.
 *
 * FRENO. Antes de disparar mira las últimas corridas del workflow: si hay una en curso, o si la última
 * arrancó hace menos de 8 minutos, no dispara. Así un fallo de generación no se convierte en una
 * tormenta de corridas.
 *
 * PRUEBA MANUAL. `/?dry=1` muestra qué haría sin disparar nada. Para disparar a mano hace falta la
 * clave: `/?modo=doctor&clave=...`.
 */

const OFFSET_ARG_HORAS = -3;
const TOPE_RECUPERO_MINUTOS = 12 * 60;
const FRENO_MINUTOS = 8;
const ESPERA_MINIMA_PREPARAR = 5; /* 00:05 ART: la generación de las 00:01 ya tuvo tiempo */
const LIMITE_REINTENTOS_PREPARAR = 180; /* 03:00 ART: después de eso no se insiste más */

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(decidir(env, { ejecutar: true }));
  },

  async fetch(request, env) {
    const url = new URL(request.url);
    const clave = url.searchParams.get("clave") ?? "";
    const seco = url.searchParams.get("dry") === "1";
    const forzado = url.searchParams.get("modo");

    /* Disparo manual: exige clave, para que la URL pública no pueda forzar una publicación. */
    if (forzado) {
      if (!env.WORKER_KEY || clave !== env.WORKER_KEY) {
        return json({ ok: false, error: "clave inválida" }, 401);
      }
      return json(await disparar(env, forzado));
    }

    return json(await decidir(env, { ejecutar: !seco }));
  }
};

function json(cuerpo, status = 200) {
  return new Response(JSON.stringify(cuerpo, null, 2), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" }
  });
}

function ahoraArt(ahora = new Date()) {
  const arg = new Date(ahora.getTime() + OFFSET_ARG_HORAS * 60 * 60 * 1000);
  const dos = (n) => String(n).padStart(2, "0");
  return {
    fecha: `${arg.getUTCFullYear()}-${dos(arg.getUTCMonth() + 1)}-${dos(arg.getUTCDate())}`,
    hora: `${dos(arg.getUTCHours())}:${dos(arg.getUTCMinutes())}`,
    minutos: arg.getUTCHours() * 60 + arg.getUTCMinutes()
  };
}

function minutosDe(hora) {
  const [h, m] = String(hora ?? "00:00").split(":").map(Number);
  return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
}

function cabeceras(env) {
  return {
    Authorization: `Bearer ${env.GITHUB_TOKEN}`,
    Accept: "application/vnd.github.raw",
    "User-Agent": "fulbito-social-cron",
    "Cache-Control": "no-cache"
  };
}

async function leerJson(env, ruta) {
  try {
    const r = await fetch(`https://api.github.com/repos/${env.REPO}/contents/${ruta}?ref=main`, {
      headers: cabeceras(env)
    });
    if (!r.ok) return { ok: false, status: r.status, datos: null };
    return { ok: true, datos: JSON.parse(await r.text()) };
  } catch (error) {
    return { ok: false, status: 0, datos: null, error: String(error.message ?? error) };
  }
}

/** ¿Hay una corrida en curso o demasiado reciente? */
async function freno(env) {
  try {
    const workflow = env.WORKFLOW ?? "social.yml";
    const r = await fetch(
      `https://api.github.com/repos/${env.REPO}/actions/workflows/${workflow}/runs?per_page=5`,
      { headers: { ...cabeceras(env), Accept: "application/vnd.github+json" } }
    );
    if (!r.ok) return { ocupado: false };
    const { workflow_runs: corridas = [] } = await r.json();
    for (const corrida of corridas) {
      if (["queued", "in_progress", "requested", "waiting", "pending"].includes(corrida.status)) {
        return { ocupado: true, motivo: `corrida ${corrida.id} ${corrida.status}` };
      }
      const edad = (Date.now() - new Date(corrida.created_at).getTime()) / 60000;
      if (edad < FRENO_MINUTOS) {
        return { ocupado: true, motivo: `corrida ${corrida.id} hace ${Math.round(edad)} min` };
      }
    }
    return { ocupado: false };
  } catch {
    return { ocupado: false };
  }
}

async function decidir(env, { ejecutar = true } = {}) {
  if (!env.GITHUB_TOKEN || !env.REPO) {
    return { ok: false, error: "faltan REPO o GITHUB_TOKEN" };
  }

  const art = ahoraArt();
  const calendario = await leerJson(env, "contenido/calendario.json");
  const publicado = await leerJson(env, "contenido/publicado.json");

  if (!calendario.ok || !publicado.ok) {
    return {
      ok: false,
      ahora: art.hora,
      fecha: art.fecha,
      error: `no se pudo leer el estado (calendario ${calendario.status}, publicado ${publicado.status})`
    };
  }

  const pieza = calendario.datos?.dias?.[art.fecha]?.[0] ?? null;
  const estadoHoy = publicado.datos?.[art.fecha] ?? null;
  const base = { ahora: art.hora, fecha: art.fecha, pieza: pieza?.hora ?? null };

  /* 1. Sin pieza: pedir generación, con ventana acotada para no insistir todo el día. */
  if (!pieza) {
    if (art.minutos < ESPERA_MINIMA_PREPARAR) {
      return { ...base, accion: "esperar", motivo: "todavía no terminó la generación de las 00:01" };
    }
    if (art.minutos > LIMITE_REINTENTOS_PREPARAR) {
      return { ...base, accion: "esperar", motivo: "sin pieza y fuera de la ventana de reintentos" };
    }
    if (!ejecutar) return { ...base, accion: "preparar", simulado: true };
    const bloqueo = await freno(env);
    if (bloqueo.ocupado) return { ...base, accion: "esperar", motivo: bloqueo.motivo };
    return { ...base, ...(await disparar(env, "preparar")) };
  }

  /* 2. Ya salió: no hay nada que hacer. Esto es lo que evita las publicaciones duplicadas. */
  if (estadoHoy?.publicado === true) {
    return { ...base, accion: "nada", motivo: `ya publicado a las ${estadoHoy.hora}` };
  }

  const horaPieza = minutosDe(pieza.hora);

  /* 3. Todavía no es la hora. */
  if (art.minutos < horaPieza) {
    return { ...base, accion: "esperar", motivo: `la pieza va a las ${pieza.hora}`, faltan: horaPieza - art.minutos };
  }

  /* 4. Tan tarde que ya no es recuperar. */
  const atraso = art.minutos - horaPieza;
  if (atraso > TOPE_RECUPERO_MINUTOS) {
    return { ...base, accion: "descartar", motivo: `atraso de ${atraso} min, supera el tope de 12 h` };
  }

  /* 5. Es la hora. */
  if (!ejecutar) return { ...base, accion: "publicar", atraso, simulado: true };
  const bloqueo = await freno(env);
  if (bloqueo.ocupado) return { ...base, accion: "esperar", motivo: bloqueo.motivo };
  return { ...base, ...(await disparar(env, "publicar")), atraso };
}

async function disparar(env, modo) {
  try {
    const workflow = env.WORKFLOW ?? "social.yml";
    const respuesta = await fetch(
      `https://api.github.com/repos/${env.REPO}/actions/workflows/${workflow}/dispatches`,
      {
        method: "POST",
        headers: { ...cabeceras(env), Accept: "application/vnd.github+json", "Content-Type": "application/json" },
        body: JSON.stringify({ ref: "main", inputs: { modo } })
      }
    );

    /* 204 es el éxito de GitHub: aceptó el pedido, no dice cómo terminó. */
    return {
      ok: respuesta.status === 204,
      accion: modo,
      status: respuesta.status,
      hora: new Date().toISOString(),
      detalle: respuesta.status === 204 ? null : (await respuesta.text()).slice(0, 300)
    };
  } catch (error) {
    return { ok: false, accion: modo, error: String(error.message ?? error) };
  }
}
