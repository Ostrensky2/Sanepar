-- Conexão Yva'e → Biolog: entrega das amostras de campo com recibo (contrato yvae-biolog/1).
--
-- O servidor do Biolog, identificado como cliente registrado, lê uma FILA com as
-- amostras que ainda não têm recibo dele (ou que mudaram depois do recibo) e, para
-- cada uma, devolve um recibo: registrada, divergente, recusada ou recebida no
-- laboratório. Cada item da fila leva a amostra com o contexto de campo do ponto
-- (campanha, ponto, data, hora, coordenadas, equipe, condições) e os parâmetros
-- ambientais medidos ali (pH, oxigênio, temperatura...).
--
-- Só acrescenta: tabelas novas no esquema private, funções novas e uma trava. Nenhum
-- dado existente é alterado por esta migração, e a conexão do Tape não muda.
--
-- Depois do recibo "registrada" (ou "divergente" / "recebida_no_laboratorio"):
--   * a amostra passa a contar como exportada (exported_at), o que já congela o
--     código, o tipo e o número dela pelo caminho de sempre;
--   * a amostra não pode mais ser apagada no Yva'e.

create schema if not exists private;

-- ---------------------------------------------------------------------------
-- Tabelas
-- ---------------------------------------------------------------------------

create table if not exists private.biolog_clients (
  client_id text primary key check (client_id ~ '^[a-z0-9][a-z0-9-]{2,62}$'),
  secret_sha256 text not null check (secret_sha256 ~ '^[a-f0-9]{64}$'),
  active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Situação de cada amostra em cada destino (hoje só o Biolog).
create table if not exists private.field_sample_handoffs (
  sample_id uuid not null references public.field_diary_samples (id) on delete cascade,
  consumer text not null check (consumer ~ '^[a-z0-9][a-z0-9-]{2,62}$'),
  state text not null check (state in ('registrada', 'divergente', 'recusada', 'recebida_no_laboratorio')),
  content_hash text not null check (content_hash ~ '^[a-f0-9]{64}$'),
  consumer_sample_id text check (consumer_sample_id is null or char_length(consumer_sample_id) <= 120),
  consumer_code text check (consumer_code is null or char_length(consumer_code) <= 120),
  reason text check (reason is null or char_length(reason) <= 500),
  first_receipt_at timestamptz not null default now(),
  last_receipt_at timestamptz not null default now(),
  -- Última vez que a fila conferiu que nada mudou de fato desde o recibo.
  checked_at timestamptz,
  primary key (sample_id, consumer)
);

-- Histórico de todos os recibos (só acréscimo; não some quando a amostra some).
create table if not exists private.field_sample_handoff_events (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  client_id text not null,
  consumer text not null,
  sample_id uuid not null,
  sample_code text,
  state text not null,
  content_hash text not null,
  consumer_sample_id text,
  consumer_code text,
  reason text
);

create index if not exists field_sample_handoff_events_sample_idx
  on private.field_sample_handoff_events (sample_id, at desc);

create table if not exists private.biolog_audit (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  event text not null,
  client_id text,
  detail jsonb not null default '{}'::jsonb
);

create index if not exists biolog_audit_at_idx on private.biolog_audit (at desc);

alter table private.biolog_clients enable row level security;
alter table private.field_sample_handoffs enable row level security;
alter table private.field_sample_handoff_events enable row level security;
alter table private.biolog_audit enable row level security;

revoke all on
  private.biolog_clients,
  private.field_sample_handoffs,
  private.field_sample_handoff_events,
  private.biolog_audit
from anon, authenticated, public;

-- ---------------------------------------------------------------------------
-- Trava: amostra que já está no destino não é apagada no Yva'e
-- ---------------------------------------------------------------------------

create or replace function public.field_diary_samples_keep_received()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if exists (
    select 1 from private.field_sample_handoffs h
    where h.sample_id = old.id and h.state in ('registrada', 'divergente', 'recebida_no_laboratorio')
  ) then
    raise exception 'A amostra % já está no Biolog: não pode ser apagada aqui.', old.sample_code
      using errcode = '23514';
  end if;
  return old;
end
$function$;

revoke all on function public.field_diary_samples_keep_received() from public, anon, authenticated;

drop trigger if exists field_diary_samples_keep_received on public.field_diary_samples;
create trigger field_diary_samples_keep_received
  before delete on public.field_diary_samples
  for each row execute function public.field_diary_samples_keep_received();

-- ---------------------------------------------------------------------------
-- Cliente e auditoria
-- ---------------------------------------------------------------------------

create or replace function public.biolog_audit_add(p_event text, p_client_id text, p_detail jsonb)
returns void
language sql security definer set search_path = ''
as $$
  insert into private.biolog_audit (event, client_id, detail)
  values (p_event, p_client_id, coalesce(p_detail, '{}'::jsonb));
$$;

-- Registro de cliente: ação administrativa explícita (SQL), nunca pela API.
create or replace function public.biolog_client_register(p_client_id text, p_secret_sha256 text, p_active boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  insert into private.biolog_clients as c (client_id, secret_sha256, active)
  values (p_client_id, p_secret_sha256, p_active)
  on conflict (client_id) do update set
    secret_sha256 = excluded.secret_sha256, active = excluded.active, updated_at = now();
  perform public.biolog_audit_add('client_registered', p_client_id, jsonb_build_object('active', p_active));
end;
$$;

create or replace function public.biolog_client_read(p_client_id text)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('clientId', c.client_id, 'secretSha256', c.secret_sha256, 'active', c.active)
  from private.biolog_clients c where c.client_id = p_client_id;
$$;

-- ---------------------------------------------------------------------------
-- Leitura: linha bruta de cada amostra com o contexto do ponto
-- ---------------------------------------------------------------------------

-- Momento da última mudança em qualquer coisa que vai no item da amostra.
create or replace function public.biolog_sample_source_updated_at(p_sample_id uuid)
returns timestamptz
language sql stable security definer set search_path = ''
as $$
  select greatest(
    s.updated_at,
    e.updated_at,
    (select max(r.updated_at) from public.field_parameter_readings r where r.entry_id = e.id)
  )
  from public.field_diary_samples s
  join public.field_diary_entries e on e.id = s.entry_id
  where s.id = p_sample_id;
$$;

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

-- Fila: amostras sem recibo deste destino, recusadas, ou com algo mudado depois do
-- recibo (ou da última conferência). Ordem estável por (created_at, id), para o cursor.
create or replace function public.biolog_sample_queue(
  p_consumer text, p_after_created timestamptz, p_after_id uuid, p_limit integer
) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(public.biolog_sample_row(q.r, p_consumer) order by q.created_at, q.id), '[]'::jsonb)
  from (
    select s as r, s.created_at, s.id
    from public.field_diary_samples s
    left join private.field_sample_handoffs h on h.sample_id = s.id and h.consumer = p_consumer
    where (p_after_created is null or (s.created_at, s.id) > (p_after_created, p_after_id))
      and (
        h.sample_id is null
        -- Recusada volta sempre: o Biolog tenta de novo quando o problema era do lado dele.
        or h.state = 'recusada'
        or public.biolog_sample_source_updated_at(s.id) > greatest(h.last_receipt_at, coalesce(h.checked_at, '-infinity'::timestamptz))
      )
    order by s.created_at, s.id
    limit greatest(1, least(coalesce(p_limit, 200), 500))
  ) q;
$$;

-- As mesmas linhas, para conferir recibos.
create or replace function public.biolog_sample_rows(p_consumer text, p_ids uuid[])
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(public.biolog_sample_row(s, p_consumer) order by s.created_at, s.id), '[]'::jsonb)
  from public.field_diary_samples s
  where s.id = any (coalesce(p_ids, '{}'::uuid[]));
$$;

-- A fila conferiu que o conteúdo é o mesmo do recibo: sai da fila até a próxima mudança.
create or replace function public.biolog_handoff_checked(p_consumer text, p_ids uuid[])
returns void
language sql security definer set search_path = ''
as $$
  update private.field_sample_handoffs set checked_at = now()
  where consumer = p_consumer and sample_id = any (coalesce(p_ids, '{}'::uuid[]));
$$;

-- ---------------------------------------------------------------------------
-- Recibos (o servidor do Yva'e já conferiu o hash de cada um)
-- ---------------------------------------------------------------------------

create or replace function public.biolog_sample_receipt(p_client_id text, p_consumer text, p_items jsonb)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  item jsonb;
  v_id uuid;
  v_state text;
  v_count integer := 0;
begin
  for item in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    v_id := (item ->> 'sampleId')::uuid;
    v_state := item ->> 'state';

    insert into private.field_sample_handoffs as h (
      sample_id, consumer, state, content_hash, consumer_sample_id, consumer_code, reason
    ) values (
      v_id, p_consumer, v_state, item ->> 'contentHash', item ->> 'consumerSampleId', item ->> 'consumerCode', item ->> 'reason'
    )
    on conflict (sample_id, consumer) do update set
      state = excluded.state, content_hash = excluded.content_hash,
      consumer_sample_id = coalesce(excluded.consumer_sample_id, h.consumer_sample_id),
      consumer_code = coalesce(excluded.consumer_code, h.consumer_code),
      reason = excluded.reason, last_receipt_at = now(), checked_at = null;

    insert into private.field_sample_handoff_events (
      client_id, consumer, sample_id, sample_code, state, content_hash, consumer_sample_id, consumer_code, reason
    )
    select p_client_id, p_consumer, s.id, s.sample_code, v_state, item ->> 'contentHash',
           item ->> 'consumerSampleId', item ->> 'consumerCode', item ->> 'reason'
    from public.field_diary_samples s where s.id = v_id;

    -- No destino, a amostra conta como exportada: o código, o tipo e o número congelam.
    if v_state in ('registrada', 'divergente', 'recebida_no_laboratorio') then
      update public.field_diary_samples set exported_at = now()
      where id = v_id and exported_at is null;
    end if;

    v_count := v_count + 1;
  end loop;

  perform public.biolog_audit_add('receipts', p_client_id, jsonb_build_object('count', v_count));
  return v_count;
end;
$$;

-- Situação das amostras de registros de campo, para as telas do Yva'e.
create or replace function public.biolog_handoffs_for_entries(p_consumer text, p_entry_ids text[])
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'sampleId', h.sample_id, 'state', h.state, 'consumerCode', h.consumer_code, 'reason', h.reason,
    'firstReceiptAt', h.first_receipt_at, 'lastReceiptAt', h.last_receipt_at,
    'changedSinceReceipt',
      public.biolog_sample_source_updated_at(h.sample_id) > greatest(h.last_receipt_at, coalesce(h.checked_at, '-infinity'::timestamptz))
  )), '[]'::jsonb)
  from private.field_sample_handoffs h
  join public.field_diary_samples s on s.id = h.sample_id
  where h.consumer = p_consumer and s.entry_id = any (coalesce(p_entry_ids, '{}'::text[]));
$$;

-- Só o servidor do Yva'e (service_role) chama estas funções.
do $grants$
declare
  fn text;
begin
  foreach fn in array array[
    'public.biolog_audit_add(text, text, jsonb)',
    'public.biolog_client_register(text, text, boolean)',
    'public.biolog_client_read(text)',
    'public.biolog_sample_source_updated_at(uuid)',
    'public.biolog_sample_row(public.field_diary_samples, text)',
    'public.biolog_sample_queue(text, timestamptz, uuid, integer)',
    'public.biolog_sample_rows(text, uuid[])',
    'public.biolog_handoff_checked(text, uuid[])',
    'public.biolog_sample_receipt(text, text, jsonb)',
    'public.biolog_handoffs_for_entries(text, text[])'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', fn);
    if exists (select 1 from pg_roles where rolname = 'service_role') then
      execute format('grant execute on function %s to service_role', fn);
    end if;
  end loop;
end
$grants$;

notify pgrst, 'reload schema';
