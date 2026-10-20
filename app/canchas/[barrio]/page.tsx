import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { CanchaCardPublica } from "@/components/cancha-card-publica";
import { barrioASlug, cargarCanchasPublicas, canchasDelBarrio } from "@/lib/canchas-publicas";
import { siteUrl } from "@/lib/site";
import estilos from "../canchas.module.css";

/**
 * LAS CANCHAS DE UN BARRIO (20/10/2026).
 *
 * Es la pagina que responde a una busqueda concreta: "cancha de futbol 5 en Villa Allende". Por eso
 * el barrio va en el titulo, en la descripcion y en la direccion, y no como un filtro de la lista
 * general: un filtro no se indexa, una direccion si.
 *
 * Solo se genera para barrios que TIENEN canchas verificadas. Un barrio sin canchas devuelve 404 en
 * vez de una pagina vacia: una pagina vacia indexada es peor que ninguna.
 *
 * El nombre del barrio se toma de la cancha, no del slug: la direccion dice `villa-allende` y el
 * titulo dice `Villa Allende`, con mayusculas y acentos, que es como se lee.
 */
export const revalidate = 3600;

type Props = { params: Promise<{ barrio: string }> };

function barrioDesdeSlug(slug: string) {
  const palabras = slug.split("-").filter(Boolean);
  return palabras.map((palabra) => palabra.charAt(0).toUpperCase() + palabra.slice(1)).join(" ");
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { barrio } = await params;
  const canchas = await cargarCanchasPublicas();
  const delBarrio = canchasDelBarrio(canchas, barrio);
  if (!delBarrio.length) return { title: "Canchas no encontradas | Fulbito Arena" };

  const nombre = delBarrio[0].neighborhood?.trim() || barrioDesdeSlug(barrio);
  const formatos = [...new Set(delBarrio.flatMap((cancha) => cancha.field_modes ?? []))]
    .map((modo) => modo.replace("v", " vs "))
    .join(", ");

  const titulo = `Canchas de fútbol en ${nombre} | Fulbito Arena`;
  const descripcion = `Canchas de fútbol en ${nombre}${formatos ? `: ${formatos}` : ""}. Horarios reales, precio por turno y reserva por WhatsApp.`;

  return {
    title: titulo,
    description: descripcion,
    alternates: { canonical: `${siteUrl}/canchas/${barrioASlug(nombre)}` },
    openGraph: {
      type: "website",
      url: `${siteUrl}/canchas/${barrioASlug(nombre)}`,
      siteName: "Fulbito Arena",
      title: titulo,
      description: descripcion
    }
  };
}

export default async function CanchasDelBarrioPage({ params }: Props) {
  const { barrio } = await params;
  const canchas = await cargarCanchasPublicas();
  const delBarrio = canchasDelBarrio(canchas, barrio);
  if (!delBarrio.length) notFound();

  const nombre = delBarrio[0].neighborhood?.trim() || barrioDesdeSlug(barrio);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: `Canchas de fútbol en ${nombre}`,
    numberOfItems: delBarrio.length,
    itemListElement: delBarrio.map((cancha, indice) => ({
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
        <Link className={estilos.miga} href="/canchas">
          <ArrowLeft size={15} />
          Todas las canchas
        </Link>

        <header className={estilos.encabezado}>
          <p className={estilos.etiqueta}>{nombre}</p>
          <h1 className={estilos.titulo}>Canchas de fútbol en {nombre}</h1>
          <p className={estilos.bajada}>
            {delBarrio.length === 1
              ? "Una cancha publicada en este barrio, con sus horarios y precios reales."
              : `${delBarrio.length} canchas publicadas en este barrio, con sus horarios y precios reales.`}{" "}
            Elegí una, mirá los turnos libres y reservá.
          </p>
        </header>

        <ul className={estilos.lista}>
          {delBarrio.map((cancha) => (
            <CanchaCardPublica cancha={cancha} key={cancha.id} />
          ))}
        </ul>

        <p className={estilos.pie}>
          <Link href="/canchas">Ver todas las canchas</Link> ·{" "}
          <Link href="/app">Sumar mi cancha</Link>
        </p>
      </div>
    </main>
  );
}
