-- Código manual da amostra: o que a equipe escreve à mão no frasco ou no filtro
-- (ex.: "407-R1") para achar a amostra no campo. Fica ASSOCIADO ao código da etiqueta
-- (sample_code), que continua sendo o código da amostra; não o substitui.
--
-- Só acrescenta: uma coluna opcional, uma regra de tamanho e um índice de busca.
-- Nenhuma linha existente muda (todas ficam com manual_code nulo).
--
-- A conexão com o Biolog (contrato yvae-biolog/1) passa a levar o código manual em
-- sample.manualCode. Por isso esta migração vem depois da 20261129120000.

alter table public.field_diary_samples
  add column if not exists manual_code text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'field_diary_samples_manual_code_ck'
      and conrelid = 'public.field_diary_samples'::regclass
  ) then
    alter table public.field_diary_samples
      add constraint field_diary_samples_manual_code_ck
      check (manual_code is null or (char_length(manual_code) between 1 and 24 and manual_code = btrim(manual_code)));
  end if;
end
$$;

comment on column public.field_diary_samples.manual_code is
  'Código manual: escrito à mão no frasco ou no filtro; associado ao sample_code, não o substitui.';

-- Busca pelo código manual, sem diferenciar maiúsculas de minúsculas.
create index if not exists field_diary_samples_manual_code_idx
  on public.field_diary_samples (upper(manual_code))
  where manual_code is not null;

-- A linha da amostra entregue ao Biolog ganha o código manual. O resto da função é o
-- mesmo da migração 20261129120000.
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
