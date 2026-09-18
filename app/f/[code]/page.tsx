import type { Metadata } from "next";
import { FriendlyLandingRedirect } from "@/components/friendly-landing-redirect";
import { getFriendlyPreview } from "@/lib/friendly-preview";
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
          <FriendlyLandingRedirect code={preview.code} label={preview.ctaLabel} />
        </div>
      </section>
    </main>
  );
}
