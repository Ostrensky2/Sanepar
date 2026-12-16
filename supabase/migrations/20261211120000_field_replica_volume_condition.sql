-- Rastreabilidade por réplica (fase A): volume conferido, tempo de filtração e
-- observação de cada réplica; turbidez visual e chuva das últimas 24 h por ponto.
--
-- Motivo: relacionar tempo de filtração, turbidez e volume filtrado com a inibição
-- da PCR no laboratório, réplica por réplica.
--
-- Só acrescenta colunas opcionais e regras de formato. Nenhuma linha existente muda:
-- todas ficam com as colunas novas nulas, e o app trata nulo como "não informado".
--   - quantity_confirmed nulo = amostra gravada antes desta versão (não se sabe se o
--     volume foi conferido); false = gravada pela versão nova sem conferir; true = a
--     equipe conferiu ou digitou o volume.
--
-- A conexão com o Biolog (contrato yvae-biolog/1) passa a levar esses dados SOMENTE
-- quando preenchidos, para o código de conferência das amostras já entregues não mudar.

alter table public.field_diary_samples
  add column if not exists quantity_confirmed boolean,
  add column if not exists filtration_start_time text,
  add column if not exists filtration_end_time text,
  add column if not exists notes text;

alter table public.field_diary_entries
  add column if not exists water_turbidity text,
  add column if not exists rain_last_24h text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'field_diary_samples_filtration_start_ck'
      and conrelid = 'public.field_diary_samples'::regclass
  ) then
    alter table public.field_diary_samples
      add constraint field_diary_samples_filtration_start_ck
      check (filtration_start_time is null or filtration_start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'field_diary_samples_filtration_end_ck'
      and conrelid = 'public.field_diary_samples'::regclass
  ) then
    alter table public.field_diary_samples
      add constraint field_diary_samples_filtration_end_ck
      check (filtration_end_time is null or filtration_end_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'field_diary_samples_notes_ck'
      and conrelid = 'public.field_diary_samples'::regclass
  ) then
    alter table public.field_diary_samples
      add constraint field_diary_samples_notes_ck
      check (notes is null or (char_length(notes) between 1 and 500 and notes = btrim(notes)));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'field_diary_entries_water_turbidity_ck'
      and conrelid = 'public.field_diary_entries'::regclass
  ) then
    alter table public.field_diary_entries
      add constraint field_diary_entries_water_turbidity_ck
      check (water_turbidity is null or water_turbidity in ('clara', 'pouco_turva', 'turva', 'muito_turva'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'field_diary_entries_rain_last_24h_ck'
      and conrelid = 'public.field_diary_entries'::regclass
  ) then
    alter table public.field_diary_entries
      add constraint field_diary_entries_rain_last_24h_ck
      check (rain_last_24h is null or rain_last_24h in ('nao', 'fraca', 'forte', 'nao_sei'));
  end if;
end
$$;

comment on column public.field_diary_samples.quantity_confirmed is
  'Volume conferido pela equipe: true = conferiu ou digitou; false = ficou o valor sugerido; nulo = gravada antes desta regra.';
comment on column public.field_diary_samples.filtration_start_time is
  'Hora local (HH:MM) em que a filtração desta réplica começou.';
comment on column public.field_diary_samples.filtration_end_time is
  'Hora local (HH:MM) em que a filtração desta réplica terminou.';
comment on column public.field_diary_samples.notes is
  'Observação da réplica (ex.: filtro entupiu, trocou de filtro).';
comment on column public.field_diary_entries.water_turbidity is
  'Turbidez visual da água no ponto: clara, pouco_turva, turva ou muito_turva.';
comment on column public.field_diary_entries.rain_last_24h is
  'Chuva nas últimas 24 horas no ponto: nao, fraca, forte ou nao_sei.';

-- A linha da amostra entregue ao Biolog ganha as colunas novas. O resto da função é o
-- mesmo da migração 20261129150000.
create or replace function public.biolog_sample_row(s public.field_diary_samples, p_consumer text)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'sample', jsonb_build_object(
      'id', s.id, 'entry_id', s.entry_id, 'sample_code', s.sample_code, 'project_code', s.project_code,
      'sample_type', s.sample_type, 'sequence', s.sequence, 'depth_m', s.depth_m, 'quantity', s.quantity,
      'quantity_unit', s.quantity_unit, 'specification', s.specification, 'conservation', s.conservation,
      'preservative', s.preservative, 'packaging', s.packaging, 'box_position', s.box_position,
      'manual_code', s.manual_code,
      'quantity_confirmed', s.quantity_confirmed,
      'filtration_start_time', s.filtration_start_time, 'filtration_end_time', s.filtration_end_time,
      'notes', s.notes,
      'created_at', s.created_at
    ),
    'entry', (
      select jsonb_build_object(
        'id', e.id, 'campaign_id', e.campaign_id, 'campaign_name', e.campaign_name, 'campaign_day', e.campaign_day,
        'entry_date', e.entry_date, 'collection_time', e.collection_time, 'collection_started_at', e.collection_started_at,
        'location_name', e.location_name, 'sia', e.sia, 'municipality', e.municipality,
        'latitude', e.latitude, 'longitude', e.longitude, 'coordinate_source', e.coordinate_source,
        'gps_accuracy_m', e.gps_accuracy_m, 'execution_status', e.execution_status, 'relocation_reason', e.relocation_reason,
        'field_team_name', e.field_team_name, 'field_team_members', to_jsonb(e.field_team_members),
        'created_by_name', e.created_by_name,
        'water_visual_conditions', to_jsonb(e.water_visual_conditions), 'weather_conditions', e.weather_conditions,
        'point_accessibility', e.point_accessibility, 'has_occurrence', e.has_occurrence,
        'occurrence_type', e.occurrence_type, 'occurrence_description', e.occurrence_description,
        'water_turbidity', e.water_turbidity, 'rain_last_24h', e.rain_last_24h,
        'photos', e.photos
      )
      from public.field_diary_entries e where e.id = s.entry_id
    ),
    'readings', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id, 'parameter_id', r.parameter_id, 'label', p.label, 'catalog_unit', p.unit,
        'biolog_column', p.biolog_column, 'value', r.value, 'unit', r.unit, 'depth_m', r.depth_m,
        'measured_time', r.measured_time, 'equipment', r.equipment
      ) order by p.sort_order nulls last, r.parameter_id, r.depth_m nulls first, r.id)
      from public.field_parameter_readings r
      left join public.field_parameters p on p.id = r.parameter_id
      where r.entry_id = s.entry_id
    ), '[]'::jsonb),
    'sourceUpdatedAt', public.biolog_sample_source_updated_at(s.id),
    'handoff', (
      select jsonb_build_object(
        'state', h.state, 'contentHash', h.content_hash, 'consumerSampleId', h.consumer_sample_id,
        'consumerCode', h.consumer_code, 'reason', h.reason, 'firstReceiptAt', h.first_receipt_at,
        'lastReceiptAt', h.last_receipt_at, 'checkedAt', h.checked_at
      )
      from private.field_sample_handoffs h where h.sample_id = s.id and h.consumer = p_consumer
    )
  );
$$;

revoke all on function public.biolog_sample_row(public.field_diary_samples, text) from public, anon, authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.biolog_sample_row(public.field_diary_samples, text) to service_role;
  end if;
end
$$;

notify pgrst, 'reload schema';
