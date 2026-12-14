-- Versión global de los datos que leen la planta (snapshot del iPad) y la
-- cartelera. Cada sentencia que escribe en estas tablas sube el contador; los
-- sondeos leen solo este número y no vuelven a pedir todo si no cambió.
-- floor_commands, floor_devices y connectivity_events quedan fuera a propósito:
-- se escriben en cada sync o latido y el snapshot no los lee.

create table if not exists public.data_version (
  id int primary key default 1 check (id = 1),
  version bigint not null default 0,
  changed_at timestamptz not null default now()
);

insert into public.data_version (id) values (1) on conflict (id) do nothing;

-- Solo la service role (que salta RLS) la lee.
alter table public.data_version enable row level security;

create or replace function public.bump_data_version()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.data_version set version = version + 1, changed_at = now() where id = 1;
  return null;
end;
$$;

revoke all on function public.bump_data_version() from public, anon, authenticated;

do $$
declare
  t text;
begin
  foreach t in array array[
    'machines', 'machine_stages', 'stage_logs',
    'work_sessions', 'work_session_machines', 'work_session_activity_types',
    'machine_warranty_events', 'machine_previos', 'equipment_previos', 'previo_catalog',
    'equipment_catalog', 'clients', 'colors', 'workers', 'activity_types', 'stages',
    'settings', 'holidays', 'shift_extensions'
  ] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop trigger if exists bump_data_version on public.%I', t);
      execute format(
        'create trigger bump_data_version after insert or update or delete or truncate on public.%I '
        'for each statement execute function public.bump_data_version()',
        t
      );
    end if;
  end loop;
end;
$$;
