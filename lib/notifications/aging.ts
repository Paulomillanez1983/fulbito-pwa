/**
 * EL RECORDATORIO DE LO QUE QUEDO ESPERANDO (LA PARTE PURA)
 *
 * EL PROBLEMA QUE RESUELVE (medido en produccion)
 *
 * El monitor de pagos detectaba dos errores del proveedor y dos vencimientos, y el panel
 * tenia un pendiente de profe esperando verificacion. Ninguno de esos tres generaba un
 * aviso: el administrador se enteraba solo si entraba a mirar. Un asunto que espera sin
 * avisar no es "trabajo pendiente", es trabajo invisible.
 *
 * POR QUE NO ALCANZA CON AVISAR AL MOMENTO
 *
 * El momento ya esta cubierto: cuando entra una ficha o un comprobante, su trigger emite el
 * aviso. Lo que no existia es el aviso de lo que QUEDO esperando. Y avisar todos los dias de
 * lo mismo es la forma mas rapida de que se deje de mirar la campanita.
 *
 * LA REGLA
 *
 * Se avisa cuando el estado CAMBIA, no mientras siga igual. El estado de un pendiente es su
 * cantidad y su antiguedad, asi que el aviso sale al cruzar un escalon de espera (2, 5, 10,
 * 20 y 40 dias) y no se repite dentro del mismo escalon. Si el pendiente se resuelve,
 * desaparece; si aparece otro, cambia la cantidad y se avisa de nuevo.
 *
 * QUE NO MEZCLA
 *
 * El aviso se arma POR SECCION del panel, no por un total general: lo de plata es una cosa y
 * lo de fichas es otra, y quien los resuelve no es la misma persona ni en el mismo momento.
 * Las secciones y los tipos salen del contrato de destinos, no de una lista escrita aca:
 * cuando se agrega un tipo nuevo al contrato, entra solo en el barrido.
 *
 * Este archivo es puro a proposito: no toca la base ni el buzon, asi que se puede testear sin
 * levantar nada. El que lee y el que avisa viven en `aging-run.ts`, igual que
 * `email-delivery.ts` (puro, testeado) y `channels/email.ts` (el envio real).
 */

import type { NotificationContract, NotificationSection } from "./registry";

/**
 * El registro de destinos, que llega como dato y no como import.
 *
 * Asi este modulo no depende de nada: se puede cargar y testear sin resolver el resto del
 * proyecto. El que lo llama (el barrido y las pruebas) pasa el contrato verdadero.
 */
export type RegistroDeDestinos = Record<string, NotificationContract>;

/**
 * Los escalones de espera, en dias. Un pendiente que cruza un escalon avisa una vez.
 * Arranca en dos dias a proposito: lo que se resuelve el mismo dia no tiene que sonar.
 */
export const escalonesDeEspera = [2, 5, 10, 20, 40] as const;

/** En que escalon esta un pendiente segun los dias que espera. 0 = todavia no avisa. */
export function escalonDeEspera(dias: number): number {
  const valor = Number.isFinite(dias) ? Math.max(0, Math.floor(dias)) : 0;
  let escalon = 0;
  for (let i = 0; i < escalonesDeEspera.length; i++) {
    if (valor >= escalonesDeEspera[i]) escalon = i + 1;
  }
  return escalon;
}

export type FilaDeAviso = {
  notification_type: string;
  title?: string | null;
  created_at?: string | null;
};

export type PendientePorSeccion = {
  seccion: NotificationSection;
  cantidad: number;
  /** Dias que espera el mas viejo. */
  diasDelMasViejo: number;
  escalon: number;
  /** Un ejemplo de lo que espera, para que el aviso se entienda sin abrir nada. */
  ejemplo: string | null;
};

/** Las secciones del panel: todo lo que no es un aviso de la propia persona. */
export function seccionesDelPanel(registro: RegistroDeDestinos): NotificationSection[] {
  const secciones = new Set<NotificationSection>();
  for (const contrato of Object.values(registro)) {
    if (contrato.seccion !== "app") secciones.add(contrato.seccion);
  }
  return [...secciones];
}

/**
 * Los tipos de aviso que representan trabajo del administrador.
 *
 * Quedan afuera los propios recordatorios: si entraran, cada corrida contaria los
 * recordatorios de la corrida anterior y el sistema se retroalimentaria solo, subiendo el
 * numero todos los dias sin que nadie tenga mas trabajo.
 */
export function tiposDeTrabajoDelAdministrador(registro: RegistroDeDestinos): string[] {
  return Object.entries(registro)
    .filter(([tipo, contrato]) => contrato.seccion !== "app" && !tipo.startsWith("admin_pendientes_"))
    .map(([tipo]) => tipo);
}

/** La seccion de un aviso, o null si no esta en el contrato. */
export function seccionDeAviso(registro: RegistroDeDestinos, notificationType: string): NotificationSection | null {
  return registro[notificationType]?.seccion ?? null;
}

/**
 * La clave de deduplicacion de un recordatorio.
 *
 * Lleva la cantidad Y el escalon: si entra un pendiente mas, la cantidad cambia y el aviso
 * vuelve a salir; si el pendiente lleva diez dias en vez de cinco, el escalon cambia y
 * tambien. Dentro del mismo escalon y con la misma cantidad, la base lo ignora.
 */
export function claveDeRecordatorio(seccion: NotificationSection, cantidad: number, escalon: number): string {
  return `pendientes:${seccion}:${cantidad}:${escalon}`;
}

/** Cuantos dias lleva esperando, medido desde el mas viejo. */
export function diasDeEspera(creado: string | null | undefined, ahora: Date): number {
  if (!creado) return 0;
  const desde = new Date(creado).getTime();
  if (!Number.isFinite(desde)) return 0;
  return Math.max(0, Math.floor((ahora.getTime() - desde) / (24 * 60 * 60 * 1000)));
}

/**
 * El texto del aviso, en una sola pieza para que se pueda testear sin base.
 *
 * La antiguedad se dice del MAS VIEJO y no del grupo: no todos los pendientes de una
 * seccion llevan el mismo tiempo, y decir "hace 7 dias o mas" de un grupo donde uno lleva
 * un dia seria mentir con un numero.
 */
export function textoDeRecordatorio(pendiente: PendientePorSeccion) {
  const cuantos = pendiente.cantidad === 1 ? "1 asunto espera" : `${pendiente.cantidad} asuntos esperan`;
  const detalle = pendiente.ejemplo
    ? `El mas viejo: ${pendiente.ejemplo}, hace ${pendiente.diasDelMasViejo} dias.`
    : `El mas viejo espera hace ${pendiente.diasDelMasViejo} dias.`;
  return {
    title: pendiente.cantidad === 1 ? "Tenes un asunto esperando" : `Tenes ${pendiente.cantidad} asuntos esperando`,
    body: `${cuantos} resolucion. ${detalle}`
  };
}

/**
 * Agrupa los avisos de trabajo por seccion y devuelve solo los que ya cruzaron un escalon.
 *
 * Pura: recibe filas y devuelve el resumen. No se filtra por "no leido" a proposito: un aviso
 * leido pero sin resolver sigue siendo trabajo pendiente.
 */
export function agruparPendientes(
  registro: RegistroDeDestinos,
  filas: FilaDeAviso[],
  ahora: Date = new Date(),
  minimoPorSeccion = 1
): PendientePorSeccion[] {
  const porSeccion = new Map<
    NotificationSection,
    { cantidad: number; dias: number; masViejo: number; ejemplo: string | null }
  >();

  for (const fila of filas) {
    const seccion = seccionDeAviso(registro, fila.notification_type);
    if (!seccion || seccion === "app") continue;
    const dias = diasDeEspera(fila.created_at, ahora);
    const actual = porSeccion.get(seccion);
    if (actual) {
      actual.cantidad += 1;
      if (dias > actual.masViejo) {
        actual.masViejo = dias;
        actual.dias = dias;
        actual.ejemplo = (fila.title || "").trim() || actual.ejemplo;
      }
    } else {
      porSeccion.set(seccion, { cantidad: 1, dias, masViejo: dias, ejemplo: (fila.title || "").trim() || null });
    }
  }

  const resultado: PendientePorSeccion[] = [];
  for (const [seccion, datos] of porSeccion.entries()) {
    if (datos.cantidad < minimoPorSeccion) continue;
    const escalon = escalonDeEspera(datos.dias);
    if (escalon === 0) continue;
    resultado.push({
      seccion,
      cantidad: datos.cantidad,
      diasDelMasViejo: datos.dias,
      escalon,
      ejemplo: datos.ejemplo
    });
  }

  return resultado.sort((a, b) => b.diasDelMasViejo - a.diasDelMasViejo);
}
