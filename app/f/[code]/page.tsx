import type { Metadata } from "next";
import { after } from "next/server";

import { FriendlyLandingRedirect } from "@/components/friendly-landing-redirect";
import { FriendlyWatchBlock } from "@/components/friendly-watch-block";
import { calentarVistaPrevia, paginaDeAmistoso } from "@/lib/calentar-vista-previa";
import { getFriendlyPreview } from "@/lib/friendly-preview";
import { getFriendlyWatch } from "@/lib/friendly-watch-server";
import { siteUrl } from "@/lib/site";

type FriendlyPageProps = {
  params: Promise<{ code: string }>;
};

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function generateMetadata({ params }: FriendlyPageProps): Promise<Metadata> {
  const { code } = await params;
  const preview = await getFriendlyPreview(code);
  const image = {
    url: preview.ogImageUrl,
    width: 1200,
    height: 630,
    alt: `${preview.targetName} invita un amistoso en ${preview.brandLabel}`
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

export default async function FriendlyPage({ params }: FriendlyPageProps) {
  const { code } = await params;
  const preview = await getFriendlyPreview(code);

  /*
    DEJAR LA PLACA LISTA PARA CUANDO SE COMPARTA.

    Medido el 06/10/2026: la PRIMERA vez que alguien pide la placa de un enlace son 2,0 a 2,3 segundos, y
    las siguientes 80 a 235 milisegundos. Y el rastreador de WhatsApp mira cada enlace UNA sola vez: si le
    toca la primera, la persona ve la vista previa tarde o no la ve. El organizador abre este enlace
    antes de compartirlo, asi que este es el momento de dejarla lista.

    Va en `after()`: corre DESPUES de mandar la respuesta, no le suma ni un milisegundo a la pantalla, y
    no puede romperla -`calentarVistaPrevia` no tira nunca y tiene tope de tiempo propio-.
  */
  after(() => calentarVistaPrevia(paginaDeAmistoso(code)));
  /**
   * El enlace que se comparte tiene que servir para VER el partido.
   *
   * El bloque solo tiene sentido cuando hay partido: un amistoso sin rival todavia no se juega y su
   * enlace es una invitacion a aceptar el desafio, no una funcion.
   */
  const watch = preview.valid && preview.awayTeamName
    ? await getFriendlyWatch(preview.matchId, preview.scheduledAt, preview.status)
    : null;

  return (
    <main className="invite-landing invite-landing--friendly">
      <section className="invite-landing__hero">
        <div className="invite-landing__media">
          <img alt="" src={preview.ogImageUrl} />
        </div>
        <div className="invite-landing__copy">
          <span>Modo amistoso / {preview.brandLabel}</span>
          <h1>{preview.title}</h1>
          <p>{preview.description}</p>
          {watch ? <FriendlyWatchBlock watch={watch} /> : null}
          {/*
            Con un partido para mirar, la pagina NO se manda sola a la app: el que abre el enlace
            tiene que llegar a ver el boton del canal de Fulbito TV, que es donde entran a mirar y a
            suscribirse. Antes se redirigia a los 650 ms y ese boton no se veia nunca. Entrar a la
            app queda como boton.
            Sin partido (invitacion a jugar, enlace roto) se mantiene el ingreso directo: ahi lo que
            hay que hacer es aceptar el desafio, no mirar.
          */}
          <FriendlyLandingRedirect
            code={preview.code}
            label={preview.ctaLabel}
            autoRedirect={!watch}
          />
        </div>
      </section>
    </main>
  );
}
