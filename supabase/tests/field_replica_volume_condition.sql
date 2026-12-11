-- Teste PostgreSQL isolado da migration da rastreabilidade por réplica (fase A):
--   20261211120000_field_replica_volume_condition.sql
-- Executar num banco descartável a partir deste arquivo; não usa dados reais.
-- As tabelas abaixo são uma cópia mínima das de verdade, só com o que a migration toca.
\set ON_ERROR_STOP on

do $roles$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin bypassrls;
  end if;
end
$roles$;

create schema if not exists private;

create table public.field_diary_entries (
  id text primary key,
  campaign_id text, campaign_name text not null, campaign_day integer,
  entry_date date not null, collection_time time, collection_started_at timestamptz,
  location_name text not null, sia text, municipality text,
  latitude numeric, longitude numeric, coordinate_source text, gps_accuracy_m numeric,
  execution_status text, relocation_reason text,
  field_team_name text, field_team_members text[], created_by_name text,
  water_visual_conditions text[], weather_conditions text, point_accessibility text,
  has_occurrence boolean, occurrence_type text, occurrence_description text,
  photos jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

create table public.field_diary_samples (
  id uuid primary key default gen_random_uuid(),
  entry_id text not null references public.field_diary_entries(id),
  sample_code text not null unique, project_code text not null,
  sample_type text not null, sequence integer not null,
  depth_m numeric, quantity numeric, quantity_unit text not null,
  specification text, conservation text not null, preservative text,
  packaging text, box_position text, manual_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.field_parameters (id text primary key, label text, unit text, biolog_column text, sort_order integer);
create table public.field_parameter_readings (
  id uuid primary key default gen_random_uuid(),
  entry_id text not null references public.field_diary_entries(id),
  parameter_id text not null, value numeric, unit text, depth_m numeric,
  measured_time text, equipment text, updated_at timestamptz not null default now()
);
create table private.field_sample_handoffs (
  sample_id uuid not null, consumer text not null, state text not null, content_hash text not null,
  consumer_sample_id text, consumer_code text, reason text,
  first_receipt_at timestamptz not null default now(), last_receipt_at timestamptz not null default now(),
  checked_at timestamptz
);

create function public.biolog_sample_source_updated_at(p_sample_id uuid)
returns timestamptz language sql stable as $$
  select greatest(s.updated_at, e.updated_at)
  from public.field_diary_samples s join public.field_diary_entries e on e.id = s.entry_id
  where s.id = p_sample_id;
$$;

insert into public.field_diary_entries (id, campaign_name, entry_date, location_name, sia) values
  ('registro-1', '4ª Campanha', '2026-11-07', 'Rio A', '136');

-- Amostra gravada ANTES da migration: tem de continuar igual depois dela.
insert into public.field_diary_samples
  (id, entry_id, sample_code, project_code, sample_type, sequence, depth_m, quantity, quantity_unit, conservation)
values
  ('00000000-0000-4000-8000-000000000001', 'registro-1', 'YVA-0136-071126-0905-AG1', 'YVA', 'water', 1, 0, 250, 'mL', 'LONGMIRE');

-- Aplicação dupla comprova idempotência.
\ir ../migrations/20261211120000_field_replica_volume_condition.sql
\ir ../migrations/20261211120000_field_replica_volume_condition.sql

create schema yvae_test;

create or replace function yvae_test.assert_true(p_condition boolean, p_message text)
returns void
language plpgsql
as $function$
begin
  if not coalesce(p_condition, false) then
    raise exception 'ASSERT FAILED: %', p_message;
  end if;
end
$function$;

create or replace function yvae_test.assert_rejected(p_sql text, p_message text)
returns void
language plpgsql
as $function$
begin
  begin
    execute p_sql;
  exception
    when check_violation then
      return;
  end;
  raise exception 'ASSERT FAILED (aceitou o que devia recusar): %', p_message;
end
$function$;

-- 1. A amostra antiga não mudou: colunas novas nulas, volume igual.
select yvae_test.assert_true(
  (select quantity = 250 and quantity_confirmed is null and filtration_start_time is null
          and filtration_end_time is null and notes is null
     from public.field_diary_samples where sample_code = 'YVA-0136-071126-0905-AG1'),
  'amostra gravada antes da migration fica com as colunas novas nulas'
);
select yvae_test.assert_true(
  (select water_turbidity is null and rain_last_24h is null from public.field_diary_entries where id = 'registro-1'),
  'registro gravado antes da migration fica sem turbidez e sem chuva'
);

-- 2. Cada regra existe uma vez só (a segunda aplicação não duplicou).
select yvae_test.assert_true(
  (select count(*) = 5 from pg_constraint where conname in (
     'field_diary_samples_filtration_start_ck', 'field_diary_samples_filtration_end_ck', 'field_diary_samples_notes_ck',
     'field_diary_entries_water_turbidity_ck', 'field_diary_entries_rain_last_24h_ck')),
  'cinco regras de formato, uma de cada'
);

-- 3. Valores válidos entram.
insert into public.field_diary_samples
  (id, entry_id, sample_code, project_code, sample_type, sequence, depth_m, quantity, quantity_unit, conservation,
   quantity_confirmed, filtration_start_time, filtration_end_time, notes)
values
  ('00000000-0000-4000-8000-000000000002', 'registro-1', 'YVA-0136-071126-0905-AG2', 'YVA', 'water', 2, 0, 180, 'mL', 'LONGMIRE',
   true, '09:12', '09:31', 'Filtro entupiu aos 180 mL'),
  ('00000000-0000-4000-8000-000000000003', 'registro-1', 'YVA-0136-071126-0905-AG3', 'YVA', 'water', 3, 0, 250, 'mL', 'LONGMIRE',
   false, '23:59', null, null);
update public.field_diary_entries set water_turbidity = 'muito_turva', rain_last_24h = 'forte' where id = 'registro-1';
update public.field_diary_entries set water_turbidity = 'clara', rain_last_24h = 'nao_sei' where id = 'registro-1';

-- 4. O banco recusa o que foge do formato.
select yvae_test.assert_rejected(
  $sql$update public.field_diary_samples set filtration_start_time = '9:12' where sequence = 2$sql$,
  'hora de início sem os dois dígitos'
);
select yvae_test.assert_rejected(
  $sql$update public.field_diary_samples set filtration_end_time = '24:00' where sequence = 2$sql$,
  'hora de fim inexistente'
);
select yvae_test.assert_rejected(
  $sql$update public.field_diary_samples set filtration_end_time = '09:31:00' where sequence = 2$sql$,
  'hora de fim com segundos'
);
select yvae_test.assert_rejected(
  $sql$update public.field_diary_samples set notes = '' where sequence = 2$sql$,
  'observação vazia (deve ser nula)'
);
select yvae_test.assert_rejected(
  $sql$update public.field_diary_samples set notes = ' com espaço ' where sequence = 2$sql$,
  'observação com espaço sobrando'
);
select yvae_test.assert_rejected(
  $sql$update public.field_diary_samples set notes = repeat('x', 501) where sequence = 2$sql$,
  'observação com mais de 500 caracteres'
);
select yvae_test.assert_rejected(
  $sql$update public.field_diary_entries set water_turbidity = 'Turva' where id = 'registro-1'$sql$,
  'turbidez fora da lista'
);
select yvae_test.assert_rejected(
  $sql$update public.field_diary_entries set rain_last_24h = 'sim' where id = 'registro-1'$sql$,
  'chuva fora da lista'
);

-- 5. A linha entregue ao Biolog leva as colunas novas (e continua com as antigas).
select yvae_test.assert_true(
  (select row_json -> 'sample' ->> 'quantity_confirmed' = 'true'
      and row_json -> 'sample' ->> 'filtration_start_time' = '09:12'
      and row_json -> 'sample' ->> 'filtration_end_time' = '09:31'
      and row_json -> 'sample' ->> 'notes' = 'Filtro entupiu aos 180 mL'
      and row_json -> 'sample' ->> 'quantity' = '180'
      and row_json -> 'sample' ? 'manual_code'
      and row_json -> 'entry' ->> 'water_turbidity' = 'clara'
      and row_json -> 'entry' ->> 'rain_last_24h' = 'nao_sei'
      and row_json -> 'entry' ->> 'sia' = '136'
      and row_json ->> 'handoff' is null
   from (select public.biolog_sample_row(s, 'biolog') as row_json
           from public.field_diary_samples s where s.sequence = 2) q),
  'biolog_sample_row leva volume conferido, filtração, observação, turbidez e chuva'
);
select yvae_test.assert_true(
  (select row_json -> 'sample' -> 'quantity_confirmed' = 'null'::jsonb
      and row_json -> 'sample' -> 'filtration_start_time' = 'null'::jsonb
      and row_json -> 'sample' -> 'notes' = 'null'::jsonb
   from (select public.biolog_sample_row(s, 'biolog') as row_json
           from public.field_diary_samples s where s.sequence = 1) q),
  'amostra antiga sai com as colunas novas nulas'
);

-- 6. A função continua fechada para quem não é o servidor.
select yvae_test.assert_true(
  not has_function_privilege('anon', 'public.biolog_sample_row(public.field_diary_samples, text)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.biolog_sample_row(public.field_diary_samples, text)', 'EXECUTE')
  and has_function_privilege('service_role', 'public.biolog_sample_row(public.field_diary_samples, text)', 'EXECUTE'),
  'biolog_sample_row só para o servidor'
);

select 'field_replica_volume_condition: OK' as resultado;
