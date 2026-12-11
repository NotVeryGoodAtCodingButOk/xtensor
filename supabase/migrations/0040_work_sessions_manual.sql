-- «Registrar tiempo» (planta): sesiones de etapa que el operario registra
-- después, ya cerradas ([toque − minutos, toque]). Los reportes y el iPad las
-- cuentan completas, sin recortar a la jornada ni a las pausas.
-- Idempotente: se puede correr otra vez sin efecto.

alter table public.work_sessions
  add column if not exists is_manual boolean not null default false;

comment on column public.work_sessions.is_manual is
  'Sesión registrada con «Registrar tiempo» en la planta: cuenta completa, sin recortar a la jornada.';
