import type { FriendlyWatch } from "@/lib/friendly-watch";

/**
 * El bloque "Ver el partido" del enlace compartido de un amistoso.
 *
 * Es lo primero que busca el que recibe el link por WhatsApp: donde se mira. El boton abre en
 * pestaña nueva para no sacarlo de la pagina que acaba de abrir, y cambia de texto segun lo que
 * decide `friendlyWatchPlan` (al aire, falta, ya termino).
 */
export function FriendlyWatchBlock({ watch }: { watch: FriendlyWatch }) {
  return (
    <section className="friendly-watch" data-stage={watch.stage}>
      <span className="friendly-watch__kicker">{watch.kicker}</span>
      <strong className="friendly-watch__headline">{watch.headline}</strong>
      <p className="friendly-watch__detail">{watch.detail}</p>
      <a className="friendly-watch__cta" href={watch.ctaUrl} rel="noreferrer" target="_blank">{watch.ctaLabel}</a>
    </section>
  );
}
