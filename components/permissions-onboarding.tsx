"use client";

import { useEffect, useState } from "react";
import { BellRing, Check, LoaderCircle, MapPin, X } from "lucide-react";

import { activarAvisos, avisosSoportados, estaInstalada, repararAvisos } from "@/lib/push-client";

/**
 * La primera vez: pedir los permisos, con el motivo DELANTE.
 *
 * POR QUE EXISTE
 * Los avisos vivian escondidos: habia que abrir la campanita, encontrar el boton y tocarlo.
 * La mayoria de la gente nunca lo hacia, y entonces el telefono no sonaba nunca. Un permiso
 * que se pide tarde no se da: se da cuando la persona entiende para que sirve y en el
 * momento en que empieza a usar la app.
 *
 * POR QUE PIDE DE A UNO Y CON EL MOTIVO
 * Pedir dos permisos juntos,apenas abre, es la forma mas rapida de que diga que no a los
 * dos. Aca cada uno tiene su renglon, su motivo escrito, y su boton: la persona decide de a
 * uno, y si dice que no, la app sigue funcionando igual.
 *
 * QUE NO HACE
 * No pide camara ni microfono (no usamos), y no insiste: se muestra una vez. Si dijo que no,
 * se respeta; el boton de la campanita sigue ahi para cuando cambie de opinion.
 */

const CLAVE = "fulbito:permisos-v1";

type Respuestas = { avisos?: "si" | "no"; ubicacion?: "si" | "no" };

function leerRespuestas(): Respuestas | null {
  try {
    const crudo = window.localStorage.getItem(CLAVE);
    return crudo ? (JSON.parse(crudo) as Respuestas) : null;
  } catch {
    return null;
  }
}

function guardarRespuestas(respuestas: Respuestas) {
  try {
    window.localStorage.setItem(CLAVE, JSON.stringify(respuestas));
  } catch {
    /* sin almacenamiento: se le vuelve a preguntar la proxima vez */
  }
}

export function PermissionsOnboarding() {
  const [visible, setVisible] = useState(false);
  const [avisos, setAvisos] = useState<"pendiente" | "si" | "no">("pendiente");
  const [ubicacion, setUbicacion] = useState<"pendiente" | "si" | "no">("pendiente");
  const [trabajando, setTrabajando] = useState("");
  const [mensaje, setMensaje] = useState("");

  useEffect(() => {
    // Ya respondio: no se le vuelve a preguntar.
    if (leerRespuestas()) return;
    // SOLO con la app instalada, que es cuando tiene sentido: en el navegador el permiso se
    // pide desde el boton de la campanita, con la persona ya adentro y sabiendo para que es.
    if (!estaInstalada()) return;
    // El navegador interno de Instagram o WhatsApp no puede con los avisos.
    if (!avisosSoportados()) return;

    setVisible(true);
  }, []);

  useEffect(() => {
    // La otra mitad del alta: si el permiso ya esta dado en este telefono (por ejemplo,
    // lo dio antes de entrar con Google) hay que avisarle al servidor ahora que si hay
    // sesion. Sin esto, el dispositivo quedaba sin registrar y no recibia nada nunca.
    if (!estaInstalada()) return;
    if (!avisosSoportados()) return;
    void repararAvisos();
  }, []);

  async function pedirAvisos() {
    setTrabajando("avisos");
    setMensaje("");
    const resultado = await activarAvisos();
    setTrabajando("");
    setMensaje(resultado.mensaje);
    if (resultado.estado === "activado") setAvisos("si");
    // Sin sesion el permiso igual quedo dado y el alta se completa al entrar: se marca
    // listo para no dejar un cartel amarillo por algo que se resuelve solo.
    else if (resultado.estado === "sin-sesion") setAvisos("si");
    else if (resultado.estado === "bloqueado" || resultado.estado === "no-soportado" || resultado.estado === "sin-configurar") setAvisos("no");
  }

  function pedirUbicacion() {
    setTrabajando("ubicacion");
    setMensaje("");
    if (!("geolocation" in navigator)) {
      setTrabajando("");
      setMensaje("Este dispositivo no sabe decir su ubicacion.");
      setUbicacion("no");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      () => {
        setTrabajando("");
        setUbicacion("si");
        setMensaje("Guardamos tu zona para mostrarte las canchas de cerca.");
      },
      () => {
        setTrabajando("");
        setUbicacion("no");
        setMensaje("Sin ubicacion igual podes buscar las canchas a mano.");
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 600000 }
    );
  }

  function cerrar() {
    guardarRespuestas({
      ...(avisos === "pendiente" ? {} : { avisos }),
      ...(ubicacion === "pendiente" ? {} : { ubicacion })
    });
    setVisible(false);
  }

  if (!visible) return null;

  return (
    <section className="permisos" role="dialog" aria-label="Permisos de Fulbito">
      <header>
        <div>
          <span>Antes de arrancar</span>
          <strong>Dos cosas y listo</strong>
        </div>
        <button aria-label="Cerrar" onClick={cerrar} type="button"><X size={16} /></button>
      </header>

      <p className="permisos__entrada">
        Fulbito usa dos permisos. Ninguno es obligatorio, y se pueden cambiar despues desde los ajustes.
      </p>

      <article className={`permisos__fila ${avisos === "si" ? "is-listo" : ""}`}>
        <BellRing size={18} />
        <div>
          <strong>Avisos</strong>
          <p>Para que te suene cuando te aprueban la cuenta, te responden un reclamo o se carga el resultado de tu partido.</p>
        </div>
        {avisos === "si" ? (
          <span className="permisos__listo"><Check size={15} /> Listo</span>
        ) : (
          <button disabled={trabajando === "avisos"} onClick={() => void pedirAvisos()} type="button">
            {trabajando === "avisos" ? <LoaderCircle className="button-spinner" size={15} /> : null}
            Activar
          </button>
        )}
      </article>

      <article className={`permisos__fila ${ubicacion === "si" ? "is-listo" : ""}`}>
        <MapPin size={18} />
        <div>
          <strong>Ubicacion</strong>
          <p>Para abrirte el mapa en tu zona y mostrarte las canchas que tenes cerca, sin tener que buscarlas.</p>
        </div>
        {ubicacion === "si" ? (
          <span className="permisos__listo"><Check size={15} /> Listo</span>
        ) : (
          <button disabled={trabajando === "ubicacion"} onClick={pedirUbicacion} type="button">
            {trabajando === "ubicacion" ? <LoaderCircle className="button-spinner" size={15} /> : null}
            Activar
          </button>
        )}
      </article>

      {mensaje ? <p className="permisos__mensaje">{mensaje}</p> : null}

      <footer>
        <button className="ghost-button" onClick={cerrar} type="button">Ahora no</button>
      </footer>
    </section>
  );
}
