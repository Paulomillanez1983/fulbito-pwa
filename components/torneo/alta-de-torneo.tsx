"use client";

import { Check, ChevronLeft } from "lucide-react";
import { TournamentInviteLink } from "@/components/payment-plan-form-utils";
import { consecuenciaDelModelo, espejoEnCorto } from "@/lib/tournament-models";
import type { ModeloDeTorneo } from "@/lib/tournament-models";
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

/**
 * LA CABECERA DEL ALTA: UNA LINEA Y LA SALIDA.
 *
 * Medido el 08/10/2026 sobre la captura del paso 3: arriba del "PASO 3 DE 4" habia una chapa "CREAR
 * TORNEO", un titular de DOS lineas -"NUEVO TORNEO BONIFICADO"-, un parrafo de dos renglones explicando el
 * beneficio y un boton de ancho completo "Volver a mis torneos". Casi media pantalla de marco antes de que
 * el usuario viera la decision que habia ido a tomar, en una pantalla que se llama "Como quieres que se
 * juegue".
 *
 * NADA DE ESO SE PERDIO, Y POR ESO SE PUEDE SACAR: el titulo y la ayuda los dice la cabecera del paso -que
 * es la que corresponde, porque cambia en cada paso-, el beneficio se dice UNA vez en el ultimo paso junto
 * al boton que crea, y la salida se queda, pero como la linea que es: un boton de 44 px de alto y ancho
 * completo competia con "Continuar", y la salida no es la accion principal de esta pantalla.
 *
 * Vive aca y no en la consola de pagos porque es parte del asistente: si el asistente cambia de forma, su
 * cabecera cambia con el.
 */
export function CabeceraDelAlta({ onVolver }: { onVolver: () => void }) {
  return (
    <div className="payment-console__head payment-console__head--alta">
      <span>Nuevo torneo</span>
      <button onClick={onVolver} type="button">
        <ChevronLeft size={15} /> Volver a mis torneos
      </button>
    </div>
  );
}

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
 * LA FORMA DE LA COMPETENCIA, DIBUJADA.
 *
 * POR QUE UN DIBUJO Y NO OTRA FRASE. El 08/10/2026 el dueño miro el paso "Como quieres que se juegue" y
 * dijo que era "muy generico". Las cuatro opciones eran cuatro renglones de texto identicos -un circulo,
 * un nombre y dos lineas de descripcion-: nada distinguia una copa de un dia de una liga de seis meses.
 *
 * Y la causa era el texto elegido, no la cantidad: cada opcion mostraba `paraQuien` -"Un colegio o un
 * profe que junta a varios cursos o colegios", "Un barrio o un grupo de colegios que se conocen todos"-.
 * ESA FRASE NO AYUDA A ELEGIR PORQUE NADIE SE RECONOCE EN UNA CATEGORIA: un organizador no piensa "soy un
 * barrio", piensa "quiero jugar un domingo y volver a casa con un campeon" o "quiero jugar todos los
 * sabados hasta noviembre".
 *
 * ASI QUE LA DECISION SE MUESTRA, NO SE DESCRIBE. Una llave, unas zonas y una tabla se distinguen de un
 * vistazo, y el dibujo dice en medio segundo lo que el parrafo no dice en dos lineas: que forma tiene lo
 * que vas a organizar. Es el mismo patron de las herramientas que resuelven esto bien -los generadores de
 * torneos muestran la llave mientras elegis, y las guias de formato hablan de partidos y fechas, no de
 * publico-: la forma primero, y los numeros al lado, porque "7 partidos en un dia" es una decision y
 * "para colegios" es una etiqueta.
 *
 * Son tres formas para cuatro modelos: las dos copas comparten la llave como destino, pero la copa con
 * zonas arranca en zonas, y eso es lo que hay que ver. El dibujo es decorativo para el lector de pantalla
 * -`aria-hidden`-, porque toda la informacion esta escrita al lado.
 */
function FormaDeLaCompetencia({ forma }: { forma: "eliminacion" | "zonas" | "tabla" }) {
  if (forma === "eliminacion") {
    return (
      <svg aria-hidden className="alta-pasos__forma" viewBox="0 0 46 34">
        <path d="M11 4.5h4v13h4M11 17.5h4M11 29.5h4v-12h4" />
        <path d="M27 11h4v7h4M27 23h4v-5" />
        <path d="M39 17.5h6" />
        <rect height="5" width="9" x="1" y="2" />
        <rect height="5" width="9" x="1" y="15" />
        <rect height="5" width="9" x="1" y="27" />
        <rect height="5" width="9" x="18" y="8.5" />
        <rect height="5" width="9" x="18" y="20.5" />
        <rect className="is-premio" height="5" width="6" x="39" y="15" />
      </svg>
    );
  }
  if (forma === "zonas") {
    return (
      <svg aria-hidden className="alta-pasos__forma" viewBox="0 0 46 34">
        <rect height="6" width="12" x="1" y="1" />
        <rect height="6" width="12" x="1" y="11" />
        <rect height="6" width="12" x="1" y="21" />
        <rect height="6" width="12" x="17" y="1" />
        <rect height="6" width="12" x="17" y="11" />
        <rect height="6" width="12" x="17" y="21" />
        <path d="M13 4h4v13h3M13 14h4M13 24h4v-7h3" />
        <path d="M29 14h4v3h3M29 24h4v-7" />
        <rect className="is-premio" height="6" width="7" x="36" y="14" />
      </svg>
    );
  }
  return (
    <svg aria-hidden className="alta-pasos__forma" viewBox="0 0 46 34">
      <rect height="6" width="44" x="1" y="1" />
      <rect height="4.5" width="44" x="1" y="10" />
      <rect height="4.5" width="44" x="1" y="17" />
      <rect height="4.5" width="44" x="1" y="24" />
      <path d="M1 30.5h44" />
      <rect className="is-premio" height="5" width="44" x="1" y="10" />
    </svg>
  );
}

/**
 * ELEGIR CON CUAL SE JUEGA EL TORNEO.
 *
 * Cada opcion dice tres cosas, y ninguna es una etiqueta de publico:
 *
 *   1. El nombre, que es como se llama en el futbol de verdad.
 *   2. La FORMA, dibujada.
 *   3. Los numeros: cuantas fechas, cuantos partidos y que le pasa al que pierde -`consecuenciaDelModelo`-.
 *
 * Mas una linea de confianza: de que competencia real sale el formato. "Como la Copa Argentina" hace mas
 * por la decision que un parrafo, porque el organizador ya sabe que es la Copa Argentina.
 *
 * El texto largo completo y el `paraQuien` no se pierden: quedan en `aria-label`, para quien navega con
 * lector de pantalla, y en `title`, para quien deja el dedo apoyado.
 */
export function OpcionesDeJuego({
  deshabilitado,
  equiposSugeridos,
  modelos,
  onElegir,
  seleccionado
}: {
  deshabilitado?: boolean;
  /** Con cuantos equipos arranca cada modelo: los numeros de la opcion salen de aca. */
  equiposSugeridos: (modelo: ModeloDeTorneo) => number;
  modelos: readonly ModeloDeTorneo[];
  onElegir: (id: string) => void;
  seleccionado: string;
}) {
  return (
    <div className="alta-pasos__opciones">
      {modelos.map((modelo) => {
        const consecuencia = consecuenciaDelModelo(modelo, equiposSugeridos(modelo));
        return (
          <button
            aria-label={`${modelo.nombre}. ${modelo.descripcion} ${consecuencia.resumen}. ${modelo.paraQuien}`}
            aria-pressed={seleccionado === modelo.id}
            className={`alta-pasos__opcion ${seleccionado === modelo.id ? "is-elegida" : ""}`}
            data-format={modelo.formato}
            data-forma={consecuencia.forma}
            disabled={deshabilitado}
            key={modelo.id}
            onClick={() => onElegir(modelo.id)}
            title={`${modelo.descripcion} ${modelo.paraQuien}`}
            type="button"
          >
            {/*
              * NO HAY CIRCULO DE RADIO, Y ES A PROPOSITO. La opcion elegida ya se ve por el borde, el fondo
              * y la forma que se enciende; un cuarto elemento -un circulito con una tilde- era el que hacia
              * que las cuatro parecieran un formulario, que es exactamente lo que el dueño marco como
              * generico. La forma ES el indicador: la llave, las zonas o la tabla se prenden en dorado.
              */}
            <FormaDeLaCompetencia forma={consecuencia.forma} />
            <span className="alta-pasos__texto">
              <b>{modelo.nombre}</b>
              <span className="alta-pasos__numeros">{consecuencia.resumen}</span>
              <small>Como {espejoEnCorto(modelo)}</small>
            </span>
          </button>
        );
      })}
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
  avisoDePortada,
  bonificado,
  nombre,
  onCerrar,
  tournament
}: {
  avisoDePortada?: string | null;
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
      {/*
        LO QUE PASO CON LA PORTADA, CON EL NUMERO A LA VISTA.

        Convertir y aligerar la foto lo hace la app, y hasta ahora el usuario no veia nada: elegia una foto de
        4 MB y no habia ninguna senal de que hubiera pasado algo. Este renglon es esa senal, con el peso REAL
        del archivo que quedo guardado -medido, no estimado-. Y si la portada no entro, dice por que y aclara
        que el torneo existe igual: lo unico que no se permite es el silencio, porque elegir una foto y que
        despues no este -sin una palabra- se lee como "no funciona".
      */}
      {avisoDePortada ? <small className="torneo-creado__portada">{avisoDePortada}</small> : null}
      <TournamentInviteLink tournament={tournament as ArenaTournament} />
      <button className="alta-pasos__seguir" onClick={onCerrar} type="button">
        Listo, ir a mis torneos
      </button>
    </div>
  );
}
