import { Accessibility, ArrowRight, Search } from "lucide-react";

import { googleEntryHref } from "@/lib/auth-entry";

/**
 * EL FUTBOL ADAPTADO, CONTADO EN LA PORTADA.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * POR QUE ESTA SECCION EXISTE EN LA LANDING Y NO SOLO EN EL DIRECTORIO
 *
 * El directorio ya deja marcar "futbol adaptado" en la ficha y ya deja filtrarlo. Pero el
 * directorio hay que ENTRAR: quien llega a fulbitoarena.com.ar por primera vez no sabe que existe,
 * y quien tiene un pibe o una pibe que quiere jugar y no ve —o un hermano, o un amigo— tampoco
 * sabe que aca hay lugar. Lo que no se nombra en la puerta, no existe.
 *
 * ES LA UNICA SECCION DE LA PORTADA QUE NO VENDE UN TORNEO. Las otras cinco tarjetas ofrecen lo
 * que la app hace (jugar, competir, publicar cancha, encontrar profe, comprar y vender). Esta
 * cuenta algo que la app HACE POSIBLE, y por eso va escrita distinto: sin promesas de rendimiento
 * y sin tono de campana. Los datos son los del deporte real:
 *
 *   - Futbol para personas ciegas o con baja vision: categorias B1 (ciegos, con los ojos tapados
 *     para emparejar) y B2 (baja vision, el arquero puede ver). Se juega 5 contra 5.
 *   - La seleccion argentina son Los Murcielagos; el deporte lo rige la FADeC (Federacion Argentina
 *     de Deportes para Ciegos) y todos los anos se juega la Copa Tango en Buenos Aires.
 *   - Futbol talla baja: hay seleccion argentina y ligas.
 *
 * LO QUE ESTA SECCION NO DICE, A PROPOSITO: no le promete nada a quien da las clases —ninguna
 * cifra, ninguna promesa de resultado— y no trata a quien lo necesita como un caso. El futbol
 * adaptado no es una bandera que Fulbito levante: es una realidad que viene creciendo y para la
 * que queremos que las herramientas esten.
 *
 * LOS DOS BOTONES SON LOS DOS PUBLICOS, y por eso son dos y no uno:
 *   - quien BUSCA (una familia, un jugador) va al directorio YA FILTRADO por la marca. El filtro
 *     viaja en la direccion (`adaptado=1`): el que llega no tiene que encontrar el interruptor,
 *     que es justo el paso donde se pierde.
 *   - quien DA las clases va al alta. Publicar es gratis y no hay comision por clase.
 */

/** Los datos duros, en fila. Se leen de un vistazo y no son promesas: son el deporte. */
const datosDelDeporte = [
  { etiqueta: "B1", detalle: "ciegos, ojos tapados para emparejar" },
  { etiqueta: "B2", detalle: "baja vision, el arquero puede ver" },
  { etiqueta: "Futbol 5", detalle: "el formato de juego" },
  { etiqueta: "Talla baja", detalle: "su propia liga y seleccion" }
];

export function LandingInclusion({ configured }: { configured: boolean }) {
  return (
    <section aria-labelledby="landing-inclusion-title" className="landing-inclusion" id="futbol-adaptado">
      <span className="landing-inclusion__kicker">
        <Accessibility size={13} />
        Inclusión
      </span>
      <h2 id="landing-inclusion-title">
        También hay <em>fútbol adaptado</em>
      </h2>
      <p>
        Fútbol para personas ciegas o con baja visión y fútbol talla baja. En la Argentina el equipo
        nacional son <strong>Los Murciélagos</strong>, el deporte lo rige la <strong>FADeC</strong> y
        todos los años se juega la <strong>Copa Tango</strong> en Buenos Aires.
      </p>
      <p>
        Acá se busca y se publica igual que cualquier otra clase: no es una sección aparte. Si lo
        das, lo marcás en tu ficha y aparece con su insignia; si lo buscás, lo filtrás y lo
        encontrás.
      </p>

      <ul className="landing-inclusion__datos">
        {datosDelDeporte.map((dato) => (
          <li key={dato.etiqueta}>
            <b>{dato.etiqueta}</b>
            <small>{dato.detalle}</small>
          </li>
        ))}
      </ul>

      <div className="landing-inclusion__acciones">
        {/* Ya filtrado: el `tab` elige la pantalla y `adaptado=1` prende el filtro al llegar. */}
        <a className="landing-inclusion__cta" href="/app?start=professors&tab=professors&adaptado=1">
          <Search size={15} />
          Buscar quién lo da
        </a>
        <a
          className="landing-inclusion__ghost"
          href={googleEntryHref("player", "/app?start=professors&tab=professors", configured)}
        >
          Publicar mi ficha
          <ArrowRight size={15} />
        </a>
      </div>

      <p className="landing-inclusion__nota">
        Publicar es gratis y no cobramos comisión por clase. Revisamos el perfil y el WhatsApp antes
        de publicar; no certificamos títulos.
      </p>
    </section>
  );
}
