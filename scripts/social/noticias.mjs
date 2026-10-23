/**
 * DE QUÉ SE ESTÁ HABLANDO (22/10/2026).
 *
 * Lee los titulares de fútbol de varios diarios y detecta el tema dominante. NO copia ni reproduce
 * nada: los titulares se usan solo como señal para elegir el ángulo y la foto. La publicación se
 * escribe con nuestras propias palabras, y la imagen es propia.
 *
 * Por qué así: las APIs de noticias con plan gratuito prohíben el uso comercial y varias prohíben
 * republicar. Leer el tema y no el texto deja el riesgo en cero.
 *
 * Si las fuentes no responden, devuelve null y el motor sigue como siempre.
 */

const FUENTES = [
  { nombre: "Olé", url: "https://www.ole.com.ar/rss/ultimas-noticias/" },
  { nombre: "AS", url: "https://as.com/rss/futbol/portada.xml" },
  { nombre: "Marca", url: "https://objetos.estaticos-marca.com/rss/futbol/primera-division.xml" },
  { nombre: "ESPN", url: "https://www.espn.com/espn/rss/soccer/news" }
];

/**
 * Cada tema tiene sus palabras disparadoras y una respuesta editorial: qué pilar conviene, qué fotos
 * y qué gancho corto. El gancho es una pregunta o una frase, nunca una afirmación sobre la noticia.
 */
const TEMAS = [
  {
    clave: "clasico",
    palabras: ["superclasico", "clasico", "boca", "river", "derby", "derbi"],
    fotos: ["equipo-mixto-huddle.jpg", "tribuna-barrial.jpg", "hombres-equipo.jpg"],
    /* El gancho habla de Fulbito, no de la noticia: se apoya en el clima del momento, pero el
       mensaje sigue siendo del que organiza. */
    ganchos: ["¿Ya armaste tu clásico?", "Tu clásico, con fixture propio", "El domingo se juega: organizá el tuyo"]
  },
  {
    clave: "lesion",
    palabras: ["lesion", "lesionado", "desgarro", "rotura", "baja", "esguince"],
    fotos: ["jugador-botines-atando.jpg", "barrida-barro.jpg", "botines-barro.jpg"],
    ganchos: ["Plantel corto? Sumá jugadores", "Que no se te caiga el equipo", "Bajas a último momento"]
  },
  {
    clave: "fichaje",
    palabras: ["fichaje", "refuerzo", "traspaso", "transferencia", "pase", "contrato"],
    fotos: ["vestuario-camisetas.jpg", "equipo-mixto-huddle.jpg", "hombres-equipo.jpg"],
    ganchos: ["Los refuerzos los elegís vos", "Armá el plantel antes del domingo", "¿Quién entra en tu equipo?"]
  },
  {
    clave: "seleccion",
    palabras: ["seleccion", "mundial", "copa america", "eliminatorias", "convocatoria", "scaloni"],
    fotos: ["jugadora-retrato.jpg", "tribuna-barrial.jpg", "cancha-sintetica-aerea.jpg"],
    ganchos: ["Elegí a los tuyos", "¿Quién entra en tu selección?", "Tu lista, sin discusiones"]
  },
  {
    clave: "arbitraje",
    palabras: ["arbitro", "arbitraje", "penal", "var", "expulsion", "polemica"],
    fotos: ["silbato-planilla.jpg", "organizador-planilla.jpg", "tribuna-barrial.jpg"],
    ganchos: ["El fixture lo arma el sistema", "Sin discusiones, sin planillas", "Todo claro desde el arranque"]
  },
  {
    clave: "lluvia",
    palabras: ["lluvia", "tormenta", "temporal", "suspendido", "inundacion"],
    fotos: ["cancha-noche-luces.jpg", "cancha-barrial-atardecer.jpg", "hombres-futsal-noche.jpg"],
    ganchos: ["Llueve: cambiá de cancha", "¿Se juega igual?", "Techada o se suspende"]
  }
];

/** Saca acentos y mayúsculas para comparar sin depender de cómo lo escribió cada diario. */
export function normalizar(texto) {
  return String(texto ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ");
}

/** Titulares de un RSS. Devuelve [] si el formato no es el esperado. */
export function titularesDe(xml) {
  const items = String(xml ?? "").match(/<item[\s\S]*?<\/item>/g) ?? [];
  return items
    .map((item) => {
      const titulo = item.match(/<title[^>]*>([\s\S]*?)<\/title>/);
      if (!titulo) return "";
      return titulo[1]
        .replace(/<!\[CDATA\[|\]\]>/g, "")
        .replace(/&amp;/g, "&")
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&lt;|&gt;/g, " ")
        .trim();
    })
    .filter(Boolean);
}

/** Cuenta qué tema aparece más. Separada para poder probarla sin internet. */
export function detectarTema(titulares) {
  const texto = normalizar(titulares.join(" "));
  let mejor = null;

  for (const tema of TEMAS) {
    let puntos = 0;
    const encontradas = [];
    for (const palabra of tema.palabras) {
      const veces = texto.split(normalizar(palabra)).length - 1;
      if (veces > 0) {
        puntos += veces;
        encontradas.push(palabra);
      }
    }
    if (puntos > 0 && (!mejor || puntos > mejor.puntos)) {
      mejor = { ...tema, puntos, encontradas };
    }
  }

  return mejor;
}

export async function leerNoticias() {
  const titulares = [];
  let fuentesOk = 0;

  for (const fuente of FUENTES) {
    try {
      const respuesta = await fetch(fuente.url, {
        signal: AbortSignal.timeout(6000),
        headers: { "user-agent": "FulbitoArena/1.0 (+https://fulbitoarena.com.ar)" }
      });
      if (!respuesta.ok) continue;
      const xml = await respuesta.text();
      const encontrados = titularesDe(xml);
      if (encontrados.length) fuentesOk += 1;
      titulares.push(...encontrados);
    } catch {
      /* Una fuente caída no rompe nada: se sigue con las demás. */
    }
  }

  if (!titulares.length) {
    console.log("Noticias sin datos. Se sigue con el sorteo normal.");
    return null;
  }

  const tema = detectarTema(titulares);
  if (!tema) {
    console.log(`Noticias: ${titulares.length} titulares de ${fuentesOk} fuentes, sin tema dominante.`);
    return null;
  }

  console.log(
    `Noticias: tema "${tema.clave}" (${tema.puntos} menciones de ${tema.encontradas.join(", ")}) en ${titulares.length} titulares.`
  );

  /* El titular tiene que viajar: sin esto el brief se queda sin hecho y la noticia no llega al prompt. */
  const palabra = tema.encontradas[0];
  const titular =
    titulares.find((t) => palabra && t.toLowerCase().includes(String(palabra).toLowerCase())) ?? titulares[0] ?? "";

  return {
    tema: tema.clave,
    titular,
    hecho: titular,
    fotos: tema.fotos,
    /* Un gancho distinto cada vez: el mismo texto todos los días aburre. */
    sticker: tema.ganchos[Math.floor(Math.random() * tema.ganchos.length)],
    puntos: tema.puntos
  };
}
