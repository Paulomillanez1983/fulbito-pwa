import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, MessageSquareQuote, Star } from "lucide-react";

import { ReviewForm } from "@/components/review-form";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  fechaDeResena,
  puntajeEnLetras,
  resenasVisibles,
  resumenDeCalificacion,
  textoDePuntaje,
  tituloDeCalificacion
} from "@/lib/reviews";
import type { Resena } from "@/lib/reviews";

/**
 * LAS OPINIONES DE FULBITO, PUBLICAS
 *
 * QUE ES ESTA PANTALLA
 *
 * Lo mismo que la pestaña de resenas de Play Store o las resenas de un lugar en Google Maps: el
 * promedio, cuantas opiniones hay y quien dijo que. **Publica de verdad**: se lee sin cuenta y se
 * deja indexar, porque el punto es que alguien que todavia no nos conoce pueda verla.
 *
 * POR QUE ACÁ Y NO DENTRO DE LA APP
 *
 * Dentro de la app la opinion solo la ve quien ya la usa, que es el que ya esta convencido. Y una
 * pagina dentro de un panel con sesion no se puede enlazar ni indexar. Por eso la lectura vive
 * acá -una pantalla publica- y la escritura vive en la app, donde la persona ya tiene sesion.
 *
 * QUE SE MUESTRA Y QUE NO
 *
 * Solo las visibles. Se pide `hidden_at is null` a la base **y** se vuelve a filtrar en memoria:
 * una persona con cuenta recibe tambien su propia resena oculta -para que sepa por que no
 * aparece-, y esa no tiene que terminar dibujada en una pagina publica.
 *
 * El promedio se calcula, no se guarda (ver `lib/reviews.ts`). Si no hay opiniones se dice que no
 * hay, en vez de mostrar un cero: no es lo mismo "sin opiniones" que "malisimo".
 */

export const metadata: Metadata = {
  title: "Opiniones de Fulbito | Lo que dicen los que juegan",
  description:
    "Puntajes y opiniones de Fulbito Arena, la app para organizar torneos, clubes y canchas de futbol amateur. Publicas y sin filtros de conveniencia.",
  robots: { index: true, follow: true }
};

// La lista cambia cuando alguien opina o cuando el equipo modera: una ventana corta alcanza y
// evita que la pagina publica sea siempre una lectura a la base.
export const revalidate = 60;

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

  return (
    <main className="opiniones">
      <header className="opiniones__cabecera">
        <Link href="/" className="opiniones__volver">
          <ArrowLeft size={16} />
          Volver
        </Link>
        <span className="opiniones__kicker">Opiniones</span>
        <h1>Lo que dicen los que juegan</h1>
        <p>
          Los puntajes y las opiniones de quien usa Fulbito para organizar su torneo, su club o su
          cancha. No se borra lo que no nos gusta: si una opinion esta oculta, es por una razon que
          contamos en <Link href="/terminos">los terminos</Link>.
        </p>
      </header>

      <section className="opiniones__resumen" aria-label="Resumen de las opiniones">
        <div className="opiniones__promedio">
          <strong>{puntajeEnLetras(resumen.promedio)}</strong>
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

        {resumen.cantidad ? (
          <ul className="opiniones__barras">
            {resumen.porPuntaje.map((fila) => (
              <li key={fila.puntaje}>
                <span>{fila.puntaje}</span>
                <span className="opiniones__barra" aria-hidden="true">
                  <i style={{ inlineSize: `${Math.round((fila.cantidad / maximo) * 100)}%` }} />
                </span>
                <span>{fila.cantidad}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <ReviewForm />

      <section className="opiniones__lista" aria-label="Todas las opiniones">
        {resenas.length ? (
          resenas.map((resena) => (
            <article className="opiniones__resena" key={resena.id}>
              <header>
                <strong>{resena.author_name || "Jugador de Fulbito"}</strong>
                <span className="opiniones__estrellas opiniones__estrellas--chica" aria-label={textoDePuntaje(resena.rating)}>
                  {[1, 2, 3, 4, 5].map((estrella) => (
                    <Star key={estrella} size={14} fill={estrella <= resena.rating ? "currentColor" : "none"} aria-hidden="true" />
                  ))}
                </span>
                <small>{fechaDeResena(resena.created_at)}</small>
              </header>
              {resena.body ? <p>{resena.body}</p> : null}
              {resena.reply ? (
                <div className="opiniones__respuesta">
                  <MessageSquareQuote size={15} />
                  <div>
                    <strong>Respuesta de Fulbito</strong>
                    <p>{resena.reply}</p>
                  </div>
                </div>
              ) : null}
            </article>
          ))
        ) : (
          <article className="opiniones__vacio">
            <Star size={22} />
            <strong>Todavia no hay opiniones publicadas.</strong>
            <span>La primera la podes dejar vos: contá cómo te fue organizando.</span>
          </article>
        )}
      </section>
    </main>
  );
}
