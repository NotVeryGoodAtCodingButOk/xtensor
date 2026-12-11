-- Los extras «Prearmado» y «Torno» pasan a ser tiempo de etapa:
--   Prearmado → Material (id 1): el prearmado ya no es etapa aparte, cuenta dentro de Material.
--   Torno     → Torno    (id 8): Torno es etapa principal desde la 0039.
-- Cada sesión cerrada con esos extras pasa a kind = 'stage' con su etapa y
-- pierde el vínculo al extra. Las horas, operarios y fechas no cambian. Las
-- sesiones no tenían máquina (los extras no la permitían), así que quedan como
-- tiempo de etapa sin máquina: cuentan para el operario y la etapa, no para el
-- costo de una máquina.
-- Sesiones con varios extras (p. ej. Corte + Prearmado): toda la sesión pasa a
-- la etapa. Las sesiones abiertas no se tocan (el cronómetro sigue en la tablet).
--
-- Idempotente: por nombre del extra, re-ejecutable sin efecto.

do $$
declare
  mapping record;
begin
  for mapping in
    select at.id as activity_type_id, m.stage_id
    from public.activity_types at
    join (values ('prearmado', 1::smallint), ('torno', 8::smallint)) as m(name, stage_id)
      on lower(btrim(at.name)) = m.name
  loop
    update public.work_sessions ws
    set kind = 'stage',
        stage_id = mapping.stage_id
    where ws.kind = 'other'
      and ws.ended_at is not null
      and exists (
        select 1
        from public.work_session_activity_types link
        where link.session_id = ws.id
          and link.activity_type_id = mapping.activity_type_id
      );

    delete from public.work_session_activity_types link
    using public.work_sessions ws
    where link.session_id = ws.id
      and ws.kind = 'stage'
      and exists (
        select 1
        from public.work_session_activity_types own
        where own.session_id = ws.id
          and own.activity_type_id = mapping.activity_type_id
      );

    -- Ya no se ofrece como extra en planta ni en Configuración.
    update public.activity_types
    set deleted_at = coalesce(deleted_at, now()),
        is_active = false
    where id = mapping.activity_type_id;
  end loop;
end $$;
