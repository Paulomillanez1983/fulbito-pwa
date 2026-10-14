# Fulbito Arena

> ## ⚠️ Antes de tocar cualquier cosa, leé [AGENTS.md](AGENTS.md)
>
> Es el contrato de trabajo del proyecto: **primero el backend, después el frontend**, y nada se declara
> hecho sin una medición que lo respalde. Aplica a cualquier sesión, persona o agente, sin excepciones.

PWA mobile-first para torneos barriales con estetica de juego deportivo premium, Google Login, roles y backend Supabase.

Produccion: https://fulbitoarena.com.ar — la version desplegada se consulta en `/api/version`.


## Producto

- Roles: jugador, capitan/DT, duenio de cancha, organizador, arbitro/veedor y admin.
- Login con Google via Supabase Auth.
- Backend real con Postgres, RLS y Storage.
- Canchas partner con precio por hora, inscripcion sugerida y comision.
- Equipos con escudo, sigla, barrio y plantel.
- Torneos tipo liga, mundial barrial o copa eliminatoria.
- Calendario de partidos y estados.
- Submissions y confirmaciones de resultado antes de actualizar tabla.
- Tabla automatica solo con partidos finalizados.
- PWA instalable con service worker basico.
- Fulbito Live con links YouTube/Kick/externos, overlay OBS y replays sin alojar video.
- Open Graph/Twitter Card con imagen 1200x630.

## Stack

- Next.js App Router
- Supabase Auth, Postgres, RLS y Storage
- Vercel
- TypeScript

## Local

```powershell
npm install
npm run dev
```

Abrir:

```text
http://localhost:3000
```

Variables:

```text
NEXT_PUBLIC_SITE_URL=https://fulbito-pwa.vercel.app
NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_xxx
KICK_CHANNEL_URL=https://kick.com/fulbitolatam
KICK_STREAM_SERVER_URL=
KICK_STREAM_KEY=
```

Las variables de Kick no deben llevar prefijo `NEXT_PUBLIC_`. Fulbito guarda solo el canal/link publico, estado, sponsor y momentos; el Server URL y la Stream Key se usan fuera de la app en OBS/Kick Dashboard y nunca deben exponerse al navegador.

## Supabase

Proyecto separado:

```text
fulbito-arena
```

Aplicar migraciones:

```powershell
supabase db push --linked --yes
```

La migracion inicial crea tablas, policies RLS, buckets de Storage y demo online.

## Google OAuth

El codigo ya llama a Supabase Auth con provider `google`. Para que el login funcione en produccion, el proveedor Google debe estar habilitado en Supabase Dashboard con Client ID/Secret de Google Cloud y redirects permitidos.

## Assets

El escudo base vive en `public/assets/icon.svg`.

```powershell
.\scripts\generate-brand-assets.ps1
```

Genera:

- `public/assets/icon-192.png`
- `public/assets/icon-512.png`
- `public/og-image.jpg`

---

## ⚠️ La transmisión en vivo está TERMINADA — no regresar

El envío desde el teléfono, los gráficos que salen al canal y la repetición instantánea **funcionan y quedaron
verificados en un partido real**. Es lo mejor que tiene la aplicación.

**Antes de tocar esa parte, leé [TRANSMISION-PROTEGIDA.md](TRANSMISION-PROTEGIDA.md).** Ahí están las reglas que
no se tocan y **cada error que ya se cometió**, con su causa —incluido el que le tapó los botones al que filma y
el que hizo que la repetición no saliera nunca—.

Y antes de publicar, siempre:

    npm run test:security
    npm run test:logic
