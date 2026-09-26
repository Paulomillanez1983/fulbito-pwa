/**
 * LA CALIFICACION DE LA APP (LA PARTE PURA)
 *
 * POR QUE ESTA SEPARADA
 *
 * El promedio de una calificacion publica se calcula en dos lugares -la pagina que lo muestra y el
 * panel que lo mira- y va a aparecer en un tercero el dia que lo pongamos en la portada. Si cada
 * uno hace su cuenta, el dia que una cambie la pagina dice un numero y el panel otro. Es la misma
 * razon por la que las condiciones de salud de los pagos viven en un modulo aparte.
 *
 * ACUMULAR EN VEZ DE GUARDAR EL PROMEDIO
 *
 * El promedio no se guarda en ningun lado: se calcula sobre las resenas visibles. Guardarlo
 * obligaria a recalcularlo en cada escritura, en cada moderacion y en cada borrado, y el dia que
 * una de esas tres se olvide el numero queda mintiendo para siempre. Con el volumen de esta app,
 * leer las resenas y promediar cuesta nada.
 *
 * UN PUNTAJE SIN PALABRAS ES UNA RESENA VALIDA
 *
 * Como en Play Store: se puede poner 4 estrellas sin escribir nada. Exigir texto reduce la
 * cantidad de puntajes, y lo que se quiere medir es el puntaje.
 */

export const puntajesValidos = [1, 2, 3, 4, 5] as const;

export type PuntajeDeApp = (typeof puntajesValidos)[number];

export const largoMaximoDeResena = 600;

/**
 * Estricto a proposito: solo acepta un numero entero de la lista.
 *
 * Convertir antes de comparar -`Number(valor)`- hacia que `"4"` pasara como valido, y esta funcion
 * es un guardia de tipo: despues de ella, TypeScript cree que hay un numero. Si lo que habia era un
 * texto, el guardia mintio, y ese es el tipo de mentira que despues termina escrita en la base.
 */
export function esPuntajeValido(valor: unknown): valor is PuntajeDeApp {
  return typeof valor === "number" && puntajesValidos.some((puntaje) => puntaje === valor);
}

export function cuerpoDeResena(texto: string): string {
  return texto.trim().replace(/\s+/g, " ").slice(0, largoMaximoDeResena);
}

export function cuerpoValido(texto: string): boolean {
  return cuerpoDeResena(texto).length <= largoMaximoDeResena;
}

/** Lo minimo que trae una resena para poder dibujarse. */
export type Resena = {
  id: string;
  rating: number;
  body?: string | null;
  author_name?: string | null;
  reply?: string | null;
  replied_at?: string | null;
  created_at: string;
  hidden_at?: string | null;
};

export function esResenaVisible(resena: Pick<Resena, "hidden_at">): boolean {
  return !resena.hidden_at;
}

export function resenasVisibles(resenas: Resena[]): Resena[] {
  return resenas.filter(esResenaVisible);
}

/**
 * El promedio con un decimal, y `null` si todavia no hay nada.
 *
 * `null` y no cero: un cero se dibuja como "0,0 de 5" y eso no es "sin opiniones", es "malisimo".
 * La pantalla decide que hacer con la ausencia; el modulo no la disfraza de numero.
 */
export function promedioDe(resenas: Resena[]): number | null {
  const puntajes = resenas.filter(esResenaVisible).map((resena) => Number(resena.rating)).filter(Number.isFinite);
  if (!puntajes.length) return null;
  const suma = puntajes.reduce((total, puntaje) => total + puntaje, 0);
  return Math.round((suma / puntajes.length) * 10) / 10;
}

/** Con coma, que es como se lee un decimal en castellano: 4,5 y no 4.5. */
export function puntajeEnLetras(valor: number | null): string {
  if (valor === null || !Number.isFinite(valor)) return "sin puntaje";
  return valor.toFixed(1).replace(".", ",");
}

export type ResumenDeCalificacion = {
  cantidad: number;
  promedio: number | null;
  /** Cuantas resenas hay de cada puntaje, de 5 a 1. Sirve para las barras. */
  porPuntaje: Array<{ puntaje: PuntajeDeApp; cantidad: number }>;
};

export function resumenDeCalificacion(resenas: Resena[]): ResumenDeCalificacion {
  const visibles = resenasVisibles(resenas);
  return {
    cantidad: visibles.length,
    promedio: promedioDe(visibles),
    porPuntaje: [...puntajesValidos]
      .sort((izquierda, derecha) => derecha - izquierda)
      .map((puntaje) => ({
        puntaje,
        cantidad: visibles.filter((resena) => Number(resena.rating) === puntaje).length
      }))
  };
}

/**
 * La frase del encabezado.
 *
 * Con una sola resena no se dice "1 opiniones", y sin ninguna se dice que todavia no hay: es la
 * diferencia entre una pagina que parece abandonada y una que recien arranca.
 */
export function tituloDeCalificacion(resumen: ResumenDeCalificacion): string {
  if (!resumen.cantidad) return "Todavia no hay opiniones";
  const puntaje = puntajeEnLetras(resumen.promedio);
  if (resumen.cantidad === 1) return `${puntaje} de 5, con 1 opinion`;
  return `${puntaje} de 5, con ${resumen.cantidad} opiniones`;
}

/**
 * LO QUE SE ESCRIBE CUANDO ALGUIEN COMPARTE
 *
 * El mensaje tiene que ser sobre LA OPINION, no sobre la app en general: un link pelado no dice nada
 * y se pierde entre los mensajes del chat. Las tres formas, de la mas fuerte a la mas debil:
 *
 *   1. **El propio puntaje.** "Le puse 5 de 5 a Fulbito." Es lo mas persuasivo que puede llegar a un
 *      chat: no lo dice la app de si misma, lo dice una persona que firma. Se usa cuando quien
 *      comparte ya califico.
 *   2. **El promedio real.** "Fulbito tiene 4,5 de 5 con 23 opiniones." Prueba social con numero, y
 *      el numero es el mismo que muestra la pagina.
 *   3. **Sin opiniones.** No se inventa un numero: se dice de que se trata, que es lo unico cierto.
 *
 * El promedio entra como dato y no como adorno. Si algun dia baja a 3, el mensaje va a decir 3. Un
 * texto que dijera siempre "5 estrellas" seria publicidad, y publicidad disfrazada de opinion es
 * justo lo que esta pantalla no hace.
 */
export function textoParaCompartir(resumen: ResumenDeCalificacion, propio?: number | null): string {
  const queSeMira = "Mira lo que dicen los que juegan a Fulbito";
  if (propio && propio >= 1) {
    return `Le puse ${propio} de 5 a Fulbito. ${queSeMira}:`;
  }
  if (resumen.cantidad > 0) {
    const cuantas = resumen.cantidad === 1 ? "1 opinion" : `${resumen.cantidad} opiniones`;
    return `Fulbito tiene ${puntajeEnLetras(resumen.promedio)} de 5 con ${cuantas}. ${queSeMira}:`;
  }
  return `${queSeMira}, la app para organizar torneos, clubes y canchas de futbol amateur:`;
}

export const urlDeOpiniones = "https://fulbitoarena.com.ar/opiniones";

/** El enlace de WhatsApp con el texto ya armado. Es por donde viaja esto. */
export function enlaceDeWhatsApp(texto: string, url: string = urlDeOpiniones): string {
  return `https://wa.me/?text=${encodeURIComponent(`${texto} ${url}`)}`;
}

/** Para el lector de pantalla: la estrella dibujada no dice nada por si sola. */
export function textoDePuntaje(puntaje: number): string {
  return `${puntaje} de 5 estrellas`;
}

/**
 * Cuando paso, dicho como lo dice la gente.
 *
 * "Hace 3 dias" prueba mucho mas que "24/09/2026": la fecha exacta obliga a hacer la cuenta. A
 * partir del año se vuelve a la fecha, porque "hace 14 meses" tampoco dice nada.
 */
export function haceCuanto(valor: string, ahora: Date = new Date()): string {
  const fecha = new Date(valor);
  if (!Number.isFinite(fecha.getTime())) return "";
  const segundos = Math.max(0, Math.round((ahora.getTime() - fecha.getTime()) / 1000));
  if (segundos < 60) return "recien";
  const minutos = Math.round(segundos / 60);
  if (minutos < 60) return `hace ${minutos} ${minutos === 1 ? "minuto" : "minutos"}`;
  const horas = Math.round(minutos / 60);
  if (horas < 24) return `hace ${horas} ${horas === 1 ? "hora" : "horas"}`;
  const dias = Math.round(horas / 24);
  if (dias < 7) return `hace ${dias} ${dias === 1 ? "dia" : "dias"}`;
  const semanas = Math.round(dias / 7);
  if (semanas < 5) return `hace ${semanas} ${semanas === 1 ? "semana" : "semanas"}`;
  const meses = Math.round(dias / 30);
  if (meses < 12) return `hace ${meses} ${meses === 1 ? "mes" : "meses"}`;
  return fechaDeResena(valor);
}

/** La inicial para el circulo del autor: una cara -aunque sea una letra- prueba mas que nada. */
export function inicialDeAutor(nombre: string | null | undefined): string {
  return (nombre?.trim()[0] ?? "J").toUpperCase();
}

export function fechaDeResena(valor: string): string {
  const fecha = new Date(valor);
  if (!Number.isFinite(fecha.getTime())) return "";
  return fecha.toLocaleDateString("es-AR", { day: "2-digit", month: "long", year: "numeric" });
}

/**
 * La resena vista desde el panel: la misma, con lo que solo el administrador necesita.
 *
 * El panel las pide **todas**, incluidas las ocultas. Una lista que trajera solo las visibles haria
 * desaparecer de la pantalla justo la que se acaba de ocultar, y desocultarla seria imposible.
 */
export type ResenaDePanel = Resena & {
  hidden_by?: string | null;
  replied_by?: string | null;
};
