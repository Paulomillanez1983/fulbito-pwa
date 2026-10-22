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
    pilar: "equipo",
    fotos: ["tribuna-barrial.jpg", "equipo-mixto-huddle.jpg", "equipo-mixto-festejo.jpg"],
    sticker: "se vive así"
  },
  {
    clave: "lesion",
    palabras: ["lesion", "lesionado", "desgarro", "rotura", "baja", "esguince"],
    pilar: "jugador",
    fotos: ["jugador-botines-atando.jpg", "barrida-barro.jpg", "botines-barro.jpg"],
    sticker: "cuidá las piernas"
  },
  {
    clave: "fichaje",
    palabras: ["fichaje", "refuerzo", "traspaso", "transferencia", "pase", "contrato"],
    pilar: "equipo",
    fotos: ["vestuario-camisetas.jpg", "equipo-mixto-huddle.jpg", "hombres-equipo.jpg"],
    sticker: "¿llega?"
  },
  {
    clave: "seleccion",
    palabras: ["seleccion", "mundial", "copa america", "eliminatorias", "convocatoria", "scaloni"],
    pilar: "plataforma",
    fotos: ["jugadora-retrato.jpg", "tribuna-barrial.jpg", "cancha-sintetica-aerea.jpg"],
    sticker: "¿convocado?"
  },
  {
    clave: "arbitraje",
    palabras: ["arbitro", "arbitraje", "penal", "var", "expulsion", "polemica"],
    pilar: "organizador",
    fotos: ["silbato-planilla.jpg", "organizador-planilla.jpg", "tribuna-barrial.jpg"],
    sticker: "sin discusión"
  },
  {
    clave: "lluvia",
    palabras: ["lluvia", "tormenta", "temporal", "suspendido", "inundacion"],
    pilar: "cancha",
    fotos: ["cancha-noche-luces.jpg", "cancha-barrial-atardecer.jpg", "hombres-futsal-noche.jpg"],
    sticker: "¿se juega igual?"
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

  return {
    tema: tema.clave,
    pilar: tema.pilar,
    fotos: tema.fotos,
    sticker: tema.sticker,
    puntos: tema.puntos
  };
}
