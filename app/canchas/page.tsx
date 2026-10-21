import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { CanchaCardPublica } from "@/components/cancha-card-publica";
import { SocialLinks } from "@/components/social-links";
import { agruparPorBarrio, cargarCanchasPublicas } from "@/lib/canchas-publicas";
import { siteUrl } from "@/lib/site";
import estilos from "./canchas.module.css";

/**
 * EL DIRECTORIO DE CANCHAS, ABIERTO AL PUBLICO (20/10/2026).
 *
 * POR QUE EXISTE
 *
 * La app ya tenia un directorio, pero vive en `/app?start=venues`: detras del login y bloqueado en
 * `robots.txt`. Para un buscador, Fulbito era UNA cancha —la unica con ficha publica—. Un jugador
 * que busca "cancha de futbol 5 en Villa Allende" no tenia por donde entrar.
 *
 * Esta pagina es la puerta: se dibuja en el servidor, no pide sesion, se regenera cada hora y lleva
 * a las fichas. Agrupa por barrio porque es el unico dato geografico real que guarda `venues`
 * (no hay ciudad ni provincia: inventarlas seria mostrar algo que la base no sabe).
 *
 * SI NO HAY CANCHAS
 *
 * Se dice. Un directorio vacio con un cartel honesto es mejor que una pagina que parece rota, y es
 * mejor para el buscador que una pagina con contenido inventado.
 */
export const revalidate = 3600;

const titulo = "Canchas de fútbol para alquilar | Fulbito Arena";
const descripcion =
  "Canchas de fútbol 5, 7 y 11 con horarios reales, precio por formato y reserva por WhatsApp. Mirá las canchas disponibles, elegí día y turno.";

export const metadata: Metadata = {
  title: titulo,
  description: descripcion,
  alternates: { canonical: `${siteUrl}/canchas` },
  openGraph: {
    type: "website",
    url: `${siteUrl}/canchas`,
    siteName: "Fulbito Arena",
    title: titulo,
    description: descripcion
  }
};

export default async function CanchasPage() {
  const canchas = await cargarCanchasPublicas();
  const grupos = agruparPorBarrio(canchas);

  /* Datos estructurados: una lista de canchas, que es exactamente lo que hay en la pagina. No se
     declara `AggregateRating` ni precios "desde": no tenemos reseñas ni un minimo confiable. */
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: "Canchas de fútbol en Fulbito Arena",
    numberOfItems: canchas.length,
    itemListElement: canchas.map((cancha, indice) => ({
      "@type": "ListItem",
      position: indice + 1,
      url: `${siteUrl}/v/${cancha.slug}`,
      name: cancha.name
    }))
  };

  return (
    <main className={estilos.pagina}>
      <script
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        type="application/ld+json"
      />
      <div className={estilos.ancho}>
        <Link className={estilos.miga} href="/">
          <ArrowLeft size={15} />
          Fulbito Arena
        </Link>

        <header className={estilos.encabezado}>
          <p className={estilos.etiqueta}>Directorio</p>
          <h1 className={estilos.titulo}>Canchas de fútbol para alquilar</h1>
          <p className={estilos.bajada}>
            Canchas de fútbol 5, 7 y 11 con los horarios que el dueño tiene cargados. Entrá a una,
            mirá los turnos libres y reservá: te queda un código de referencia para coordinar.
          </p>
        </header>

        {grupos.length ? (
          grupos.map((grupo) => (
            <section className={estilos.grupo} key={grupo.slug}>
              <h2 className={estilos.grupo__titulo}>
                <Link href={`/canchas/${grupo.slug}`}>Canchas en {grupo.barrio}</Link>
                <span>
                  {grupo.canchas.length} {grupo.canchas.length === 1 ? "cancha" : "canchas"}
                </span>
              </h2>
              <ul className={estilos.lista}>
                {grupo.canchas.map((cancha) => (
                  <CanchaCardPublica cancha={cancha} key={cancha.id} />
                ))}
              </ul>
            </section>
          ))
        ) : (
          <p className={estilos.vacio}>
            Todavía no hay canchas publicadas en el directorio. Si tenés una cancha, podés sumarla
            desde la app y tu ficha queda disponible para que te encuentren.
          </p>
        )}

        <p className={estilos.pie}>
          ¿Tenés una cancha? <Link href="/app">Sumala a Fulbito Arena</Link> y tus clientes reservan
          solos, con horarios y precios a la vista.
        </p>

        <SocialLinks className={estilos.redes} />
      </div>
    </main>
  );
}
