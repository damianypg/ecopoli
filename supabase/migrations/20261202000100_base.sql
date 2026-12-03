-- EcoPoli · Fase 1 · Esquema base
-- Tablas: bins, litter_reports, candidate_sites, classifications, evaluations.
-- Coordenadas en geography(Point, 4326) con columnas lat/lon generadas para leerlas
-- fácilmente desde supabase-js (PostgREST devuelve geography como WKB hexadecimal).
--
-- Valores de dominio en texto + CHECK (más fáciles de cambiar que un ENUM).
-- Los slugs coinciden con lib/data/types.ts y config/tachos.ts.
--
-- AVISO MVP ACADÉMICO: las políticas permiten insertar a cualquiera (rol anon) en
-- bins y candidate_sites. Hay que restringirlo a administradores autenticados
-- antes de un uso real (ver DECISIONES.md).

create extension if not exists postgis with schema extensions;

-- ---------------------------------------------------------------------------
-- bins: tachos existentes en el campus
-- ---------------------------------------------------------------------------
create table public.bins (
  id uuid primary key default gen_random_uuid(),
  location extensions.geography(Point, 4326) not null,
  lat double precision generated always as (extensions.st_y(location::extensions.geometry)) stored,
  lon double precision generated always as (extensions.st_x(location::extensions.geometry)) stored,
  color text not null check (color in ('azul', 'verde', 'negro', 'rojo', 'naranja')),
  category text not null check (category in ('reciclables', 'organicos', 'no_reciclables', 'peligrosos', 'especiales')),
  capacity_l integer check (capacity_l > 0 and capacity_l <= 5000),
  condition text not null default 'bueno' check (condition in ('bueno', 'danado', 'sin_tapa')),
  fill_level text check (fill_level in ('vacio', 'medio', 'lleno', 'desbordado')),
  litter_around text check (litter_around in ('ninguna', 'poca', 'mucha')),
  photo_url text,
  notes text check (char_length(notes) <= 1000),
  -- Solo visible para el administrador (ver privilegios de columna más abajo).
  recorded_by text check (char_length(recorded_by) <= 120),
  recorded_at timestamptz not null default now(),
  campus_zone text check (char_length(campus_zone) <= 80),
  simulated boolean not null default false
);

comment on table public.bins is 'Tachos existentes en el campus ESPOCH (relevados en recorrido o simulados).';
comment on column public.bins.recorded_by is 'Quién registró el tacho. Solo lo ve el administrador.';
comment on column public.bins.simulated is 'true = dato simulado para la demo, no relevado en campo.';

-- ---------------------------------------------------------------------------
-- litter_reports: reportes anónimos de basura acumulada
-- ---------------------------------------------------------------------------
create table public.litter_reports (
  id uuid primary key default gen_random_uuid(),
  location extensions.geography(Point, 4326) not null,
  lat double precision generated always as (extensions.st_y(location::extensions.geometry)) stored,
  lon double precision generated always as (extensions.st_x(location::extensions.geometry)) stored,
  waste_type text not null check (waste_type in ('reciclables', 'organicos', 'no_reciclables', 'peligrosos', 'especiales')),
  quantity text not null check (quantity in ('poca', 'media', 'mucha')),
  photo_url text,
  source text not null default 'app' check (source in ('recorrido', 'app')),
  created_at timestamptz not null default now(),
  simulated boolean not null default false
);

comment on table public.litter_reports is 'Reportes anónimos de basura acumulada. No guarda datos de quien reporta.';

-- ---------------------------------------------------------------------------
-- candidate_sites: lugares donde sí se puede poner un tacho
-- ---------------------------------------------------------------------------
create table public.candidate_sites (
  id uuid primary key default gen_random_uuid(),
  location extensions.geography(Point, 4326) not null,
  lat double precision generated always as (extensions.st_y(location::extensions.geometry)) stored,
  lon double precision generated always as (extensions.st_x(location::extensions.geometry)) stored,
  description text check (char_length(description) <= 500),
  feasible boolean not null default true,
  simulated boolean not null default false
);

comment on table public.candidate_sites is 'Sitios candidatos para ubicar tachos (entrada del modelo de set covering).';

-- ---------------------------------------------------------------------------
-- classifications: cada foto clasificada en la app (la foto no se guarda)
-- ---------------------------------------------------------------------------
create table public.classifications (
  id uuid primary key default gen_random_uuid(),
  predicted_class text not null check (char_length(predicted_class) <= 60),
  confidence real not null check (confidence >= 0 and confidence <= 1),
  corrected_class text check (char_length(corrected_class) <= 60),
  -- Solo se llena si el usuario corrige (DECISIONES-NOCHE §7: la foto no se guarda salvo al corregir).
  photo_url text,
  location extensions.geography(Point, 4326),
  lat double precision generated always as (extensions.st_y(location::extensions.geometry)) stored,
  lon double precision generated always as (extensions.st_x(location::extensions.geometry)) stored,
  created_at timestamptz not null default now()
);

comment on table public.classifications is 'Resultados del clasificador. corrected_class se llena si el usuario toca "Corregir".';

-- ---------------------------------------------------------------------------
-- evaluations: cada corrida del modelo de ubicación de tachos (cada 1–2 años)
-- ---------------------------------------------------------------------------
create table public.evaluations (
  id uuid primary key default gen_random_uuid(),
  run_at timestamptz not null default now(),
  params jsonb not null default '{}'::jsonb,
  n_recommended integer not null check (n_recommended >= 0),
  result jsonb not null, -- FeatureCollection GeoJSON con los tachos recomendados
  notes text,
  simulated boolean not null default false
);

comment on table public.evaluations is 'Corridas del modelo DBSCAN + set covering. Solo se insertan con service_role (scripts de ml/).';

-- ---------------------------------------------------------------------------
-- Índices
-- ---------------------------------------------------------------------------
create index bins_location_gix on public.bins using gist (location);
create index litter_reports_location_gix on public.litter_reports using gist (location);
create index candidate_sites_location_gix on public.candidate_sites using gist (location);
create index classifications_location_gix on public.classifications using gist (location);

create index litter_reports_created_at_idx on public.litter_reports (created_at desc);
create index classifications_created_at_idx on public.classifications (created_at desc);
create index evaluations_run_at_idx on public.evaluations (run_at desc);

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.bins enable row level security;
alter table public.litter_reports enable row level security;
alter table public.candidate_sites enable row level security;
alter table public.classifications enable row level security;
alter table public.evaluations enable row level security;

-- Lectura pública
create policy "bins: lectura pública" on public.bins
  for select to anon, authenticated using (true);
create policy "litter_reports: lectura pública" on public.litter_reports
  for select to anon, authenticated using (true);
create policy "candidate_sites: lectura pública" on public.candidate_sites
  for select to anon, authenticated using (true);
create policy "classifications: lectura pública" on public.classifications
  for select to anon, authenticated using (true);
create policy "evaluations: lectura pública" on public.evaluations
  for select to anon, authenticated using (true);

-- Inserción anónima (reportes y clasificaciones). Desde la app nunca se insertan
-- datos marcados como simulados.
create policy "litter_reports: inserción anónima" on public.litter_reports
  for insert to anon, authenticated with check (simulated = false);
create policy "classifications: inserción anónima" on public.classifications
  for insert to anon, authenticated with check (true);

-- MVP académico: cualquiera puede registrar tachos y sitios candidatos.
-- TODO: restringir a administradores autenticados (ver DECISIONES.md).
create policy "bins: inserción abierta (MVP)" on public.bins
  for insert to anon, authenticated with check (simulated = false);
create policy "candidate_sites: inserción abierta (MVP)" on public.candidate_sites
  for insert to anon, authenticated with check (simulated = false);

-- evaluations: sin política de inserción → solo service_role (ignora RLS).

-- ---------------------------------------------------------------------------
-- Privilegios de columna: recorded_by solo para el administrador
-- ---------------------------------------------------------------------------
-- RLS filtra filas, no columnas; se quita SELECT de tabla y se concede por columna.
-- Consecuencia: desde supabase-js con la clave anon hay que listar las columnas
-- (select('*') fallaría). lib/data/supabase-store.ts ya lo hace.
revoke select on public.bins from anon, authenticated;
grant select (id, location, lat, lon, color, category, capacity_l, condition, fill_level,
              litter_around, photo_url, notes, recorded_at, campus_zone, simulated)
  on public.bins to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Corrección de una clasificación sin dar UPDATE general a anon
-- ---------------------------------------------------------------------------
-- Solo permite fijar corrected_class una vez y en las últimas 24 h.
create or replace function public.correct_classification(p_id uuid, p_class text, p_photo_url text default null)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  if p_class is null or char_length(p_class) = 0 or char_length(p_class) > 60 then
    raise exception 'clase corregida inválida';
  end if;
  update public.classifications
     set corrected_class = p_class,
         photo_url = p_photo_url
   where id = p_id
     and corrected_class is null
     and created_at > now() - interval '24 hours';
  get diagnostics n = row_count;
  return n = 1;
end;
$$;

revoke all on function public.correct_classification(uuid, text, text) from public;
grant execute on function public.correct_classification(uuid, text, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Storage: bucket público para fotos de reportes y tachos (EXIF se borra en el
-- cliente antes de subir). Límite 5 MB, solo imágenes.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos', 'fotos', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "fotos: subida anónima (MVP)" on storage.objects
  for insert to anon, authenticated with check (bucket_id = 'fotos');
