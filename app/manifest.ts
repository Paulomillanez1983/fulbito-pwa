import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Fulbito Arena",
    short_name: "Fulbito",
    description: "Torneos barriales con roles, canchas, fixture, tabla y resultados validados.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#05070d",
    theme_color: "#05070d",
    // "any": la app instalada ya no queda clavada en vertical. Cuando el telefono se gira, la
    // pantalla gira con el (antes `portrait-primary` la dejaba fija y el telefono parecia trabado).
    orientation: "any",
    categories: ["sports", "productivity"],
    icons: [
      {
        src: "/assets/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "maskable"
      },
      {
        src: "/assets/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable"
      }
    ],
    // Lo que muestra el dialogo de instalacion de Android. Apuntaba a dos maquetas con otro
    // logo y pantallas que no existen en la app: las mismas que se veian al recibir el enlace.
    // Ahora es la tarjeta de la app real, la misma que se comparte.
    screenshots: [
      {
        src: "/og-fulbito-arena-v2.jpg",
        sizes: "1200x630",
        type: "image/jpeg",
        form_factor: "wide",
        label: "Fulbito Arena: torneos barriales con fixture, tabla, canchas y tiendas"
      }
    ],
    shortcuts: [
      {
        name: "Fixture",
        short_name: "Fixture",
        description: "Abrir calendario de partidos",
        url: "/#fixture",
        icons: [{ src: "/assets/icon-192.png", sizes: "192x192", type: "image/png" }]
      },
      {
        name: "Tabla",
        short_name: "Tabla",
        description: "Abrir clasificacion",
        url: "/#tabla",
        icons: [{ src: "/assets/icon-192.png", sizes: "192x192", type: "image/png" }]
      },
      {
        name: "Panel admin",
        short_name: "Panel",
        description: "Abrir el panel de administracion",
        url: "/admin",
        icons: [{ src: "/assets/icon-192.png", sizes: "192x192", type: "image/png" }]
      }
    ]
  };
}
