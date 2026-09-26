import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, MessageSquareQuote, Share2, Star, Trophy } from "lucide-react";

import { ReviewStars } from "@/components/review-stars";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  enlaceDeWhatsApp,
  haceCuanto,
  inicialDeAutor,
  puntajeEnLetras,
  resenasVisibles,
  resumenDeCalificacion,
  textoDePuntaje,
  textoParaCompartir,
  tituloDeCalificacion
} from "@/lib/reviews";
import type { Resena } from "@/lib/reviews";

/**
 * LAS OPINIONES DE FULBITO, PUBLICAS
 *
 * QUE ES ESTA PANTALLA
 *
 * Lo mismo que la pestana de resenas de Play Store o las resenas de un lugar en Google Maps: el
 * promedio, cuantas opiniones hay y quien dijo que. **Publica de verdad**: se lee sin cuenta y se
 * deja indexar, porque el punto es que la vea alguien que todavia no nos conoce.
 *
 * NO ES UN LISTADO, ES UNA PANTALLA QUE CONVIERTE
 *
 * Quien llega aca viene de un link compartido por WhatsApp o de un buscador. En unos segundos
 * decide si sigue leyendo. Por eso el orden es: primero la prueba social con forma de dato -el
 * promedio grande, cuantas opiniones hay, como se reparten-, despues la accion de un toque, despues
 * las voces, y **al final la conversion**: quien leyo todas las opiniones y todavia no es usuario es
 * el mejor candidato que hay y hay que decirle que hacer.
 *
 * POR QUE EL ORDEN CAMBIA CUANDO NO HAY OPINIONES
 *
 * Con cero opiniones no hay prueba social que mostrar, y una tarjeta vacia arriba de todo deja una
 * pagina que parece abandonada. En ese caso la invitacion a calificar pasa a ser lo primero: la
 * unica prueba social posible es la que la persona va a dejar si le damos el lugar.
 *
 * QUE NO SE MUESTRA
 *
 * Las ocultas. Se pide `hidden_at is null` **y** se vuelve a filtrar en memoria: quien tiene cuenta
 * recibe tambien su propia resena oculta -para poder ver por que no aparece-, y esa no tiene que
 * terminar dibujada en una pagina publica.
 *
 * Y no hay datos estructurados de estrellas para Google: la politica de datos estructurados no
 * permite que un sitio publique su propio `AggregateRating` para mostrarlo en los resultados. La
 * pagina se indexa igual, pero las estrellas en el buscador no se prometen.
 */

export const metadata: Metadata = {
  title: "Opiniones de Fulbito | Lo que dicen los que juegan",
  description:
    "Puntajes y opiniones de Fulbito, la app para organizar torneos, clubes y canchas de futbol amateur. Publicas, sin filtros de conveniencia.",
  robots: { index: true, follow: true },
  // Para que el link se vea como una tarjeta cuando lo comparten por WhatsApp, que es por donde
  // viaja esto. Un link pelado se pierde entre los mensajes.
  openGraph: {
    title: "Lo que dicen los que juegan a Fulbito",
    description: "Puntajes y opiniones de quien organiza torneos, clubes y canchas con Fulbito.",
    type: "website",
    url: "https://fulbitoarena.com.ar/opiniones"
  },
  twitter: { card: "summary_large_image" }
};

// Siempre fresco: la opinion que alguien acaba de publicar tiene que aparecer en la lista sin
// esperar a que venza una ventana de cache. Es una consulta chica y la pagina lo vale.
export const dynamic = "force-dynamic";

export default async function OpinionesPage() {
  const supabase = await createSupabaseServerClient();
  const { data } = supabase
    ? await supabase
      .from("app_reviews")
      .select("id,rating,body,author_name,reply,replied_at,created_at,hidden_at")
      .is("hidden_at", null)
      .order("created_at", { ascending: false })
      .limit(200)
    : { data: [] as Resena[] };

  const resenas = resenasVisibles((data ?? []) as Resena[]);
  const resumen = resumenDeCalificacion(resenas);
  const maximo = Math.max(1, ...resumen.porPuntaje.map((fila) => fila.cantidad));
  const hay = resumen.cantidad > 0;
  // El mensaje que sale por WhatsApp lleva el dato de ESTA pagina: el promedio real, o de que se
  // trata si todavia no hay opiniones. Un link pelado no dice nada y se pierde entre los mensajes.
  const compartir = enlaceDeWhatsApp(textoParaCompartir(resumen));

  return (
    <main className="opiniones">
      <div className="opiniones__barra">
        <Link href="/" className="opiniones__volver">
          <ArrowLeft size={16} />
          Volver
        </Link>
        <a className="opiniones__compartir" href={compartir} rel="noopener noreferrer" target="_blank">
          <Share2 size={16} />
          Compartir
        </a>
      </div>

      <header className="opiniones__cabecera">
        <span className="opiniones__kicker">Opiniones</span>
        <h1>Lo que dicen los que juegan</h1>
        <p>
          Los puntajes de quien organiza su torneo, su club o su cancha con Fulbito. Publicamos
          todas, tambien las que no nos gustan: si alguna no esta, es por una razon que contamos en{" "}
          <Link href="/terminos">los terminos</Link>.
        </p>
      </header>

      {/* Con opiniones, el dato va primero: es la prueba. Sin opiniones, la invitacion va primero
          y el dato queda abajo, porque no hay nada que probar todavia. */}
      {hay ? (
        <>
          <section className="opiniones__dato" aria-label="Resumen de las opiniones">
            <div className="opiniones__promedio">
              <strong>{puntajeEnLetras(resumen.promedio)}</strong>
              <div>
                <span className="opiniones__estrellas" aria-hidden="true">
                  {[1, 2, 3, 4, 5].map((estrella) => (
                    <Star
                      key={estrella}
                      size={20}
                      fill={resumen.promedio !== null && estrella <= Math.round(resumen.promedio) ? "currentColor" : "none"}
                    />
                  ))}
                </span>
                <small>{tituloDeCalificacion(resumen)}</small>
              </div>
            </div>
            <ul className="opiniones__barras">
              {resumen.porPuntaje.map((fila) => (
                <li key={fila.puntaje}>
                  <span>{fila.puntaje}</span>
                  <span className="opiniones__barra" aria-hidden="true">
                    <i style={{ inlineSize: `${Math.round((fila.cantidad / maximo) * 100)}%` }} />
                  </span>
                </li>
              ))}
            </ul>
          </section>
          <ReviewStars resumen={resumen} />
        </>
      ) : (
        <>
          <ReviewStars resumen={resumen} />
          <section className="opiniones__dato opiniones__dato--vacio" aria-label="Resumen de las opiniones">
            <div className="opiniones__promedio">
              <span className="opiniones__estrellas opiniones__estrellas--apagadas" aria-hidden="true">
                {[1, 2, 3, 4, 5].map((estrella) => (
                  <Star key={estrella} size={22} fill="none" />
                ))}
              </span>
              <div>
                <small>Todavia no hay opiniones publicadas</small>
              </div>
            </div>
            <p className="opiniones__vacio-dato">
              Cuando alguien califique, su puntaje aparece aca arriba. No hay opiniones inventadas
              para llenar el espacio: preferimos que se vea vacio antes que escribir una nosotros.
            </p>
          </section>
        </>
      )}

      {hay ? (
        <section className="opiniones__lista" aria-label="Todas las opiniones">
          <div className="opiniones__titulo-lista">
            <h2>Todas las opiniones</h2>
            <span>{resumen.cantidad === 1 ? "1 en total" : `${resumen.cantidad} en total`}</span>
          </div>
          {resenas.map((resena) => (
            <article className="opiniones__resena" key={resena.id}>
              <header>
                <span className="opiniones__autor" aria-hidden="true">
                  {inicialDeAutor(resena.author_name)}
                </span>
                <div className="opiniones__quien">
                  <strong>{resena.author_name || "Jugador de Fulbito"}</strong>
                  <small>{haceCuanto(resena.created_at)}</small>
                </div>
                <span className="opiniones__estrellas" aria-label={textoDePuntaje(resena.rating)}>
                  {[1, 2, 3, 4, 5].map((estrella) => (
                    <Star key={estrella} size={15} fill={estrella <= resena.rating ? "currentColor" : "none"} aria-hidden="true" />
                  ))}
                </span>
              </header>
              {resena.body ? <p className="opiniones__texto">{resena.body}</p> : null}
              {resena.reply ? (
                <div className="opiniones__respuesta">
                  <MessageSquareQuote size={16} />
                  <div>
                    <strong>Respuesta de Fulbito</strong>
                    <p>{resena.reply}</p>
                  </div>
                </div>
              ) : null}
            </article>
          ))}
        </section>
      ) : null}

      {/* La conversion: quien llego hasta aca leyendo opiniones y no es usuario es el mejor
          candidato que hay. Decirle que hacer es la ultima linea de la pantalla. */}
      <section className="opiniones__cierre">
        <Trophy size={22} aria-hidden="true" />
        <strong>Organiza tu torneo gratis</strong>
        <p>
          Clubes, torneos, canchas, fixture, tabla y estadisticas. El equipo basico no se paga, y
          tampoco el directorio de comercios del barrio.
        </p>
        <Link href="/">Empezar gratis</Link>
      </section>
    </main>
  );
}
