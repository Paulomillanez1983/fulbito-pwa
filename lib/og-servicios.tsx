/**
 * LOS SERVICIOS, IGUALES EN TODAS LAS PIEZAS.
 *
 * Antes cada placa los resolvia por su cuenta y terminaron distintas: la historia mostraba
 * tres de cuatro, el post de X dos, y el feed de Facebook ninguno. Para el dueno eso es peor
 * que no tener placas: comparte una pieza donde su cancha parece no tener tercer tiempo.
 *
 * Ahora las cuatro piezas (historia, feed, post y la vista previa del enlace) usan esta
 * funcion, con el tamano como unico parametro. Se muestran TODOS los servicios y, si no
 * entran en una linea, bajan a la siguiente: preferimos dos lineas de chips a esconder
 * justo lo que diferencia a la cancha.
 */

type Opciones = {
  fontSize?: number;
  padding?: string;
  gap?: number;
  /* La vista previa del enlace cae sobre pasto claro: ahi la pastilla clara se lava y las
     palabras parecen flotar. Con fondo oscuro se leen desde la miniatura del chat. */
  fondo?: string;
};

export function chipsDeServicios(servicios: string[], opciones: Opciones = {}) {
  const { fontSize = 22, padding = "8px 16px", gap = 10, fondo = "rgba(255,255,255,.16)" } = opciones;
  if (!servicios.length) return null;

  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap, maxWidth: "100%" }}>
      {servicios.map((servicio) => (
        <div
          key={servicio}
          style={{
            display: "flex",
            background: fondo,
            color: "#ffffff",
            padding,
            borderRadius: 999,
            fontSize,
            fontWeight: 700,
            whiteSpace: "nowrap"
          }}
        >
          {servicio}
        </div>
      ))}
    </div>
  );
}
