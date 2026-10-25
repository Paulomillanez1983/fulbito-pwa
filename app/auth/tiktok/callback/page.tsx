import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Conexión con TikTok · Fulbito",
  robots: { index: false, follow: false }
};

/* La página existe para que la Redirect URI registrada en TikTok devuelva 200. Una redirect que
   da 404 es motivo habitual de rechazo en la revisión de la app.
   No muestra el código de autorización: es de un solo uso, pero no tiene por qué quedar a la vista. */
export const dynamic = "force-dynamic";

export default async function TikTokCallbackPage({
  searchParams
}: {
  searchParams?: Promise<{ error?: string; error_description?: string }>;
}) {
  const params = (await searchParams) ?? {};
  const fallo = Boolean(params.error);

  return (
    <main
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#0b1f16",
        color: "#ffffff",
        fontFamily:
          "system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
        padding: "24px"
      }}
    >
      <section
        style={{
          maxWidth: "520px",
          width: "100%",
          background: "rgba(255,255,255,0.06)",
          border: "1px solid rgba(255,255,255,0.14)",
          borderRadius: "18px",
          padding: "32px"
        }}
      >
        <p
          style={{
            margin: 0,
            fontSize: "12px",
            letterSpacing: "0.18em",
            textTransform: "uppercase",
            color: "#ffd23f"
          }}
        >
          Fulbito Arena
        </p>

        <h1 style={{ margin: "14px 0 10px", fontSize: "26px", lineHeight: 1.2 }}>
          {fallo ? "No se pudo conectar con TikTok" : "Conexión con TikTok recibida"}
        </h1>

        <p style={{ margin: 0, fontSize: "15px", lineHeight: 1.6, opacity: 0.85 }}>
          {fallo
            ? params.error_description ??
              "TikTok devolvió un error al autorizar la aplicación. Podés cerrar esta ventana y volver a intentarlo."
            : "La autorización llegó correctamente. Ya podés cerrar esta ventana: el motor termina la conexión solo."}
        </p>

        <p style={{ margin: "26px 0 0", fontSize: "13px", opacity: 0.55 }}>
          Esta página no guarda datos. Si llegaste acá por error, podés cerrarla.
        </p>
      </section>
    </main>
  );
}
