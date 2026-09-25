/**
 * LA BANDEJA DEL PANEL: EL PANEL ABRE CON TRABAJO, NO CON UN TABLERO
 *
 * POR QUE
 *
 * El panel abria con una portada que anunciaba "Operaciones Fulbito" y cuatro botones que
 * bajaban a otras partes de la misma pagina. Eso contesta la pregunta "que se puede hacer
 * aca", que es la que ya nadie se hace despues del primer dia. La pregunta del dia es otra:
 * "que hago ahora". Un tablero se mira; una bandeja se usa.
 *
 * QUE HACE
 *
 * Un renglon por asunto, con los mismos cuatro datos siempre en el mismo lugar: de que
 * familia es, que paso, hace cuanto espera y cual es la unica accion que corresponde. Se
 * agrupa por seccion del panel para que lo de plata no se mezcle con lo de fichas, y se
 * ordena por antiguedad porque lo que mas espero es lo que mas urge.
 *
 * QUE NO HACE
 *
 * No decide destinos: la ruta de cada renglon sale del contrato de avisos (`registry.ts`),
 * que es el mismo que usan los emisores y el mail. Tampoco decide cuanto tiempo espera: esa
 * cuenta vive en `aging.ts`, que es puro y esta testeado. Aca solo se dibuja.
 *
 * POR QUE NO HAY ACCIONES AL PASAR EL MOUSE
 *
 * El boton esta siempre visible, en un telefono no existe el hover: una accion escondida
 * detras del puntero es la accion que no se encuentra justo donde mas se necesita.
 *
 * POR QUE LA FECHA LLEGA COMO DATO
 *
 * La antiguedad se calcula contra un instante. Si cada lado tomara su propio "ahora" -el
 * servidor al armar el HTML y el telefono al hidratar-, un asunto justo en el limite de un
 * dia mostraria un texto distinto en cada lado. Por eso el instante llega por propiedad.
 */

import { armarBandeja, type FilaDeAviso } from "@/lib/notifications/aging";
import { destinoDeAviso } from "@/lib/notifications/destination";
import { notificationFamiliasPanel, notificationIcons } from "@/lib/notifications/icons";
import { notificationRegistry, notificationSectionNames } from "@/lib/notifications/registry";

/** Cuantos renglones se muestran. Una bandeja de sesenta cosas no se usa, se abandona. */
export const renglonesDeBandeja = 12;

/** La pantalla donde vive la bandeja: el guardian de destinos la necesita para decidir. */
const rutaDeLaBandeja = "/admin";

export function AdminDailyBoard({ filas, ahora }: { filas: FilaDeAviso[]; ahora: string }) {
  const bandeja = armarBandeja(notificationRegistry, notificationFamiliasPanel, filas, new Date(ahora), renglonesDeBandeja);
  const restantes = bandeja.total - bandeja.mostradas;

  return (
    <section className="admin-board" aria-label="Bandeja del dia" id="bandeja">
      <header className="admin-board__head">
        <div>
          <span>Hoy</span>
          <h1>Tu bandeja</h1>
          <p>Lo que espera una decision tuya, lo mas viejo primero.</p>
        </div>
        <p className="admin-board__contador">
          {bandeja.alDia ? "Estas al dia" : `Mostrando ${bandeja.mostradas} de ${bandeja.total}`}
        </p>
      </header>

      {bandeja.alDia ? (
        <p className="admin-board__vacio">
          No hay nada esperando. Cuando entre un comprobante, una ficha o una consulta, aparece aca.
        </p>
      ) : (
        bandeja.grupos.map((grupo) => (
          <div className="admin-board__grupo" key={grupo.seccion}>
            <h2 className="admin-board__seccion">
              <span>{notificationSectionNames[grupo.seccion]}</span>
              <small>{grupo.filas.length === 1 ? "1 asunto" : `${grupo.filas.length} asuntos`}</small>
            </h2>
            <ul className="admin-board__lista">
              {grupo.filas.map((fila, indice) => {
                // Un destino que lleva a la pantalla donde ya estamos no es un destino: es un
                // boton que no hace nada. Lo decide `destination.ts`, que es el guardian que
                // usa el resto de la app, y no una regla escrita de nuevo aca.
                const destino = destinoDeAviso(fila.destino, rutaDeLaBandeja);
                return (
                  <li className={fila.dias >= 10 ? "admin-board__fila is-urgente" : "admin-board__fila"} key={fila.id || `${grupo.seccion}-${indice}`}>
                    <img alt="" aria-hidden="true" className="admin-board__icono" height={18} src={notificationIcons[fila.familia]} width={18} />
                    <span className="admin-board__etiqueta">{fila.etiqueta}</span>
                    <strong className="admin-board__titulo">{fila.titulo}</strong>
                    <small className="admin-board__edad">{fila.edad}</small>
                    {destino ? (
                      <a className="admin-board__accion" href={destino}>
                        {fila.accion}
                      </a>
                    ) : (
                      <span className="admin-board__sin-destino">{fila.sinDestinoPor || "Se resuelve desde el aviso"}</span>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))
      )}

      {restantes > 0 ? (
        <p className="admin-board__resto">
          Hay {bandeja.total} asuntos esperando y la bandeja muestra los mas viejos. Lo demas se resuelve en cada seccion.
        </p>
      ) : null}
    </section>
  );
}
