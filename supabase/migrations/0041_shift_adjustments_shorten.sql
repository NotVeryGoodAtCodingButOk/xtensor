-- "Alargar o recortar jornada": shift_extensions.extra_minutes ahora puede ser
-- negativo = recorte (permiso, incapacidad, "No vino"). Un recorte solo baja
-- las horas que el operario podía registrar (Estadísticas); no mueve los
-- cronómetros. -1440 = día completo. La planta sigue sin usar 0 (un operario
-- sí: "No extender"). Ya no es solo hoy: el admin ajusta cualquier día cercano.

alter table public.shift_extensions drop constraint if exists shift_extensions_extra_minutes_check;
alter table public.shift_extensions add constraint shift_extensions_extra_minutes_check
  check (
    extra_minutes >= -1440
    and extra_minutes < 1440
    and (worker_id is not null or extra_minutes <> 0)
  );
