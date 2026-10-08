"use client";

import { Check } from "lucide-react";
import { TournamentInviteLink } from "@/components/payment-plan-form-utils";
import type { ArenaTournament } from "@/lib/types";

/**
 * EL ALTA DE UN TORNEO, PASO A PASO.
 *
 * POR QUE EXISTE. El 08/10/2026 el dueño mando la lista de todo lo que se leia en esa pantalla antes de
 * poder escribir el nombre: "camino a la copa", "torneo pro", "fixture avanzado", "para organizador",
 * "activar copa", "fixture", "bono", "bonificado incluido en tu beneficio", "disponible", "abrilo para
 * completar el alta", "no se cobra". Doce carteles -seis de ellos de la MISMA tarjeta- antes del primer
 * campo. Su frase: "es como mucho para una pantalla". Tenia razon, y la causa era estructural: el alta
 * vivia adentro de la TARJETA DEL PLAN, que es la pieza que vende el plan, no la que lo crea. Todo lo
 * que la tarjeta necesita para vender -el precio, el estado, la audiencia, lo que activa- acompana al
 * formulario aunque el usuario ya haya decidido.
 *
 * LA FORMA LA PIDIO EL: "como cuando hacemos una verificacion bancaria, que te pide el nombre y te lo da
 * paso a paso". Un paso por vez, con lo que hay que hacer en ese paso y nada mas: asi el usuario no ve
 * campos que todavia no le tocan, y la pantalla deja de ser una lista larga.
 *
 * LOS PASOS SON CUATRO, Y EL CORTE NO ES CAPRICHO:
 *
 *   1. Nombre        - es lo unico obligatorio, y es lo que va en la invitacion.
 *   2. Imagen        - opcional: el que no tiene foto tiene que poder seguir.
 *   3. Como se juega - es la decision que cambia TODO lo que viene despues: el formato define que
 *                      cantidades de equipos existen y cuantas fechas tiene la liga.
 *   4. Equipos y fechas - y el boton que crea. Lo que se ajusta despues de haber elegido el modelo.
 *
 * POR QUE LOS PASOS NO SE DESMONTAN. Los campos dejados asi -sin `value` de React, que es como estan
 * escritos- pierden su valor si el navegador los saca del arbol, y ademas `form.reset()` no los limpia
 * por su cuenta. Los cuatro pasos se dibujan SIEMPRE y se muestra uno: los de arriba no estan
 * escondidos, estan guardados. Es la unica forma de que un formulario por pasos no pierda lo que el
 * usuario ya escribio.
 */

export type PasoDelAlta = {
  titulo: string;
  ayuda: string;
};

export function PasosDelAlta({
  paso,
  pasos
}: {
  /** 0-based. */
  paso: number;
  pasos: readonly PasoDelAlta[];
}) {
  const actual = pasos[paso];
  const numero = paso + 1;
  return (
    <header className="alta-pasos__cabecera">
      <div className="alta-pasos__cuenta">
        <span>
          Paso {numero} <b>de {pasos.length}</b>
        </span>
        {/* Un solo indicador de progreso, hecho con divs: no hace falta un SVG para cuatro segmentos. */}
        <div className="alta-pasos__barra" role="progressbar" aria-valuemax={pasos.length} aria-valuemin={1} aria-valuenow={numero}>
          {pasos.map((_, indice) => (
            <i className={indice <= paso ? "is-hecho" : ""} key={indice} />
          ))}
        </div>
      </div>
      <strong>{actual.titulo}</strong>
      <small>{actual.ayuda}</small>
    </header>
  );
}

/**
 * ELEGIR CON CUAL SE JUEGA EL TORNEO.
 *
 * Los cuatro modelos son los mismos que ofrece la pantalla desde antes -`modelosDeTorneo`-, con sus
 * nombres: Copa de un dia, Copa con zonas, Liga corta y Liga larga. Aca se dibujan como opciones QUE SE
 * TOCAN ENTERAS, con el nombre grande y para quien es abajo, porque la ayuda es lo que hace que alguien
 * que no sabe la diferencia entre una liga y una copa pueda elegir igual.
 */
export function OpcionesDeJuego({
  deshabilitado,
  modelos,
  onElegir,
  seleccionado
}: {
  deshabilitado?: boolean;
  modelos: readonly { id: string; nombre: string; paraQuien: string; descripcion: string; formato: string }[];
  onElegir: (id: string) => void;
  seleccionado: string;
}) {
  return (
    <div className="alta-pasos__opciones">
      {modelos.map((modelo) => (
        <button
          aria-pressed={seleccionado === modelo.id}
          className={`alta-pasos__opcion ${seleccionado === modelo.id ? "is-elegida" : ""}`}
          data-format={modelo.formato}
          disabled={deshabilitado}
          key={modelo.id}
          onClick={() => onElegir(modelo.id)}
          title={modelo.descripcion}
          type="button"
        >
          <span className="alta-pasos__marca">{seleccionado === modelo.id ? <Check size={15} /> : null}</span>
          <span className="alta-pasos__texto">
            <b>{modelo.nombre}</b>
            <small>{modelo.paraQuien}</small>
          </span>
        </button>
      ))}
    </div>
  );
}

/**
 * EL PIE: ATRAS Y ADELANTE, CON UN BOTON COMO LOS DE TODA LA APLICACION.
 *
 * El dueño pidio sacar el boton con la canchita y la pelota: "necesitamos un boton convencional, un
 * boton como los que tenemos en toda la aplicacion para crear el torneo". Ese boton era
 * `SlideSubmitButton`, que se desliza para confirmar -una pieza de la pantalla de PAGO, donde deslizar
 * tiene sentido porque detras hay una transferencia-. En un alta de cuatro pasos, deslizar es un gesto
 * que hay que aprender para hacer algo que en el resto de la app se hace tocando.
 *
 * `puedeSeguir` no es adorno: en el paso del nombre, hasta que no hay nombre el boton esta apagado, que
 * es la forma de decir QUE falta sin un cartel de error.
 */
export function PieDePasos({
  deshabilitado = false,
  esUltimo,
  onSeguir,
  onVolver,
  pendiente = false,
  puedeSeguir = true,
  sinAdelante = false,
  textoFinal
}: {
  deshabilitado?: boolean;
  esUltimo: boolean;
  onSeguir: () => void;
  onVolver?: () => void;
  pendiente?: boolean;
  puedeSeguir?: boolean;
  /**
   * Solo "Atras". Lo usa el alta cuando el ultimo paso tiene su propio boton de pago: no puede haber dos
   * botones que creen el torneo, y el de pagar es el que manda cuando hay algo que pagar.
   */
  sinAdelante?: boolean;
  textoFinal?: string;
}) {
  return (
    <div className={`alta-pasos__pie ${sinAdelante ? "alta-pasos__pie--solo-atras" : ""}`}>
      {onVolver ? (
        <button className="alta-pasos__atras" onClick={onVolver} type="button">
          Atras
        </button>
      ) : null}
      {sinAdelante ? null : (
        <button
          className="alta-pasos__seguir"
          disabled={!puedeSeguir || pendiente || deshabilitado}
          onClick={esUltimo ? undefined : onSeguir}
          type={esUltimo ? "submit" : "button"}
        >
          {pendiente ? "Creando el torneo" : esUltimo ? textoFinal ?? "Crear torneo" : "Continuar"}
        </button>
      )}
    </div>
  );
}

/**
 * "TORNEO CREADO", Y DE AHI MISMO LA INVITACION.
 *
 * Pedido textual del dueño: "cuando el torneo se crea, que diga 'Torneo creado' y que automaticamente,
 * desde ahi, pueda enviar la invitacion a equipos. Una vez que envies, eso despues desaparece porque ya
 * quedaria en la parte de mis torneos".
 *
 * ESTA PANTALLA REEMPLAZA A UN RECARGO AUTOMATICO, Y ESE ES EL ARREGLO DE FONDO. Antes, cuando el
 * torneo se creaba sin pago, la app recargaba la pagina sola a los 900 ms y el usuario nunca llegaba a
 * ver que su torneo existia: quedaba mirando la lista, sin saber si habia funcionado y sin el enlace de
 * invitacion -que es el paso siguiente del trabajo y estaba en otro lado de la pantalla-. Recargar sola
 * es robarle el unico momento en que el usuario quiere hacer algo con lo que acaba de crear.
 *
 * El enlace sale de `TournamentInviteLink`: la MISMA pieza que usa la tarjeta del torneo en "Mis
 * torneos", con su token, su vencimiento y su boton de revocar. No hay dos formas de invitar equipos.
 *
 * Y no hay que apurarse: mientras esta pantalla se ve, el torneo ya existe. El boton de cerrar dice a
 * donde va -"Mis torneos"-, y cuando el usuario lo toca, el paso desaparece y el torneo queda donde
 * vive: en la lista.
 */
export function TorneoCreado({
  bonificado,
  nombre,
  onCerrar,
  tournament
}: {
  bonificado: boolean;
  nombre: string;
  onCerrar: () => void;
  tournament: Pick<ArenaTournament, "id" | "name" | "slug">;
}) {
  return (
    <div className="torneo-creado">
      <div className="torneo-creado__sello">
        <Check size={22} />
      </div>
      <strong>Torneo creado</strong>
      <span className="torneo-creado__nombre">{nombre}</span>
      <small>
        {bonificado
          ? "Ya esta activo: lo cubre tu beneficio, no hay nada que pagar. Ahora invita a los equipos."
          : "Ya esta activo. Ahora invita a los equipos: cuando entren, aparecen en la lista del torneo."}
      </small>
      <TournamentInviteLink tournament={tournament as ArenaTournament} />
      <button className="alta-pasos__seguir" onClick={onCerrar} type="button">
        Listo, ir a mis torneos
      </button>
    </div>
  );
}
