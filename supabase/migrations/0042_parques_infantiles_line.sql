-- Nueva línea de máquina «parques infantiles». Hasta ahora los parques
-- (torres, columpios, sube y baja…) caían en «otros»; la persona encargada
-- los recategoriza desde el catálogo. Estadísticas → Tiempos por actividad
-- desglosa por esta línea. Idempotente: solo amplía los checks.

alter table public.equipment_catalog
  drop constraint if exists equipment_catalog_line_schema_check;

alter table public.equipment_catalog
  add constraint equipment_catalog_line_schema_check
  check (line in ('musculacion', 'bioparques', 'parques_infantiles', 'Mantenimiento', 'accesorios', 'otros'));

alter table public.machines
  drop constraint if exists machines_line_override_schema_check;

alter table public.machines
  add constraint machines_line_override_schema_check
  check (line_override is null or line_override in ('musculacion', 'bioparques', 'parques_infantiles', 'Mantenimiento', 'accesorios', 'otros'));
