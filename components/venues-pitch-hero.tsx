"use client";

/**
 * EL ENCABEZADO DE LA PANTALLA DE CANCHAS.
 *
 * QUE ESTABA MAL
 *
 * Tenia cuatro "botones" —Buscar canchas, Mira fotos, Consulta por WhatsApp, Registra tu sede— que
 * eran `<span>`: parecian acciones y no hacian nada. Cuatro promesas falsas juntas es lo que hacia que
 * el banner se viera cargado, y ademas ponia al usuario a tocar cosas que no responden. Un elemento
 * que parece un boton y no lo es es peor que no tenerlo: enseña que la pantalla no responde.
 *
 * Encima competia con la pantalla: el titulo "CANCHAS" en mayusculas enormes, encimado sobre el dibujo
 * de la cancha, y debajo el buscador de verdad y las canchas de verdad. Como encabezado de un
 * DIRECTORIO no funciona: lo que se viene a hacer es buscar, y el banner se ponia en el medio.
 *
 * QUE HACE AHORA
 *
 * Un encabezado chico, en el mismo lugar de siempre, que dice de que es la pantalla y que se puede
 * hacer. Nada mas:
 *
 *   - una linea fina de contexto ("Canchas"),
 *   - el titulo en lenguaje humano —"Encontra donde jugar", no "CANCHAS"—,
 *   - una linea que explica el valor concreto: barrio, precio y WhatsApp.
 *
 * El dibujo de la cancha queda como marca de agua muy tenue al costado: da identidad sin competir con
 * el texto y sin parecer una imagen que no carga.
 *
 * SE MANTIENE EL NOMBRE DEL COMPONENTE a proposito. Las cuatro acciones que se sacaron no se perdieron:
 * buscar esta en el buscador de abajo, que SI funciona; las fotos y el WhatsApp estan en cada ficha; y
 * registrar una sede esta en la zona del dueño, con un boton de verdad.
 */
export function VenuesPitchHero() {
  return (
    <header className="venues-pitch-hero">
      <div aria-hidden="true" className="venues-pitch-hero__field">
        <span className="venues-pitch-hero__circle" />
        <span className="venues-pitch-hero__midline" />
      </div>

      <div className="venues-pitch-hero__texto">
        <span className="venues-pitch-hero__kicker">Canchas</span>
        <h1>Encontrá dónde jugar</h1>
        <p>Buscá por barrio, mirá el precio y escribile a la cancha por WhatsApp.</p>
      </div>
    </header>
  );
}
