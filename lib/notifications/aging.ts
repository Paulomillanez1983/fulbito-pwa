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
 * LA BANDEJA ES LO MISMO, MIRADO DE FRENTE
 *
 * El aviso por mail empuja; la bandeja deja mirar. Son dos usos del mismo dato -lo que quedo
 * sin resolver- y por eso viven juntos: si se calcularan por separado, el mail diria un
 * numero y la pantalla otro. `armarBandeja` devuelve la lista de trabajo del dia, con el
 * destino de cada renglon tomado del contrato y no escrito de nuevo.
 *
 * Este archivo es puro a proposito: no toca la base ni el buzon, asi que se puede testear sin
 * levantar nada. El que lee y el que avisa viven en `aging-run.ts`, igual que
 * `email-delivery.ts` (puro, testeado) y `channels/email.ts` (el envio real).
 */

import type { NotificationIconName } from "./icons";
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
  /** La fila del buzon. Opcional porque el barrido lee solo tres columnas. */
  id?: string | null;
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
 * Un aviso por administrador es el mismo asunto.
 *
 * El buzon guarda una fila por cada administrador al que le llega el aviso, con su propia
 * clave de deduplicacion. Contar filas contaria el mismo asunto dos veces si hay dos
 * administradores, y el numero que ve la persona seria el doble del trabajo real. Para
 * contar y para listar se cuenta el ASUNTO: tipo, titulo y momento.
 */
export function deduplicarSujetos(filas: FilaDeAviso[]): FilaDeAviso[] {
  const vistos = new Set<string>();
  const unicas: FilaDeAviso[] = [];
  for (const fila of filas) {
    const clave = `${fila.notification_type}|${fila.title || ""}|${fila.created_at || ""}`;
    if (vistos.has(clave)) continue;
    vistos.add(clave);
    unicas.push(fila);
  }
  return unicas;
}

/**
 * Hace cuanto espera, dicho como lo diria una persona.
 *
 * El dato crudo es un numero de dias, y "hace 0 dias" no se dice. La antiguedad es un dato
 * y no un detalle (ver la especificacion de UX), asi que se escribe entera: hoy, ayer, o
 * los dias que sean.
 */
export function textoDeEdad(dias: number): string {
  const valor = Number.isFinite(dias) ? Math.max(0, Math.floor(dias)) : 0;
  if (valor === 0) return "Entro hoy";
  if (valor === 1) return "Espera desde ayer";
  return `Espera hace ${valor} dias`;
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

  for (const fila of deduplicarSujetos(filas)) {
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

/** Un renglon de la bandeja. Siempre los mismos cuatro datos, en el mismo lugar. */
export type FilaDeBandeja = {
  /** La fila del buzon, para poder distinguir dos asuntos con el mismo titulo. */
  id: string | null;
  seccion: NotificationSection;
  /** La familia: de aca salen el icono y la etiqueta, dicha para quien administra. */
  familia: NotificationIconName;
  etiqueta: string;
  /** Que paso y a quien le toca: el titulo real del aviso, no un texto generico. */
  titulo: string;
  dias: number;
  /** Hace cuanto, ya escrito para leer. */
  edad: string;
  /** A donde lleva. Null cuando ninguna pantalla lo resuelve (ver el contrato). */
  destino: string | null;
  /** Por que no lleva a ningun lado, cuando el contrato lo declara. */
  sinDestinoPor?: string;
  /** El texto del unico boton del renglon. */
  accion: string;
  tipo: string;
};

/** Un grupo de renglones: lo de plata no se mezcla con lo de fichas. */
export type GrupoDeBandeja = {
  seccion: NotificationSection;
  filas: FilaDeBandeja[];
};

export type Bandeja = {
  grupos: GrupoDeBandeja[];
  total: number;
  mostradas: number;
  /** true solo cuando no hay nada esperando: el vacio real, no el vacio por filtro. */
  alDia: boolean;
};

/**
 * La etiqueta y el boton de cada familia, segun a quien le habla.
 *
 * Parcial a proposito: si una familia todavia no tiene texto en el panel, el renglon cae al
 * asunto del contrato y no queda en blanco.
 */
export type TextosDeFamilia = Partial<Record<NotificationIconName, { etiqueta: string; accion: string }>>;

/**
 * La bandeja: la lista de trabajo del dia.
 *
 * Es la pantalla inicial del panel. Cada renglon dice de que se trata, que paso, hace cuanto
 * y cual es la unica accion que corresponde, y lleva a un solo lugar. Se ordena por
 * antiguedad —lo que mas espero es lo que mas urge— y se agrupa por seccion, para no mezclar
 * la plata con las fichas.
 *
 * Pura: recibe las filas del buzon, el contrato y los textos, y devuelve la lista armada.
 * No toca la base ni decide destinos: la ruta de cada renglon sale del contrato, asi que no
 * puede desincronizarse con lo que el emisor declara.
 *
 * El limite es deliberado. Una bandeja de sesenta cosas no se usa, se abandona: se muestran
 * las mas viejas y el encabezado dice cuantas hay en total, que es la regla de "nunca un
 * numero sin total".
 */
export function armarBandeja(
  registro: RegistroDeDestinos,
  textos: TextosDeFamilia,
  filas: FilaDeAviso[],
  ahora: Date = new Date(),
  limite = 12
): Bandeja {
  const armadas: FilaDeBandeja[] = [];

  for (const fila of deduplicarSujetos(filas)) {
    const contrato = registro[fila.notification_type];
    // Sin contrato, o con un aviso que es de la propia persona, no es trabajo del panel.
    if (!contrato || contrato.seccion === "app") continue;
    const texto = textos[contrato.familia] || { etiqueta: contrato.asunto, accion: "Ver en Fulbito" };
    const dias = diasDeEspera(fila.created_at, ahora);
    armadas.push({
      id: fila.id ?? null,
      seccion: contrato.seccion,
      familia: contrato.familia,
      etiqueta: texto.etiqueta,
      titulo: (fila.title || "").trim() || contrato.asunto,
      dias,
      edad: textoDeEdad(dias),
      destino: contrato.ruta,
      sinDestinoPor: contrato.sinDestinoPor,
      accion: texto.accion,
      tipo: fila.notification_type
    });
  }

  // Lo mas viejo primero: la antiguedad ordena, no el tipo.
  armadas.sort((a, b) => b.dias - a.dias);

  const porGrupo = new Map<NotificationSection, FilaDeBandeja[]>();
  for (const fila of armadas) {
    const grupo = porGrupo.get(fila.seccion) || [];
    grupo.push(fila);
    porGrupo.set(fila.seccion, grupo);
  }

  // El grupo mas viejo primero, y a igualdad de antiguedad el que tiene mas trabajo.
  //
  // Se ordena por antiguedad y no por cantidad a proposito: la promesa de arriba es "lo mas
  // viejo primero", y agrupar no puede romperla. Con el orden por cantidad, un asunto de
  // cuarenta dias podia quedar debajo de cinco de dos dias, que es justo lo que la bandeja
  // existe para evitar.
  const grupos: GrupoDeBandeja[] = [...porGrupo.entries()]
    .map(([seccion, grupoFilas]) => ({ seccion, filas: grupoFilas }))
    .sort((a, b) => {
      const masViejo = (b.filas[0]?.dias || 0) - (a.filas[0]?.dias || 0);
      if (masViejo !== 0) return masViejo;
      return b.filas.length - a.filas.length;
    });

  const cupo = Math.max(1, limite);
  let restante = cupo;
  const recortados: GrupoDeBandeja[] = [];
  for (const grupo of grupos) {
    if (restante <= 0) break;
    const propias = grupo.filas.slice(0, restante);
    restante -= propias.length;
    recortados.push({ seccion: grupo.seccion, filas: propias });
  }

  return {
    grupos: recortados,
    total: armadas.length,
    mostradas: cupo - restante,
    alDia: armadas.length === 0
  };
}
