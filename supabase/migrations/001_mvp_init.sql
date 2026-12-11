-- GUARDIAN ONE shared demo state. Incident deletion also clears its logs and dispatches.
begin;

create table if not exists public.incidents (
    id uuid primary key default gen_random_uuid(),
    source_ref text not null unique,
    input_type text not null check (input_type in ('TEXT', 'AUDIO', 'VIDEO', 'IMAGE', 'COMMAND')),
    status text not null check (status in ('PENDING', 'ANALYZING', 'TRIAGED', 'RESOLVED')),
    priority text check (priority in ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
    verification text not null default 'PENDING'
        check (verification in ('PENDING', 'VERIFIED', 'UNVERIFIED', 'HISTORICAL')),
    category text,
    required_asset text check (required_asset in ('AIR', 'MARINE', 'GROUND', 'General')),
    requires_approval boolean not null default false,
    latitude double precision check (latitude between -90 and 90),
    longitude double precision check (longitude between -180 and 180),
    details jsonb not null default '{}',
    created_at timestamptz not null default now(),
    check ((latitude is null) = (longitude is null))
);

create table if not exists public.agent_logs (
    id uuid primary key default gen_random_uuid(),
    incident_id uuid not null references public.incidents(id) on delete cascade,
    agent text not null,
    event_type text not null,
    summary text not null,
    created_at timestamptz not null default now()
);

create table if not exists public.dispatches (
    id uuid primary key default gen_random_uuid(),
    incident_id uuid not null references public.incidents(id) on delete cascade,
    unit_code text,
    asset_kind text,
    approval_status text check (approval_status in ('PENDING', 'APPROVED', 'DENIED')),
    dispatch_status text not null,
    note text,
    created_at timestamptz not null default now()
);

create index if not exists agent_logs_incident_id on public.agent_logs (incident_id);
create index if not exists dispatches_incident_id on public.dispatches (incident_id);

alter table public.incidents enable row level security;
alter table public.agent_logs enable row level security;
alter table public.dispatches enable row level security;

revoke all on public.incidents, public.agent_logs, public.dispatches from anon, authenticated;
grant select on public.incidents, public.agent_logs, public.dispatches to anon, authenticated;
grant select, insert, update, delete on public.incidents, public.agent_logs, public.dispatches to service_role;

drop policy if exists "Read demo incidents" on public.incidents;
drop policy if exists "Read demo agent logs" on public.agent_logs;
drop policy if exists "Read demo dispatches" on public.dispatches;

create policy "Read demo incidents" on public.incidents for select to anon, authenticated using (true);
create policy "Read demo agent logs" on public.agent_logs for select to anon, authenticated using (true);
create policy "Read demo dispatches" on public.dispatches for select to anon, authenticated using (true);

do $$
declare
    demo_table text;
begin
    if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
        create publication supabase_realtime;
    end if;
    foreach demo_table in array array['incidents', 'agent_logs', 'dispatches']
    loop
        if not exists (
            select 1 from pg_publication_tables
            where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = demo_table
        ) then
            execute format('alter publication supabase_realtime add table public.%I', demo_table);
        end if;
    end loop;
end;
$$;

-- Merge browser changes and record their effects in one transaction.
create or replace function public.update_demo_incident(incident_key uuid, changes jsonb)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
    previous public.incidents;
    next_state public.incidents;
    approval text;
    unit text;
begin
    select * into previous from public.incidents where id = incident_key for update;
    if not found then
        return false;
    end if;

    next_state := jsonb_populate_record(previous, changes);
    next_state.details := previous.details || coalesce(changes->'details', '{}'::jsonb);
    if previous.details->>'auth_status' in ('APPROVED', 'DENIED') then
        if next_state.details->>'auth_status' is distinct from previous.details->>'auth_status' then
            return false;
        end if;
    end if;

    update public.incidents set
        input_type = next_state.input_type, status = next_state.status, priority = next_state.priority,
        verification = next_state.verification, category = next_state.category,
        required_asset = next_state.required_asset, requires_approval = next_state.requires_approval,
        latitude = next_state.latitude, longitude = next_state.longitude, details = next_state.details
    where id = incident_key;

    if next_state.details->>'reasoning_trace' is distinct from previous.details->>'reasoning_trace' then
        insert into public.agent_logs (incident_id, agent, event_type, summary)
        values (incident_key, case next_state.input_type
            when 'VIDEO' then 'Surveillance' when 'IMAGE' then 'Surveillance'
            when 'COMMAND' then 'Coordinator' else 'Triage' end,
            'assessment', coalesce(next_state.details->>'reasoning_trace', 'Assessment cleared'));
    end if;

    approval := next_state.details->>'auth_status';
    if approval is distinct from previous.details->>'auth_status' then
        insert into public.dispatches (incident_id, asset_kind, approval_status, dispatch_status, note)
        values (incident_key, next_state.required_asset, approval,
            case approval when 'PENDING' then 'HELD' when 'APPROVED' then 'AUTHORIZED' else 'DECLINED' end,
            'Protocol Zero');
    end if;

    if not next_state.requires_approval or approval = 'APPROVED' then
        for unit in
            select jsonb_array_elements_text(coalesce(next_state.details->'assigned_assets', '[]'::jsonb))
            except
            select jsonb_array_elements_text(coalesce(previous.details->'assigned_assets', '[]'::jsonb))
        loop
            if unit not in ('AWAITING AUTH', 'ABORTED', 'NO_ACTION', 'SYSTEM_UPDATE', 'ACKNOWLEDGED_ACTION') then
                insert into public.dispatches (incident_id, unit_code, asset_kind, approval_status, dispatch_status)
                values (incident_key, unit, next_state.required_asset, approval, 'ASSIGNED');
            end if;
        end loop;
    end if;

    if next_state.details->>'responder_status' is distinct from previous.details->>'responder_status' then
        insert into public.dispatches (incident_id, unit_code, asset_kind, approval_status, dispatch_status)
        values (incident_key, next_state.details->>'acknowledged_by', next_state.required_asset, approval,
            coalesce(next_state.details->>'responder_status', 'PENDING'));
    end if;
    if next_state.details->>'backup_requested' = 'true'
       and next_state.details->>'backup_requested' is distinct from previous.details->>'backup_requested' then
        insert into public.dispatches (incident_id, unit_code, asset_kind, approval_status, dispatch_status)
        values (incident_key, next_state.details->>'backup_requested_by', next_state.required_asset, approval, 'BACKUP_REQUESTED');
    end if;
    return true;
end;
$$;

revoke execute on function public.update_demo_incident(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.update_demo_incident(uuid, jsonb) to service_role;

commit;
