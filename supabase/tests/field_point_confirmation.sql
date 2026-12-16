-- Teste PostgreSQL isolado da migration da confirmação do ponto (fase C):
--   20261211150000_field_point_confirmation.sql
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

-- A fase A vem antes (a função do Biolog da fase C parte da dela).
\ir ../migrations/20261211120000_field_replica_volume_condition.sql

update public.field_diary_entries
   set latitude = -25.44, longitude = -49.15, coordinate_source = 'gps', gps_accuracy_m = 6,
       water_turbidity = 'turva', rain_last_24h = 'forte'
 where id = 'registro-1';

-- Aplicação dupla comprova idempotência.
\ir ../migrations/20261211150000_field_point_confirmation.sql
\ir ../migrations/20261211150000_field_point_confirmation.sql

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

-- 1. O registro antigo não mudou: colunas novas nulas, coordenada e condição da água iguais.
select yvae_test.assert_true(
  (select planned_distance_m is null and point_radius_m is null and point_choice is null
          and point_distance_reason is null and latitude = -25.44 and longitude = -49.15
          and coordinate_source = 'gps' and water_turbidity = 'turva' and rain_last_24h = 'forte'
     from public.field_diary_entries where id = 'registro-1'),
  'registro gravado antes da migration fica com as colunas novas nulas e o resto igual'
);

-- 2. Cada regra existe uma vez só (a segunda aplicação não duplicou).
select yvae_test.assert_true(
  (select count(*) = 4 from pg_constraint where conname in (
     'field_diary_entries_planned_distance_ck', 'field_diary_entries_point_radius_ck',
     'field_diary_entries_point_choice_ck', 'field_diary_entries_point_distance_reason_ck')),
  'quatro regras de formato, uma de cada'
);

-- 3. A linha antiga entregue ao Biolog sai com as colunas novas nulas (e as da fase A).
select yvae_test.assert_true(
  (select row_json -> 'entry' -> 'planned_distance_m' = 'null'::jsonb
      and row_json -> 'entry' -> 'point_radius_m' = 'null'::jsonb
      and row_json -> 'entry' -> 'point_choice' = 'null'::jsonb
      and row_json -> 'entry' -> 'point_distance_reason' = 'null'::jsonb
      and row_json -> 'entry' ->> 'water_turbidity' = 'turva'
      and row_json -> 'sample' ? 'quantity_confirmed'
      and row_json -> 'sample' ? 'manual_code'
   from (select public.biolog_sample_row(s, 'biolog') as row_json
           from public.field_diary_samples s where s.sequence = 1) q),
  'registro antigo sai para o Biolog com as colunas novas nulas'
);

-- 4. Valores válidos entram.
update public.field_diary_entries
   set planned_distance_m = 320, point_radius_m = 2000, point_choice = 'sugestao_gps'
 where id = 'registro-1';
update public.field_diary_entries
   set planned_distance_m = 3400, point_radius_m = 2000, point_choice = 'lista',
       point_distance_reason = 'Acesso ao ponto planejado fechado; coleta na ponte mais próxima'
 where id = 'registro-1';
update public.field_diary_entries set planned_distance_m = 0, point_radius_m = 50 where id = 'registro-1';
update public.field_diary_entries set planned_distance_m = 3400, point_radius_m = 50000 where id = 'registro-1';
-- Distância sem raio (aparelho sem os padrões da campanha) também vale.
update public.field_diary_entries set planned_distance_m = 3400, point_radius_m = null where id = 'registro-1';
update public.field_diary_entries set planned_distance_m = 3400, point_radius_m = 2000 where id = 'registro-1';

-- 5. O banco recusa o que foge do formato.
select yvae_test.assert_rejected(
  $sql$update public.field_diary_entries set planned_distance_m = -1 where id = 'registro-1'$sql$,
  'distância negativa'
);
select yvae_test.assert_rejected(
  $sql$update public.field_diary_entries set point_radius_m = 49 where id = 'registro-1'$sql$,
  'raio menor que 50 m'
);
select yvae_test.assert_rejected(
  $sql$update public.field_diary_entries set point_radius_m = 50001 where id = 'registro-1'$sql$,
  'raio maior que 50 km'
);
select yvae_test.assert_rejected(
  $sql$update public.field_diary_entries set planned_distance_m = null where id = 'registro-1'$sql$,
  'raio sem distância'
);
select yvae_test.assert_rejected(
  $sql$update public.field_diary_entries set point_choice = 'gps' where id = 'registro-1'$sql$,
  'modo de definir o ponto fora da lista'
);
select yvae_test.assert_rejected(
  $sql$update public.field_diary_entries set point_distance_reason = '' where id = 'registro-1'$sql$,
  'justificativa vazia (deve ser nula)'
);
select yvae_test.assert_rejected(
  $sql$update public.field_diary_entries set point_distance_reason = ' com espaço ' where id = 'registro-1'$sql$,
  'justificativa com espaço sobrando'
);
select yvae_test.assert_rejected(
  $sql$update public.field_diary_entries set point_distance_reason = repeat('x', 501) where id = 'registro-1'$sql$,
  'justificativa com mais de 500 caracteres'
);

-- 6. A linha entregue ao Biolog leva as colunas novas preenchidas.
select yvae_test.assert_true(
  (select row_json -> 'entry' ->> 'planned_distance_m' = '3400'
      and row_json -> 'entry' ->> 'point_radius_m' = '2000'
      and row_json -> 'entry' ->> 'point_choice' = 'lista'
      and row_json -> 'entry' ->> 'point_distance_reason' like 'Acesso ao ponto planejado fechado%'
      and row_json -> 'entry' ->> 'gps_accuracy_m' = '6'
      and row_json -> 'entry' ->> 'sia' = '136'
      and row_json ->> 'handoff' is null
   from (select public.biolog_sample_row(s, 'biolog') as row_json
           from public.field_diary_samples s where s.sequence = 1) q),
  'biolog_sample_row leva a distância, o raio, o modo e a justificativa'
);

-- 7. A função continua fechada: só o serviço executa.
select yvae_test.assert_true(
  not has_function_privilege('anon', 'public.biolog_sample_row(public.field_diary_samples, text)', 'execute')
  and not has_function_privilege('authenticated', 'public.biolog_sample_row(public.field_diary_samples, text)', 'execute')
  and has_function_privilege('service_role', 'public.biolog_sample_row(public.field_diary_samples, text)', 'execute'),
  'biolog_sample_row só para service_role'
);

select 'field_point_confirmation: OK' as resultado;
