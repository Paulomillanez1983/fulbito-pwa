import type { Metadata, Viewport } from "next";
import type { ComponentProps, ReactNode } from "react";
import { PermissionsOnboarding } from "@/components/permissions-onboarding";
import { ServiceWorkerRegister } from "@/components/service-worker-register";
import "./critical.css";
import "./permisos.css";

const siteUrl = "https://fulbitoarena.com.ar";
const impactVerificationMeta = {
  name: "impact-site-verification",
  value: "f568ed37-fbe5-45d3-925d-1963e2297e1c",
  content: "f568ed37-fbe5-45d3-925d-1963e2297e1c"
} as ComponentProps<"meta"> & { value: string };

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: "Fulbito Arena | Torneos barriales con experiencia de juego",
  description: "PWA premium para torneos barriales con Google Login, roles, canchas, equipos, fixture, tabla y resultados validados.",
  applicationName: "Fulbito Arena",
  manifest: "/manifest.webmanifest",
  openGraph: {
    type: "website",
    url: siteUrl,
    siteName: "Fulbito Arena",
    title: "Fulbito Arena | El barrio entra en modo torneo",
    description: "Roles, canchas, equipos, fixture, tabla, grupos, eliminatorias y resultado oficial validado.",
    images: [
      {
        // La tarjeta la genera `scripts/generate-og-card.mjs` con los activos reales de la app (su
        // icono, su nombre y su paleta). Cuando se cambia, va con nombre nuevo: WhatsApp y las demas
        // redes guardan la vista previa por direccion, y con el mismo nombre siguen mostrando la
        // vieja. El `-v2` es el cambio de `fulbito-pwa.vercel.app` al dominio propio.
        url: "/og-fulbito-arena-v2.jpg",
        width: 1200,
        height: 630,
        alt: "Fulbito Arena, la app de torneos barriales: fixture, tabla, canchas, equipos y tiendas."
      }
    ]
  },
  twitter: {
    card: "summary_large_image",
    title: "Fulbito Arena | El barrio entra en modo torneo",
    description: "PWA con Google Login, roles, canchas, equipos, fixture, tabla y resultados validados.",
    images: ["/og-fulbito-arena-v2.jpg"]
  },
  icons: {
    icon: "/assets/icon.svg",
    apple: "/assets/icon-192.png"
  }
};

export const viewport: Viewport = {
  themeColor: "#05070d",
  width: "device-width",
  initialScale: 1
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="es">
      <head>
        <meta {...impactVerificationMeta} />
      </head>
      <body>
        <PermissionsOnboarding />
        {children}
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
