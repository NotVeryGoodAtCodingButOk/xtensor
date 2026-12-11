import Link from "next/link";
import { X } from "lucide-react";
import { cancelShiftExtensionAction, setShiftExtensionAction } from "@/app/admin/operarios/actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  ABSENT_VALUE,
  clockAfter,
  EXTENSION_PRESETS,
  formatExtraMinutes,
  isFullDayShorten,
  NO_EXTENSION_VALUE,
  SHORTEN_PRESETS,
} from "@/lib/shift-extension-form";

export type ShiftExtensionCardProps = {
  /** Día que se ajusta, "yyyy-MM-dd". */
  date: string;
  /** "jueves 10 de diciembre". */
  dateLabel: string;
  isToday: boolean;
  /** Para moverse de día (null = fuera de la ventana permitida). */
  prevDate: string | null;
  nextDate: string | null;
  minDate: string;
  maxDate: string;
  /** Jornada normal de ese día; null si ese día no se trabaja. */
  shift: { start: string; end: string; lengthMinutes: number } | null;
  /** Por qué ese día no hay jornada ("es festivo", "no hay jornada"). */
  noShiftReason: string;
  /** Minutos: > 0 alarga, < 0 recorta. */
  plant: { id: string; minutes: number } | null;
  /** `own.minutes` 0 = "No extender"; negativo = recorte (permiso, no vino). */
  workers: Array<{ id: string; name: string; own: { id: string; minutes: number } | null }>;
  maxMinutes: number;
  /** Otros días cercanos con ajustes, para ir a verlos. */
  otherDays: Array<{ date: string; label: string; summary: string }>;
  error: string | null;
};

const ERRORS: Record<string, string> = {
  invalida: "Tiempo no válido: usa minutos enteros, sin pasar de medianoche.",
  "sin-jornada": "Ese día no hay jornada: no se puede ajustar.",
  fecha: "Fecha no válida o muy lejana.",
};

/**
 * "Alargar o recortar jornada": la planta entera o un operario (su ajuste
 * reemplaza el de la planta), de hoy o de otro día. Alargar mueve el cierre de
 * los cronómetros; recortar (permiso, incapacidad, "No vino") solo baja las
 * horas que el operario podía registrar en Estadísticas. Formularios simples, sin JS.
 */
export function ShiftExtensionCard(props: ShiftExtensionCardProps) {
  const { shift, plant, workers, date } = props;
  const overrides = workers.filter((worker) => worker.own);
  const plantState = shift ? describe(plant?.minutes ?? null, shift, "plant") : "";

  return (
    <Card>
      <CardHeader>
        <CardTitle>Alargar o recortar jornada</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4 text-sm">
        <DayPicker {...props} />

        <p className="text-[var(--xt-steel)]">
          <span className="font-semibold capitalize text-[var(--xt-ink)]">{props.dateLabel}</span>
          {props.isToday ? " (hoy)" : ""}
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
                <span className="font-semibold">Planta: {plantState}</span>
                {plant ? <CancelButton id={plant.id} date={date} label="Cancelar" /> : null}
              </div>
              <AdjustForms
                date={date}
                workerId={null}
                current={plant?.minutes ?? null}
                maxMinutes={props.maxMinutes}
                shiftMinutes={shift.lengthMinutes}
              />
              {overrides.length > 0 ? (
                <p className="text-[var(--xt-steel)]">
                  Con su propio ajuste:{" "}
                  {overrides.map((worker) => `${worker.name} ${describe(worker.own?.minutes ?? 0, shift, "summary")}`).join(" · ")}
                </p>
              ) : null}
            </div>

            <details className="border border-[var(--xt-cement)]" open={overrides.length > 0 && !props.isToday}>
              <summary className="cursor-pointer px-3 py-2 font-semibold">Por operario</summary>
              <div className="grid gap-3 border-t border-[var(--xt-cement)] px-3 py-3">
                <p className="text-[var(--xt-steel)]">El ajuste de un operario reemplaza el de la planta solo para él.</p>
                {workers.length === 0 ? <p>No hay operarios activos.</p> : null}
                {workers.map((worker) => (
                  <div key={worker.id} className="grid gap-2 border-b border-[var(--xt-cement)] pb-3 last:border-b-0 last:pb-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold">{worker.name}:</span>
                      <span>
                        {worker.own
                          ? `${describe(worker.own.minutes, shift, "worker")} (propio)`
                          : plant
                            ? `como la planta, ${describe(plant.minutes, shift, "worker")}`
                            : `hasta ${shift.end}`}
                      </span>
                      {worker.own ? <CancelButton id={worker.own.id} date={date} label="Quitar" /> : null}
                    </div>
                    <AdjustForms
                      date={date}
                      workerId={worker.id}
                      current={worker.own?.minutes ?? null}
                      maxMinutes={props.maxMinutes}
                      shiftMinutes={shift.lengthMinutes}
                    />
                  </div>
                ))}
              </div>
            </details>

            <p className="text-xs text-[var(--xt-steel)]">
              Alargar: los cronómetros de planta siguen contando hasta la nueva hora de cierre y ahí se detienen solos.
              Recortar (permiso, incapacidad, «No vino»): baja las horas que el operario podía registrar en Estadísticas,
              quitadas del final del día; el tiempo que sí registró sigue contando.
            </p>
          </>
        ) : null}

        {props.otherDays.length > 0 ? (
          <div className="grid gap-1 border-t border-[var(--xt-cement)] pt-3">
            <span className="font-semibold">Otros días con ajustes</span>
            <ul className="grid gap-1">
              {props.otherDays.map((day) => (
                <li key={day.date}>
                  <Link href={hrefFor(day.date)} prefetch={false} className="capitalize underline underline-offset-2">
                    {day.label}
                  </Link>
                  <span className="text-[var(--xt-steel)]"> · {day.summary}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

function hrefFor(date: string) {
  return `/admin/operarios?fecha=${date}`;
}

/**
 * Texto de un ajuste. "plant"/"worker": estado completo ("hasta 17:30 (+1 h)",
 * "no vino"); "summary": corto, después del nombre ("hasta 18:30", "no vino").
 */
function describe(
  minutes: number | null,
  shift: { end: string; lengthMinutes: number },
  style: "plant" | "worker" | "summary",
): string {
  if (minutes === null) return `hasta ${shift.end}`;
  if (minutes === 0) return style === "summary" ? "sin extensión" : `sin extensión, hasta ${shift.end}`;
  if (minutes > 0) {
    const end = clockAfter(shift.end, minutes);
    return style === "summary" ? `hasta ${end}` : `hasta ${end} (+${formatExtraMinutes(minutes)})`;
  }
  if (isFullDayShorten(minutes, shift.lengthMinutes)) {
    return style === "plant" ? "sin jornada (día completo recortado)" : "no vino (día completo)";
  }
  return `recortada ${formatExtraMinutes(-minutes)} (cuenta hasta ${clockAfter(shift.end, minutes)})`;
}

function DayPicker(props: ShiftExtensionCardProps) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {props.prevDate ? (
        <Button asChild size="sm" variant="outline">
          <Link href={hrefFor(props.prevDate)} prefetch={false}>
            ‹ Día anterior
          </Link>
        </Button>
      ) : null}
      {props.nextDate ? (
        <Button asChild size="sm" variant="outline">
          <Link href={hrefFor(props.nextDate)} prefetch={false}>
            Día siguiente ›
          </Link>
        </Button>
      ) : null}
      {!props.isToday ? (
        <Button asChild size="sm" variant="secondary">
          <Link href="/admin/operarios" prefetch={false}>
            Hoy
          </Link>
        </Button>
      ) : null}
      <form method="get" action="/admin/operarios" className="flex items-center gap-1">
        <Input
          name="fecha"
          type="date"
          defaultValue={props.date}
          min={props.minDate}
          max={props.maxDate}
          aria-label="Fecha"
          className="h-8 w-40 text-sm"
        />
        <Button type="submit" size="sm" variant="secondary">
          Ver
        </Button>
      </form>
    </div>
  );
}

function AdjustForms({
  date,
  workerId,
  current,
  maxMinutes,
  shiftMinutes,
}: {
  date: string;
  workerId: string | null;
  current: number | null;
  maxMinutes: number;
  shiftMinutes: number;
}) {
  const isWorker = workerId !== null;
  return (
    <div className="grid gap-2">
      <form action={setShiftExtensionAction} className="flex flex-wrap items-center gap-2">
        <Hidden date={date} workerId={workerId} direction="alargar" />
        <span className="w-16 text-[var(--xt-steel)]">Alargar</span>
        {isWorker ? (
          <Button type="submit" name="minutes" value={NO_EXTENSION_VALUE} size="sm" variant={current === 0 ? "default" : "outline"}>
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
            +{formatExtraMinutes(minutes)}
          </Button>
        ))}
        <CustomTime maxHours={Math.floor(maxMinutes / 60)} label="Aplicar" />
      </form>

      <form action={setShiftExtensionAction} className="flex flex-wrap items-center gap-2">
        <Hidden date={date} workerId={workerId} direction="recortar" />
        <span className="w-16 text-[var(--xt-steel)]">Recortar</span>
        <Button
          type="submit"
          name="minutes"
          value={ABSENT_VALUE}
          size="sm"
          variant={current !== null && isFullDayShorten(current, shiftMinutes) ? "default" : "outline"}
        >
          {isWorker ? "No vino" : "Día completo"}
        </Button>
        {SHORTEN_PRESETS.filter((minutes) => minutes < shiftMinutes).map((minutes) => (
          <Button
            key={minutes}
            type="submit"
            name="minutes"
            value={String(minutes)}
            size="sm"
            variant={current === -minutes ? "default" : "outline"}
          >
            −{formatExtraMinutes(minutes)}
          </Button>
        ))}
        <CustomTime maxHours={Math.floor(shiftMinutes / 60)} label="Recortar" />
      </form>
    </div>
  );
}

function Hidden({ date, workerId, direction }: { date: string; workerId: string | null; direction: string }) {
  return (
    <>
      <input type="hidden" name="work_date" value={date} />
      <input type="hidden" name="worker_id" value={workerId ?? ""} />
      <input type="hidden" name="direction" value={direction} />
    </>
  );
}

function CustomTime({ maxHours, label }: { maxHours: number; label: string }) {
  return (
    <span className="flex items-center gap-1">
      <Input
        name="hours"
        type="number"
        inputMode="numeric"
        min="0"
        max={String(maxHours)}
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
        {label}
      </Button>
    </span>
  );
}

function CancelButton({ id, date, label }: { id: string; date: string; label: string }) {
  return (
    <form action={cancelShiftExtensionAction}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="work_date" value={date} />
      <Button type="submit" size="sm" variant="ghost" className="text-red-600 hover:text-red-700">
        <X className="h-3 w-3" />
        {label}
      </Button>
    </form>
  );
}
