import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { listSolicitudesAdmin } from "@/lib/api/adelantos";
import { solicitudesListToAdelantos } from "@/lib/adelantos-mapper";
import type { Adelanto } from "@/lib/admin-store";
import { ApiError } from "@/lib/api/errors";
import type { ListSolicitudesAdminParams } from "@/lib/api/types";

const DEFAULT_PAGE_SIZE = 20;

export type UseSolicitudesAdminOptions = {
  /** Si false, no carga automáticamente (útil cuando params aún no están listos). */
  enabled?: boolean;
  pageSize?: number;
};

/**
 * Listado paginado de solicitudes admin (una sola página por request).
 * Evita vaciar todo el historial con fetchAdelantosFromApi.
 */
export function useSolicitudesAdmin(
  apiParams?: Omit<ListSolicitudesAdminParams, "page" | "page_size">,
  options: UseSolicitudesAdminOptions = {},
) {
  const { enabled = true, pageSize = DEFAULT_PAGE_SIZE } = options;
  const [adelantos, setAdelantos] = useState<Adelanto[]>([]);
  const [page, setPage] = useState(1);
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [silentFailed, setSilentFailed] = useState(false);
  // Cada carga lleva un número: si llega tarde la respuesta de una carga anterior
  // (otro filtro, otra página), se descarta y no pisa los datos nuevos.
  const ultimaCarga = useRef(0);

  const paramsKey = useMemo(() => JSON.stringify(apiParams ?? {}), [apiParams]);

  // Reinicia a página 1 cuando cambian filtros del servidor.
  useEffect(() => {
    setPage(1);
  }, [paramsKey]);

  /**
   * `silent`: refresco automático. No muestra "Cargando…" ni borra la tabla si falla;
   * los datos visibles solo cambian cuando llega una respuesta buena.
   */
  const reload = useCallback(
    async ({ silent = false }: { silent?: boolean } = {}): Promise<number | undefined> => {
      if (!enabled) return undefined;
      const carga = ++ultimaCarga.current;
      if (!silent) {
        setLoading(true);
        setError(null);
      }
      try {
        const filters = paramsKey
          ? (JSON.parse(paramsKey) as Omit<ListSolicitudesAdminParams, "page" | "page_size">)
          : undefined;
        const res = await listSolicitudesAdmin({
          ...filters,
          page,
          page_size: pageSize,
        });
        if (carga !== ultimaCarga.current) return undefined;
        setAdelantos(solicitudesListToAdelantos(res.results));
        setCount(res.count);
        setError(null);
        setSilentFailed(false);
        setLastUpdated(new Date());
        return res.count;
      } catch (err) {
        if (carga !== ultimaCarga.current) return undefined;
        if (silent) {
          setSilentFailed(true);
          return undefined;
        }
        setError(
          err instanceof ApiError
            ? err.message
            : "No se pudieron cargar las solicitudes desde el servidor.",
        );
        setAdelantos([]);
        setCount(0);
        return undefined;
      } finally {
        if (carga === ultimaCarga.current) setLoading(false);
      }
    },
    [enabled, paramsKey, page, pageSize],
  );

  useEffect(() => {
    void reload();
  }, [reload]);

  const totalPages = Math.max(1, Math.ceil(count / Math.max(pageSize, 1)));

  return {
    adelantos,
    loading,
    error,
    reload,
    page,
    setPage,
    pageSize,
    count,
    totalPages,
    lastUpdated,
    silentFailed,
  };
}
