/**
 * EL ENLACE VA EN EL PRIMER COMENTARIO, NO EN EL TEXTO (22/10/2026).
 *
 * Facebook -y también Instagram- bajan el alcance de las publicaciones que llevan una dirección en el
 * cuerpo: el sistema muestra menos un texto que regala salida a otro dominio. La práctica que funciona,
 * y la que usan las cuentas grandes, es dejar el texto limpio y poner el enlace en el PRIMER COMENTARIO,
 * firmado por la página.
 *
 * Este módulo no dibuja nada ni habla con la API: solo parte un pie de publicación en dos piezas.
 * Vive aparte porque lo usan dos caminos que no comparten nada más: el generador (`pantalla.mjs`) y el
 * publicador (`publicar-api.mjs`, que corre en GitHub Actions sin dependencias instaladas).
 */

const DIRECCION = /https?:\/\/[^\s]+/g;

/* UN MOTIVO PARA COMPARTIR (22/10/2026).
   Un reel no se comparte por estar lindo: se comparte porque sirve para decirle algo a alguien. Esta
   línea le da al que lee una razón concreta, distinta según a quién le habla la pieza. */
const INVITACIONES = {
  organizador: "Etiquetá al que organiza.",
  club: "Mandáselo al que lleva las categorías.",
  escuela: "Etiquetá a tu profe.",
  federacion: "Compartilo con tu liga.",
  equipo: "Mandale esto a tu capitán.",
  jugador: "Etiquetá a los que juegan con vos.",
  femenino: "Etiquetá a la que arma el equipo.",
  cancha: "Etiquetá al dueño de la cancha.",
  profe: "Etiquetá a tu profe.",
  plataforma: "Etiquetá al que organiza."
};
/** El texto que acompaña a la imagen. Sin direcciones. */
export function pieDePublicacion(pieza) {
  return [
    pieza.titular.replace(/\n/g, " "),
    pieza.bajada,
    /* El modelo va justo después del llamado: si el GRATIS aparece arriba y la aclaración tres
       publicaciones después, el que lee ya se hizo la idea equivocada. */
    pieza.modelo ?? "",
    `${pieza.cta}. El enlace está en el primer comentario.`,
    INVITACIONES[pieza.pilar] ?? INVITACIONES.plataforma,
    pieza.hashtags ?? ""
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** El primer comentario: el llamado y la dirección, para que se pueda tocar. */
export function comentarioDePublicacion(pieza, enlace) {
  return `${pieza.cta}: ${enlace}`;
}

/**
 * Parte un pie que todavía trae el enlace adentro.
 *
 * Sirve para las piezas que ya están generadas: en vez de rehacer el calendario -y arriesgar que la
 * pieza del día cambie de titular-, se limpia al publicar. Así la regla se cumple igual con un archivo
 * viejo, que es justo lo que pasaría el primer día después de este cambio.
 */
export function separarEnlace(pie, enlacePreferido) {
  const texto = String(pie ?? "");
  const encontrados = texto.match(DIRECCION) ?? [];
  const enlace = enlacePreferido ?? encontrados[0] ?? null;

  let cuerpo = texto;
  for (const url of new Set([...encontrados, ...(enlace ? [enlace] : [])])) {
    cuerpo = cuerpo.split(url).join("");
  }

  cuerpo = cuerpo
    .split("\n")
    /* Sacar la dirección deja colgando el "Armá el fixture:" del llamado. Se cierra la frase. */
    .map((linea) => {
      const limpia = linea.replace(/\s+$/g, "");
      return /[:,]\s*$/.test(limpia) ? `${limpia.replace(/[:,]\s*$/, "")}.` : limpia;
    })
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  if (!/primer comentario/i.test(cuerpo)) {
    const aviso = "El enlace está en el primer comentario.";
    const corte = cuerpo.search(/\n\n#/);
    cuerpo = corte >= 0 ? `${cuerpo.slice(0, corte)}\n\n${aviso}${cuerpo.slice(corte)}` : `${cuerpo}\n\n${aviso}`;
  }

  return { cuerpo, enlace };
}
