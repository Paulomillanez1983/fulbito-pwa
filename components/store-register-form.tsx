"use client";

import { useMemo, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { ArrowLeft, ArrowRight, Check, Package, Sparkles, Store } from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { composeInternationalPhone, getPhoneCountry, southAmericanPhoneCountries } from "@/lib/venue-options";
import type { SouthAmericanPhoneCountryIso } from "@/lib/venue-options";
import { FlagCountrySelect, slugify } from "@/components/payment-plan-form-utils";
import { insertStoreProduct, readStoreProductDraft } from "@/components/store-product-actions";
import { storeDirectoryDisclaimer, storeProductCategoryLabel, storeProductCategoryOptions } from "@/lib/stores";

/**
 * Alta de vendedor + su primer producto, en el mismo flujo guiado que usa Profesores.
 *
 * Tres pasos y no mas, porque cada campo de mas es un vendedor que no termina: tienda,
 * producto y publicar. Lo que NO se pide a proposito: precio, stock, carrito y datos
 * de envio. Nada de eso pasa por Fulbito, asi que pedirlo seria trabajo inutil y
 * ademas prometeria algo que no se cumple.
 *
 * Dos datos no son opcionales y no es capricho de diseño:
 * - Razon social o nombre y apellido + CUIT: es lo que hace que un reclamo del
 *   comprador tenga a quien ir a buscar en vez de terminar en Fulbito.
 * - La aceptacion de que Fulbito no vende, no cobra, no entrega y no participa.
 */

const storeFlowSteps = [{ title: "Tu tienda" }, { title: "Tu producto" }, { title: "Publicar" }];

export function StoreRegisterForm({
  onRegistered,
  userId
}: {
  onRegistered: () => void;
  userId: string;
}) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [legalName, setLegalName] = useState("");
  const [taxId, setTaxId] = useState("");
  const [phoneCountryIso, setPhoneCountryIso] = useState<SouthAmericanPhoneCountryIso>(southAmericanPhoneCountries[0].iso);
  const [phoneNational, setPhoneNational] = useState("");
  const [storeUrl, setStoreUrl] = useState("");
  const [instagram, setInstagram] = useState("");
  const [productTitle, setProductTitle] = useState("");
  const [productCategory, setProductCategory] = useState("guantes");
  const [productDescription, setProductDescription] = useState("");
  const [productUrl, setProductUrl] = useState("");
  const [photoName, setPhotoName] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [done, setDone] = useState(false);

  const selectedPhoneCountry = getPhoneCountry(phoneCountryIso);
  const taxIdDigits = taxId.replace(/\D/g, "");
  const taxIdOk = taxIdDigits.length === 11;
  const storeReady = Boolean(name.trim() && legalName.trim() && taxIdOk && phoneNational.trim());
  // Foto, titulo y link son los tres obligatorios: sin foto la vitrina no sirve, y sin
  // link no hay a donde ir a comprar (Fulbito no vende). Una sola foto por producto, a
  // proposito: el campo no acepta seleccion multiple y la base tiene una sola columna.
  const productReady = Boolean(productTitle.trim() && productUrl.trim() && photoName);
  const stepDone = [storeReady, productReady, storeReady && productReady && accepted];

  /**
   * Que falta, con nombre y apellido.
   *
   * Antes el boton quedaba deshabilitado y el aviso era generico ("completa nombre,
   * razon social, CUIT..."), asi que si uno solo de los campos no pasaba la validacion
   * —por ejemplo el CUIT con 10 numeros— el flujo se quedaba sin boton de publicar y
   * sin decir por que. Ahora el boton esta siempre y el mensaje nombra el campo.
   */
  const missingStore = [
    !name.trim() && "el nombre de la tienda",
    !legalName.trim() && "la razon social o tu nombre",
    !taxIdOk && "el CUIT (11 numeros)",
    !phoneNational.trim() && "el WhatsApp"
  ].filter((item): item is string => Boolean(item));
  const missingProduct = [
    !photoName && "la foto del producto",
    !productTitle.trim() && "el titulo del producto",
    !productUrl.trim() && "el link a tu tienda"
  ].filter((item): item is string => Boolean(item));
  const missing = step === 0
    ? missingStore
    : step === 1
      ? missingProduct
      : [...missingStore, ...missingProduct, ...(accepted ? [] : ["la aceptacion de las reglas"])];

  function goNext() {
    setMessage("");
    if (missing.length) {
      setMessage(`Falta completar: ${missing.join(", ")}.`);
      return;
    }
    setStep((current) => current + 1);
  }

  function readProductStep(form: HTMLFormElement) {
    const draft = readStoreProductDraft(new FormData(form));
    return draft;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    if (missingStore.length) {
      // Se vuelve al paso con el problema: decir "falta el CUIT" sin llevar a la
      // pantalla donde se carga el CUIT obliga a buscar a mano.
      setMessage(`Falta completar: ${missingStore.join(", ")}.`);
      setStep(0);
      return;
    }
    if (missingProduct.length) {
      setMessage(`Falta completar: ${missingProduct.join(", ")}.`);
      setStep(1);
      return;
    }
    if (!accepted) {
      setMessage("Marca la aceptacion de las reglas para publicar.");
      return;
    }
    setPending(true);
    // El producto se busca en el formulario completo, que sigue montado abajo.
    const draft = readProductStep(event.currentTarget);
    try {
      const { data: store, error: storeError } = await supabase
        .from("stores")
        .insert({
          owner_id: userId,
          name: name.trim(),
          slug: `${slugify(name.trim())}-${Date.now().toString(36)}`,
          description: null,
          legal_name: legalName.trim(),
          tax_id: taxIdDigits,
          neighborhood: "Online",
          phone: composeInternationalPhone(phoneCountryIso, phoneNational),
          phone_country_iso: phoneCountryIso,
          phone_country_code: selectedPhoneCountry.dialCode,
          phone_national: phoneNational.trim(),
          instagram_url: instagram.trim() || null,
          mercadolibre_url: storeUrl.trim() || null,
          status: "pending",
          terms_accepted_at: new Date().toISOString()
        })
        .select("id")
        .single();
      if (storeError) throw storeError;

      try {
        const { photoError } = await insertStoreProduct({ draft, storeId: store.id, userId });
        if (photoError) {
          setDone(true);
          setMessage(`Tu tienda y tu producto quedaron publicados, pero sin foto: ${photoError} Fulbito lo revisa igual.`);
          onRegistered();
          return;
        }
      } catch (productError) {
        // La tienda ya quedo creada. Se avisa con precision en vez de decir que todo
        // fallo: el vendedor entra al panel y suma el producto de nuevo.
        setDone(true);
        setMessage(
          productError instanceof Error
            ? `Tu tienda quedo creada, pero el producto no se pudo publicar: ${productError.message}`
            : "Tu tienda quedo creada, pero el producto no se pudo publicar."
        );
        onRegistered();
        return;
      }
      setDone(true);
      setMessage("Listo. Tu tienda y tu producto quedaron en revision: Fulbito valida el vendedor y publica.");
      onRegistered();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo publicar.");
    } finally {
      setPending(false);
    }
  }

  if (done) {
    return (
      <div className="professor-register-done">
        <strong>Publicado</strong>
        <span>{message}</span>
      </div>
    );
  }

  return (
    <form className="creator-form professor-flow" onSubmit={submit}>
      <div className="professor-flow__bar" aria-hidden="true">
        <i style={{ width: `${((step + 1) / storeFlowSteps.length) * 100}%` }} />
      </div>

      <nav className="professor-flow__steps" aria-label="Pasos de la publicacion">
        {storeFlowSteps.map((item, index) => (
          <button
            aria-current={index === step ? "step" : undefined}
            className={index === step ? "is-current" : stepDone[index] ? "is-done" : ""}
            key={item.title}
            onClick={() => (index < step || stepDone[Math.max(0, index - 1)]) && setStep(index)}
            type="button"
          >
            <b>{stepDone[index] && index !== step ? <Check size={12} /> : index + 1}</b>
            <span>{item.title}</span>
          </button>
        ))}
      </nav>

      {/* Los pasos ya completados se dejan montados y ocultos: el formulario lee el
          producto del DOM al enviar, asi que desmontarlo perderia los datos. */}
      <section className={step === 0 ? "professor-flow__panel" : "professor-flow__panel is-hidden"} aria-label="Tu tienda">
        <h3>Tu tienda</h3>
        <input autoComplete="organization" onChange={(event) => setName(event.target.value)} placeholder="Como queres aparecer, por ejemplo Guantes del Sur" value={name} />
        <input autoComplete="name" onChange={(event) => setLegalName(event.target.value)} placeholder="Nombre y apellido o razon social" value={legalName} />
        <input inputMode="numeric" onChange={(event) => setTaxId(event.target.value)} placeholder="CUIT o CUIL (11 numeros)" value={taxId} />
        {taxId && !taxIdOk ? <small className="professor-flow__hint">El CUIT tiene que tener 11 numeros.</small> : null}
        <div className="venue-phone-input">
          <FlagCountrySelect name="phoneCountryIso" onChange={setPhoneCountryIso} value={phoneCountryIso} />
          <input
            autoComplete="tel-national"
            inputMode="tel"
            onChange={(event) => setPhoneNational(event.target.value)}
            placeholder={`WhatsApp ${selectedPhoneCountry.placeholder}`}
            value={phoneNational}
          />
          <small>Fulbito guarda {selectedPhoneCountry.dialCode} automaticamente.</small>
        </div>
        <input onChange={(event) => setStoreUrl(event.target.value)} placeholder="Link de tu tienda: MercadoLibre, Tienda Nube, Empretienda o la tuya" value={storeUrl} />
        <input onChange={(event) => setInstagram(event.target.value)} placeholder="Instagram (opcional)" value={instagram} />
      </section>

      <section className={step === 1 ? "professor-flow__panel" : "professor-flow__panel is-hidden"} aria-label="Tu producto">
        <h3>Tu producto</h3>
        <label className="store-field">
          <span>Foto del producto</span>
          <input
            accept="image/*"
            name="photo"
            onChange={(event) => setPhotoName(event.target.files?.[0]?.name ?? "")}
            type="file"
          />
        </label>
        {photoName ? <small className="professor-flow__hint">Elegiste: {photoName}</small> : null}
        <input name="title" onChange={(event) => setProductTitle(event.target.value)} placeholder="Que vendes, por ejemplo Guantes de arquero talle 9" value={productTitle} />
        <input name="category" readOnly type="hidden" value={productCategory} />
        <section className="venue-surface-panel venue-surface-panel--compact" aria-label="Categoria del producto">
          <span>Categoria</span>
          <div className="venue-surface-options">
            {storeProductCategoryOptions.map((option) => (
              <button
                aria-pressed={productCategory === option.value}
                className={productCategory === option.value ? "is-active" : ""}
                key={option.value}
                onClick={() => setProductCategory(option.value)}
                type="button"
              >
                <strong>{option.label}</strong>
                <small>{option.detail}</small>
              </button>
            ))}
          </div>
        </section>
        <textarea name="description" onChange={(event) => setProductDescription(event.target.value)} placeholder="Detalle: talle, estado, si es nuevo o usado" rows={3} value={productDescription} />
        <input name="productUrl" onChange={(event) => setProductUrl(event.target.value)} placeholder="Link a ESTE producto en tu tienda" value={productUrl} />
        <small className="professor-flow__hint">
          El link es lo unico que lleva al comprador. La venta, el pago y la entrega pasan en tu tienda.
        </small>
      </section>

      <section className={step === 2 ? "professor-flow__panel" : "professor-flow__panel is-hidden"} aria-label="Como se va a ver">
        <h3>Como se va a ver</h3>
        <article className="professor-preview-card">
          <span><Sparkles size={13} />Asi te van a ver</span>
          <strong>{productTitle.trim() || "Tu producto"}</strong>
          <small><Package size={12} />{storeProductCategoryLabel(productCategory)}</small>
          {productDescription.trim() ? <p>{productDescription.trim()}</p> : null}
          <footer>{name.trim() || "Tu tienda"}</footer>
          <small className="professor-flow__hint">
            {[legalName.trim() || "Falta razon social", taxIdDigits ? `CUIT ${taxIdDigits}` : "Falta CUIT"].join(" · ")}
          </small>
          <small className="professor-flow__hint">
            {productUrl.trim() ? "Va a tener el boton para comprar en tu tienda." : "Sin link: nadie va a poder ir a comprar."}
          </small>
        </article>

        <p className="store-disclaimer">{storeDirectoryDisclaimer}</p>

        {/* Las reglas van a la vista y no solo adentro de la declaracion: el que publica
            tiene que poder leer que esta prohibido ANTES de aceptar. Un aviso escondido
            en un checkbox no cumple ninguna funcion. */}
        <ul className="store-rules">
          <li>No se publican productos falsificados, copias ni replicas.</li>
          <li>No se publican productos prohibidos por la ley.</li>
          <li>La foto y el texto tienen que ser tuyos y mostrar el producto real.</li>
          <li>El link tiene que llevar a donde vos vendes ese producto.</li>
        </ul>

        <label className="store-terms-check">
          <input checked={accepted} onChange={(event) => setAccepted(event.target.checked)} type="checkbox" />
          <span>
            Declaro que los datos, el producto y la foto son reales y mios, que soy el vendedor y el unico responsable,
            que no publico productos falsificados, copias ni productos prohibidos por la ley, y que Fulbito no vende, no
            cobra, no entrega ni participa de la operacion. Acepto que Fulbito publique esta informacion y que pueda dar
            de baja la publicacion.
          </span>
        </label>
        <small className="professor-flow__hint">Publicar es gratis. Fulbito no cobra por publicar ni cobra comision.</small>
      </section>

      <div className="professor-flow__nav">
        {step > 0 ? (
          <button className="is-ghost" onClick={() => setStep((current) => current - 1)} type="button">
            <ArrowLeft size={15} />Volver
          </button>
        ) : null}
        {step < storeFlowSteps.length - 1 ? (
          <button onClick={goNext} type="button">
            Siguiente<ArrowRight size={15} />
          </button>
        ) : (
          // Siempre apretable: si falta algo, al tocar dice exactamente que. Un boton
          // gris que no explica nada es el que hace pensar que la app no funciona.
          <button className="professor-register-submit" disabled={pending} type="submit">
            {pending ? "Publicando..." : "Publicar"}
          </button>
        )}
      </div>

      {missing.length ? (
        <small className="professor-flow__hint">Falta completar: {missing.join(", ")}.</small>
      ) : null}
      {message ? <p className="professor-register-message">{message}</p> : null}
    </form>
  );
}

export function StoresRegisterPanel({ children, onToggle, open }: { children: ReactNode; onToggle: () => void; open: boolean }) {
  return (
    <section className={`professor-start-card ${open ? "is-open" : ""}`}>
      {open ? (
        <>
          {children}
          <button className="professor-start-card__close" onClick={onToggle} type="button">Cerrar</button>
        </>
      ) : (
        <>
          <span className="professor-start-card__icon"><Store size={24} /></span>
          <strong>Vendé lo que tengas en Fulbito</strong>
          <p>Publicá tu producto con una foto y el link a tu tienda de MercadoLibre, Tienda Nube, Empretienda o la tuya. Gratis, sin comisiones y sin que Fulbito toque la venta.</p>
          <ol className="professor-start-card__steps">
            <li><b>1</b><div><strong>Tu tienda</strong><small>Nombre, CUIT, WhatsApp y el link donde vendés</small></div></li>
            <li><b>2</b><div><strong>Tu producto</strong><small>Foto, título y el link directo al producto</small></div></li>
            <li><b>3</b><div><strong>Publicar</strong><small>Fulbito valida el vendedor y publica</small></div></li>
          </ol>
          <button className="professor-start-card__cta" onClick={onToggle} type="button">
            Empezar<ArrowRight size={16} />
          </button>
        </>
      )}
    </section>
  );
}
