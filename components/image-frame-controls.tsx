"use client";

import { MoveHorizontal, MoveVertical, Scan, Shapes, ZoomIn } from "lucide-react";
import type { CSSProperties } from "react";
import type { ImageFrameShape } from "@/lib/image-optimizer";

export type ImageFrameDraft = {
  shape: ImageFrameShape;
  zoom: number;
  offsetX: number;
  offsetY: number;
};

type ImageFrameVariant = "crest" | "avatar" | "wide" | "square" | "venue" | "ad";

const shapeOptions: Array<{ value: ImageFrameShape; label: string }> = [
  { value: "shield", label: "Escudo" },
  { value: "circle", label: "Redondo" },
  { value: "hex", label: "Hexa" },
  { value: "rounded", label: "Marco" }
];

/**
 * LOS JUGADORES TIENEN UNA SOLA FORMA (16/10/2026)
 *
 * PEDIDO DEL DUENO, textual: "tenemos opciones de escudo, redondo, hexa y marco, para que sean todas uniformes
 * las cards de las fotos. Dejemos un solo modelo para lo que son jugadores".
 *
 * El mismo selector sirve a dos cosas que no se parecen: la FOTO DEL JUGADOR y el ESCUDO DEL CLUB. Por eso la
 * lista de formas pasa a depender del tipo -ver `formasDelMarco`-, y la del escudo NO se toca: un club elige
 * como quiere su marca, y un escudo hexagonal al lado de uno redondo es una decision del club.
 *
 * La del jugador, en cambio, no es una eleccion suya: su foto se ve al lado de las otras en el plantel, en la
 * cancha y en la carta. Un jugador redondo al lado de uno hexagonal no se lee como dos jugadores, se lee como
 * una app desprolija. Una sola forma para todos, y la decide la app.
 *
 * POR QUE `circle`: el disco del plantel YA es un circulo, y es el default que `defaultImageFrame("avatar")`
 * traia desde antes. Elegir otra forma obligaria a cambiar tambien como se muestra al jugador.
 */
export const FORMA_DEL_JUGADOR: ImageFrameShape = "circle";

/**
 * Las formas que se le ofrecen a cada tipo.
 *
 * El jugador NO ofrece ninguna: no es que este deshabilitada, es que no hay nada que elegir. Se devuelve la
 * lista vacia para que la fila no se dibuje, en vez de mostrar un boton unico que no hace nada.
 */
export function formasDelMarco(variant: ImageFrameVariant, allowNoShape: boolean) {
  if (variant === "avatar") return [] as Array<{ value: ImageFrameShape; label: string }>;
  return allowNoShape ? [{ value: "none" as ImageFrameShape, label: "Foto" }, ...shapeOptions] : shapeOptions;
}

function clamp(value: number, min: number, max: number) {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function defaultImageFrame(variant: ImageFrameVariant): ImageFrameDraft {
  if (variant === "avatar") return { shape: "circle", zoom: 1.08, offsetX: 0, offsetY: 0 };
  if (variant === "wide" || variant === "venue") return { shape: "rounded", zoom: 1, offsetX: 0, offsetY: 0 };
  if (variant === "ad") return { shape: "rounded", zoom: 1, offsetX: 0, offsetY: 0 };
  if (variant === "square") return { shape: "rounded", zoom: 1, offsetX: 0, offsetY: 0 };
  return { shape: "shield", zoom: 1, offsetX: 0, offsetY: 0 };
}

export function framePreviewStyle(frame: ImageFrameDraft) {
  return {
    "--media-frame-zoom": String(frame.zoom),
    "--media-frame-x": `${frame.offsetX * 100}%`,
    "--media-frame-y": `${frame.offsetY * 100}%`
  } as CSSProperties;
}

export function FrameHiddenInputs({ name, frame }: { name: string; frame: ImageFrameDraft }) {
  return (
    <>
      <input name={`${name}FrameShape`} type="hidden" value={frame.shape} />
      <input name={`${name}FrameZoom`} type="hidden" value={frame.zoom} />
      <input name={`${name}FrameX`} type="hidden" value={frame.offsetX} />
      <input name={`${name}FrameY`} type="hidden" value={frame.offsetY} />
    </>
  );
}

export function ImageFrameTuner({
  frame,
  label = "Encuadre",
  onFrameChange,
  variant = "crest",
  allowNoShape = false
}: {
  frame: ImageFrameDraft;
  label?: string;
  onFrameChange: (frame: ImageFrameDraft) => void;
  variant?: ImageFrameVariant;
  allowNoShape?: boolean;
}) {
  const options = formasDelMarco(variant, allowNoShape);
  const update = (patch: Partial<ImageFrameDraft>) => onFrameChange({ ...frame, ...patch });

  return (
    <div className={`image-frame-tuner image-frame-tuner--${variant}`}>
      <div className="image-frame-tuner__title">
        <Scan size={14} />
        <span>{label}</span>
      </div>
      {/* La fila de formas no se dibuja cuando no hay nada que elegir: es el caso del jugador. El zoom y la
          posicion SIEMPRE estan, porque acomodar la cara es tarea de la persona en cualquier caso. */}
      {options.length === 0 ? null : (
      <div className="image-frame-shapes" aria-label="Forma del recorte">
        <Shapes size={14} />
        {options.map((option) => (
          <button
            aria-pressed={frame.shape === option.value}
            className={frame.shape === option.value ? "is-active" : ""}
            key={option.value}
            onClick={(event) => {
              event.preventDefault();
              update({ shape: option.value });
            }}
            type="button"
          >
            {option.label}
          </button>
        ))}
      </div>
      )}
      <label>
        <span><ZoomIn size={13} /> Zoom</span>
        <input
          max="2.4"
          min="0.65"
          onChange={(event) => update({ zoom: clamp(Number(event.target.value), 0.65, 2.4) })}
          step="0.05"
          type="range"
          value={frame.zoom}
        />
      </label>
      <label>
        <span><MoveHorizontal size={13} /> Horizontal</span>
        <input
          max="0.35"
          min="-0.35"
          onChange={(event) => update({ offsetX: clamp(Number(event.target.value), -0.35, 0.35) })}
          step="0.01"
          type="range"
          value={frame.offsetX}
        />
      </label>
      <label>
        <span><MoveVertical size={13} /> Vertical</span>
        <input
          max="0.35"
          min="-0.35"
          onChange={(event) => update({ offsetY: clamp(Number(event.target.value), -0.35, 0.35) })}
          step="0.01"
          type="range"
          value={frame.offsetY}
        />
      </label>
    </div>
  );
}
