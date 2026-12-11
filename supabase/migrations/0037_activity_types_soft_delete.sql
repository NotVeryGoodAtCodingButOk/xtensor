-- Eliminar actividades sin perder historial: la fila se conserva (las sesiones
-- de trabajo siguen apuntando a ella) y deleted_at la oculta del catálogo del
-- admin y de la tablet de planta. Las estadísticas la siguen nombrando.
-- merge_activity_type queda en la base sin uso.
alter table public.activity_types add column if not exists deleted_at timestamptz;

-- El nombre solo debe ser único entre actividades no eliminadas: se puede crear
-- un "Torno" nuevo y las horas del anterior quedan con la eliminada.
alter table public.activity_types drop constraint if exists activity_types_name_key;
create unique index if not exists activity_types_name_active_key
  on public.activity_types (name) where deleted_at is null;
