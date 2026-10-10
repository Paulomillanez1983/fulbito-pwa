import type { Metadata } from "next";
import { after } from "next/server";

import { InviteLandingRedirect, hrefDeInvitacion } from "@/components/invite-landing-redirect";
import { calentarVistaPrevia, paginaDeInvitacion } from "@/lib/calentar-vista-previa";
import { getInvitePreview } from "@/lib/invite-preview";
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
        <a
          aria-label="Entrar a la invitacion"
          className="invite-landing__media"
          href={hrefDeInvitacion(preview.code)}
        >
          <img alt="" src={preview.ogImageUrl} />
        </a>
        <div className="invite-landing__copy">
          <span>{preview.brandLabel}</span>
          <h1>{preview.title}</h1>
          <p>{preview.description}</p>
          <InviteLandingRedirect code={preview.code} label={preview.valid ? "Entrar a la invitacion" : "Abrir Fulbito"} />
        </div>
      </section>
    </main>
  );
}
