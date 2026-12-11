-- "Alargar jornada": minutos extra después del cierre de un día (solo hoy,
-- desde el admin). worker_id null = toda la planta; una fila vigente del
-- operario para esa fecha reemplaza la de la planta (0 = "No extender": ese
-- operario cierra a la hora normal aunque la planta se alargue). Acortar =
-- cancelar la vigente y crear otra (queda el historial); cancelar = cancelled_at.

create table if not exists public.shift_extensions (
  id uuid primary key default gen_random_uuid(),
  work_date date not null,
  worker_id uuid null references public.workers (id),
  extra_minutes integer not null,
  created_at timestamptz not null default now(),
  cancelled_at timestamptz null
);

-- Planta: > 0. Operario: >= 0 (0 = "No extender"). Con nombre para poder
-- reemplazarla si la tabla ya existía con otra regla.
alter table public.shift_extensions drop constraint if exists shift_extensions_extra_minutes_check;
alter table public.shift_extensions add constraint shift_extensions_extra_minutes_check
  check (extra_minutes > 0 or (worker_id is not null and extra_minutes = 0));

-- Una sola vigente por fecha y alcance (planta u operario).
create unique index if not exists shift_extensions_active_key
  on public.shift_extensions (work_date, coalesce(worker_id, '00000000-0000-0000-0000-000000000000'::uuid))
  where cancelled_at is null;

create index if not exists shift_extensions_work_date_idx on public.shift_extensions (work_date);

alter table public.shift_extensions enable row level security;
drop policy if exists "admins manage shift extensions" on public.shift_extensions;
create policy "admins manage shift extensions" on public.shift_extensions
  for all using (public.is_admin()) with check (public.is_admin());
