"use client";

import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { Check, LoaderCircle, Send } from "lucide-react";

import { enviarConsulta } from "@/app/contacto/actions";
import { contactLimits, contactTopics } from "@/lib/contact";

/**
 * El formulario de contacto.
 *
 * Es lo primero que ve alguien que todavia no es usuario, asi que pide lo minimo: a
 * quien le contestamos, de que se trata y que quiere. Nada de crear cuenta.
 *
 * LA TRAMPA INVISIBLE
 * El campo `honeypot` esta escondido con CSS (no con `display:none`, porque los robots
 * mas simples saltean lo que no se muestra). Una persona no lo ve ni lo puede tabular;
 * un robot que completa todo lo que encuentra, si. Del lado del servidor no se le dice
 * que fue detectado: se le contesta lo mismo que a una persona.
 */

export function ContactForm() {
  const [pendiente, startTransition] = useTransition();
  const [resultado, setResultado] = useState<{ ok: boolean; message: string } | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);

    const payload = {
      name: String(data.get("name") || ""),
      email: String(data.get("email") || ""),
      topic: String(data.get("topic") || ""),
      message: String(data.get("message") || ""),
      honeypot: String(data.get("honeypot") || "")
    };

    startTransition(async () => {
      const respuesta = await enviarConsulta(payload);
      setResultado(respuesta);
      // El formulario se limpia solo cuando salio bien: si fallo, la persona no tiene
      // que volver a escribir todo para corregir un dato.
      if (respuesta.ok) formRef.current?.reset();
    });
  }

  if (resultado?.ok) {
    return (
      <div className="contact-success">
        <Check size={16} />
        <span>{resultado.message}</span>
        <Link className="primary-button" href="/">
          Volver a Fulbito
        </Link>
      </div>
    );
  }

  return (
    <form className="contact-form" onSubmit={onSubmit} ref={formRef}>
      {/* La trampa. `aria-hidden` y `tabIndex={-1}` para que no la alcance ni un lector
          de pantalla ni el teclado. */}
      <div aria-hidden="true" className="contact-honeypot">
        <label htmlFor="contact-website">No completar</label>
        <input autoComplete="off" id="contact-website" name="honeypot" tabIndex={-1} type="text" />
      </div>

      <label className="contact-field">
        <span>Tu nombre</span>
        <input className="contact-input" maxLength={contactLimits.nameMax} name="name" required type="text" />
      </label>

      <label className="contact-field">
        <span>Tu mail</span>
        <input className="contact-input" maxLength={contactLimits.emailMax} name="email" required type="email" />
      </label>

      <label className="contact-field">
        <span>De que se trata</span>
        <select className="contact-select" defaultValue={contactTopics[0]} name="topic">
          {contactTopics.map((topic) => (
            <option key={topic} value={topic}>
              {topic}
            </option>
          ))}
        </select>
      </label>

      <label className="contact-field">
        <span>Tu mensaje</span>
        <textarea className="contact-textarea" maxLength={contactLimits.messageMax} name="message" required />
      </label>

      {resultado && !resultado.ok ? <p className="contact-error">{resultado.message}</p> : null}

      <button className="primary-button" disabled={pendiente} type="submit">
        {pendiente ? <LoaderCircle className="button-spinner" size={16} /> : <Send size={16} />}
        Mandar consulta
      </button>

      <p className="contact-note">
        Te contestamos a ese mismo mail. Tus datos no se publican ni se comparten.
      </p>
    </form>
  );
}
