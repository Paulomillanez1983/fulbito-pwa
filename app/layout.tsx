import type { Metadata, Viewport } from "next";
import type { ComponentProps, ReactNode } from "react";
import { AppUpdateAlert } from "@/components/app-update-alert";
import { PermissionsOnboarding } from "@/components/permissions-onboarding";
import { ServiceWorkerRegister } from "@/components/service-worker-register";
import { versionDelCodigo } from "@/lib/version";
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
  /* El titulo y la descripcion NO describen como esta hecha la app: describen lo que la persona
     busca. "PWA premium con Google Login y roles" es vocabulario de adentro; nadie escribe eso en
     Google. Lo que se busca es cancha y torneo. */
  title: "Fulbito Arena | Canchas de fútbol y torneos barriales",
  description:
    "Encontrá canchas de fútbol 5, 7 y 11 cerca tuyo, reservá el turno y seguí los torneos del barrio con fixture, tabla y resultados en vivo.",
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

/*
  viewportFit: "cover" - LA APP PINTA DE BORDE A BORDE (10/10/2026).

  El dueño lo reportó así: "arriba de la barra inferior tiene como un margen negro" y "queda muy arriba".
  No era el CSS: era este objeto. SIN `viewportFit: "cover"`, el navegador le RESERVA franjas al sistema
  (la barra de estado arriba y la de gestos abajo) y la app NO puede pintar ahí: eso es la banda negra de
  los bordes. Es el mismo motivo por el que `env(safe-area-inset-*)` valía 0 -el navegador no reporta un
  recorte que él ya está reservando-, así que las compensaciones que YA usan esas variables no hacían nada.
  Con `cover` el viewport es la pantalla entera, la app pinta detrás de las dos barras y los insets pasan a
  tener su valor real, que es lo que aprovechan las reglas de `app/globals.css` con `max(...)`.
*/
export const viewport: Viewport = {
  themeColor: "#05070d",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover"
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="es">
      <head>
        <meta {...impactVerificationMeta} />
        {/*
          LA VERSION QUE TIENE ESTE HTML.

          Va con el HTML -y por lo tanto tambien con el HTML guardado por el service worker-, asi que dice
          la version que de verdad se cargo en el telefono. El aviso de "hay una version nueva" la compara
          con la que contesta el servidor: si son distintas, hay algo para actualizar (ver
          `components/app-update-alert.tsx`).
        */}
        <meta content={versionDelCodigo()} name="fulbito-version" />
      </head>
      <body>
        <PermissionsOnboarding />
        {children}
        <ServiceWorkerRegister />
        {/*
          El aviso de "hay una version nueva". Va en el layout porque es de toda la app: cuando publicamos
          algo, el telefono con la version vieja se entera solo y ofrece actualizarse con un boton. Se
          excluye la pantalla de transmision (ver el componente).
        */}
        <AppUpdateAlert />
      </body>
    </html>
  );
}
