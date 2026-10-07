/*
 * Import relativo y solo de tipos: este archivo tiene que poder leerse con `node --test` sin que nadie
 * resuelva los alias `@/...`. El import de tipos desaparece al compilar, asi que no arrastra nada.
 */
import type { AppRole } from "./types.ts";

/**
 * EL ROL ACTIVO, DEDUCIDO DE LO QUE LA CUENTA ES. NUNCA ELEGIDO A MANO.
 *
 * LO QUE DIJO EL DUEÑO, 07/10/2026, mirando su telefono:
 *
 *     "Tenemos un boton que dice rol activo: Organizador... Equipo rapido, Barrio Norte Sur 15. Eso nunca lo
 *      entendi. Creo que el rol, si yo cree el torneo, determinadamente y sin poder cambiarlo, deberia ser
 *      organizador. Si estoy participando de un torneo... si yo soy el que cree el equipo, puedo ser el
 *      capitan; o si estoy jugando en un equipo, el rol deberia aparecer como jugador. Si yo cree el equipo
 *      y soy una cancha, un profe, un colegio, una escuela, una federacion, el rol deberia ahi cambiar a
 *      cancha, profe, etc. Me explico, pero SIEMPRE PREDETERMINADO y no dejarselo cambiar al usuario."
 *
 * POR QUE SE DEDUCE Y NO SE PREGUNTA
 *
 * Un rol elegido a mano no es un rol: es una preferencia, y cambia sin que cambie nada real. Si el dueño
 * creo el torneo, es organizador quiera o no; si solo juega, es jugador. Deducirlo del dato hace que el rol
 * nunca pueda contradecir a lo que la cuenta efectivamente es, y saca de la pantalla la pregunta que el
 * dueño no entendia -"una cuenta puede tener varios roles"- porque deja de haber algo que contestar.
 *
 * EL ORDEN DE PRECEDENCIA NO ES ARBITRARIO
 *
 * El espacio -cancha, profe, colegio, escuela, federacion- va PRIMERO, y el dueño lo dijo en ese orden:
 * "si yo cree el equipo Y SOY UNA CANCHA... el rol deberia ahi cambiar a cancha". Es la naturaleza de la
 * cuenta, no algo que le pasa por dentro: una cancha es una cancha aunque ademas organice torneos.
 *
 * Despues el organizador, despues el capitan y al final el jugador: de lo mas estructural -lo que la cuenta
 * sostiene- a lo mas circunstancial -donde juega hoy-. Cuando alguien califica para dos, se queda con el
 * primero: mostrar "jugador" a quien organiza el torneo es perder la unica senal que le importa.
 */

/*
 * EL ROL DE ESPACIO: lo que la cuenta ES como lugar o institucion. Son DOS, y alcanzan para los cinco
 * casos que nombro el dueño: la cancha, el colegio, la escuela y la federacion son `venue_owner` -un
 * espacio-, y el profe es `professor`. `AppRole` no tiene valores sueltos para colegio ni federacion, y
 * agregarlos seria inventar roles que la app no sabe usar.
 */
const ROLES_DE_ESPACIO: AppRole[] = ["venue_owner", "professor"];

export type MotivoDelRol = "plataforma" | "espacio" | "veedor" | "torneo" | "equipo" | "juego" | "nada";

/** Las senales que la cuenta ya trae. Entra lo que la cuenta ES; no entra ninguna preferencia. */
export type SenalesDelRol = {
  /** Los roles que la cuenta tiene reconocidos. */
  roles: AppRole[];
};

export type RolDeducido = {
  rol: AppRole;
  motivo: MotivoDelRol;
};

/**
 * El rol de la cuenta, del mas estructural al mas circunstancial.
 *
 * Se mira `roles`, que es lo que la cuenta ya tiene reconocido -lo arma la pantalla a partir de lo que la
 * cuenta efectivamente sostiene-, y se devuelve UNO solo. No hay empate posible: el orden manda.
 */
export function rolPredeterminado(senales: SenalesDelRol): RolDeducido {
  const tiene = (rol: AppRole) => senales.roles.includes(rol);

  // Administrar la plataforma no es una preferencia ni una actividad: es el permiso mas alto, y ordena todo
  // lo demas. Va primero para que un admin no vea "jugador" si ademas juega.
  if (tiene("admin")) return { rol: "admin", motivo: "plataforma" };

  const espacio = ROLES_DE_ESPACIO.find(tiene);
  if (espacio) return { rol: espacio, motivo: "espacio" };

  // El veedor tampoco es una preferencia: se lo asignaron a partidos. Va antes que organizar, porque es un
  // compromiso con fecha.
  if (tiene("referee")) return { rol: "referee", motivo: "veedor" };

  if (tiene("organizer")) return { rol: "organizer", motivo: "torneo" };
  if (tiene("captain")) return { rol: "captain", motivo: "equipo" };
  if (tiene("player")) return { rol: "player", motivo: "juego" };

  // Sin ninguna senal, la cuenta arranca como jugador: es el rol que menos afirma, y el dueño lo uso como
  // punto de partida en su propia descripcion.
  return { rol: "player", motivo: "nada" };
}

/**
 * POR QUE LE TOCA ESE ROL, EN UNA FRASE.
 *
 * El dueño corto con "eso nunca lo entendi", y la pantalla vieja contestaba con tres tarjetas numeradas
 * sobre cuentas y clubes. Esto contesta lo unico que importa: que hizo esta cuenta para merecer el rol que
 * esta viendo. Sin la frase, el rol vuelve a ser un cartel que aparece solo.
 */
export const POR_QUE_EL_ROL: Record<MotivoDelRol, string> = {
  plataforma: "Esta cuenta administra Fulbito. Ese es su rol, y va antes que cualquier otro.",
  espacio: "Esta cuenta es un espacio: cancha, colegio, escuela, federacion o profe. Ese es su rol.",
  veedor: "Te asignaron partidos como veedor. Mientras los tengas, ese es tu rol.",
  torneo: "Creaste este torneo, asi que organizas. No se elige: sale de que el torneo es tuyo.",
  equipo: "El equipo es tuyo, asi que sos el capitan. No se elige: sale de que el equipo es tuyo.",
  juego: "Jugas en un equipo de este torneo. Ese es tu rol mientras juegues.",
  nada: "Todavia no creaste un torneo ni un equipo. Cuando lo hagas, el rol cambia solo."
};

/** El titulo del bloque: dice que el rol no se toca, antes de que alguien lo intente tocar. */
export const TITULO_DEL_ROL = "Tu rol en Fulbito";

/** La linea que saca la pregunta de la cabeza: no hay nada que elegir. */
export const ACLARACION_DEL_ROL = "Se asigna solo, segun lo que hagas en la app. No se cambia a mano.";
