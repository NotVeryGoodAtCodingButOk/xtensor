"use client";

import { useEffect, useRef, useState } from "react";

type WakeLockSentinelLike = { release: () => Promise<void> };
type WakeLockNavigator = Navigator & {
  wakeLock?: { request: (type: "screen") => Promise<WakeLockSentinelLike> };
};

/**
 * Mantiene la pantalla de la cartelera (TV) encendida.
 * Usa la Screen Wake Lock API si el navegador la tiene (y la vuelve a pedir al
 * volver a ver la pestaña). Si no, reproduce en bucle un video diminuto y sin
 * sonido, que los navegadores tratan como "hay un video en pantalla".
 * No carga supabase-js ni nada pesado. Sin efecto visible.
 */
export function KeepAwake() {
  const [needsVideo, setNeedsVideo] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const wakeLock = (navigator as WakeLockNavigator).wakeLock;
    if (!wakeLock) {
      setNeedsVideo(true);
      return;
    }

    let sentinel: WakeLockSentinelLike | null = null;
    let cancelled = false;

    const acquire = async () => {
      if (cancelled || document.hidden) return;
      try {
        const next = await wakeLock.request("screen");
        if (cancelled) {
          void next.release().catch(() => {});
          return;
        }
        sentinel = next;
      } catch {
        // Batería baja, permiso denegado o contexto sin HTTPS: se ignora.
      }
    };

    const onVisible = () => {
      if (!document.hidden) void acquire();
    };

    void acquire();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      void sentinel?.release().catch(() => {});
    };
  }, []);

  useEffect(() => {
    if (!needsVideo) return;
    const video = videoRef.current;
    if (!video) return;

    const play = () => {
      if (!document.hidden) void video.play().catch(() => {});
    };

    play();
    document.addEventListener("visibilitychange", play);
    // Algunos navegadores solo dejan reproducir tras un primer toque.
    document.addEventListener("pointerdown", play, { once: true });
    document.addEventListener("keydown", play, { once: true });
    return () => {
      document.removeEventListener("visibilitychange", play);
      document.removeEventListener("pointerdown", play);
      document.removeEventListener("keydown", play);
    };
  }, [needsVideo]);

  if (!needsVideo) return null;

  return (
    <video
      ref={videoRef}
      src="/keep-awake.mp4"
      aria-hidden="true"
      tabIndex={-1}
      muted
      loop
      autoPlay
      playsInline
      preload="auto"
      style={{
        position: "fixed",
        right: 0,
        bottom: 0,
        width: 2,
        height: 2,
        opacity: 0.01,
        pointerEvents: "none",
      }}
    />
  );
}
