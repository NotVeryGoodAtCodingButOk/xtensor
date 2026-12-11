-- Torno: nueva etapa de producción justo después de Material, obligatoria para
-- todas las máquinas. Nuevos pesos acumulados:
--   Material 10, Torno 20, Armar 40, Resoldar 50, Pulir 70, Pintar 80, Ensamblar 90, Empacar 100.
-- Torno toma el id 8 (los ids existentes no cambian: stage_logs, work_sessions y
-- los outbox de la tablet apuntan a ellos); el orden de proceso es display_order.
--
-- Idempotente. NO toca reestimated_date. No crea stage_logs: Torno se marca
-- hecha directamente en machine_stages, sin operario (last_worker_id null).

-- 1) Etapas: inserta Torno y deja orden y pesos nuevos en todas.
insert into public.stages (id, name, completion_percentage, display_order)
values
  (1, 'Material', 10, 1),
  (8, 'Torno', 20, 2),
  (2, 'Armar', 40, 3),
  (3, 'Resoldar', 50, 4),
  (4, 'Pulir', 70, 5),
  (5, 'Pintar', 80, 6),
  (6, 'Ensamblar', 90, 7),
  (7, 'Empacar', 100, 8)
on conflict (id) do update
set name = excluded.name,
    completion_percentage = excluded.completion_percentage,
    display_order = excluded.display_order;

-- 2) Torno en cada máquina que aún no la tenga.
--    Hecha (100) si:
--      - la máquina está terminada o despachada, o
--      - Armar o cualquier etapa posterior ya tiene avance (> 0)
--        (aplica a producción, previos y propias en espera).
--    Pendiente (0) en lo demás.
--    Fecha de la Torno hecha = la de Material terminada (mismo criterio que
--    Estadísticas: último log 100 sin deshacer, si no last_updated_at), así
--    Torno dura 0 h en el historial y los tiempos de Armar no cambian ni
--    aparecen etapas "fuera de secuencia". Si Material no está terminada, la
--    primera fecha de una etapa posterior con avance; luego completed_at /
--    shipped_at; si no hay ninguna, el trigger pone now().
insert into public.machine_stages (machine_id, stage_id, completion, last_worker_id, last_updated_at)
select
  m.id,
  8,
  case when torno.done then 100 else 0 end,
  null,
  case
    when torno.done then coalesce(
      case
        when mat.completion = 100 then coalesce(
          (
            select max(sl.created_at)
            from public.stage_logs sl
            where sl.machine_id = m.id
              and sl.stage_id = 1
              and sl.new_completion = 100
              and sl.is_undone = false
          ),
          mat.last_updated_at
        )
      end,
      (
        select min(later.last_updated_at)
        from public.machine_stages later
        where later.machine_id = m.id
          and later.stage_id between 2 and 7
          and later.completion > 0
      ),
      m.completed_at,
      m.shipped_at
    )
  end
from public.machines m
left join public.machine_stages mat on mat.machine_id = m.id and mat.stage_id = 1
cross join lateral (
  select
    m.status in ('finished', 'shipped')
    or exists (
      select 1
      from public.machine_stages later
      where later.machine_id = m.id
        and later.stage_id between 2 and 7
        and later.completion > 0
    ) as done
) torno
on conflict (machine_id, stage_id) do nothing;

-- 3) La actividad extra "Torno" deja de usarse (ahora es etapa). Se elimina
--    suave: sus horas quedan en el historial como actividad eliminada.
update public.activity_types
set deleted_at = now(),
    is_active = false
where id = '082d258b-985d-44d7-9501-5e774a29e5bf'
  and deleted_at is null;
