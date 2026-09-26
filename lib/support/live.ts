"use client";

import type { SupabaseClient } from "@supabase/supabase-js";

import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

/**
 * EL HILO DE SOPORTE, EN VIVO
 *
 * QUE FALTABA
 *
 * Una respuesta de soporte quedaba escrita en la base y la persona la veia recien cuando cerraba y
 * volvia a abrir el panel: no habia nada escuchando `support_messages`. La campanita avisaba, el
 * texto no estaba, y en una conversacion eso es la mitad.
 *
 * POR QUE EVENTO -> VOLVER A LEER, Y NO FUSIONAR EL PAYLOAD
 *
 * Realtime manda la fila que cambio. Lo comodo seria meterla en el estado y listo, pero entonces la
 * pantalla tendria que saber decidir si esa fila ya estaba, si llego antes o despues que otra, y
 * que hacer cuando el evento trae una baja sin cuerpo. Todo eso ya lo sabe una consulta. Ante
 * cualquier cambio se vuelve a leer el hilo entero -son dos consultas chicas- y la pantalla queda
 * en el mismo estado que si se hubiera recargado. Menos codigo y ninguna forma de desincronizarse.
 *
 * POR QUE ADEMAS HAY UN RELOJ
 *
 * Las dos lecciones de `lib/notifications/live.ts` valen igual aca: el canal tiene que abrirse CON
 * la sesion puesta -si no, Realtime evalua las politicas como `anon` y descarta todo en silencio- y
 * la tabla tiene que estar en la publicacion. Si cualquiera de las dos cosas falta, el canal queda
 * mudo y no hay ningun error para mirar. El reloj es el piso: cada 25 segundos se vuelve a leer, asi
 * que el hilo se sincroniza aunque Realtime no este disponible. Un canal que no abre no rompe nada;
 * el reloj sostiene la funcionalidad.
 *
 * POR QUE SIN FILTRO
 *
 * Un filtro por ticket obligaria a un canal por ticket, y el dia que la persona tenga tres consultas
 * abiertas habria tres canales para lo mismo. Sin filtro hay un canal por lado, y el recorte lo hace
 * la politica de fila: `support_messages` solo deja ver los mensajes de los tickets propios -o
 * todos, si quien mira es administrador-.
 *
 * Un dueño por clave, igual que en los avisos: los componentes no saben de Realtime, piden escuchar
 * y listo.
 */

/** Cada cuanto se vuelve a leer el hilo aunque Realtime no diga nada. */
export const segundosDeRepasoDeSoporte = 25;

type Aviso = () => void;

type Registro = {
  avisos: Set<Aviso>;
  /** El cliente dueño del canal. Cerrarlo tiene que hacerse con ESTE cliente. */
  cliente: SupabaseClient | null;
  canal: { unsubscribe: () => void } | null;
  reloj: ReturnType<typeof setInterval> | null;
  cerrado: boolean;
};

const registros = new Map<string, Registro>();

/**
 * Pone la sesion en el canal ANTES de suscribirse.
 *
 * Tiene que ser antes: despues no sirve de nada. Un canal ya abierto sin token se queda escuchando
 * en el vacio para siempre, porque Realtime ya evaluo las politicas y no vuelve a mirar lo que
 * descarto.
 */
async function autenticar(cliente: SupabaseClient) {
  try {
    const { data } = await cliente.auth.getSession();
    const token = data.session?.access_token;
    if (!token) return false;
    await cliente.realtime.setAuth(token);
    return true;
  } catch {
    return false;
  }
}

function repartir(registro: Registro) {
  for (const aviso of registro.avisos) aviso();
}

async function abrir(clave: string, registro: Registro) {
  try {
    const supabase = createSupabaseBrowserClient();
    registro.cliente = supabase;

    await autenticar(supabase);
    // Mientras se buscaba la sesion, el ultimo componente se pudo ir.
    if (registro.cerrado) return;

    const canal = supabase
      .channel(`support-${clave}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "support_messages" },
        () => repartir(registro)
      )
      .subscribe();

    if (registro.cerrado) {
      canal.unsubscribe();
      return;
    }
    registro.canal = canal;
    registro.reloj = setInterval(() => repartir(registro), segundosDeRepasoDeSoporte * 1000);
  } catch {
    // Un canal que no abre no puede romper la pantalla: el reloj no se pudo crear, pero la
    // lectura que armo el servidor al cargar la pagina se ve igual.
  }
}

/**
 * Escuchar el hilo de soporte. Devuelve la funcion para dejar de escuchar.
 *
 * `clave` separa los dos lados -el de la persona y el del panel- para que no compartan canal: son
 * dos pantallas distintas mirando la misma tabla.
 */
export function subscribeToSupportChanges(clave: string, aviso: Aviso) {
  if (!clave) return () => {};

  let registro = registros.get(clave);
  if (!registro) {
    registro = { avisos: new Set<Aviso>(), canal: null, cerrado: false, cliente: null, reloj: null };
    registros.set(clave, registro);
    void abrir(clave, registro);
  }

  const actual = registro;
  actual.avisos.add(aviso);

  return () => {
    actual.avisos.delete(aviso);

    // Mientras quede alguien escuchando, el canal sigue vivo.
    if (actual.avisos.size > 0) return;

    actual.cerrado = true;
    registros.delete(clave);
    if (actual.reloj) clearInterval(actual.reloj);
    const canal = actual.canal;
    const cliente = actual.cliente;
    if (!canal || !cliente) return;
    try {
      void cliente.removeChannel(canal as never);
    } catch {
      // Cerrar es best-effort.
    }
  };
}

/** Para el diagnostico: cuantos canales de soporte hay abiertos. */
export function supportChannelCount() {
  return registros.size;
}
