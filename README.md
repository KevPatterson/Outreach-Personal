<div align="center">

# ✉️ OutreachPersonal

[![Next.js](https://img.shields.io/badge/Next.js-14-000000?style=for-the-badge&logo=next.js&logoColor=white)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL-3FCF8E?style=for-the-badge&logo=supabase&logoColor=white)](https://supabase.com/)
[![Vercel](https://img.shields.io/badge/Despliegue-Vercel-000000?style=for-the-badge&logo=vercel&logoColor=white)](https://vercel.com/)

**Agente personal de prospección B2B con revisión manual de mensajes, envío controlado y lectura de respuestas.**

</div>

Agente de prospección B2B por correo, **personal y gratuito**, de un solo usuario.
6 pasos (de analizar tu empresa a redactar correos personalizados), envío controlado
por cron y lectura de respuestas por IMAP.

## Stack

- Next.js 14 (App Router) + TypeScript + Tailwind + lucide-react
- Supabase (Postgres) — acceso solo desde el servidor con service role key
- LLM: Gemini (gratis) por defecto, Groq como alternativa (`LLM_PROVIDER`)
- Búsqueda web: Tavily · Leads: OpenStreetMap (Google Places opcional)
- Envío: nodemailer (SMTP Gmail) · Lectura: imapflow
- Despliegue: Vercel (cada paso es una API route independiente, estado en BD + polling)

## 1. Crear el proyecto en Supabase

1. Entra en https://supabase.com y crea un proyecto nuevo (plan gratis).
2. Abre **SQL Editor** y pega todo el contenido de `supabase/migration.sql`. Ejecuta.
3. En **Project Settings → API** copia:
   - `Project URL` → `SUPABASE_URL`
   - `service_role` key (la **secreta**, no la `anon`) → `SUPABASE_SERVICE_ROLE_KEY`

## 2. Configurar Gmail (SMTP + IMAP)

1. Activa la verificación en dos pasos en tu cuenta de Google.
2. Crea una **app password** en https://myaccount.google.com/apppasswords (16 caracteres).
3. En `.env`: `SMTP_USER` = tu correo completo; `SMTP_PASS` = la app password **sin espacios**.
4. En Gmail, activa IMAP (Configuración → Reenvío y correo POP/IMAP → Activar IMAP).

## 3. Configurar el proyecto

```bash
cp .env.example .env   # rellena todas las variables
npm install
npm run dev            # http://localhost:3000
```

Imprescindibles: `APP_PASSWORD`, `SESSION_SECRET`, `SUPABASE_*`,
`GEMINI_API_KEY` (o `GROQ_API_KEY` + `LLM_PROVIDER=groq`), `TAVILY_API_KEY`.

## 4. Desplegar en Vercel

1. Sube el repo a GitHub/GitLab e impórtalo en https://vercel.com (plan gratis).
2. En **Settings → Environment Variables** añade todas las variables del `.env`.
3. Deploy. `vercel.json` ya incluye los crons:
   - `/api/cron/send` cada 5 minutos (cola de envío)
   - `/api/cron/replies` cada 10 minutos (IMAP + clasificación)
4. (Recomendado) Añade `CRON_SECRET` en env vars: Vercel envía automáticamente
   `Authorization: Bearer <secret>` a los crons.

## 5. Uso

1. Entra con tu `APP_PASSWORD`.
2. Pega la URL de tu empresa (o descripción si no tienes web) y pulsa **Comenzar**.
3. Recorre los 6 pasos; cada uno es independiente y reintentable.
4. En **Revisión de correos**, edita/aprueba/rechaza borradores (individual o en bloque).
5. En **Envíos y respuestas**: métricas por campaña, límite diario, dry-run y
   aprobación manual de las respuestas propuestas por el LLM.

## Seguridad y reglas de calidad

- **Dry-run activado por defecto**: el cron marca como enviados sin enviar.
- Solo se envían correos **aprobados manualmente**; las réplicas también.
- Lista de supresión automática: bajas y rebotes SMTP 5xx nunca reciben más correos.
- Emails inferidos se validan solo con **registros MX** (nunca por SMTP).
- Scraping con User-Agent propio, timeout y respeto de `robots.txt`.
- Ninguna clave en el código: todo va en variables de entorno.
