import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, MapPin, ShieldPlus, Users } from "lucide-react";
import { CalentarVistaPrevia } from "@/components/calentar-vista-previa";
import { ShareProfileButton } from "@/components/share-profile-button";
import { siteUrl } from "@/lib/site";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { cargarEquipoPublico, descripcionDe, esIndexable, etiquetaDeRol, tituloDe } from "@/lib/team-public";

/*
 * LA FICHA PUBLICA DE UN EQUIPO
 *
 * Es la pieza que le da valor al plan gratis. El plan gratis no lleva imagenes —el almacenamiento en
 * Supabase es el costo real de la app—, asi que su valor no puede estar en la foto: esta en que al
 * equipo lo ENCUENTREN. Esta pagina es eso, y cuesta texto y nada mas.
 *
 * POR QUE ESTA DISEÑADA SIN IMAGENES Y NO ES UNA LIMITACION
 *
 * Un equipo sin escudo no tiene un hueco que disimular: tiene una SIGLA. La sigla ya es identidad en
 * el futbol de barrio —es lo que se grita y lo que va en la camiseta—, asi que el avatar de esta
 * ficha es la sigla pintada con el color del club. Se ve entera, sin recortes ni marcos vacios.
 *
 * Un equipo con escudo (Equipo Pro) muestra el escudo. El mismo lugar, dos calidades: eso es lo que
 * la ficha gratis vende sin decirlo.
 */

/* La lista de roles vive en `lib/team-public.ts`: la comparten esta ficha y la placa de vista previa.
   Antes estaba aca y la placa usaba el rol crudo, asi que el mismo jugador decia "Jugador" en la ficha
   y "player" en WhatsApp. */

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const { equipo, plantel } = await cargarEquipoPublico(slug);
  if (!equipo) return { title: "Equipo no encontrado | Fulbito Arena" };

  const titulo = tituloDe(equipo);
  const descripcion = descripcionDe(equipo, plantel);

  /*
    Un equipo VACIO no se indexa. Cualquier cuenta puede crear uno con cualquier nombre: si todas las
    fichas entraran al indice, el sitio se llenaria de paginas vacias compitiendo contra las de
    verdad. La pagina igual se ve, porque el enlace tiene que servir para invitar por WhatsApp.
  */
  const indexable = esIndexable(plantel);

  return {
    title: `${titulo} | Fulbito Arena`,
    description: descripcion,
    alternates: { canonical: `${siteUrl}/e/${equipo.slug}` },
    robots: { index: indexable, follow: indexable },
    openGraph: { title: titulo, description: descripcion, type: "website" },
    /*
      `summary_large_image`, no `summary`: la placa es 1200x630 (1.91:1). Con `summary`, X la muestra
      como miniatura cuadrada y recorta lo que importa —el nombre del equipo y la sigla—. Asi estaban
      todas las otras fichas publicas del proyecto (torneo, profe, cancha); esta era la unica con la
      tarjeta chica, y con la placa ya publicada el defecto se veria.
    */
    twitter: { card: "summary_large_image", title: titulo, description: descripcion }
  };
}

export default async function EquipoPublicoPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { equipo, plantel, configurado } = await cargarEquipoPublico(slug);

  if (!configurado) {
    return (
      <main className="professor-public team-public">
        <div className="professor-public__aviso">
          <strong>Todavia no se pueden mostrar las fichas</strong>
          <p>Falta configurar la conexion con la base. Avisale a quien administra Fulbito Arena.</p>
        </div>
      </main>
    );
  }

  if (!equipo) notFound();

  const esImagen = (valor: unknown): valor is string =>
    typeof valor === "string" && valor.trim().startsWith("http");
  const escudo = [equipo.badge_url, equipo.badge_icon_url].find(esImagen) ?? null;
  const color = equipo.primary_color || "#eec15c";

  /* El dueño ve su ficha distinto: es la unica persona a la que le sirve saber que le falta cargar. */
  const supabase = await createSupabaseServerClient();
  const sesion = supabase ? (await supabase.auth.getUser()).data : null;
  const esDueno = Boolean(sesion?.user && equipo.owner_id && sesion.user.id === equipo.owner_id);

  return (
    <main className="professor-public team-public">
      <header className="professor-public__barra">
        <Link className="professor-public__volver" href="/app?start=squad">
          <ArrowLeft size={16} />
          Fulbito Arena
        </Link>
        <ShareProfileButton
          basePath="/e"
          nombre={equipo.name}
          rol="Equipo de fútbol"
          slug={equipo.slug}
          texto="Compartir el equipo"
        />
      </header>

      {/* Calienta la placa de ESTA ficha (lee su propia `og:image`) para que la vista previa ya este
          hecha cuando este enlace entre en WhatsApp. Ver `components/calentar-vista-previa.tsx`. */}
      <CalentarVistaPrevia />

      <section className="professor-public__ficha">
        <div
          className={escudo ? "professor-public__foto" : "professor-public__foto team-public__sigla"}
          style={escudo ? undefined : { borderColor: color, color }}
        >
          {escudo ? <img alt={`Escudo de ${equipo.name}`} src={escudo} /> : equipo.short_name}
        </div>
        <div className="professor-public__datos">
          <span className="professor-public__tipo">Equipo</span>
          <h1>{equipo.name}</h1>
          {equipo.neighborhood ? (
            <p className="professor-public__barrio">
              <MapPin size={13} />
              {equipo.neighborhood}
            </p>
          ) : null}
          <p className="professor-public__barrio">
            <Users size={13} />
            {plantel.length} {plantel.length === 1 ? "jugador" : "jugadores"}
            {equipo.founded_year ? ` · Desde ${equipo.founded_year}` : ""}
          </p>
        </div>
      </section>

      <section className="team-public__bloque">
        <h2>Plantel</h2>
        {plantel.length ? (
          <ul className="team-public__plantel">
            {plantel.map((jugador) => (
              <li key={jugador.display_name}>
                <span>{jugador.display_name}</span>
                <small>{etiquetaDeRol(jugador.role)}</small>
              </li>
            ))}
          </ul>
        ) : (
          <p className="team-public__vacio">
            Todavia no cargaron jugadores. El plantel se carga desde la app.
          </p>
        )}
      </section>

      {/*
        La invitacion funciona en los dos sentidos y es la parte que convierte.
        Si es el dueño, le dice que le falta. Si es un visitante, le ofrece lo mismo que esta viendo:
        su propia ficha gratis. Es el alta de equipos que hoy no existe en ningun otro lado.
      */}
      <section className="professor-public__invitacion">
        <strong>{esDueno ? "Esta es tu ficha" : "¿Tenés un equipo?"}</strong>
        <p>
          {esDueno
            ? "Sumá jugadores al plantel y la ficha se completa sola. El escudo se activa con Equipo Pro."
            : "Creá la ficha de tu club y compartila igual que esta. Es gratis: nombre, sigla, barrio y plantel."}
        </p>
        <Link href={esDueno ? "/app?start=squad" : "/app?start=squad"}>
          <ShieldPlus size={15} />
          {esDueno ? "Completar mi equipo" : "Crear mi equipo gratis"}
        </Link>
      </section>

      <p className="professor-public__zona">
        Fulbito Arena · Torneos y amistosos de futbol barrial. Esta ficha es publica y la puede ver
        cualquiera que tenga el enlace.
      </p>

      <script
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "SportsTeam",
            name: equipo.name,
            alternateName: equipo.short_name,
            url: `${siteUrl}/e/${equipo.slug}`,
            ...(equipo.neighborhood ? { areaServed: equipo.neighborhood } : {}),
            ...(equipo.founded_year ? { foundingDate: String(equipo.founded_year) } : {}),
            ...(plantel.length
              ? {
                  athlete: plantel.map((jugador) => ({
                    "@type": "Person",
                    name: jugador.display_name
                  }))
                }
              : {})
          })
        }}
        type="application/ld+json"
      />
    </main>
  );
}
