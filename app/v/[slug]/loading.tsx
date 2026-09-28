/**
 * Lo que se ve mientras el servidor trae los datos de la cancha.
 *
 * POR QUE UN ESQUELETO Y NO UN SPINNER
 *
 * Un esqueleto con la FORMA de lo que va a venir se lee como "esto esta cargando". Un spinner centrado
 * se lee como "no se sabe que esta pasando". Y el esqueleto tiene una ventaja concreta en una ficha que
 * se abre desde un enlace de WhatsApp: la forma reserva el espacio, asi que cuando llegan los datos no
 * salta nada de lugar (nada de CLS), y el que entro no pierde el dedo de donde estaba tocando.
 *
 * Las medidas imitan las reales —portada 16/10, un titulo, dos lineas y dos cajas— para que el
 * reemplazo sea casi imperceptible. Si la forma no se pareciera, el salto seria peor que no mostrar
 * nada, que es el error clasico de los esqueletos genericos.
 *
 * Es un componente de servidor: no lleva `"use client"` ni JavaScript. Es HTML y CSS, nada mas.
 */
export default function CargandoCancha() {
  return (
    <main className="professor-public venue-public">
      <header className="professor-public__barra">
        <span className="professor-public__volver">
          <span aria-hidden="true">←</span>
          Fulbito Arena
        </span>
      </header>

      {/* `aria-busy` le avisa a los lectores de pantalla que el contenido todavia no esta, y
          `aria-label` dice que se esta cargando. Sin esto, quien no ve la pantalla escucha silencio. */}
      <div aria-busy="true" aria-label="Cargando la ficha de la cancha" className="venue-skeleton">
        <div className="venue-skeleton__bloque venue-skeleton__bloque--portada" />
        <div className="venue-skeleton__bloque venue-skeleton__bloque--titulo" />
        <div className="venue-skeleton__bloque venue-skeleton__bloque--linea" />
        <div className="venue-skeleton__fila">
          <div className="venue-skeleton__bloque venue-skeleton__bloque--caja" />
          <div className="venue-skeleton__bloque venue-skeleton__bloque--caja" />
        </div>
      </div>
    </main>
  );
}
