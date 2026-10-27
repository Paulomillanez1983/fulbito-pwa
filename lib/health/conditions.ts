/**
 * LA SALUD DE LOS PAGOS (LA PARTE PURA)
 *
 * EL PROBLEMA QUE RESUELVE (medido en produccion)
 *
 * El monitor de pagos detectaba dos errores del proveedor y dos comprobantes vencidos o
 * demorados, y no generaba ningun aviso: el administrador se enteraba solo si entraba a
 * mirar. La regla del panel es que todo lo que el sistema puede detectar tiene que poder
 * avisar, y que ningun aviso puede existir sin destino.
 *
 * POR QUE UNA SOLA DEFINICION
 *
 * Las mismas condiciones las mira la pantalla, para contar, y el barrido diario, para avisar.
 * Con dos definiciones separadas, el dia que una cambie el aviso va a decir un numero y la
 * pantalla otro. Aca viven las dos cosas juntas: cuando una condicion se cumple y que texto
 * le corresponde, y las dos salen de la misma funcion.
 *
 * POR QUE SOLO CUENTA LO QUE SIGUE EN CURSO
 *
 * Antes de escribir el aviso se miraron las filas reales. Las cuatro alertas del monitor eran
 * operaciones de junio ya canceladas. Un aviso sobre eso habria despertado el telefono por algo
 * que no existe, y el mismo error que tenia el monitor lo habria heredado la campanita. Por eso
 * la primera pregunta de cada condicion es si el pago sigue abierto: ver `esPagoEnCurso`.
 *
 * POR QUE LA CLAVE DE DEDUPLICACION LLEVA LA REFERENCIA
 *
 * La base ignora un aviso cuya clave ya existe, y esa clave queda para siempre. Si fuera solo
 * el nombre de la condicion, el primer aviso taparia todos los incidentes siguientes. Si fuera
 * el nombre mas la fecha, avisaria todos los dias. Lleva entonces la cantidad y el id del caso
 * mas viejo: mientras el mismo problema siga igual la clave no cambia y no se repite; cuando
 * aparece un caso nuevo, cambia y vuelve a avisar.
 *
 * Pura a proposito: no toca la base ni el buzon, asi que se puede testear sin levantar nada.
 */

/** Lo que hace falta saber de un pago para juzgar la salud. */
export type PagoParaSalud = {
  id: string;
  payment_provider?: string | null;
  provider_status?: string | null;
  status?: string | null;
  admin_note?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

/**
 * Cuantas filas de pagos mira el panel.
 *
 * El tablero y el barrido usan el mismo numero, y no dos parecidos: si el barrido mirara una
 * ventana mas grande, el aviso diria tres y la pantalla dos, y con razon la persona dejaria de
 * creerle a los dos.
 */
export const ventanaDeRevisionDePagos = 80;

/** Cuanto puede esperar un checkout de Mercado Pago antes de considerarse demorado. */
/* Antes valía 45: el tablero decía "normal" durante 25 minutos sobre un checkout que ya había
   perdido la plaza. Ahora es el mismo número que libera la reserva (ver `lib/plazos.ts`). */
/* Ruta relativa a propósito: este archivo lo importa una prueba con Node directo, y Node no
   resuelve el alias `@/` (solo Next y el tsconfig). Con `@/lib/plazos` la prueba no cargaba. */
import { minutosDeDemoraDeCheckout } from "../plazos.ts";
export { minutosDeDemoraDeCheckout };

/** Los niveles de la escalera: que interrumpe y que espera. */
export type SeveridadDeSalud = "cola" | "aviso" | "interrupcion";

export function esPagoDeMercadoPago(pago: PagoParaSalud): boolean {
  return pago.payment_provider === "mercadopago";
}

/**
 * Un pago que todavia esta en curso: esperando confirmacion del proveedor o esperando revision.
 *
 * POR QUE ES LA PRIMERA PREGUNTA
 *
 * Medido en produccion: el monitor marcaba "atencion inmediata" con dos errores del proveedor y
 * dos vencidos, y las cuatro filas eran operaciones de junio que ya estaban canceladas -dos
 * intentos de suscripcion que fallaron y que la persona volvio a intentar, y dos checkouts que
 * vencieron-. Nada de eso es trabajo pendiente: es historia, y ya se ve en el listado de
 * operaciones. Contarlo como pendiente tenia dos consecuencias: el monitor quedaba en rojo para
 * siempre, y la bandeja decia "estas al dia" al mismo tiempo. Los dos tenian razon sobre cosas
 * distintas, y por eso la pantalla parecia contradecirse.
 *
 * Aprobado, rechazado y cancelado son estados finales: el pago ya cerro. Lo que sigue abierto es
 * lo que espera confirmacion o revision.
 */
export function esPagoEnCurso(pago: PagoParaSalud): boolean {
  const estado = pago.status ?? "";
  return estado === "checkout_pending" || estado === "pending_review";
}

export function esActivacionPendiente(pago: PagoParaSalud): boolean {
  return pago.provider_status === "approved_activation_pending";
}

/**
 * Los estados del proveedor que no son un pago normal: lo que hay que ir a mirar.
 *
 * La activacion pendiente queda afuera a proposito: tiene su propio aviso por pago, que emite
 * el cobro cuando lo detecta. Si contara tambien aca, el mismo problema apareceria dos veces en
 * dos contadores distintos de la misma pantalla, que es exactamente lo que no queremos.
 */
export function esErrorDeProveedor(pago: PagoParaSalud): boolean {
  if (!esPagoDeMercadoPago(pago) || !esPagoEnCurso(pago)) return false;
  if (esActivacionPendiente(pago)) return false;
  const texto = `${pago.provider_status ?? ""} ${pago.admin_note ?? ""}`;
  return /error|without_approval|update|server|failed|fail/i.test(texto);
}

/** Mercado Pago ya lo dio por vencido y el pago sigue abierto. */
export function esCheckoutVencido(pago: PagoParaSalud): boolean {
  if (!esPagoDeMercadoPago(pago) || !esPagoEnCurso(pago)) return false;
  return (pago.provider_status ?? "").startsWith("checkout_expired");
}

/** Sigue esperando confirmacion y ya paso el tiempo razonable. */
export function esCheckoutDemorado(pago: PagoParaSalud, ahora: Date): boolean {
  if (!esPagoDeMercadoPago(pago) || pago.status !== "checkout_pending") return false;
  const creado = new Date(pago.created_at ?? "").getTime();
  if (!Number.isFinite(creado)) return false;
  return ahora.getTime() - creado > minutosDeDemoraDeCheckout * 60 * 1000;
}

/** Vencido o demorado: son la misma cosa mirada en dos momentos. */
export function esCheckoutPendienteDeCierre(pago: PagoParaSalud, ahora: Date): boolean {
  return esCheckoutVencido(pago) || esCheckoutDemorado(pago, ahora);
}

/**
 * Una condicion de salud, medida.
 *
 * `cantidad: 0` significa que no hay nada que avisar, y es un dato igual de importante que los
 * otros: es lo que cierra el aviso anterior.
 */
export type SaludDePagos = {
  /** El nombre corto de la condicion. Es la mitad de la clave de deduplicacion. */
  clave: string;
  /** El tipo de aviso que le corresponde, tal como esta declarado en el contrato. */
  tipo: string;
  cantidad: number;
  /** El id del caso mas viejo. Distingue un incidente nuevo de uno que sigue igual. */
  referencia: string;
  /** Como se llama el problema, para el titulo del aviso. */
  titulo: string;
  /**
   * Que paso y que hay que hacer. Se escribe entero y no manda a "revisar el panel": un aviso
   * que no dice nada y no resuelve nada, no se manda.
   */
  cuerpo: string;
  severidad: SeveridadDeSalud;
};

/** Los casos mas viejos primero, para poder hablar del que mas espera. */
function ordenarPorAntiguedad(pagos: PagoParaSalud[]): PagoParaSalud[] {
  return [...pagos].sort((a, b) => {
    const izq = new Date(a.created_at ?? a.updated_at ?? "").getTime();
    const der = new Date(b.created_at ?? b.updated_at ?? "").getTime();
    if (!Number.isFinite(izq)) return 1;
    if (!Number.isFinite(der)) return -1;
    return izq - der;
  });
}

export function textoDeDias(dias: number): string {
  const valor = Number.isFinite(dias) ? Math.max(0, Math.floor(dias)) : 0;
  if (valor === 0) return "hoy";
  if (valor === 1) return "hace 1 dia";
  return `hace ${valor} dias`;
}

export function textoDeHoras(horas: number): string {
  const valor = Number.isFinite(horas) ? Math.max(0, Math.floor(horas)) : 0;
  if (valor < 24) return `hace ${Math.max(1, valor)} h`;
  return textoDeDias(Math.floor(valor / 24));
}

/**
 * Mide las dos condiciones sobre la misma lista de pagos que ve el panel.
 *
 * Devuelve siempre las dos, tambien cuando estan en cero: el cero es la noticia de que el
 * problema se termino, y es lo que permite cerrar el aviso que quedo abierto.
 */
export function saludDePagos(pagos: PagoParaSalud[], ahora: Date): SaludDePagos[] {
  const errores = ordenarPorAntiguedad(pagos.filter(esErrorDeProveedor));
  const pendientesDeCierre = ordenarPorAntiguedad(pagos.filter((pago) => esCheckoutPendienteDeCierre(pago, ahora)));

  const edadDe = (pago: PagoParaSalud | undefined) => {
    if (!pago?.created_at) return "";
    const desde = new Date(pago.created_at).getTime();
    if (!Number.isFinite(desde)) return "";
    return textoDeHoras((ahora.getTime() - desde) / (60 * 60 * 1000));
  };

  return [
    {
      clave: "proveedor-error",
      tipo: "admin_salud_proveedor",
      cantidad: errores.length,
      referencia: errores[0]?.id ?? "",
      titulo: "Mercado Pago devolvio operaciones con error",
      cuerpo: errores.length
        ? `Hay ${errores.length === 1 ? "una operacion" : `${errores.length} operaciones`} de Mercado Pago que quedaron con error, la mas vieja ${edadDe(errores[0])}. Entra al monitor de pagos y usa Reconciliar: vuelve a preguntarle el estado real al proveedor y aplica lo que corresponda, sin cargar nada a mano.`
        : "No hay operaciones de Mercado Pago con error.",
      // Interrumpe: es plata que entro o no entro y el usuario no ve su beneficio.
      severidad: "interrupcion"
    },
    {
      clave: "vencidos",
      tipo: "admin_salud_vencidos",
      cantidad: pendientesDeCierre.length,
      referencia: pendientesDeCierre[0]?.id ?? "",
      titulo: "Compras sin completar en Mercado Pago",
      cuerpo: pendientesDeCierre.length
        ? `Hay ${pendientesDeCierre.length === 1 ? "una compra" : `${pendientesDeCierre.length} compras`} que quedaron sin completar, la mas vieja ${edadDe(pendientesDeCierre[0])}. Si el usuario llego a pagar, Reconciliar lo acredita; si no pago, la reserva se libera sola. Se revisan todos los dias a las 12:10.`
        : "No hay compras sin completar.",
      // Avisa: no urge, pero no puede quedar escondido.
      severidad: "aviso"
    }
  ];
}

/**
 * La clave con la que la base decide si este aviso ya se mando.
 *
 * Sin cantidad no distingue un problema que crecio; sin referencia, un incidente nuevo con el
 * mismo nombre que uno viejo nunca se anunciaria.
 */
export function claveDeSalud(salud: SaludDePagos): string {
  return `salud:${salud.clave}:${salud.cantidad}:${salud.referencia}`;
}

/** Las condiciones que hoy no tienen nada: lo que hay que cerrar. */
export function condicionesResueltas(salud: SaludDePagos[]): SaludDePagos[] {
  return salud.filter((condicion) => condicion.cantidad === 0);
}

/** Las condiciones con algo que avisar. */
export function condicionesConAlerta(salud: SaludDePagos[]): SaludDePagos[] {
  return salud.filter((condicion) => condicion.cantidad > 0);
}

/** La prioridad del buzon segun la escalera: lo que interrumpe va primero. */
export function prioridadDeSalud(severidad: SeveridadDeSalud): "low" | "normal" | "high" {
  if (severidad === "interrupcion") return "high";
  if (severidad === "aviso") return "normal";
  return "low";
}

/** El patron con el que se reconocen los avisos ya emitidos de una condicion. */
export function prefijoDeClaveDeSalud(clave: string): string {
  return `salud:${clave}:`;
}
