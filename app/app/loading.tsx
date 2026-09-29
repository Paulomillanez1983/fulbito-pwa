/**
 * Lo que se ve mientras el servidor arma la pantalla de la app.
 *
 * POR QUE EXISTE
 *
 * Medido en un telefono real con la sesion abierta: el HTML de `/app` tardaba 3,3 segundos en empezar
 * a llegar (6,7 en la primera apertura del dia). En ese rato, el que abria la app no veia NADA: el
 * servidor resuelve la sesion y trae los datos del club antes de mandar una sola letra, y una pantalla
 * en blanco durante tres segundos se lee como "se colgo".
 *
 * Con este archivo, la pantalla de carga viaja en el primer envio y el contenido real llega despues en
 * streaming. Se ve algo al instante en vez de nada: es la misma app, en esqueleto.
 *
 * POR QUE UN ESQUELETO Y NO UN SPINNER
 *
 * Es la misma decision que ya esta tomada en `app/v/[slug]/loading.tsx`: un esqueleto con la FORMA de
 * lo que va a venir se lee como "esto esta cargando" y, al reservar el espacio, cuando llegan los datos
 * no salta nada de lugar. Un spinner centrado se lee como "no se sabe que esta pasando".
 *
 * NO AGREGA NADA NUEVO: reusa `.game-app-shell` y `.game-screen` (que ya visten la app) y los bloques
 * de `.venue-skeleton`, que ya vienen cargados en esta ruta desde `venue-ui.css`. No hay CSS nuevo, no
 * hay JavaScript (es un componente de servidor) y no toca la logica de la pantalla: es un archivo
 * aparte que Next dibuja mientras `page.tsx` termina. Si se borrara, todo seguiria funcionando igual,
 * solo que con la espera en blanco de antes.
 */
export default function CargandoApp() {
  return (
    <div className="game-app-shell">
      {/* `aria-busy` avisa a los lectores de pantalla que el contenido todavia no esta, y el
          `aria-label` dice que se esta cargando. Sin esto, quien no ve la pantalla escucha silencio. */}
      <main aria-busy="true" aria-label="Cargando tu club" className="game-screen">
        <div className="venue-skeleton">
          <div className="venue-skeleton__bloque venue-skeleton__bloque--titulo" />
          <div className="venue-skeleton__bloque venue-skeleton__bloque--linea" />
          <div className="venue-skeleton__bloque venue-skeleton__bloque--portada" />
          <div className="venue-skeleton__fila">
            <div className="venue-skeleton__bloque venue-skeleton__bloque--caja" />
            <div className="venue-skeleton__bloque venue-skeleton__bloque--caja" />
          </div>
        </div>
      </main>
    </div>
  );
}
