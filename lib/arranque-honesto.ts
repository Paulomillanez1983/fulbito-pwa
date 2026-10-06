import type { ContextoDeInvitacion } from "@/lib/invitacion-pendiente";

/**
 * LO QUE DICE LA PANTALLA DE ARRANQUE MIENTRAS LA APP BAJA.
 *
 * POR QUE EXISTE ESTE ARCHIVO. La pantalla de arranque (`ArenaLoadingShell`) es el respaldo que se ve
 * mientras baja el modulo de la app. Tiene un detalle que la vuelve delicada: **es lo que se sirve en el
 * HTML**, asi que es lo unico que lee quien no tiene JavaScript — un buscador, el previsualizador de
 * WhatsApp, o un telefono recien instalado.
 *
 * Y ahi decia esto, siempre y para todos:
 *
 *     "RESTAURANDO SESION · VOLVIENDO A TU JUGADA · Tu sesion sigue activa"
 *
 * Medido el 2026-10-06 en produccion, sin sesion, en el HTML servido de
 * `/?join=...&team=...&puesto=delantero` — el enlace con el que entra TODO invitado a un plantel:
 * a alguien que nunca inicio sesion se le afirmaba que su sesion seguia activa. No rompia el flujo (en
 * menos de un segundo aparece la invitacion), pero era la primera impresion de cada invitado, y era
 * falso. Ver `DEFECTOS-VERIFICADOS-2026-10-06.md`.
 *
 * COMO SE RESUELVE. El servidor no puede saber si hay sesion (la cookie se lee en el navegador), asi que
 * el arranque empieza NEUTRO —sin afirmar nada— y recien despues de montar se le dice la verdad a quien
 * corresponda. Tres casos, y los tres son ciertos:
 *
 *   sin sesion y sin invitacion  ->  se habla de lo que esta pasando (abrir la app)
 *   con una invitacion esperando ->  se le dice QUE hay una invitacion y donde quedo
 *   con sesion declarada         ->  ahi si, "restaurando sesion", que es lo que de verdad pasa
 *
 * POR QUE ES UNA FUNCION PURA Y NO VA TODO DENTRO DEL COMPONENTE. Porque asi se prueba con `node --test`,
 * sin abrir un navegador. La misma regla que en `lib/invitacion-pendiente.ts`: una decision que solo se
 * puede probar a mano es una decision que no se prueba. El componente queda con lo minimo: leer las dos
 * senales y mostrar la variante que devuelve esta funcion.
 *
 * LA INVITACION GANA SOBRE LA SESION. Cuando hay una invitacion esperando, esa es la noticia y es cierta
 * con o sin sesion: la persona vino por un equipo. Por eso su texto no le pide entrar de nuevo — dice que
 * la invitacion esta guardada y que se la lleva al abrir.
 */

export type VarianteDeArranque = {
  /** La linea chica, al lado de la marca. */
  ceja: string;
  /** El titulo grande. */
  titulo: string;
  /** El parrafo. */
  detalle: string;
};

/**
 * La parte del nombre de la cookie de sesion que se puede reconocer sin saber el proyecto.
 *
 * Supabase nombra su cookie `sb-<ref>-auth-token`, y cuando no entra en una, la parte en `.0`, `.1`...
 * Buscar el sufijo —y no el nombre completo— es a proposito: el `ref` del proyecto cambia entre la base
 * de prueba y produccion, y esta pantalla tiene que funcionar en las dos.
 */
export const SUFIJO_DE_COOKIE_DE_SESION = "-auth-token";

/** Sin sesion, sin invitacion: se describe lo que esta pasando, sin afirmar nada del usuario. */
export function arranqueNeutro(): VarianteDeArranque {
  return {
    ceja: "Entrando a la cancha",
    titulo: "Preparando todo.",
    detalle: "Estamos abriendo Fulbito. Un segundo."
  };
}

/** Con sesion: aca "restaurando sesion" es verdad, y es lo que la persona espera leer. */
export function arranqueConSesion(): VarianteDeArranque {
  return {
    ceja: "Restaurando sesion",
    titulo: "Volviendo a tu jugada.",
    detalle: "Estamos recuperando la pantalla donde estabas. Tu sesion sigue activa."
  };
}

/**
 * Con una invitacion esperando. Vale para el caso documentado como el mas fragil: la persona instala la
 * app y la abre DESDE EL ICONO, el telefono abre la direccion de arranque, y sin esta linea no tendria
 * forma de saber que su invitacion no se perdio.
 */
export function arranqueConInvitacion(): VarianteDeArranque {
  return {
    ceja: "Te estan esperando",
    titulo: "Tenes una invitacion.",
    detalle: "Quedo guardada en este telefono: te llevamos al equipo apenas abra la app."
  };
}

/** `true` si el texto de cookies del navegador tiene una sesion de Supabase declarada. */
export function haySesionDeclarada(cookies: string): boolean {
  if (!cookies) return false;
  const buscado = new RegExp(`(^|;\\s*)[^=;]*${SUFIJO_DE_COOKIE_DE_SESION}(\\.\\d+)?=`);
  return buscado.test(cookies);
}

/**
 * La variante que se muestra. Con la invitacion primero: es la noticia, y es cierta en los dos casos.
 */
export function varianteDelArranque(entrada: {
  haySesion: boolean;
  invitacionPendiente: ContextoDeInvitacion | null;
}): VarianteDeArranque {
  if (entrada.invitacionPendiente) return arranqueConInvitacion();
  if (entrada.haySesion) return arranqueConSesion();
  return arranqueNeutro();
}
