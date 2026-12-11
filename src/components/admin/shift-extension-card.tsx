import { X } from "lucide-react";
import { cancelShiftExtensionAction, setShiftExtensionAction } from "@/app/admin/operarios/actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { clockAfter, EXTENSION_PRESETS, formatExtraMinutes, NO_EXTENSION_VALUE } from "@/lib/shift-extension-form";

export type ShiftExtensionCardProps = {
  /** "jueves 10 de diciembre". */
  todayLabel: string;
  /** Jornada normal de hoy; null si hoy no se trabaja. */
  shift: { start: string; end: string } | null;
  /** Por qué hoy no hay jornada ("Hoy es festivo", "Hoy no hay jornada"). */
  noShiftReason: string;
  plant: { id: string; minutes: number } | null;
  /** `own.minutes` 0 = "No extender": cierra a la hora normal aunque la planta se alargue. */
  workers: Array<{ id: string; name: string; own: { id: string; minutes: number } | null }>;
  maxMinutes: number;
  error: string | null;
};

const ERRORS: Record<string, string> = {
  invalida: "Tiempo no válido: usa minutos enteros, sin pasar de medianoche.",
  "sin-jornada": "Hoy no hay jornada: no se puede alargar.",
};

/**
 * "Alargar jornada de hoy": la planta entera o un operario (su tiempo
 * reemplaza el de la planta). Los cronómetros siguen hasta la nueva hora de
 * cierre y ahí se detienen solos. Formularios simples, sin JS.
 */
export function ShiftExtensionCard(props: ShiftExtensionCardProps) {
  const { shift, plant, workers } = props;
  const plantEnd = shift && plant ? clockAfter(shift.end, plant.minutes) : null;
  const overrides = workers.filter((worker) => worker.own);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Alargar jornada de hoy</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4 text-sm">
        <p className="text-[var(--xt-steel)]">
          <span className="capitalize">{props.todayLabel}</span>
          {shift ? ` · jornada normal ${shift.start}–${shift.end}` : ` · ${props.noShiftReason}`}
        </p>

        {props.error && ERRORS[props.error] ? (
          <p role="alert" className="rounded-[2px] border border-red-300 bg-red-50 px-3 py-2 text-red-700">
            {ERRORS[props.error]}
          </p>
        ) : null}

        {shift ? (
          <>
            <div className="grid gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">
                  Planta:{" "}
                  {plant && plantEnd ? `hasta ${plantEnd} (+${formatExtraMinutes(plant.minutes)})` : `hasta ${shift.end}`}
                </span>
                {plant ? <CancelButton id={plant.id} label="Cancelar" /> : null}
              </div>
              <ExtensionForm workerId={null} current={plant?.minutes ?? null} maxMinutes={props.maxMinutes} />
              {overrides.length > 0 ? (
                <p className="text-[var(--xt-steel)]">
                  Con su propio tiempo:{" "}
                  {overrides
                    .map((worker) =>
                      worker.own?.minutes === 0
                        ? `${worker.name} sin extensión`
                        : `${worker.name} hasta ${clockAfter(shift.end, worker.own?.minutes ?? 0)}`,
                    )
                    .join(" · ")}
                </p>
              ) : null}
            </div>

            <details className="border border-[var(--xt-cement)]">
              <summary className="cursor-pointer px-3 py-2 font-semibold">Por operario</summary>
              <div className="grid gap-3 border-t border-[var(--xt-cement)] px-3 py-3">
                <p className="text-[var(--xt-steel)]">El tiempo de un operario reemplaza el de la planta solo para él.</p>
                {workers.length === 0 ? <p>No hay operarios activos.</p> : null}
                {workers.map((worker) => (
                  <div key={worker.id} className="grid gap-2 border-b border-[var(--xt-cement)] pb-3 last:border-b-0 last:pb-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold">{worker.name}:</span>
                      <span>
                        {worker.own?.minutes === 0
                          ? `sin extensión, hasta ${shift.end}`
                          : worker.own
                            ? `hasta ${clockAfter(shift.end, worker.own.minutes)} (+${formatExtraMinutes(worker.own.minutes)}, propio)`
                          : plant && plantEnd
                            ? `como la planta, hasta ${plantEnd}`
                            : `hasta ${shift.end}`}
                      </span>
                      {worker.own ? <CancelButton id={worker.own.id} label="Quitar" /> : null}
                    </div>
                    <ExtensionForm
                      workerId={worker.id}
                      current={worker.own?.minutes ?? null}
                      maxMinutes={props.maxMinutes}
                      allowNoExtension
                    />
                  </div>
                ))}
              </div>
            </details>

            <p className="text-xs text-[var(--xt-steel)]">
              Los cronómetros de planta siguen contando hasta la nueva hora de cierre y ahí se detienen solos. Para
              acortar, elige un tiempo menor.
            </p>
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}

function ExtensionForm({
  workerId,
  current,
  maxMinutes,
  allowNoExtension = false,
}: {
  workerId: string | null;
  current: number | null;
  maxMinutes: number;
  /** Botón "No extender" (solo por operario). */
  allowNoExtension?: boolean;
}) {
  return (
    <form action={setShiftExtensionAction} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="worker_id" value={workerId ?? ""} />
      {allowNoExtension ? (
        <Button
          type="submit"
          name="minutes"
          value={NO_EXTENSION_VALUE}
          size="sm"
          variant={current === 0 ? "default" : "outline"}
        >
          No extender
        </Button>
      ) : null}
      {EXTENSION_PRESETS.filter((minutes) => minutes <= maxMinutes).map((minutes) => (
        <Button
          key={minutes}
          type="submit"
          name="minutes"
          value={String(minutes)}
          size="sm"
          variant={current === minutes ? "default" : "outline"}
        >
          {formatExtraMinutes(minutes)}
        </Button>
      ))}
      <span className="flex items-center gap-1">
        <Input
          name="hours"
          type="number"
          inputMode="numeric"
          min="0"
          max={String(Math.floor(maxMinutes / 60))}
          placeholder="h"
          aria-label="Horas"
          className="h-8 w-14 text-sm"
        />
        <span>:</span>
        <Input
          name="mins"
          type="number"
          inputMode="numeric"
          min="0"
          max="59"
          placeholder="min"
          aria-label="Minutos"
          className="h-8 w-16 text-sm"
        />
        <Button type="submit" name="minutes" value="custom" size="sm" variant="secondary">
          Aplicar
        </Button>
      </span>
    </form>
  );
}

function CancelButton({ id, label }: { id: string; label: string }) {
  return (
    <form action={cancelShiftExtensionAction}>
      <input type="hidden" name="id" value={id} />
      <Button type="submit" size="sm" variant="ghost" className="text-red-600 hover:text-red-700">
        <X className="h-3 w-3" />
        {label}
      </Button>
    </form>
  );
}
