import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, AtSign, BadgeCheck, Download, GraduationCap, MapPin, MessageCircle } from "lucide-react";
import { CalentarVistaPrevia } from "@/components/calentar-vista-previa";
import { ProfessorOwnMap } from "@/components/professor-own-map";
import { ShareProfileButton } from "@/components/share-profile-button";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { professorInitials, professorKindLabel, professorPhotoUrl, professorWhatsAppLink } from "@/lib/professors";
import {
  cargarProfesorPublico,
  descripcionDe,
  disciplinasDe,
  enlaceMapsDe,
  tituloDe,
  ubicacionPublica
} from "@/lib/professor-public";

/**
 * La ficha publica de un profe, club, escuela o federacion.
 *
 * POR QUE EXISTE. Hasta ahora la unica forma de que alguien encontrara a un profe era entrar a
 * Fulbito y buscarlo. Esta pagina es lo contrario: es el profe el que lleva gente a Fulbito. El
 * enlace se pega en un estado de WhatsApp, en la bio de Instagram, en el grupo del club, y el que
 * lo abre ve quien es, donde da las clases, el mapa del barrio y un boton para escribirle. Sin
 * cuenta, sin instalar nada, sin intermediarios.
 *
 * Y ahi esta el punto: EL MAPA SE LLENA CUANDO CADA PROFE COMPARTE SU FICHA. Cargar el directorio
 * a mano no escala y ademas no se puede: los datos de negocios de Google no se pueden copiar
 * (terminos de Google Maps Platform, 3.2.3.a.iii). El crecimiento tiene que venir de los propios
 * profes, y para eso hace falta que compartir su ficha les sirva a ellos, no a nosotros.
 *
 * COMO SE ABRE EN WHATSAPP. El enlace no puede depender de JavaScript: cuando alguien pega la URL
 * en WhatsApp, WhatsApp no ejecuta la app, lee el HTML. Por eso esta carpeta tiene tambien
 * `opengraph-image.tsx`, que dibuja la placa con la marca, el nombre y la foto. El titulo es el
 * nombre del profe y no "Fulbito Arena": lo que tiene que leer el que recibe el mensaje es a quien
 * le estan pasando.
 */

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const { profesor } = await cargarProfesorPublico(slug);
  if (!profesor) {
    return { title: "Ficha no encontrada | Fulbito Arena", robots: { index: false } };
  }

  const titulo = tituloDe(profesor);
  const descripcion = descripcionDe(profesor);

  /* Sin `images` a proposito: la tarjeta la aporta `opengraph-image.tsx`, que esta al lado. Si se
     declarara una imagen aca, pisaria a la placa con la marca y el enlace compartido volveria a
     mostrar la foto pelada del profe. */
  return {
    title: `${titulo} | Fulbito Arena`,
    description: descripcion,
    openGraph: { title: titulo, description: descripcion, type: "profile" },
    twitter: { card: "summary_large_image", title: titulo, description: descripcion }
  };
}

export default async function ProfesorPublicoPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { profesor, configurado } = await cargarProfesorPublico(slug);

  if (!configurado) {
    return (
      <main className="professor-public">
        <div className="professor-public__aviso">
          <strong>Todavia no se pueden mostrar las fichas</strong>
          <p>Falta configurar la conexion con la base. Avisale a quien administra Fulbito Arena.</p>
        </div>
      </main>
    );
  }

  if (!profesor) notFound();

  const foto = professorPhotoUrl(profesor);
  const whatsapp = professorWhatsAppLink(profesor.phone, profesor.name, profesor.kind, profesor.disciplines);
  const disciplinas = disciplinasDe(profesor);
  const tipo = professorKindLabel(profesor.kind);

  /* El mapa NO usa la coordenada cruda: usa la que corresponde mostrarle al publico. Un club o una
     federacion se muestran exactos (que los encuentren es el punto); una persona se muestra a
     ~1 km, porque su domicilio exacto en una pagina indexable es su domicilio. Ver
     `ubicacionPublica` en lib/professor-public.ts. */
  const ubicacion = ubicacionPublica(profesor);
  const profesorEnMapa = ubicacion
    ? { ...profesor, latitude: ubicacion.latitude, longitude: ubicacion.longitude }
    : profesor;

  /*
   * ¿ESTA MIRANDO EL DUEÑO O UN VISITANTE?
   *
   * El bloque de la placa dice "Tu placa para el estado" y ofrece Descargar: esta escrito para el
   * profe, no para el que llega. Pero la pagina es publica —se comparte por WhatsApp, y tambien se
   * cae aca desde el mapa— y lo veia todo el mundo: a un visitante le aparecia como propia la placa
   * de otra persona, y podia bajarsela. Se muestra unicamente cuando quien mira es el dueño.
   *
   * Compartir la ficha (el boton de arriba) SI queda para todos: compartir es justamente lo que
   * tiene que poder hacer cualquiera.
   */
  const supabase = await createSupabaseServerClient();
  const sesion = supabase ? (await supabase.auth.getUser()).data : null;
  const esDueno = Boolean(sesion?.user && profesor.owner_id && sesion.user.id === profesor.owner_id);

  return (
    <main className="professor-public">
      <header className="professor-public__barra">
        <Link className="professor-public__volver" href="/app?start=professors">
          <ArrowLeft size={16} />
          Fulbito Arena
        </Link>
        {/* El que abre la ficha puede ser un cliente o el propio profe pasandose la suya de vuelta.
            El texto es neutro por eso: sirve para los dos sin mentirle a ninguno. */}
        <ShareProfileButton nombre={profesor.name} rol={tipo} slug={profesor.slug} />
      </header>

      {/* Calienta la placa de ESTA ficha (lee su propia `og:image`) para que la vista previa ya este
          hecha cuando este enlace entre en WhatsApp. Ver `components/calentar-vista-previa.tsx`. */}
      <CalentarVistaPrevia />

      <section className="professor-public__ficha">
        <span
          className={`professor-public__foto${foto ? "" : " is-initials"}`}
          style={foto ? { backgroundImage: `url("${foto}")` } : undefined}
        >
          {foto ? <img alt="" src={foto} /> : professorInitials(profesor.name)}
        </span>

        <div className="professor-public__datos">
          <span className="professor-public__tipo">
            <BadgeCheck size={14} />
            {tipo}
          </span>
          <h1>{profesor.name}</h1>
          {/* El barrio es un enlace, no texto: quien busca un profe lo primero que hace despues de
              leer donde da clases es querer ver donde queda eso en un mapa. Mandarlo a buscarlo a
              mano es perderlo ahi. Abre en Google Maps, en otra pestana, sin sacarlo de la ficha. */}
          <a
            className="professor-public__barrio"
            href={enlaceMapsDe(profesor)}
            rel="noopener noreferrer"
            target="_blank"
          >
            <MapPin size={14} />
            {profesor.neighborhood}
            <span className="professor-public__barrio-cta">Ver en Maps</span>
          </a>
          {disciplinas.length ? (
            <ul className="professor-public__disciplinas">
              {disciplinas.map((disciplina) => (
                <li key={disciplina}>
                  <GraduationCap size={13} />
                  {disciplina}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </section>

      {profesor.bio ? <p className="professor-public__bio">{profesor.bio}</p> : null}

      <div className="professor-public__acciones">
        {whatsapp ? (
          <a className="professor-public__whatsapp" href={whatsapp} rel="noopener noreferrer" target="_blank">
            <MessageCircle size={18} />
            Escribir por WhatsApp
          </a>
        ) : null}
        {profesor.instagram_url ? (
          <a className="professor-public__instagram" href={profesor.instagram_url} rel="noopener noreferrer" target="_blank">
            <AtSign size={18} />
            Instagram
          </a>
        ) : null}
      </div>

      {/* La placa para el estado.
          Es la diferencia entre esperar que alguien comparta el enlace y darle al profe algo para
          publicar el mismo, hoy, en el lugar donde ya tiene a su gente. El enlace se comparte una
          vez; la placa se puede volver a subir cada vez que arranca una temporada.
          El texto explica DONDE va, porque "descargar placa" no lo dice y sin eso el boton parece
          una funcion tecnica en vez de una herramienta de trabajo. */}
      {esDueno ? (
        <section className="professor-public__placa">
          <div>
            <strong>Tu placa para el estado</strong>
            <p>Descargala y subila a tu estado de WhatsApp o a tus historias de Instagram.</p>
          </div>
          <a download={`fulbito-${profesor.slug ?? "ficha"}.png`} href={`/p/${profesor.slug ?? ""}/tarjeta-estado`}>
            <Download size={17} />
            Descargar
          </a>
        </section>
      ) : null}

      {/* El mapa va despues del contacto y no antes: quien entra por un enlace ya sabe a quien vino a
          ver, y la primera pregunta es "como le escribo", no "donde queda". El mapa responde la
          segunda: si me queda cerca o no. */}
      <ProfessorOwnMap professor={profesorEnMapa} />

      {/* Se avisa que la zona es aproximada, y se avisa por dos razones. Para el que busca, porque
          si va hasta ese punto exacto y no encuentra a nadie, el que queda mal es el profe. Y para
          el profe, que muchas veces comparte este mismo enlace: si ve su casa marcada con un pin,
          deja de compartirlo, y sin ese enlace compartido no hay directorio que crezca. */}
      {ubicacion?.aproximada ? (
        <p className="professor-public__zona">
          La zona es aproximada a propósito: la dirección exacta la coordina por WhatsApp.
        </p>
      ) : null}

      {/* El bloque de marketing va a TODO EL ANCHO.
          Adentro del ancho de lectura se lee como una tarjeta mas de la ficha; a todo el ancho se
          lee como lo que es: un aviso aparte, que no habla del profe sino de la persona que esta
          mirando. Es el pedido para profesor, escuela, club o federacion, y va al pie, que es
          adonde llega el ojo cuando ya decidio si le sirve o no. */}
      <section className="professor-public__invitacion professor-public__invitacion--full">
        <strong>¿Das clases, tenes club, escuela o federación?</strong>
        <p>Publicá tu ficha gratis y aparecé en el mapa de tu zona. Los que buscan entran por acá.</p>
        <Link href="/app?start=professors">Sumarme a Fulbito</Link>
      </section>
    </main>
  );
}
