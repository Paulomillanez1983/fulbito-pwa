"use client";

/**
 * LA ULTIMA RED (20/10/2026).
 *
 * `error.tsx` cubre los errores de una pantalla, pero no los del layout raiz: si falla el layout,
 * el boundary de la pantalla nunca llega a dibujarse. Para ese caso Next pide este archivo, que
 * reemplaza al `<html>` entero.
 *
 * Por eso no puede usar el modulo de estilos con `className` y confiar en el CSS de la app: si el
 * layout raiz fallo, la hoja de estilos puede no haber cargado. Los estilos van inline, chicos y a
 * prueba de todo. El boton recarga la pagina entera, que es la unica accion que tiene sentido
 * cuando lo que se rompio es el armazon.
 */
export default function ErrorGlobal({
  error,
  reset
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="es">
      <body
        style={{
          margin: 0,
          minHeight: "100dvh",
          display: "grid",
          placeItems: "center",
          padding: 24,
          background: "#05070d",
          color: "#f8f3e6",
          fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
          textAlign: "center"
        }}
      >
        <div style={{ maxWidth: 380, display: "grid", gap: 10, justifyItems: "center" }}>
          <span aria-hidden="true" style={{ fontSize: 30 }}>
            ⚽
          </span>
          <h1 style={{ margin: 0, fontSize: "1.3rem", fontWeight: 800, lineHeight: 1.25 }}>
            Fulbito Arena no pudo abrir
          </h1>
          <p style={{ margin: 0, color: "#9ca9bd", fontSize: ".9rem", lineHeight: 1.5 }}>
            Fue un problema al cargar la aplicación, no algo que hayas hecho vos. Probá de nuevo.
          </p>
          <button
            onClick={reset}
            style={{
              marginTop: 10,
              minHeight: 48,
              width: "100%",
              maxWidth: 320,
              border: 0,
              borderRadius: 13,
              background: "linear-gradient(180deg, #ffd66d, #e9b73f)",
              color: "#14200f",
              fontSize: ".92rem",
              fontWeight: 800,
              cursor: "pointer"
            }}
            type="button"
          >
            Reintentar
          </button>
          {error.digest ? (
            <p style={{ margin: 0, color: "#6f7c90", fontSize: ".68rem", wordBreak: "break-all" }}>
              Referencia: {error.digest}
            </p>
          ) : null}
        </div>
      </body>
    </html>
  );
}
