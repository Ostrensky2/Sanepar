-- Confirmação do ponto pelo GPS (fase C da rastreabilidade por réplica).
--
-- O GPS passa a só sugerir o ponto planejado mais próximo: a pessoa confirma ou escolhe
-- outro na lista. Cada ponto tem um raio (2 km por padrão, com exceção por ponto nos
-- padrões de coleta da campanha) e a coleta registrada fora dele só é salva com
-- justificativa. O registro de campo guarda:
--   - planned_distance_m: distância, em metros, entre a coordenada registrada e a
--     coordenada planejada do ponto, medida quando a pessoa definiu o ponto ou a posição;
--   - point_radius_m: o raio que valia para o ponto nessa hora, em metros;
--   - point_choice: como o ponto foi definido ('sugestao_gps' = sugestão do GPS
--     confirmada pela equipe; 'lista' = escolhido na lista);
--   - point_distance_reason: a justificativa de quem coletou fora do raio.
-- A posição real e a precisão do GPS já ficam em latitude, longitude e gps_accuracy_m.
--
-- Só acrescenta colunas opcionais e regras de formato. Nenhuma linha existente muda:
-- todas ficam com as colunas novas nulas, e o app trata nulo como "não informado"
-- (registro de antes da regra, importado de planilha ou ponto sem coordenada planejada).
--
-- A conexão com o Biolog (contrato yvae-biolog/1) passa a levar esses dados SOMENTE
-- quando preenchidos, para o código de conferência das amostras já entregues não mudar.

alter table public.field_diary_entries
  add column if not exists planned_distance_m integer,
  add column if not exists point_radius_m integer,
  add column if not exists point_choice text,
  add column if not exists point_distance_reason text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'field_diary_entries_planned_distance_ck'
      and conrelid = 'public.field_diary_entries'::regclass
  ) then
    alter table public.field_diary_entries
      add constraint field_diary_entries_planned_distance_ck
      check (planned_distance_m is null or planned_distance_m between 0 and 21000000);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'field_diary_entries_point_radius_ck'
      and conrelid = 'public.field_diary_entries'::regclass
  ) then
    alter table public.field_diary_entries
      add constraint field_diary_entries_point_radius_ck
      check (
        point_radius_m is null
        or (point_radius_m between 50 and 50000 and planned_distance_m is not null)
      );
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'field_diary_entries_point_choice_ck'
      and conrelid = 'public.field_diary_entries'::regclass
  ) then
    alter table public.field_diary_entries
      add constraint field_diary_entries_point_choice_ck
      check (point_choice is null or point_choice in ('sugestao_gps', 'lista'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'field_diary_entries_point_distance_reason_ck'
      and conrelid = 'public.field_diary_entries'::regclass
  ) then
    alter table public.field_diary_entries
      add constraint field_diary_entries_point_distance_reason_ck
      check (
        point_distance_reason is null
        or (char_length(point_distance_reason) between 1 and 500 and point_distance_reason = btrim(point_distance_reason))
      );
  end if;
end
$$;

comment on column public.field_diary_entries.planned_distance_m is
  'Distância, em metros, entre a coordenada registrada e a coordenada planejada do ponto.';
comment on column public.field_diary_entries.point_radius_m is
  'Raio do ponto, em metros, que valia quando a distância foi medida (padrão 2000).';
comment on column public.field_diary_entries.point_choice is
  'Como o ponto foi definido: sugestao_gps (sugestão do GPS confirmada pela equipe) ou lista.';
comment on column public.field_diary_entries.point_distance_reason is
  'Justificativa de quem registrou a coleta fora do raio do ponto.';

-- A linha da amostra entregue ao Biolog ganha as colunas novas do registro. O resto da
-- função é o mesmo da migração 20261211120000.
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
        'planned_distance_m', e.planned_distance_m, 'point_radius_m', e.point_radius_m,
        'point_choice', e.point_choice, 'point_distance_reason', e.point_distance_reason,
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
