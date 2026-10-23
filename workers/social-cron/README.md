# social-cron

Reloj de publicación. Corre en Cloudflare Workers cada 5 minutos, gratis, sin gastar minutos de GitHub.

Decide con dos archivos del repo:

- `contenido/calendario.json` → la hora que se sorteó para la pieza de hoy.
- `contenido/publicado.json` → si esa pieza ya salió.

Solo llama a `workflow_dispatch` cuando corresponde: `preparar` si no hay pieza para hoy, `publicar`
cuando llegó la hora. Si ya salió, no hace nada.

## Desplegar

```bash
npm install wrangler
npx wrangler login
npx wrangler secret put GITHUB_TOKEN   # token con permiso actions:write sobre el repo
npx wrangler secret put REPO           # Paulomillanez1983/fulbito-pwa
npx wrangler secret put WORKFLOW       # social.yml
npx wrangler secret put WORKER_KEY     # clave para el disparo manual
npx wrangler deploy
```

## Probar

- `https://social-cron.asn-clima.workers.dev/?dry=1` → qué haría, sin disparar nada.
- `?modo=doctor&clave=<WORKER_KEY>` → disparo manual del chequeo de tokens.
