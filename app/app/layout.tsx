import "../globals.css";
import "../ui-modern.css";
import "./torneo-menu.css";
/* La interfaz de canchas (directorio, filtros, panel del mapa) entra por la misma puerta que
   `torneo-menu.css`: despues de globals.css, para ganar por orden de cascada. */
import "../venue-ui.css";
/* Lo propio del club: el selector de categoria del formulario de equipo. Va al final por el mismo
   motivo que las otras dos —gana por orden de cascada— y es una hoja chica, no un panel entero: el
   panel del club vive en su propia ruta (`/club`), fuera de la app, para no cargarle a todos una
   pantalla que mira quien tiene un club. */
import "../club-ui.css";
import type { ReactNode } from "react";

export default function AppExperienceLayout({ children }: { children: ReactNode }) {
  return (
    <>
      {/*
        NAVEGACION INSTANTANEA HACIA LA FICHA DE LA CANCHA.

        Reglas de especulacion: el navegador ADELANTA la descarga de la ficha cuando el usuario esta por
        tocar el enlace. El efecto se siente al instante —la ficha abre sin espera— y es lo que mas se
        nota en una app que se usa con el pulgar y con datos moviles.

        DOS DECISIONES QUE IMPORTAN:

        1. Solo `/v/*`, o sea solo las fichas. No se adivina el resto de la app: cada prefetch gasta
           datos del usuario y bateria, y hacerlo de mas es cobrarle al que tiene menos.
        2. `eagerness: "moderate"`. Significa "cuando el puntero o el dedo se acercan", NO "cuando la
           pagina carga". Con `eager` se bajarian fichas que nadie va a abrir; con `conservative` casi
           nunca llegaria a tiempo. `moderate` es el punto donde no se desperdicia ni se llega tarde.

        Es una mejora PURA: los navegadores que no entienden el `<script>` lo ignoran (Safari y Firefox
        hoy) y la navegacion sigue funcionando igual, un poco mas lenta. No hay nada que se rompa.
      */}
      <script
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            prefetch: [
              { source: "document", where: { href_matches: "/v/*" }, eagerness: "moderate" }
            ]
          })
        }}
        type="speculationrules"
      />
      {children}
    </>
  );
}
