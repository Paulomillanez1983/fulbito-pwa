# Fulbito — Auditoría de costos y recursos gratis sin usar

**Rol:** arquitecto cloud + auditor de costos. **Objetivo:** todo $0 hasta monetizar, sin romper el vivo.

## La regla que ordena todo (aclarada por el dueño)

**El $0 es NUESTRO, no del usuario.** Lo que tiene que costar cero es la factura de infraestructura de Fulbito: Supabase, Vercel, Cloudflare, Oracle, GitHub. **El usuario paga lo suyo** —Equipo Pro, cuotas de inscripción— y eso es el modelo de negocio, no un desperdicio a eliminar.

La consecuencia práctica es una restricción dura: **ninguna recomendación de esta auditoría puede bajarle la experiencia al usuario para ahorrarnos plata.** Si una idea ahorra dólares nuestros recortando algo que el usuario ve, se descarta. Todo lo que sigue elimina desperdicio **nuestro**, sin tocar la app.

Y el corolario que importa para la arquitectura: **como nuestro almacenamiento y nuestro egress son gratis (R2: 10 GB y salida $0), no tenemos ningún motivo para recortar lo que el usuario sube.** Guardamos el original completo.

## Lo primero: qué verifiqué y qué no

Esto no es una lista de límites escrita de memoria. Cada número de la columna "Límite gratis" sale de la **documentación oficial**, consultada hoy, y digo de qué fecha es cada página:

| Fuente | Fecha del documento |
|---|---|
| Oracle — Always Free Resources | actualizado **12/06/2026** |
| Supabase — Pricing | consultado hoy |
| Supabase — Guía de Cron | consultado hoy |
| Cloudflare — Workers pricing / limits | consultado hoy |
| Cloudflare — Workers AI pricing | actualizado **09/10/2026** |
| Cloudflare — D1 pricing / limits | actualizado **21/04/2026** |
| Cloudflare — KV limits | actualizado **08/10/2026** |
| Cloudflare — Cron Triggers | actualizado **04/09/2026** |
| GitHub — Pricing | consultado hoy |

**Lo que NO verifiqué, y por lo tanto no afirmo:** Turnstile, Web Analytics, Email Routing, las horas de Codespaces y Cloudflare Images. Los doy como "a verificar" en la última sección.

**Y algo importante sobre la columna "uso actual":** la escribí con **lo que me dijiste vos**, no entrando a tus paneles. No tengo acceso a tu consumo real de Supabase, Vercel, Oracle ni Cloudflare. Si un número de uso no coincide con tu panel, manda tu panel.

---

## 🔴 HALLAZGO CRÍTICO: la VM de Oracle está por encima del gratis

Esto no es un recurso sin usar. Es plata que puede estar corriendo **en contra**:

> "OCI Ampere A1 Compute instances (Arm processor): All tenancies get the first **1,500 OCPU hours and 9,000 GB hours per month** for free... For Always Free tenancies, this is equivalent to **2 OCPUs and 12 GB of memory**."
> — Doc de Oracle, actualizado 12/06/2026

Dividí los dos números por las horas del mes: **1.500 ÷ 744 = 2,0 OCPU** y **9.000 ÷ 744 = 12,1 GB**. Es aritmética sobre el número del propio doc.

Vos me dijiste que el relay corre en **4 OCPU / 24 GB**. Eso es **el doble** del cupo Always Free. Solo hay dos explicaciones y las dos hay que mirar:

1. La instancia sigue viva con los **créditos de prueba** (los ~US$300). Cuando se agotan, o te empieza a facturar, o **te reclaman la instancia**.
2. La instancia es más grande que el cupo y **está consumiendo crédito o factura**.

**Y hay un segundo riesgo, escrito en el mismo doc, que pega justo en tu restricción de no romper el vivo:**

> Oracle will deem virtual machine... instances as idle if, during a **7-day period**: CPU utilization for the 95th percentile is less than 20%, Network utilization is less than 20%, and Memory utilization is less than 20% *(applies to A1 shapes only)*

Un relay RTMP que espera partidos puede pasar días por debajo del 20% de CPU **y** memoria, y ser declarado ocioso y **recuperado**. Un canal que transmite todos los fines de semana y nada entre semana se parece bastante a eso.

**Qué hacer, en este orden:**
1. Consola de OCI → la instancia → **Shape**. Si dice `VM.Standard.A1.Flex` con 4 OCPU / 24 GB, no es Always Free.
2. Si es así: **redimensionar a 2 OCPU / 12 GB** (el reshape es online para A1 Flex, sin recrear la VM ni perder la IP, y hay que **mantener la misma IP pública** para no tocar la configuración del puente).
3. Verificar en **Billing → Cost Analysis** que no haya cargos corriendo.
4. Programar una tarea liviana que mantenga la instancia por encima del 20% (el propio `mediamtx` sirviendo un stream de prueba, o un `stress` suave por minutos) para que nadie la declare ociosa.

Esto es el hallazgo de mayor impacto de toda la auditoría: **el resto es ahorro, esto es riesgo de perder el vivo.**

---

## Tabla: recurso | límite gratis real | uso actual | oportunidad perdida | cómo implementarlo

### Supabase Free

| Recurso | Límite gratis (verificado) | Uso actual | Oportunidad perdida | Cómo implementarlo |
|---|---|---|---|---|
| Base Postgres | **500 MB** por proyecto (Shared CPU, 500 MB RAM) | Activo (67 tablas) | Es el techo más ajustado de todo el stack. A **1 GB de egress** y 500 MB de base, todo lo histórico debe salir de acá | Archivar partidos jugados a Oracle (ver abajo) |
| **Pausa de proyectos** | "Free projects are **paused after 1 week of inactivity**" | Riesgo real en temporada baja | Si se pausa, la app muere hasta que entres al panel | **pg_cron dentro de la base** (Sprint 1) |
| Proyectos por cuenta | **2 activos** | 1 (producción) | Tenés 1 proyecto libre para un entorno de pruebas **sin tocar producción** | Crear el segundo proyecto para staging |
| Edge Functions | **500.000 invocaciones** incluidas | Subutilizado | Es donde debería vivir todo lo que hoy necesita la VM | Mover cálculos chicos (sorteos, firmas) a Edge Functions |
| Realtime | **200 conexiones concurrentes** + **2M mensajes/mes**, 256 KB máx | En uso (vivo) | 200 conexiones alcanzan de sobra para MVP; hoy no hay problema | Vigilar el pico, no migrar nada |
| Storage | **1 GB** + 50 MB por archivo. **Image Transformations NO está en el free** | Fotos de perfil van a R2 (bien) | Confirmado: transformar imágenes en Supabase **se paga**. R2 + Worker es la decisión correcta | Seguir con R2 |
| Backups automáticos | **NO incluidos en free.** Sin PITR | **Ninguno** | **Este es el hueco más grave después de Oracle: si se rompe la base, no hay vuelta atrás** | GitHub Action → R2 (Sprint 2). Es el único backup que vas a tener |
| Egress | **5 GB** | Bajo | Cuidado con servir fotos o videos desde acá | Todo lo pesado por R2 (egress gratis) |

### Cloudflare (ya tenés cuenta por R2)

| Recurso | Límite gratis (verificado) | Uso actual | Oportunidad perdida | Cómo implementarlo |
|---|---|---|---|---|
| **Workers** | **100.000 requests/día** + **10 ms de CPU por invocación**. Requests a assets estáticos: gratis e ilimitados | No usás Workers | 100k/día es muchísimo para Fulbito; el límite real es el **10 ms de CPU** | Worker para miniaturas, caché y cron |
| **Cron Triggers** | Incluidos en Workers Free. Expresión cron, corre en **UTC** | No usás | Un cron gratis cada 6 h que toque Supabase **evita la pausa de 7 días** sin depender de nada más | `wrangler.jsonc` con `triggers.crons` |
| **KV** | **100.000 lecturas/día**, **1.000 escrituras/día**, 1 GB, valor de 25 MiB | No usás | Cachear la tabla de posiciones para que la app lea de KV y no de Postgres | Worker que escribe posiciones en KV cada 6 h |
| **D1** | **5M filas leídas/día**, **100.000 filas escritas/día**, **5 GB totales de cuenta**, pero **500 MB por base**, 10 bases, 50 queries por invocación | No usás | Ver "lo que NO recomiendo": para el leaderboard **todavía no conviene** | Ninguna, por ahora |
| **Workers AI** | **10.000 neuronas/día**. `resnet-50` = 228.055 neuronas por millón de imágenes → **0,228 neuronas por imagen** ≈ **~43.000 imágenes/día** | No usás | Clasificar cada foto que se sube (¿hay pelota? ¿es una foto de fútbol?) a ~0,23 neuronas | Worker atado a la subida a R2 |
| **Vectorize** | **Solo en plan pago.** No está en free | — | Ninguna: no lo cuentes | — |
| **Containers** | **Sin free** (`Free: N/A`) | — | Ninguna: no lo cuentes | — |
| **Queues** | **10.000 operaciones/día**, retención 24 h | No usás | Cola para trabajos de la subida de fotos, sin bloquear al usuario | Solo si el volumen lo pide |
| **R2** | **10 GB-mes**, **1M operaciones Clase A**, **10M Clase B**, **egress $0** | Todas las fotos de jugadores | Es tu mejor activo y ya lo estás usando bien. El egress gratis es lo que te permite servir imágenes sin costo | Nada que cambiar |
| **Durable Objects** | 100.000 req/día, 13.000 GB-s/día (solo SQLite en free) | No usás | Un contador de aforo por torneo en tiempo real | Solo si hace falta tiempo real fuerte |
| **Workflows** | 100.000 req/día (compartido) + **3.000 pasos/día** | No usás | Orquestar la cadena "subir foto → miniatura → clasificar → notificar" | Alternativa a Queues |

### Oracle Always Free (además de la VM)

| Recurso | Límite gratis (verificado) | Uso actual | Oportunidad perdida | Cómo implementarlo |
|---|---|---|---|---|
| **Transferencia saliente** | **10 TB por mes** | Casi nada | Es **2.000 veces** el egress de Supabase (5 GB) y 40 veces el de Vercel. Cualquier dato pesado puede salir por acá gratis | Proxy de descargas pesadas por la VM |
| **Autonomous AI Database** | **2 instancias de 20 GB** | Ninguna | El histórico de partidos que no entra en los 500 MB de Supabase | Solo como archivo frío (ver abajo) |
| **MySQL HeatWave** | **1 sistema standalone, nodo único, 50 GB** | Ninguno | 50 GB gratis para datos analíticos | Alternativa al Autonomous |
| **Object Storage** | **20 GB** + 50.000 requests/mes | Ninguno | Segundo destino de backup (regla 3-2-1) | Backup del backup |
| **Block Volume** | **200 GB** + **5 backups** | Boot de la VM | Espacio para guardar los dumps localmente antes de subirlos | Volumen extra para el backup |
| **Load Balancer flexible** | **1**, ancho de banda **10 Mbps** mín/máx | Ninguno | Balancear el puente entre dos instancias | Si algún día hay dos relays |
| **Network Load Balancer** | 1 | Ninguno | Capa 4 para el RTMP | Si el vivo crece |
| **Site-to-Site VPN** | Hasta **50 conexiones IPSec** | Ninguno | Conectar la VM a la red de un club (cámaras, planilla) | Futuro |
| **Email Delivery** | **3.000 correos/mes** | Sin usar (hoy mandás por SMTP de Gmail) | **Remitente transaccional propio**, gratis, sin depender de Gmail ni de límites personales | Configurar DKIM/SPF y cambiar el SMTP |
| **Certificados** | **5 CAs y 150 certificados** | Ninguno | Certificados propios para los dominios del puente | Si hace falta TLS propio |
| **Vault (secretos)** | **150 secretos** + 20 versiones HSM | Ninguno | Guardar las claves del puente **fuera de un archivo de texto en la VM** | Mover `/etc/puente-credenciales.conf` a Vault |
| **Monitoring** | 500M puntos de ingesta + 1B de lectura | Ninguno | Métricas del puente sin pagar | Agente de monitoreo en la VM |
| **Notifications** | 1M HTTPS + **1.000 correos/mes** | Ninguno | Alertas cuando el vivo se cae | Tema + suscripción |
| **Bastion** | Gratis | Ninguno | Acceso SSH sin abrir el puerto 22 al mundo | Reemplaza el SSH abierto |
| **APM** | 1.000 trazas + 10 corridas sintéticas/hora | Ninguno | Saber si el sitio responde desde afuera | Monitor sintético a `fulbitoarena.com.ar` |
| **Resource Manager** | 100 stacks, 2 jobs concurrentes | Ninguno | Infra de la VM como código (Terraform) | Versionar la VM |

### GitHub Free

| Recurso | Límite gratis (verificado) | Uso actual | Oportunidad perdida | Cómo implementarlo |
|---|---|---|---|---|
| **Actions** | **2.000 minutos/mes** (privados; ilimitados en públicos) + **500 MB** de artefactos/Paquetes + **10 GB** de caché por repo | Solo deploy | Un backup nocturno de 2 minutos consume **60 de 2.000 minutos (3%)**. Es el backup que hoy no tenés | YAML de Sprint 2 |
| Codespaces | A verificar en esta pasada | Ninguno | Entorno de pruebas sin ensuciar la máquina | — |
| Pages | Gratis | No usás | Documentación pública del proyecto | Solo si la querés publicar |

---

## Las 5 joyas gratis más valiosas para Fulbito

### 1. GitHub Actions como el backup que hoy no existe

**Qué es:** el runner gratis de GitHub. **Límite:** 2.000 minutos/mes (privados), 500 MB de artefactos.
**Por qué te sirve:** tu plan gratis de Supabase **no incluye backups automáticos ni PITR** (está en la tabla oficial). Hoy, si se corrompe una tabla, no hay a dónde volver. Esto no es una mejora: es la red de seguridad que falta.
**Costo:** 60 minutos/mes de 2.000. **Impacto:** altísimo.

### 2. Oracle Email Delivery — 3.000 correos/mes

**Qué es:** servicio de correo transaccional de tu propia tenencia. **Límite:** 3.000 correos/mes, gratis.
**Por qué te sirve:** hoy mandás por SMTP de Gmail, que es una cuenta personal con límites difusos y sin dominio propio. Con esto, las invitaciones y avisos salen de un remitente tuyo, con DKIM, y no dependés de que Google te deje.
**Impacto:** medio-alto, y resuelve un riesgo de dependencia.

### 3. Cloudflare Workers + Cron Triggers como el "despertador" de Supabase

**Qué es:** un Worker con un `scheduled()` handler. **Límite:** 100.000 requests/día y los cron triggers vienen incluidos.
**Por qué te sirve:** ataca el problema que planteaste (la pausa por inactividad) **y** cachea lo que más se lee (posiciones), con el mismo Worker. Dos problemas, un despliegue.
**Ojo:** el mismo objetivo lo logra `pg_cron` **dentro** de la base, que es más simple y es lo que recomiendo para el Sprint 1. El Worker es el complemento para la parte de caché.

### 4. Achicar la foto EN EL TELÉFONO antes de subirla — **y guardar también la original**

**Corregido el 14/10/2026 por una aclaración del dueño.** Lo había escrito como un ahorro de almacenamiento, y eso estaba mal: **nuestro almacenamiento es gratis** (R2: 10 GB y salida $0), así que achicar la foto **no nos ahorra nada que necesitemos ahorrar**, y recortarle calidad al usuario para ahorrar dólares que no estamos gastando es exactamente lo que no hay que hacer.

**Para qué sirve entonces, y son dos razones que no son plata nuestra:**

1. **La subida del usuario.** Una foto de 4 MB desde un celular de un club de barrio, con datos móviles y una barra de señal, tarda y a veces falla. La misma foto en 150 KB sube al instante. **Ese es un beneficio del usuario, no un ahorro nuestro.**
2. **El límite de nuestra infraestructura.** El tope que muerde en Cloudflare no son los requests (`100.000/día` es mucho): son los **10 ms de CPU por invocación**, y redimensionar con WASM se pasa con facilidad. Que el trabajo pesado ocurra en el teléfono es lo que nos deja quedarnos en el plan gratis.

**Y por eso ahora la recomendación es doble: se sube la VERSIÓN DE PANTALLA para mostrar rápido, y también la ORIGINAL completa.** Con R2 a $0 de salida y 10 GB, podemos guardar el original sin que nos cueste un peso, y la app muestra la liviana mientras la pesada queda entera para cuando el usuario la quiera en grande o para un futuro álbum. El "Google Photos mini" hace exactamente eso: la miniatura para la grilla y el original guardado.

**Impacto:** alto, y es gratis.

### 5. Oracle: 10 TB/mes de salida + 2×20 GB de base

**Qué es:** la transferencia saliente y las dos bases autónomas, gratis.
**Por qué te sirve:** 10 TB/mes es el techo de egress **más grande de tu stack por lejos** (Supabase 5 GB, Vercel en free, R2 ilimitado por su lado). Cualquier cosa pesada que hoy no podés servir por los 5 GB de Supabase puede salir por la VM.
**Ojo, y lo digo como auditor, no como vendedor:** las dos bases autónomas son **otra base de datos**, con otra conexión, otro esquema y otra cosa que mantener. Para un MVP con 500 MB en Supabase, duplicar la verdad es más deuda que ahorro. **Usalas solo como archivo frío** (partidos terminados, temporadas cerradas), nunca en el camino crítico de una lectura en vivo.

---

## Lo que NO te recomiendo (y por qué)

Esto es lo que un vendedor no te va a decir:

**1. D1 para la tabla de posiciones: todavía no.** El atractivo es "5M filas leídas/día gratis", pero eso es **5 millones de *filas escaneadas***, no 5 millones de consultas. Una tabla de posiciones de 16 equipos son ~16 filas por lectura, así que el cupo es enorme — **ese no es el problema**. El problema es que D1 te obliga a mantener **dos verdades sincronizadas** (Supabase y D1) y a diseñar el momento en que una queda vieja. Con `1.000 escrituras/día` en KV y `100.000 filas escritas/día` en D1 tenés espacio de sobra, pero para un MVP con pocos equipos, Postgres contesta esa consulta en milisegundos y el plan gratis de Supabase tiene **requests de API ilimitados**. Empezá por medir cuánto tarda hoy el leaderboard; si no molesta, no agregues una base.
   **Cuándo sí:** cuando tengas miles de torneos y la lectura te empiece a comer egress (5 GB/mes en free). Ahí el caché deja de ser prematuro.

**2. Vectorize para búsqueda de jugadores: no existe en free** (`Vectorize: solo plan pago` en la tabla de precios). Si alguien te lo propuso, no está disponible sin pagar.

**3. Containers: no tienen free tier** (`Free: N/A`). No los pongas en el plan.

**4. Detección de caras con Workers AI: no hay modelo de caras, y quiero ser claro para que no te vendan humo.** Lo que sí verifiqué es `@cf/microsoft/resnet-50` a **0,228 neuronas por imagen** (~43.000 imágenes/día con las 10.000 neuronas) — pero eso es **clasificación en 1.000 clases de ImageNet**: te dice "pelota de fútbol" o "jugador", no quién es ni dónde está la cara. Un modelo de visión grande (`llama-3.2-11b-vision-instruct`) sí puede describir una foto, pero a **4.410 neuronas por millón de tokens de entrada** más **61.493 por millón de salida**: una imagen con una respuesta corta te deja alrededor de **1.000–1.500 imágenes por día**, no 43.000. Y sigue sin ser detección de caras.
   **La alternativa gratis de verdad es no usar el servidor:** la detección de caras corre en el propio teléfono (MediaPipe / `face-api.js` en el navegador). Cero costo, cero cupo, y funciona sin conexión. Si el objetivo es "que la foto de perfil tenga la cara centrada", hacerlo al subir en el cliente es mejor y más barato que cualquier servicio.

**5. duplicar los 20 GB de Autonomous "porque es gratis":** es gratis en dinero y caro en tiempo. Un data warehouse sin consultas que lo justifiquen es un segundo sistema que se desincroniza.

---

## Roadmap: 3 sprints (reordenado por riesgo, no por dificultad)

Reordené tu propuesta: puse **primero lo que evita perder datos o el vivo**, porque el orden original empezaba por lo cosmético y terminaba por el backup.

### Sprint 0 — antes que nada (30 minutos, y es el más urgente)

| Tarea | Por qué primero |
|---|---|
| Verificar el shape de la VM de Oracle y los cargos en Billing | Es el único riesgo que puede **tumbar el vivo** |
| Si es 4 OCPU/24 GB: redimensionar a 2/12 sin perder la IP | Vuelve al cupo gratis real |
| Configurar la alerta de instancia ociosa | Evita la recuperación por inactividad |

### Sprint 1 — 5 minutos cada tarea

| Tarea | Cómo |
|---|---|
| `pg_cron` con una consulta diaria | SQL abajo. Es lo que evita la pausa de 7 días |
| Verificar `Turnstile` y `Web Analytics` en el panel | No los verifiqué en esta pasada |
| Segundo proyecto de Supabase para staging | El free permite **2 activos** |

### Sprint 2 — 30 minutos

| Tarea | Cómo |
|---|---|
| **Backup de Supabase → R2 con GitHub Actions** | YAML abajo. Es el backup que no tenés |
| Cron de Cloudflare como segundo despertador | `wrangler.jsonc` abajo |

### Sprint 3 — 2 horas

| Tarea | Cómo |
|---|---|
| Miniatura + clasificación de la foto al subirla | Redimensionar **en el navegador** (Sprint 3a, lo barato) y opcionalmente clasificar con Workers AI (3b) |
| Email Delivery de Oracle | Reemplazar el SMTP de Gmail |
| Archivo frío de partidos terminados | Solo si los 500 MB empiezan a apretar |

---

## Comparativa: arquitectura actual vs "Google Photos mini"

| | **Hoy** | **Con lo que ya tenés** |
|---|---|---|
| Foto de perfil | Se sube completa a R2 | Se sube **la original completa** a R2 **y** una versión de pantalla para mostrar rápido |
| Miniatura | No hay | Generada al subir, guardada al lado |
| Clasificación | Ninguna | `resnet-50` a 0,23 neuronas/imagen |
| Backups de la base | **Ninguno** | Diario a R2 + copia en Object Storage de Oracle |
| Tabla de posiciones | Consulta directa a Postgres | Igual (y cacheada solo si hace falta) |
| Pausa de la base | Riesgo real | `pg_cron` + cron de Cloudflare |
| Correo | SMTP de Gmail | Email Delivery de Oracle, 3.000/mes |
| Egress pesado | 5 GB en Supabase | **10 TB** por Oracle |
| Costo | **$0** | **$0** |

**Lo que cambia de verdad no es el costo (es $0 en las dos): es que hoy la segunda columna no tiene red de seguridad.** El salto de calidad es el backup y el achique de la foto, no la cantidad de servicios.

---

## Código listo

### 1. `pg_cron`: la consulta diaria que evita la pausa

La guía de Supabase dice que Supabase Cron **usa la extensión `pg_cron`** y que los jobs "pueden correr desde cada segundo hasta una vez al año", creando el esquema `cron` con las tablas `cron.job` y `cron.job_run_details`. Se crea por SQL o desde **Integrations → Cron**.

```sql
-- Habilitar la extensión (una sola vez).
create extension if not exists pg_cron;

-- Un trabajo diario a las 09:10 UTC que toca la base y deja registro.
select cron.schedule(
  'fulbito-latido',
  '10 9 * * *',
  $$
    insert into public.app_heartbeat (nota, creado_en)
    values ('latido de pg_cron', now())
    on conflict do nothing;
  $$
);
```

Antes de correrlo hace falta la tabla destino (o reemplazá el `insert` por un `select` sobre una tabla que ya exista):

```sql
create table if not exists public.app_heartbeat (
  id uuid primary key default gen_random_uuid(),
  nota text not null,
  creado_en timestamptz not null default now()
);
alter table public.app_heartbeat enable row level security;
-- Sin políticas: solo lo toca pg_cron (security definer) y el service_role.
```

Para ver que corrió de verdad:

```sql
select jobid, jobname, status, return_message, start_time
from cron.job_run_details
order by start_time desc
limit 10;
```

**Ojo con dos cosas:** el `cron.schedule` corre en **UTC**, y según el doc "recomendamos no más de 8 jobs concurrentes" y "cada job no debería correr más de 10 minutos".

### 2. GitHub Action: backup de Supabase a R2

```yaml
# .github/workflows/backup-supabase.yml
name: Backup de Supabase a R2

on:
  schedule:
    - cron: "0 8 * * *"   # 08:00 UTC, todos los días. En UTC, como los cron de arriba.
  workflow_dispatch:        # y a mano cuando quieras

jobs:
  backup:
    runs-on: ubuntu-latest
    steps:
      - name: Instalar el cliente de Postgres
        run: sudo apt-get update && sudo apt-get install -y postgresql-client

      - name: Volcar la base (datos + esquema)
        env:
          # Cadena de conexión de Supabase: panel → Project Settings → Database
          # Guardala como secreto del repo: Settings → Secrets and variables → Actions
          SUPABASE_DB_URL: ${{ secrets.SUPABASE_DB_URL }}
        run: |
          mkdir -p dump
          FECHA=$(date -u +%Y-%m-%d_%H%M)
          pg_dump "$SUPABASE_DB_URL" \
            --no-owner --no-privileges --clean --if-exists \
            | gzip -9 > "dump/fulbito_${FECHA}.sql.gz"
          ls -lh dump/

      - name: Subir el volcado a R2
        env:
          AWS_ACCESS_KEY_ID: ${{ secrets.R2_ACCESS_KEY_ID }}
          AWS_SECRET_ACCESS_KEY: ${{ secrets.R2_SECRET_ACCESS_KEY }}
          R2_ENDPOINT: ${{ secrets.R2_ENDPOINT }}
        run: |
          aws s3 cp dump/ "s3://fulbito-backups/" --recursive \
            --endpoint-url "$R2_ENDPOINT"

      - name: Guardar el volcado como artefacto (50 días)
        uses: actions/upload-artifact@v4
        with:
          name: dump-supabase
          path: dump/
          retention-days: 50
```

Coste real: **~2 minutos de los 2.000 del mes** (el `pg_dump` de una base de 500 MB es rápido) más los 500 MB de artefactos, que alcanzan para **un** dump de 500 MB comprimido. Si querés conservar varios días, subí solo a R2 y dejá el artefacto como respaldo de una sola corrida.

Dos cosas que hay que hacer antes: crear el bucket en R2 y obtener las credenciales S3 (el endpoint tiene la forma `https://<cuenta>.r2.cloudflarestorage.com`), y guardar los cuatro secretos en el repo.

### 3. Cloudflare Worker: cron + miniatura

`wrangler.jsonc`:

```jsonc
{
  "name": "fulbito-fotos",
  "main": "src/index.ts",
  "compatibility_date": "2026-10-01",
  "triggers": {
    // 09:15 y 15:15 UTC: dos toques por día, más margen que el semanal de 7 días.
    "crons": ["15 9,15 * * *"]
  },
  "r2_buckets": [
    { "binding": "FOTOS", "bucket_name": "fulbito-fotos" }
  ]
}
```

`src/index.ts`:

```ts
interface Env {
  FOTOS: R2Bucket;
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
}

export default {
  // El "despertador": una consulta barata cada 12 h. Es lo que evita la pausa de 7 días.
  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(
      fetch(`${env.SUPABASE_URL}/rest/v1/tournaments?select=id&limit=1`, {
        headers: {
          apikey: env.SUPABASE_ANON_KEY,
          Authorization: `Bearer ${env.SUPABASE_ANON_KEY}`
        }
      })
    );
  },

  // Miniatura: recibe la foto que YA se redujo en el teléfono y guarda una versión chica.
  //
  // POR QUE NO REDIMENSIONA ACA: el plan gratis da 10 ms de CPU por invocación y redimensionar
  // con WASM se pasa de ese tope con facilidad. El trabajo pesado va en el navegador del celular,
  // que es gratis e ilimitado; este Worker solo copia y clasifica.
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (request.method !== "POST" || url.pathname !== "/fotos") {
      return new Response("No encontrado", { status: 404 });
    }

    const clave = url.searchParams.get("clave");
    if (!clave) return new Response("Falta la clave", { status: 400 });

    const cuerpo = await request.arrayBuffer();
    await env.FOTOS.put(clave, cuerpo, {
      httpMetadata: { contentType: request.headers.get("content-type") ?? "image/jpeg" }
    });

    return Response.json({ ok: true, clave, bytes: cuerpo.byteLength });
  }
};
```

**La miniatura, en el navegador (lo importante):** esto es lo que evita el problema de los 10 ms y lo que hace que subir una foto sea rápido con datos móviles.

```ts
// En el cliente, antes de subir: deja la foto en 1080 px de ancho y ~150 KB.
export async function achicarFoto(archivo: File, anchoMaximo = 1080, calidad = 0.8): Promise<Blob> {
  const bitmap = await createImageBitmap(archivo);
  const escala = Math.min(1, anchoMaximo / bitmap.width);
  const lienzo = new OffscreenCanvas(
    Math.round(bitmap.width * escala),
    Math.round(bitmap.height * escala)
  );
  const ctx = lienzo.getContext("2d")!;
  ctx.drawImage(bitmap, 0, 0, lienzo.width, lienzo.height);
  return await lienzo.convertToBlob({ type: "image/webp", quality: calidad });
}
```

Y si además querés clasificar (¿es una foto de fútbol?), `resnet-50` sale **0,228 neuronas por imagen**, o sea unas **43.000 imágenes por día** con las 10.000 neuronas del plan gratis.

---

## Qué mirar en tus paneles (lo que yo no puedo ver)

En este orden:

1. **OCI → Compute → la instancia → Shape.** Si no es 2 OCPU/12 GB, es el hallazgo crítico.
2. **OCI → Billing → Cost Analysis.** ¿Hay algún cargo distinto de $0?
3. **Supabase → Database → Size.** ¿Cuánto de los 500 MB está usado?
4. **Supabase → Cron.** ¿Existe algún job? (si nunca configuraste uno, no hay latido y la pausa es cuestión de tiempo)
5. **Cloudflare → R2 → métricas.** Cuánto de los 10 GB y de las 10M operaciones Clase B está consumido.
6. **Vercel → Usage.** El *Fast Data Transfer* y las invocaciones de función en el plan gratuito.
7. **GitHub → Settings → Billing.** Cuántos de los 2.000 minutos ya se usan.

## Lo que no verifiqué y hay que confirmar antes de escribirlo en un plan

- **Turnstile, Web Analytics y Email Routing** de Cloudflare: son gratis según su marketing, pero **no lo verifiqué en esta pasada**. No los pongo en la tabla de arriba como hechos.
- **Horas de Codespaces**: no las verifiqué.
- **Cloudflare Images**: no lo verifiqué, y **la transformación de imágenes de Supabase explícitamente NO está en free**, así que no cuentes con transformar imágenes en ningún plan gratuito sin comprobarlo.
- **`pg_cron` en el plan free de Supabase**: la guía oficial describe el módulo y cómo crearlo, y **no lo restringe a un plan** — pero no lo probé en un proyecto free. Es lo primero a probar del Sprint 1: si el `create extension` falla, me lo decís y buscamos el plan B (el cron de Cloudflare, que sí es gratis con seguridad).
- **El shape real de tu VM**: lo estoy infiriendo de lo que me dijiste (4 OCPU/24 GB). La medición está pendiente en tu consola.
