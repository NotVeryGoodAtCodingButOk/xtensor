-- Eliminar actividades sin perder historial: la fila se conserva (las sesiones
-- de trabajo siguen apuntando a ella) y deleted_at la oculta del catálogo del
-- admin y de la tablet de planta. Las estadísticas la siguen nombrando.
-- merge_activity_type queda en la base sin uso.
alter table public.activity_types add column if not exists deleted_at timestamptz;
