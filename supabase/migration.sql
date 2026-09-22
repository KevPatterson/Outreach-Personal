-- ============================================================
-- OutreachPersonal - Migración inicial (Supabase / Postgres)
-- Ejecutar en: SQL Editor del dashboard de Supabase
-- ============================================================

create extension if not exists "uuid-ossp";

-- Proyecto (uno por usuario; la app es de un solo usuario)
create table if not exists projects (
  id              uuid primary key default uuid_generate_v4(),
  user_id         text not null default 'single-user',
  website_url     text,
  website_description text,
  company_profile jsonb,                 -- resultado del paso 1 (LLM)
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- Competidores (paso 2)
create table if not exists competitors (
  id             uuid primary key default uuid_generate_v4(),
  project_id     uuid not null references projects(id) on delete cascade,
  name           text not null,
  website        text,
  summary        text,
  differentiation text,                   -- en qué se diferencia MI empresa
  created_at     timestamptz not null default now()
);
create index if not exists competitors_project_idx on competitors(project_id);

-- Campañas / segmentos ICP (paso 3)
create table if not exists campaigns (
  id               uuid primary key default uuid_generate_v4(),
  project_id       uuid not null references projects(id) on delete cascade,
  name             text not null,
  description      text,
  target_role      text,
  location_query   text,                  -- ej: "Madrid, España"
  company_size     text,
  fit_score        int check (fit_score between 0 and 100),
  fit_justification text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists campaigns_project_idx on campaigns(project_id);

-- Empresas prospecto (paso 4)
create table if not exists companies (
  id          uuid primary key default uuid_generate_v4(),
  campaign_id uuid not null references campaigns(id) on delete cascade,
  name        text not null,
  website     text,
  phone       text,
  address     text,
  source      text default 'openstreetmap',
  raw         jsonb,                      -- datos crudos del proveedor
  created_at  timestamptz not null default now(),
  unique (campaign_id, website)
);
create index if not exists companies_campaign_idx on companies(campaign_id);

-- Contactos / decisores (paso 5)
create table if not exists contacts (
  id           uuid primary key default uuid_generate_v4(),
  company_id   uuid not null references companies(id) on delete cascade,
  full_name    text,
  role         text,
  email        text,
  email_origin text check (email_origin in ('found','inferred')),
  email_valid  boolean,                   -- true si el dominio tiene registros MX
  created_at   timestamptz not null default now(),
  unique (company_id, email)
);
create index if not exists contacts_company_idx on contacts(company_id);
create index if not exists contacts_email_idx on contacts(email);

-- Correos (paso 6 + envío). Estado: draft/approved/rejected/sent/failed
create table if not exists emails (
  id            uuid primary key default uuid_generate_v4(),
  contact_id    uuid not null references contacts(id) on delete cascade,
  campaign_id   uuid not null references campaigns(id) on delete cascade,
  subject       text not null,
  body          text not null,
  status        text not null default 'draft'
                check (status in ('draft','approved','rejected','sent','failed')),
  error         text,
  sent_at       timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists emails_status_idx on emails(status);
create index if not exists emails_campaign_idx on emails(campaign_id);

-- Respuestas recibidas por IMAP y clasificadas por el LLM
create table if not exists replies (
  id              uuid primary key default uuid_generate_v4(),
  email_id        uuid not null references emails(id) on delete cascade,
  from_email      text not null,
  subject         text,
  body            text,
  classification  text check (classification in
                  ('interesado','no_ahora','no_interesado','baja','fuera_oficina','otro')),
  proposed_reply  text,                   -- borrador propuesto por el LLM
  draft_status    text not null default 'pending'
                  check (draft_status in ('pending','approved','sent','rejected')),
  sent_at         timestamptz,
  created_at      timestamptz not null default now()
);
create index if not exists replies_email_idx on replies(email_id);
create index if not exists replies_status_idx on replies(draft_status);

-- Lista de supresión: nunca reenviar a quien se dio de baja o rebotó
create table if not exists suppression_list (
  id         uuid primary key default uuid_generate_v4(),
  email      text not null unique,
  reason     text not null check (reason in ('unsubscribe','bounce','manual')),
  created_at timestamptz not null default now()
);

-- Configuración clave/valor (límite diario, dry-run, firma, etc.)
create table if not exists settings (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz not null default now()
);

-- Estado del pipeline: permite reintentar un paso sin repetir los anteriores
create table if not exists pipeline_runs (
  id          uuid primary key default uuid_generate_v4(),
  project_id  uuid not null references projects(id) on delete cascade,
  step        text not null check (step in
              ('analyze','competitors','campaigns','companies','contacts','emails')),
  status      text not null default 'pending'
              check (status in ('pending','running','done','error')),
  error       text,
  result      jsonb,
  started_at  timestamptz,
  finished_at timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists pipeline_runs_project_step_idx on pipeline_runs(project_id, step, created_at desc);

-- Datos iniciales: configuración por defecto
insert into settings (key, value) values
  ('limits', '{"dailyLimit": 30, "dryRun": true}'),
  ('signature', '{"name": "", "title": "", "phone": ""}')
on conflict (key) do nothing;
