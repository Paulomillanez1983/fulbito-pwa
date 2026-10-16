/**
 * LA INVITACION QUE QUEDA ESPERANDO EN EL TELEFONO.
 *
 * POR QUE EXISTE. Quien recibe una invitacion por WhatsApp casi nunca tiene la app instalada ni cuenta.
 * Lo mas probable es que: abra el enlace, se vaya a Google a entrar, y en el medio pase cualquiera de
 * estas tres cosas:
 *
 *   1. se marea en el login y cierra;
 *   2. instala la app y la abre DESDE EL ICONO — y el telefono abre la direccion de arranque, no el
 *      enlace: **la invitacion se pierde aunque el enlace siga ahi en el chat**;
 *   3. vuelve mas tarde y ya no encuentra el mensaje.
 *
 * En los tres casos, hoy la persona tiene que empezar de nuevo: buscar el mensaje, abrir el enlace,
 * entrar otra vez. Eso es exactamente lo que el dueño pidio evitar.
 *
 * COMO SE RESUELVE. Mientras la invitacion esta SIN ACEPTAR, queda anotada en el telefono. Al abrir la
 * app sin contexto (tipicamente desde el icono), se le ofrece continuar con un toque.
 *
 * POR QUE EL ALMACEN SE INYECTA Y NO SE USA `localStorage` DIRECTO. Porque asi se puede probar: se le
 * pasa un almacen de mentira y se mira que guarda y que devuelve. Una funcion que solo se puede probar
 * abriendo el navegador es una funcion que no se prueba.
 *
 * LA CLAVE Y LA VERSION siguen el estilo que ya usa la app (`fulbito:first-run-tutorial:v1`,
 * `fulbito:pro-benefits:auto-open`): prefijo de la app, nombre, y version. La version esta para poder
 * cambiar el formato despues sin que un dato viejo rompa nada.
 */

export type ContextoDeInvitacion = {
  invite?: string;
  join?: string;
  team?: string;
  /**
   * EL PUESTO OFRECIDO (16/10/2026). Va con el contexto porque es parte de la oferta, no un detalle de la
   * pantalla: el club escribe `/?join=...&team=...&puesto=arquero` y el aviso que queda esperando en el
   * telefono tiene que poder repetir de que puesto se hablaba. Sin esto, la invitacion se recordaba a
   * medias —el equipo si, el puesto no— y el invitado volvia a cargar su ficha sin saber que le ofrecian.
   */
  puesto?: string;
  friendly?: string;
};

export const CLAVE_INVITACION_PENDIENTE = "fulbito:invitacion-pendiente:v1";

/*
  Una invitacion de hace un mes ya no es una invitacion: es un malentendido. Si el link venciera y la
  app igual ofreciera "continuar", la persona comeria un error por una promesa vieja que nunca pidio.
*/
export const DIAS_DE_VIDA = 7;

/** La parte de `Storage` que se usa. Se tipa asi para poder inyectar uno de mentira en las pruebas. */
export type Almacen = {
  getItem(clave: string): string | null;
  setItem(clave: string, valor: string): void;
  removeItem(clave: string): void;
};

/** Deja solo los datos que existen y son texto: asi no se guarda un objeto vacio ni un `undefined`. */
export function contextoDeInvitacion(entrada: ContextoDeInvitacion): ContextoDeInvitacion | null {
  const limpio: ContextoDeInvitacion = {};
  if (entrada.invite) limpio.invite = entrada.invite;
  if (entrada.join) limpio.join = entrada.join;
  if (entrada.team) limpio.team = entrada.team;
  if (entrada.puesto) limpio.puesto = entrada.puesto;
  if (entrada.friendly) limpio.friendly = entrada.friendly;
  return Object.keys(limpio).length ? limpio : null;
}

export function guardarInvitacionPendiente(
  almacen: Almacen,
  entrada: ContextoDeInvitacion,
  ahora: number = Date.now()
): void {
  const limpio = contextoDeInvitacion(entrada);
  // Sin contexto no se guarda nada, y tampoco se pisa lo que ya habia: abrir la app de cero no puede
  // borrar la invitacion que estaba esperando.
  if (!limpio) return;
  almacen.setItem(CLAVE_INVITACION_PENDIENTE, JSON.stringify({ ...limpio, guardadoEl: ahora }));
}

export function leerInvitacionPendiente(almacen: Almacen, ahora: number = Date.now()): ContextoDeInvitacion | null {
  const crudo = almacen.getItem(CLAVE_INVITACION_PENDIENTE);
  if (!crudo) return null;
  try {
    const datos = JSON.parse(crudo) as ContextoDeInvitacion & { guardadoEl?: number };
    const guardadoEl = Number(datos?.guardadoEl);
    const vencida =
      !Number.isFinite(guardadoEl) || ahora - guardadoEl > DIAS_DE_VIDA * 24 * 60 * 60 * 1000;
    if (vencida) {
      almacen.removeItem(CLAVE_INVITACION_PENDIENTE);
      return null;
    }
    return contextoDeInvitacion(datos);
  } catch {
    /* Un dato corrupto no puede dejar la app mostrando un aviso para siempre: se descarta. */
    almacen.removeItem(CLAVE_INVITACION_PENDIENTE);
    return null;
  }
}

export function olvidarInvitacionPendiente(almacen: Almacen): void {
  almacen.removeItem(CLAVE_INVITACION_PENDIENTE);
}

/**
 * Si conviene ofrecer "continuar": hay una invitacion esperando Y esta pantalla no la esta mostrando ya.
 *
 * El segundo punto importa: sin el, la app ofreceria "continuar" con la invitacion que el usuario ya
 * tiene abierta delante, que es la clase de aviso que molesta y no informa.
 */
export function convieneOfrecerContinuar(
  pendiente: ContextoDeInvitacion | null,
  contextoActual: ContextoDeInvitacion
): boolean {
  if (!pendiente) return false;
  const actual = contextoDeInvitacion(contextoActual);
  if (!actual) return true;
  // Ya la esta viendo: no se le ofrece de nuevo.
  return !(actual.invite && pendiente.invite === actual.invite) &&
    !(actual.join && pendiente.join === actual.join) &&
    !(actual.friendly && pendiente.friendly === actual.friendly) &&
    !(actual.team && pendiente.team === actual.team);
}
