import type { Metadata } from "next";
import { after } from "next/server";

import { InviteLandingRedirect, hrefDeInvitacion } from "@/components/invite-landing-redirect";
import { calentarVistaPrevia, paginaDeInvitacion } from "@/lib/calentar-vista-previa";
import { getInvitePreview, mensajeDeCupoCompleto, tituloDeCupoCompleto } from "@/lib/invite-preview";
import { siteUrl } from "@/lib/site";

type InvitePageProps = {
  params: Promise<{ code: string }>;
};

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function generateMetadata({ params }: InvitePageProps): Promise<Metadata> {
  const { code } = await params;
  const preview = await getInvitePreview(code);
  const image = {
    url: preview.ogImageUrl,
    width: 1200,
    height: 630,
    alt: `${preview.targetName} en ${preview.brandLabel}`
  };

  return {
    metadataBase: new URL(siteUrl),
    title: preview.title,
    description: preview.description,
    alternates: {
      canonical: preview.publicUrl
    },
    robots: {
      index: false,
      follow: false
    },
    openGraph: {
      type: "website",
      url: preview.publicUrl,
      siteName: preview.brandLabel,
      title: preview.title,
      description: preview.description,
      images: [image]
    },
    twitter: {
      card: "summary_large_image",
      title: preview.title,
      description: preview.description,
      images: [preview.ogImageUrl]
    },
    other: {
      "og:image:secure_url": preview.ogImageUrl,
      "og:image:type": preview.imageType,
      "twitter:image:alt": image.alt
    }
  };
}

export default async function InvitePage({ params }: InvitePageProps) {
  const { code } = await params;
  const preview = await getInvitePreview(code);

  /*
    ---------------------------------------------------------------------------
    EL ESTADO TERMINAL CUANDO LA COPA O EL PLANTEL YA ESTAN COMPLETOS (16/10/2026)
    ---------------------------------------------------------------------------

    POR QUE ACA Y QUE MUESTRA. El dueno lo pidio con estas palabras: "solamente van a poder jugar los 8
    primeros que se inscriban y paguen. Entonces, no podemos recibir mas de 8 invitaciones... Cuando el cupo
    esta lleno, la invitacion abierta tiene que mostrar un estado TERMINAL claro". El enlace se reparte a mil
    y esta bien -lo que se limita es la ACEPTACION, no el envio-, asi que lo que hay que cortar es este paso:
    la pantalla que abre la invitacion.

    DE DONDE SALE. `getInvitePreview` ya trae el estado de cupo resuelto por la base (`cupo_de_la_invitacion`,
    fuente unica del cupo). Si no se pudo leer, `preview.cupo` no viene y esto no se dibuja: la pantalla
    queda EXACTAMENTE como hoy (ver la degradacion en `lib/invite-preview.ts`).

    REUSA LA RAMA QUE YA EXISTIA, NO DISENA UNA NUEVA. Los mismos dos lugares -la placa y el boton- ya
    distinguian "invitacion que sirve" de "invitacion que no sirve" (el `preview.valid` del boton). Aca se usa
    ese mismo corte: cuando no hay lugar, la placa NO es un enlace, no hay boton de aceptar, y el titular y el
    texto dicen el estado terminal con los NUMEROS REALES ("Esta copa ya completo sus 8 equipos"). No se
    agrega CSS ni estructura: se ocupa el `h1`/`p` de siempre -por eso los titulos se calculan abajo-.

    SE EVALUA AL ABRIR. Es una pagina `force-dynamic`: cada apertura vuelve a preguntar. Si el cupo se llena
    mientras alguien la tiene abierta, alcanza con que se reevalue al abrir y con el corte de la aceptacion
    (el trigger de la base), como pidio el dueno.
  */
  const cupoTerminal = preview.cupo && !preview.cupo.hayLugar ? preview.cupo : null;

  /*
    DEJAR LA PLACA LISTA PARA CUANDO SE COMPARTA (el porque largo esta en la pagina del amistoso).

    Aca importa mas todavia: este enlace es el que se manda a los grupos, y la primera vez que alguien
    pide su placa cuesta 2,0 a 2,3 segundos contra 80 a 235 milisegundos de las siguientes. Va en
    `after()` para que no le sume nada a la pantalla.
  */
  after(() => calentarVistaPrevia(paginaDeInvitacion(code)));

  return (
    <main className="invite-landing">
      <section className="invite-landing__hero">
        {/*
          LA PLACA TAMBIEN SE TOCA (10/10/2026). La imagen trae adentro un boton dibujado que dice "Abrir
          Invitacion"; es parte de la ilustracion y no se puede apretar. Quien la tocaba -y es lo primero
          que aparece, tambien en el mensaje de WhatsApp- se quedaba esperando: parecia que la invitacion
          no funcionaba. Ahora la placa entera lleva al mismo lugar que el boton de abajo.
        */}
        {/*
          LA PLACA SOLO LLEVA A ALGUN LADO SI TODAVIA ENTRA ALGUIEN (16/10/2026).

          La placa es un enlace desde el 10/10/2026 porque quien tocaba el boton dibujado en la ilustracion
          esperaba entrar y el boton no era tocable. Ese mismo atajo es el que hay que CORTAR cuando la copa o
          el plantel ya estan completos: dejar la placa clickeable seria ofrecer la entrada que se acaba de
          cerrar. Con el cupo lleno queda la misma placa, sin enlace.
        */}
        {cupoTerminal ? (
          <div className="invite-landing__media">
            <img alt="" src={preview.ogImageUrl} />
          </div>
        ) : (
          <a
            aria-label="Entrar a la invitacion"
            className="invite-landing__media"
            href={hrefDeInvitacion(preview.code)}
          >
            <img alt="" src={preview.ogImageUrl} />
          </a>
        )}
        <div className="invite-landing__copy">
          <span>{preview.brandLabel}</span>
          {/* El titular y el texto son los de siempre; con el cupo lleno dicen el estado terminal. */}
          <h1>{cupoTerminal ? tituloDeCupoCompleto(cupoTerminal) : preview.title}</h1>
          <p>{cupoTerminal ? mensajeDeCupoCompleto(cupoTerminal) : preview.description}</p>
          {/* SIN BOTON DE ACEPTAR: no se ofrece entrar a algo que ya no tiene lugar. */}
          {cupoTerminal ? null : (
            <InviteLandingRedirect code={preview.code} label={preview.valid ? "Entrar a la invitacion" : "Abrir Fulbito"} />
          )}
        </div>
      </section>
    </main>
  );
}
