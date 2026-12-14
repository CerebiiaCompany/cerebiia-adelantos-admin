import { useEffect, useRef } from "react";

export const AUTO_REFRESH_MS = 15_000;

type Options = {
  /** Cada cuánto se refresca mientras la pestaña está visible. */
  intervalMs?: number;
  /** false pausa el refresco (por ejemplo, mientras hay una acción en curso). */
  enabled?: boolean;
};

/**
 * Vuelve a cargar los datos de una página sin que el usuario tenga que recargar:
 * - cada `intervalMs` mientras la pestaña está visible;
 * - de inmediato al volver a la pestaña o a la ventana.
 *
 * Con la pestaña oculta no hace peticiones. Nunca encadena dos refrescos a la vez.
 */
export function useAutoRefresh(
  refresh: () => Promise<unknown> | void,
  { intervalMs = AUTO_REFRESH_MS, enabled = true }: Options = {},
) {
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;

  useEffect(() => {
    if (!enabled) return;

    let running = false;
    let lastRun = Date.now();

    const run = async () => {
      if (running || !enabledRef.current) return;
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      running = true;
      lastRun = Date.now();
      try {
        await refreshRef.current();
      } catch {
        // El refresco silencioso no interrumpe: el próximo intento lo vuelve a probar.
      } finally {
        running = false;
      }
    };

    const interval = window.setInterval(() => void run(), intervalMs);

    // Al volver a la pestaña, refresca si ya pasaron unos segundos desde el último.
    const onVisible = () => {
      if (document.visibilityState === "visible" && Date.now() - lastRun > 3_000) {
        void run();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [enabled, intervalMs]);
}
