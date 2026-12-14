"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { isQuietHours } from "@/lib/poll-schedule";

/**
 * Refresca la página cada `pollMs` sin cargar supabase-js ni abrir un
 * WebSocket. Es lo que usa la planta: la tablet entra sin sesión de admin y
 * las políticas RLS (solo is_admin()) no le dejan recibir eventos de Realtime,
 * así que el sondeo era lo único que la mantenía al día.
 *
 * Con la pantalla oculta o de noche (isQuietHours) no pide nada; al volver a
 * verse refresca enseguida.
 */
export function PollRefresh({ pollMs }: { pollMs: number }) {
  const router = useRouter();

  useEffect(() => {
    let lastRefreshAt = Date.now();

    const refresh = () => {
      lastRefreshAt = Date.now();
      router.refresh();
    };

    const interval = setInterval(() => {
      // Sin conexión (ConnectionGuard) no se apilan refrescos: el pendiente se reenvía solo.
      if (!document.hidden && !document.documentElement.dataset.xtConn && !isQuietHours()) {
        refresh();
      }
    }, pollMs);

    const onVisibilityChange = () => {
      if (!document.hidden && Date.now() - lastRefreshAt >= pollMs) {
        refresh();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [pollMs, router]);

  return null;
}
