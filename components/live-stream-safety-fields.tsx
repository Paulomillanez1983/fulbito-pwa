import { ShieldCheck } from "lucide-react";

export function LiveStreamSafetyFields() {
  return (
    <fieldset className="live-safety-box">
      <legend>
        <ShieldCheck size={15} />
        Seguridad de transmision
      </legend>
      <div className="live-safety-choice" role="radiogroup" aria-label="Declaracion de menores">
        <label>
          <input name="containsMinors" required type="radio" value="no" />
          No hay menores identificables
        </label>
        <label>
          <input name="containsMinors" required type="radio" value="yes" />
          Hay menores y requiere autorizacion
        </label>
      </div>
      <div className="live-safety-grid">
        <input name="responsibleAdultName" placeholder="Adulto responsable si hay menores" />
        <input name="responsibleAdultContact" placeholder="Contacto interno opcional" />
        <input inputMode="numeric" min={0} name="participantCount" placeholder="Participantes" type="number" />
        <input inputMode="numeric" min={0} name="guardianConsentCount" placeholder="Autorizaciones" type="number" />
      </div>
      <label className="live-safety-check">
        <input name="guardianConsentConfirmed" type="checkbox" />
        Tengo autorizacion de imagen/voz del adulto responsable.
      </label>
      <label className="live-safety-check">
        <input name="organizationAuthorized" type="checkbox" />
        La organizacion/cancha habilito esta transmision.
      </label>
      <label className="live-safety-check">
        <input name="privacyNoticeAccepted" type="checkbox" />
        Entiendo que si hay menores Fulbito bloquea el vivo/replay hasta consentimiento y aprobacion admin.
      </label>
    </fieldset>
  );
}
