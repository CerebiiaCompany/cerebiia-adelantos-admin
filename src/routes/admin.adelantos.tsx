import { createFileRoute } from "@tanstack/react-router";
import { formatFechaSolicitud } from "@/lib/cuotas-adelanto";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAdmin, formatCOP, estadoLabel, type Adelanto, type EstadoAdelanto } from "@/lib/admin-store";
import { ESTADO_BADGE_CLASSES, cuotaCountBadgeClass } from "@/lib/adelanto-estado";
import { useAdelantosFilters } from "@/lib/adelantos-filters";
import { exportAdelantosExcel } from "@/lib/export-adelantos-excel";
import { useAdelantoParametros } from "@/hooks/use-adelanto-parametros";
import { useSolicitudesAdmin } from "@/hooks/use-solicitudes-admin";
import { useAutoRefresh } from "@/hooks/use-auto-refresh";
import { AutoRefreshIndicator } from "@/components/admin/auto-refresh-indicator";
import { buildSolicitudesApiParams } from "@/lib/solicitudes-filter-params";
import { listarEmpresas } from "@/lib/api/empresas";
import type { Empresa } from "@/lib/admin-store";
import {
  syncAprobarSolicitud,
  syncMarcarEnRevision,
  syncRechazarSolicitud,
  syncSubirComprobante,
} from "@/lib/adelantos-api-sync";
import { getSolicitudAdmin } from "@/lib/api/adelantos";
import {
  confirmarPagos,
  descargarCopiaLote,
  exportarDispersion,
  getColaDispersion,
} from "@/lib/api/dispersion";
import { ApiError } from "@/lib/api/errors";
import { isBackendUuid } from "@/lib/api/is-api-id";
import type { ListSolicitudesAdminParams } from "@/lib/api/types";
import type { DesgloseAdelanto } from "@/lib/adelanto-calculo";
import { modoPagoLabel } from "@/lib/adelanto-calculo";
import { cn } from "@/lib/utils";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { AdelantosFiltersPanel, AdelantosStat } from "@/components/admin/adelantos-filters-panel";
import { AnimatedNumber } from "@/components/admin/animated-number";
import { useModuleAnimationKey } from "@/hooks/use-module-animation-key";
import { SolicitudDetalleDrawer } from "@/components/admin/solicitud-detalle-drawer";
import { ComprobanteDialog } from "@/components/admin/comprobante-dialog";
import { PagoRebotadoDialog } from "@/components/admin/pago-rebotado-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Eye,
  Upload,
  Copy,
  CheckCircle2,
  FileCheck2,
  Inbox,
  MessageSquareText,
  FileText,
  ImageIcon,
  X,
  CircleCheck,
  Loader2,
  FileSpreadsheet,
  BadgeCheck,
  Ban,
  Undo2,
} from "lucide-react";

export const Route = createFileRoute("/admin/adelantos")({
  head: () => ({ meta: [{ title: "Adelantos — Panel" }] }),
  component: AdelantosPage,
});

const ESTADO_COLORS = ESTADO_BADGE_CLASSES;

function AdelantosPage() {
  const animationKey = useModuleAnimationKey();
  const { updateAdelantoEstado, rechazarAdelanto, marcarPagado } = useAdmin();
  const { calcular } = useAdelantoParametros();
  const [viewing, setViewing] = useState<Adelanto | null>(null);
  const [detalleId, setDetalleId] = useState<string | null>(null);
  const [paying, setPaying] = useState<Adelanto | null>(null);
  const [rejecting, setRejecting] = useState<Adelanto | null>(null);
  const [viewingMotivo, setViewingMotivo] = useState<Adelanto | null>(null);
  const [viewingComprobante, setViewingComprobante] = useState<Adelanto | null>(null);
  const [pendingEstado, setPendingEstado] = useState<{
    adelanto: Adelanto;
    nuevoEstado: EstadoAdelanto;
  } | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);
  const [apiLoading, setApiLoading] = useState(false);
  const [apiParams, setApiParams] = useState<ListSolicitudesAdminParams | undefined>(undefined);
  const [empresasCatalog, setEmpresasCatalog] = useState<Empresa[]>([]);

  const {
    adelantos,
    loading: loadingList,
    error: loadError,
    reload,
    page,
    setPage,
    count,
    totalPages,
    lastUpdated,
    silentFailed,
  } = useSolicitudesAdmin(apiParams);
  const empresas = empresasCatalog;

  const filters = useAdelantosFilters(adelantos, empresas, {
    sortOrder: "asc",
    serverFiltered: true,
    defaultEstados: ["en_revision", "aprobado"],
  });

  const {
    months,
    mes,
    setMes,
    fechaDesde,
    setFechaDesde,
    fechaHasta,
    setFechaHasta,
    empresaId,
    setEmpresaId,
    estado,
    setEstado,
    filtered,
    clearFilters,
    hasActiveFilters,
  } = filters;

  useEffect(() => {
    setApiParams(
      buildSolicitudesApiParams({
        mes,
        fechaDesde,
        fechaHasta,
        estado: estado !== "all" ? estado : undefined,
      }),
    );
  }, [mes, fechaDesde, fechaHasta, estado]);

  useEffect(() => {
    let cancelled = false;
    void listarEmpresas()
      .then((rows) => {
        if (cancelled) return;
        setEmpresasCatalog(
          rows
            .map((e) => ({
              id: e.id,
              nombre: e.nombre,
              nit: e.nit,
              adminNombre: "",
              adminEmail: "",
              adminPassword: "",
              activa: e.activa,
              createdAt: e.created_at,
            }))
            .sort((a, b) => a.nombre.localeCompare(b.nombre)),
        );
      })
      .catch(() => {
        if (!cancelled) setEmpresasCatalog([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (loadError) setApiError(loadError);
  }, [loadError]);

  /** Abre confirmación antes de cambiar estado (evita cambios accidentales). */
  const requestEstadoChange = (adelanto: Adelanto, nuevoEstado: EstadoAdelanto) => {
    if (
      adelanto.estado === "pagado" ||
      adelanto.estado === "rechazado" ||
      adelanto.estado === nuevoEstado
    ) {
      return;
    }
    setPendingEstado({ adelanto, nuevoEstado });
  };

  const applyEstadoChange = async (adelanto: Adelanto, nuevoEstado: EstadoAdelanto) => {
    if (adelanto.estado === "pagado" || adelanto.estado === "rechazado") return;
    if (nuevoEstado === "rechazado") {
      setRejecting(adelanto);
      return;
    }

    if (nuevoEstado === "en_revision" && adelanto.estado === "solicitado") {
      setApiLoading(true);
      setApiError(null);
      try {
        await syncMarcarEnRevision(adelanto.id);
      } catch (err) {
        if (isBackendUuid(adelanto.id)) {
          setApiError(
            err instanceof ApiError
              ? err.message
              : "No se pudo marcar la solicitud en revisión.",
          );
          setApiLoading(false);
          return;
        }
      } finally {
        setApiLoading(false);
      }
    }

    if (
      nuevoEstado === "aprobado" &&
      adelanto.estado === "en_revision"
    ) {
      setApiLoading(true);
      setApiError(null);
      try {
        await syncAprobarSolicitud(adelanto.id);
      } catch (err) {
        if (isBackendUuid(adelanto.id)) {
          setApiError(
            err instanceof ApiError
              ? err.message
              : "No se pudo aprobar la solicitud en el servidor.",
          );
          setApiLoading(false);
          return;
        }
      } finally {
        setApiLoading(false);
      }
    }

    updateAdelantoEstado(adelanto.id, nuevoEstado);
    if (isBackendUuid(adelanto.id)) void reload();
  };

  const confirmEstadoChange = async () => {
    if (!pendingEstado) return;
    const { adelanto, nuevoEstado } = pendingEstado;
    setPendingEstado(null);
    await applyEstadoChange(adelanto, nuevoEstado);
  };

  const handleMarcarPagado = async (id: string, file: File) => {
    setApiLoading(true);
    setApiError(null);
    try {
      const comprobanteUrl = await syncSubirComprobante(id, file);
      marcarPagado(id, comprobanteUrl ?? file.name);
      void reload();
    } catch (err) {
      if (isBackendUuid(id)) {
        const message =
          err instanceof ApiError
            ? err.message
            : "No se pudo registrar el comprobante en el servidor.";
        setApiError(message);
        setApiLoading(false);
        throw new Error(message);
      }
      marcarPagado(id, file.name);
    } finally {
      setApiLoading(false);
    }
  };

  const handleRechazar = async (motivo: string) => {
    if (!rejecting) return;
    setApiLoading(true);
    setApiError(null);
    try {
      await syncRechazarSolicitud(rejecting.id, motivo);
      rechazarAdelanto(rejecting.id, motivo);
      setRejecting(null);
      void reload();
    } catch (err) {
      if (isBackendUuid(rejecting.id)) {
        setApiError(
          err instanceof ApiError ? err.message : "No se pudo rechazar la solicitud en el servidor.",
        );
      } else {
        rechazarAdelanto(rejecting.id, motivo);
        setRejecting(null);
      }
    } finally {
      setApiLoading(false);
    }
  };

  const [exporting, setExporting] = useState(false);

  const handleExportExcel = () => {
    if (!filtered.length) return;
    setExporting(true);
    try {
      exportAdelantosExcel(filtered, empresas, calcular, "adelantos");
    } finally {
      setExporting(false);
    }
  };

  // ── Dispersión masiva: selección → Excel al banco → marcar pagadas ──
  const [selPendientes, setSelPendientes] = useState<Set<string>>(() => new Set());
  const [selAprobadas, setSelAprobadas] = useState<Set<string>>(() => new Set());
  const [bulkLoading, setBulkLoading] = useState<null | "seleccion" | "exportar" | "pagar">(null);
  const [confirmBulk, setConfirmBulk] = useState<null | "exportar" | "pagar">(null);
  /** Último lote exportado: permite marcarlo como pagado con un clic. */
  /** Pago rebotado por el banco: abre el buscador (opcionalmente desde una fila). */
  const [rebote, setRebote] = useState<{ documento?: string; solicitudId?: string } | null>(
    null,
  );
  const [ultimoLote, setUltimoLote] = useState<{ ids: string[]; monto: number } | null>(null);

  const toggleIn = (setter: typeof setSelPendientes, id: string) =>
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  /** Trae del servidor TODAS las solicitudes del grupo (no solo la página visible). */
  const seleccionarTodasDelServidor = async (grupo: "por_pagar" | "enviadas") => {
    setBulkLoading("seleccion");
    try {
      const cola = await getColaDispersion({
        grupo,
        empresa_id: empresaId === "all" ? undefined : empresaId,
      });
      const ids = new Set(cola.results.map((f) => f.solicitud_id));
      if (grupo === "por_pagar") setSelPendientes(ids);
      else setSelAprobadas(ids);
      toast.success(`${ids.size} solicitudes seleccionadas.`);
      if (cola.truncado) {
        toast.warning("Hay más solicitudes de las que se pueden procesar en un solo lote.");
      }
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "No se pudo cargar la selección.");
    } finally {
      setBulkLoading(null);
    }
  };

  const ejecutarExportar = async () => {
    const ids = [...selPendientes];
    if (!ids.length) return;
    setBulkLoading("exportar");
    try {
      const monto = adelantos
        .filter((a) => selPendientes.has(a.id))
        .reduce((s, a) => s + (Number(a.montoNeto ?? a.monto) || 0), 0);
      const filename = await exportarDispersion(ids);
      setUltimoLote({ ids, monto });
      setSelPendientes(new Set());
      toast.success(`Excel generado: ${filename}`, {
        description: `${ids.length} solicitudes quedaron aprobadas y enviadas a pago.`,
      });
      await reload();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "No se pudo generar el Excel.");
    } finally {
      setBulkLoading(null);
      setConfirmBulk(null);
    }
  };

  const idsParaPagar = () => (selAprobadas.size ? [...selAprobadas] : (ultimoLote?.ids ?? []));

  const ejecutarPagar = async () => {
    const ids = idsParaPagar();
    if (!ids.length) return;
    setBulkLoading("pagar");
    try {
      const res = await confirmarPagos(ids);
      toast.success(
        `${res.pagadas.length} adelantos marcados como pagados (${formatCOP(Number(res.monto_total))}).`,
      );
      if (res.omitidas.length) {
        toast.warning(`${res.omitidas.length} no se marcaron porque ya no estaban aprobadas.`);
      }
      setSelAprobadas(new Set());
      setUltimoLote(null);
      await reload();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "No se pudieron marcar como pagados.");
    } finally {
      setBulkLoading(null);
      setConfirmBulk(null);
    }
  };

  // ── Actualización automática: trae solicitudes nuevas sin recargar la página ──
  // Se pausa mientras hay una acción o confirmación abierta, para que la lista no
  // cambie bajo el cursor. La selección de la dispersión se guarda por id y se conserva.
  const accionEnCurso =
    apiLoading ||
    bulkLoading !== null ||
    confirmBulk !== null ||
    pendingEstado !== null ||
    paying !== null ||
    rejecting !== null;
  const conteoPrevio = useRef<{ params: string; count: number } | null>(null);
  const paramsActuales = JSON.stringify(apiParams ?? {});

  const refrescarEnSilencio = useCallback(async () => {
    const antes = conteoPrevio.current;
    const nuevo = await reload({ silent: true });
    if (nuevo === undefined) return;
    if (antes && antes.params === paramsActuales && nuevo > antes.count) {
      const n = nuevo - antes.count;
      toast.info(
        n === 1 ? "Llegó 1 solicitud de adelanto nueva." : `Llegaron ${n} solicitudes de adelanto nuevas.`,
      );
    }
  }, [reload, paramsActuales]);

  useEffect(() => {
    conteoPrevio.current = { params: paramsActuales, count };
  }, [count, paramsActuales]);

  useAutoRefresh(refrescarEnSilencio, { enabled: !accionEnCurso });

  const pendientesSolicitados = useMemo(
    () =>
      adelantos
        .filter((a) => a.estado === "solicitado")
        .filter((a) => (empresaId === "all" ? true : a.empresaId === empresaId))
        .sort((a, b) => +new Date(a.fechaSolicitud) - +new Date(b.fechaSolicitud)),
    [adelantos, empresaId],
  );

  const moduleStats = useMemo(() => {
    const enRevision = adelantos.filter((a) => a.estado === "en_revision").length;
    const aprobados = adelantos.filter((a) => a.estado === "aprobado").length;
    const montoPagina = adelantos.reduce((sum, a) => sum + (Number(a.monto) || 0), 0);
    return {
      total: count,
      pendientes: pendientesSolicitados.length,
      enRevision,
      aprobados,
      montoPagina,
    };
  }, [adelantos, count, pendientesSolicitados.length]);

  return (
    <div className="admin-page">
      <AdminPageHeader
        eyebrow="Operaciones"
        title="Adelantos"
        subtitle="Consulta y gestiona las solicitudes de adelanto realizadas por los empleados."
        aside={
          <>
            <AutoRefreshIndicator lastUpdated={lastUpdated} failed={silentFailed} />
            <Button
              type="button"
              variant="outline"
              className="gap-1.5 border-destructive/40 text-destructive hover:bg-destructive/5 hover:text-destructive"
              onClick={() => setRebote({})}
            >
              <Undo2 className="size-4" />
              Reportar pago rebotado
            </Button>
          </>
        }
      />

      {apiError && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2.5 space-y-2">
          <p className="text-sm text-destructive">{apiError}</p>
          <p className="text-xs text-muted-foreground">
            Revisa la conexión con el servidor o intenta de nuevo.
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8"
            disabled={loadingList}
            onClick={() => void reload()}
          >
            {loadingList ? (
              <>
                <Loader2 className="size-3.5 animate-spin" />
                Reintentando…
              </>
            ) : (
              "Reintentar carga"
            )}
          </Button>
        </div>
      )}

      {loadingList && (
        <p className="text-sm text-muted-foreground flex items-center gap-2">
          <Loader2 className="size-4 animate-spin" />
          Cargando solicitudes…
        </p>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-2.5 sm:gap-4">
        <AdelantosStat
          label="Total filtrado"
          value={moduleStats.total}
          animationKey={animationKey}
          delay={0}
          loading={loadingList && count === 0}
        />
        <AdelantosStat
          label="Pendientes"
          value={moduleStats.pendientes}
          animationKey={animationKey}
          delay={60}
          loading={loadingList && adelantos.length === 0}
          highlight
        />
        <AdelantosStat
          label="En revisión"
          value={moduleStats.enRevision}
          animationKey={animationKey}
          delay={120}
          loading={loadingList && adelantos.length === 0}
        />
        <AdelantosStat
          label="Aprobados"
          value={moduleStats.aprobados}
          animationKey={animationKey}
          delay={180}
          loading={loadingList && adelantos.length === 0}
        />
        <AdelantosStat
          label="Monto en página"
          value={moduleStats.montoPagina}
          format="currency"
          animationKey={animationKey}
          delay={240}
          loading={loadingList && adelantos.length === 0}
        />
      </div>

      {ultimoLote && (
        <div className="flex flex-col gap-3 rounded-xl border border-success/30 bg-success/[0.06] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-sm font-semibold">
              Lote exportado: {ultimoLote.ids.length} solicitudes · {formatCOP(ultimoLote.monto)}
            </p>
            <p className="text-xs text-muted-foreground">
              Cuando el banco confirme la transferencia, márcalas como pagadas. Si alguna rebota,
              repórtala en Dispersión de pagos → Pagos fallidos.
            </p>
          </div>
          <div className="flex shrink-0 gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setUltimoLote(null)}>
              Ocultar
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              title="Si la descarga falló. Es una copia marcada: no la envíes dos veces al banco."
              onClick={() =>
                void descargarCopiaLote(ultimoLote.ids)
                  .then((f) => toast.success(`Copia descargada: ${f}`))
                  .catch((err) =>
                    toast.error(
                      err instanceof ApiError ? err.message : "No se pudo descargar la copia.",
                    ),
                  )
              }
            >
              <FileSpreadsheet className="size-4" />
              Descargar copia
            </Button>
            <Button
              type="button"
              size="sm"
              className="gap-1.5"
              disabled={bulkLoading !== null}
              onClick={() => {
                setSelAprobadas(new Set());
                setConfirmBulk("pagar");
              }}
            >
              <BadgeCheck className="size-4" />
              Marcar las {ultimoLote.ids.length} como pagadas
            </Button>
          </div>
        </div>
      )}

      {pendientesSolicitados.length > 0 && (
        <div className="admin-panel-card-flush border border-info/25">
          <div className="admin-card-toolbar bg-info/[0.06]">
            <div className="flex items-center gap-2 min-w-0">
              <Inbox className="size-5 shrink-0 text-info" strokeWidth={2} />
              <div className="min-w-0">
                <h2 className="admin-section-title">Pendientes por responder</h2>
                <p className="text-xs text-muted-foreground mt-0.5 hidden sm:block">
                  Solicitudes nuevas en orden de llegada — la más antigua primero.
                </p>
              </div>
            </div>
            <span className="text-sm font-medium text-info tabular shrink-0">
              <AnimatedNumber
                value={pendientesSolicitados.length}
                animationKey={animationKey}
                delay={100}
              />{" "}
              en cola
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-2.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={bulkLoading !== null}
              onClick={() => void seleccionarTodasDelServidor("por_pagar")}
            >
              {bulkLoading === "seleccion" ? <Loader2 className="size-4 animate-spin" /> : null}
              Seleccionar todas las pendientes
            </Button>
            {selPendientes.size > 0 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setSelPendientes(new Set())}
              >
                Limpiar selección
              </Button>
            )}
            <span className="text-sm text-muted-foreground">
              {selPendientes.size} seleccionada{selPendientes.size === 1 ? "" : "s"}
            </span>
            <Button
              type="button"
              size="sm"
              className="ml-auto gap-1.5"
              disabled={selPendientes.size === 0 || bulkLoading !== null}
              onClick={() => setConfirmBulk("exportar")}
            >
              {bulkLoading === "exportar" ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <FileSpreadsheet className="size-4" />
              )}
              Aprobar y exportar Excel ({selPendientes.size})
            </Button>
          </div>
          <div className="admin-table-scroll">
            <table className="admin-table">
              <thead className="admin-table-head">
                <tr>
                  <th className="admin-table-th w-10 text-center">
                    <Checkbox
                      aria-label="Seleccionar las pendientes visibles"
                      checked={
                        pendientesSolicitados.length > 0 &&
                        pendientesSolicitados.every((a) => selPendientes.has(a.id))
                      }
                      onCheckedChange={(v) =>
                        setSelPendientes((prev) => {
                          const next = new Set(prev);
                          for (const a of pendientesSolicitados) {
                            if (v) next.add(a.id);
                            else next.delete(a.id);
                          }
                          return next;
                        })
                      }
                    />
                  </th>
                  <th className="admin-table-th text-center w-12">#</th>
                  <th className="admin-table-th text-left">Empleado</th>
                  <th className="admin-table-th text-left hidden md:table-cell">Empresa</th>
                  <th className="admin-table-th text-left">Fecha de solicitud</th>
                  <th className="admin-table-th text-right">Monto solicitado</th>
                  <th className="admin-table-th text-right">Monto a transferir</th>
                  <th className="admin-table-th text-center">Cuotas</th>
                  <th className="admin-table-th text-right">Valor cuota</th>
                  <th className="admin-table-th text-right hidden sm:table-cell">Comisión</th>
                  <th className="admin-table-th text-center">Estado</th>
                  <th className="admin-table-th text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {pendientesSolicitados.map((a, index) => {
                  const e = empresas.find((x) => x.id === a.empresaId);
                  const empresaNombre = a.empresaNombre ?? e?.nombre;
                  return (
                    <AdelantoRow
                      key={a.id}
                      adelanto={a}
                      empresaNombre={empresaNombre}
                      queueIndex={index + 1}
                      showQueue
                      showFecha
                      selection={{
                        checked: selPendientes.has(a.id),
                        onToggle: () => toggleIn(setSelPendientes, a.id),
                      }}
                      desglose={calcular(a.monto, a.numeroCuotas, a.montoNeto, a.tarifaTotal)}
                      onViewDetalle={() => setDetalleId(a.id)}
                      onEstadoChange={(v) => requestEstadoChange(a, v)}
                    />
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <AdelantosFiltersPanel
        months={months}
        mes={mes}
        setMes={setMes}
        fechaDesde={fechaDesde}
        fechaHasta={fechaHasta}
        setFechaDesde={setFechaDesde}
        setFechaHasta={setFechaHasta}
        showFechaRango
        empresaId={empresaId}
        setEmpresaId={setEmpresaId}
        estado={estado}
        setEstado={setEstado}
        empresas={empresas}
        filteredCount={filtered.length}
        hasActiveFilters={hasActiveFilters}
        onClearFilters={clearFilters}
        onExportExcel={handleExportExcel}
        exporting={exporting}
      />

      <div className="admin-panel-card-flush">
        <div className="admin-card-toolbar">
          <div>
            <h2 className="admin-section-title">En gestión</h2>
            <p className="text-xs text-muted-foreground mt-0.5 hidden sm:block">
              En revisión y aprobadas, de la más antigua a la más nueva. Rechazadas y pagadas solo al filtrar por estado.
            </p>
          </div>
          <span className="text-sm text-muted-foreground">{filtered.length} registros</span>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-2.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={bulkLoading !== null}
            onClick={() => void seleccionarTodasDelServidor("enviadas")}
          >
            Seleccionar todas las aprobadas
          </Button>
          {selAprobadas.size > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setSelAprobadas(new Set())}
            >
              Limpiar selección
            </Button>
          )}
          <span className="text-sm text-muted-foreground">
            {selAprobadas.size} seleccionada{selAprobadas.size === 1 ? "" : "s"}
          </span>
          <Button
            type="button"
            size="sm"
            className="ml-auto gap-1.5"
            disabled={selAprobadas.size === 0 || bulkLoading !== null}
            onClick={() => setConfirmBulk("pagar")}
          >
            {bulkLoading === "pagar" ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <BadgeCheck className="size-4" />
            )}
            Marcar como pagadas ({selAprobadas.size})
          </Button>
        </div>
        <div className="admin-table-scroll">
          <table className="admin-table">
            <thead className="admin-table-head">
              <tr>
                <th className="admin-table-th w-10 text-center">
                  <Checkbox
                    aria-label="Seleccionar las aprobadas visibles"
                    checked={
                      filtered.some((a) => a.estado === "aprobado") &&
                      filtered
                        .filter((a) => a.estado === "aprobado")
                        .every((a) => selAprobadas.has(a.id))
                    }
                    onCheckedChange={(v) =>
                      setSelAprobadas((prev) => {
                        const next = new Set(prev);
                        for (const a of filtered) {
                          if (a.estado !== "aprobado") continue;
                          if (v) next.add(a.id);
                          else next.delete(a.id);
                        }
                        return next;
                      })
                    }
                  />
                </th>
                <th className="admin-table-th text-left">Empleado</th>
                <th className="admin-table-th text-left hidden md:table-cell">Empresa</th>
                <th className="admin-table-th text-left hidden lg:table-cell">Fecha de solicitud</th>
                <th className="admin-table-th text-right">Monto solicitado</th>
                <th className="admin-table-th text-right">Monto a transferir</th>
                <th className="admin-table-th text-center">Cuotas</th>
                <th className="admin-table-th text-right">Valor cuota</th>
                <th className="admin-table-th text-right hidden sm:table-cell">Comisión</th>
                <th className="admin-table-th text-center">Estado</th>
                <th className="admin-table-th text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.map((a) => {
                const e = empresas.find((x) => x.id === a.empresaId);
                const empresaNombre = a.empresaNombre ?? e?.nombre;
                return (
                  <AdelantoRow
                    key={a.id}
                    adelanto={a}
                    empresaNombre={empresaNombre}
                    desglose={calcular(a.monto, a.numeroCuotas, a.montoNeto, a.tarifaTotal)}
                    allowedEstados={["aprobado", "rechazado"]}
                    selection={{
                      checked: selAprobadas.has(a.id),
                      disabled: a.estado !== "aprobado",
                      onToggle: () => toggleIn(setSelAprobadas, a.id),
                    }}
                    onEstadoChange={(v) => requestEstadoChange(a, v)}
                    onView={a.estado === "aprobado" ? () => setViewing(a) : undefined}
                    onPay={a.estado === "aprobado" ? () => setPaying(a) : undefined}
                    onViewDetalle={() => setDetalleId(a.id)}
                    onViewMotivo={a.estado === "rechazado" ? () => setViewingMotivo(a) : undefined}
                    onViewComprobante={
                      a.estado === "pagado" ? () => setViewingComprobante(a) : undefined
                    }
                    onReportarRebote={
                      a.estado === "pagado" || a.estado === "aprobado"
                        ? () => setRebote({ documento: a.empleadoCedula, solicitudId: a.id })
                        : undefined
                    }
                  />
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={11} className="admin-table-empty">
                    {hasActiveFilters
                      ? "No hay solicitudes que coincidan con los filtros seleccionados."
                      : adelantos.length > 0
                        ? "No hay solicitudes visibles con el filtro de empresa actual."
                        : "No hay solicitudes de adelanto registradas."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-border px-4 py-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={page <= 1 || loadingList}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            Anterior
          </Button>
          <p className="text-sm text-muted-foreground tabular-nums">
            {page} / {totalPages} · {count} reg.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={page >= totalPages || loadingList}
            onClick={() => setPage((p) => p + 1)}
          >
            Siguiente
          </Button>
        </div>
      </div>

      <AlertDialog
        open={confirmBulk !== null}
        onOpenChange={(open) => {
          if (!open && bulkLoading === null) setConfirmBulk(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirmBulk === "exportar"
                ? `¿Aprobar y exportar ${selPendientes.size} solicitudes?`
                : `¿Marcar ${idsParaPagar().length} adelantos como pagados?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirmBulk === "exportar"
                ? "Se descargará el Excel con nombre, documento, banco, tipo y número de cuenta para hacer las transferencias. Las solicitudes quedarán aprobadas y listas para marcarse como pagadas."
                : "Confirma solo cuando el banco haya hecho las transferencias. A cada empleado le llegará la notificación de pago."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={bulkLoading !== null}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={bulkLoading !== null}
              onClick={(e) => {
                e.preventDefault();
                void (confirmBulk === "exportar" ? ejecutarExportar() : ejecutarPagar());
              }}
            >
              {bulkLoading !== null && <Loader2 className="size-4 animate-spin" />}
              {confirmBulk === "exportar" ? "Aprobar y exportar" : "Marcar como pagadas"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <PagoRebotadoDialog
        open={rebote !== null}
        onOpenChange={(open) => {
          if (!open) setRebote(null);
        }}
        documentoInicial={rebote?.documento}
        solicitudIdInicial={rebote?.solicitudId}
        onDone={() => void reload()}
      />

      <SolicitudDetalleDrawer solicitudId={detalleId} onClose={() => setDetalleId(null)} />
      <ConfirmEstadoDialog
        pending={pendingEstado}
        loading={apiLoading}
        onCancel={() => setPendingEstado(null)}
        onConfirm={() => void confirmEstadoChange()}
      />
      <CuentaDialog
        adelanto={viewing}
        empresa={viewing ? empresas.find((x) => x.id === viewing.empresaId)?.nombre : undefined}
        onClose={() => setViewing(null)}
      />
      <PagoDialog
        adelanto={paying}
        desglose={paying ? calcular(paying.monto, paying.numeroCuotas, paying.montoNeto, paying.tarifaTotal) : null}
        onClose={() => setPaying(null)}
        onPagar={async (file) => {
          if (paying) await handleMarcarPagado(paying.id, file);
        }}
        loading={apiLoading}
      />
      <RechazoDialog
        adelanto={rejecting}
        empresa={rejecting ? empresas.find((x) => x.id === rejecting.empresaId)?.nombre : undefined}
        onClose={() => setRejecting(null)}
        onConfirm={handleRechazar}
        loading={apiLoading}
      />
      <MotivoRechazoDialog
        adelanto={viewingMotivo}
        empresa={viewingMotivo ? empresas.find((x) => x.id === viewingMotivo.empresaId)?.nombre : undefined}
        onClose={() => setViewingMotivo(null)}
      />
      <ComprobanteDialog
        adelanto={viewingComprobante}
        empresa={
          viewingComprobante
            ? empresas.find((x) => x.id === viewingComprobante.empresaId)?.nombre ??
              viewingComprobante.empresaNombre
            : undefined
        }
        onClose={() => setViewingComprobante(null)}
      />
    </div>
  );
}

type AdelantoRowProps = {
  adelanto: Adelanto;
  empresaNombre?: string;
  desglose: DesgloseAdelanto;
  queueIndex?: number;
  showQueue?: boolean;
  showFecha?: boolean;
  allowedEstados?: EstadoAdelanto[];
  onEstadoChange: (estado: EstadoAdelanto) => void;
  onView?: () => void;
  onPay?: () => void;
  onViewDetalle?: () => void;
  onViewMotivo?: () => void;
  onViewComprobante?: () => void;
  selection?: { checked: boolean; disabled?: boolean; onToggle: () => void };
  onReportarRebote?: () => void;
};

function AdelantoCuotasCells({ desglose }: { desglose: DesgloseAdelanto }) {
  const isGratis = desglose.esGratis || desglose.valorComision === 0;

  return (
    <>
      <td className="text-center">
        <span
          className={cn(
            "inline-flex min-w-8 items-center justify-center rounded-md px-2 py-1 text-sm font-semibold tabular",
            cuotaCountBadgeClass(desglose.numeroCuotas),
          )}
        >
          {desglose.numeroCuotas}
        </span>
        <p className="admin-table-cell-note sm:hidden mt-1 tabular">
          {modoPagoLabel(desglose.numeroCuotas)}
        </p>
      </td>
      <td className="text-right">
        <div className="admin-table-cell-money tabular">{formatCOP(desglose.valorCuota)}</div>
        <div className="admin-table-cell-note tabular">
          {desglose.numeroCuotas} × sobre monto solicitado
        </div>
        <div className="admin-table-cell-note sm:hidden tabular mt-0.5">
          {isGratis ? (
            <span className="font-semibold text-emerald-600 dark:text-emerald-400">Com. Gratis</span>
          ) : (
            `Com. ${formatCOP(desglose.valorComision)}`
          )}
        </div>
      </td>
      <td className="hidden sm:table-cell text-right">
        {isGratis ? (
          <div className="flex flex-col items-end">
            <span className="inline-flex items-center rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
              Gratis
            </span>
            <span className="admin-table-cell-note tabular text-emerald-600/80 dark:text-emerald-400/80 text-[11px] mt-0.5">
              1er adelanto ($0)
            </span>
          </div>
        ) : (
          <>
            <div className="admin-table-cell-money tabular text-muted-foreground">
              {formatCOP(desglose.valorComision)}
            </div>
            <div className="admin-table-cell-note tabular">
              {formatCOP(desglose.tarifaComision)} × {desglose.numeroCuotas} cuota(s)
            </div>
          </>
        )}
      </td>
    </>
  );
}

function AdelantoRow({
  adelanto: a,
  empresaNombre,
  desglose,
  queueIndex,
  showQueue,
  showFecha,
  allowedEstados,
  onEstadoChange,
  onView,
  onPay,
  onViewDetalle,
  onViewMotivo,
  onViewComprobante,
  selection,
  onReportarRebote,
}: AdelantoRowProps) {
  return (
    <tr className={cn("hover:bg-muted/30", selection?.checked && "bg-primary/[0.04]")}>
      {selection && (
        <td className="text-center">
          <Checkbox
            aria-label={`Seleccionar a ${a.empleadoNombre}`}
            checked={selection.checked}
            disabled={selection.disabled}
            onCheckedChange={selection.onToggle}
          />
        </td>
      )}
      {showQueue && (
        <td className="text-center">
          <span className="inline-flex size-8 items-center justify-center rounded-lg bg-info/10 text-sm font-semibold text-info tabular">
            {queueIndex}
          </span>
        </td>
      )}
      <td>
        <div className="admin-table-cell-title">{a.empleadoNombre}</div>
        <div className="admin-table-cell-note tabular">CC {a.empleadoCedula}</div>
        <div className="admin-table-cell-note md:hidden truncate mt-0.5">{empresaNombre}</div>
        {a.estado === "rechazado" && a.motivoRechazo && (
          <p className="text-xs text-destructive/90 mt-1 line-clamp-2" title={a.motivoRechazo}>
            {a.motivoRechazo}
          </p>
        )}
      </td>
      <td className="hidden md:table-cell text-muted-foreground">{empresaNombre}</td>
      <td
        className={
          showFecha
            ? "text-muted-foreground tabular"
            : "hidden lg:table-cell text-muted-foreground tabular"
        }
      >
        {formatFechaSolicitud(a.fechaSolicitud)}
      </td>
      <td className="text-right">
        <div className="admin-table-cell-money tabular">{formatCOP(desglose.montoSolicitado)}</div>
        <div className="admin-table-cell-note">solicitado</div>
      </td>
      <td className="text-right">
        <div className="admin-table-cell-money tabular text-primary font-semibold">
          {formatCOP(a.montoNeto ?? desglose.totalARecibir)}
        </div>
        <div className="admin-table-cell-note">valor completo al empleado</div>
      </td>
      <AdelantoCuotasCells desglose={desglose} />
      <td>
        <div className="flex justify-center">
          {showQueue ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-9 gap-1.5 whitespace-nowrap text-destructive hover:text-destructive"
              onClick={() => onEstadoChange("rechazado")}
              title="Rechazar esta solicitud"
            >
              <Ban className="size-4 shrink-0" />
              Rechazar
            </Button>
          ) : (
            <EstadoSelect
              value={a.estado}
              onChange={onEstadoChange}
              allowedEstados={allowedEstados}
            />
          )}
        </div>
      </td>
      <td>
        <div className="flex justify-end gap-1.5">
          {onViewDetalle && (
            <Button
              size="icon"
              variant="ghost"
              className="size-10"
              onClick={onViewDetalle}
              title="Ver detalles operativos"
              aria-label="Ver detalles de la solicitud"
            >
              <FileText className="size-5" />
            </Button>
          )}
          {!showQueue && a.estado === "aprobado" && onView && onPay && (
            <>
              <Button size="icon" variant="ghost" className="size-10" onClick={onView} title="Ver cuenta">
                <Eye className="size-5" />
              </Button>
              <Button size="sm" onClick={onPay} className="h-9 px-2 sm:px-3 text-sm">
                <Upload className="size-4 sm:mr-1.5" />
                <span className="hidden sm:inline">Pagar</span>
              </Button>
            </>
          )}
          {!showQueue && a.estado === "pagado" && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-9 px-2 sm:px-3 text-success hover:text-success hover:bg-success/10"
              onClick={onViewComprobante}
              disabled={!onViewComprobante}
              title="Ver comprobante de pago"
            >
              <FileCheck2 className="size-4 sm:mr-1.5" />
              <span className="hidden sm:inline">Comprobante</span>
            </Button>
          )}
          {!showQueue && onReportarRebote && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-9 px-2 sm:px-3 text-destructive hover:text-destructive hover:bg-destructive/10"
              onClick={onReportarRebote}
              title="El banco devolvió la transferencia: rechazar y notificar al empleado"
            >
              <Undo2 className="size-4 sm:mr-1.5" />
              <span className="hidden sm:inline">Rebotó</span>
            </Button>
          )}
          {!showQueue && a.estado === "rechazado" && onViewMotivo && (
            <Button
              size="sm"
              variant="ghost"
              className="h-9 px-2 sm:px-3 text-destructive hover:text-destructive hover:bg-destructive/10"
              onClick={onViewMotivo}
            >
              <MessageSquareText className="size-4 sm:mr-1.5" />
              <span className="hidden sm:inline">Motivo</span>
            </Button>
          )}
        </div>
      </td>
    </tr>
  );
}

function EstadoBadge({ estado }: { estado: EstadoAdelanto }) {
  return (
    <span
      className={`inline-flex items-center text-sm font-medium rounded-md border px-2.5 py-1 ${ESTADO_COLORS[estado]}`}
    >
      {estadoLabel[estado]}
    </span>
  );
}

function EstadoSelect({
  value,
  onChange,
  allowedEstados,
}: {
  value: EstadoAdelanto;
  onChange: (v: EstadoAdelanto) => void;
  /** Si se define, solo muestra esos estados en el menú (p. ej. tabla En gestión). */
  allowedEstados?: EstadoAdelanto[];
}) {
  if (value === "pagado" || value === "rechazado") {
    return (
      <div
        className="flex justify-center"
        title={
          value === "pagado"
            ? "El estado Pagado no se puede modificar"
            : "El estado Rechazado no se puede modificar"
        }
      >
        <EstadoBadge estado={value} />
      </div>
    );
  }

  const opciones = (Object.keys(estadoLabel) as EstadoAdelanto[]).filter((e) => e !== "pagado");
  const estadosVisibles = allowedEstados
    ? opciones.filter((e) => allowedEstados.includes(e))
    : opciones;

  return (
    <Select
      value={value}
      onValueChange={(v) => {
        const next = v as EstadoAdelanto;
        if (next === value) return;
        onChange(next);
      }}
    >
      <SelectTrigger className="h-9 px-2.5 w-auto border-none bg-transparent hover:bg-muted/50 [&>svg]:size-4">
        <SelectValue asChild>
          <EstadoBadge estado={value} />
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        {estadosVisibles.map((e) => (
          <SelectItem key={e} value={e}>
            {estadoLabel[e]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function ConfirmEstadoDialog({
  pending,
  loading,
  onCancel,
  onConfirm,
}: {
  pending: { adelanto: Adelanto; nuevoEstado: EstadoAdelanto } | null;
  loading: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const esRechazo = pending?.nuevoEstado === "rechazado";

  return (
    <AlertDialog
      open={!!pending}
      onOpenChange={(open) => {
        if (!open && !loading) onCancel();
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Confirmar cambio de estado</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="space-y-3 text-sm text-muted-foreground">
              {pending && (
                <>
                  <p>
                    ¿Confirmas cambiar el estado de la solicitud de{" "}
                    <span className="font-semibold text-foreground">
                      {pending.adelanto.empleadoNombre}
                    </span>
                    ?
                  </p>
                  <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2.5">
                    <EstadoBadge estado={pending.adelanto.estado} />
                    <span className="text-muted-foreground" aria-hidden>
                      →
                    </span>
                    <EstadoBadge estado={pending.nuevoEstado} />
                  </div>
                  {esRechazo ? (
                    <p>A continuación deberás indicar el motivo del rechazo.</p>
                  ) : (
                    <p>Esta acción actualizará el estado de la solicitud.</p>
                  )}
                </>
              )}
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={loading}>Cancelar</AlertDialogCancel>
          <AlertDialogAction
            disabled={loading}
            onClick={(e) => {
              e.preventDefault();
              onConfirm();
            }}
            className={esRechazo ? "bg-destructive text-destructive-foreground hover:bg-destructive/90" : undefined}
          >
            {loading ? (
              <>
                <Loader2 className="size-4 mr-2 animate-spin" />
                Aplicando…
              </>
            ) : esRechazo ? (
              "Continuar al rechazo"
            ) : (
              "Confirmar cambio"
            )}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function CopyRow({ label, value }: { label: string; value: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="flex items-center justify-between gap-3 py-2.5 border-b border-border last:border-0">
      <div>
        <div className="text-xs text-muted-foreground uppercase tracking-wider">{label}</div>
        <div className="font-medium tabular">{value}</div>
      </div>
      <Button
        size="icon"
        variant="ghost"
        onClick={() => {
          navigator.clipboard.writeText(value);
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        }}
      >
        {done ? <CheckCircle2 className="size-4 text-success" /> : <Copy className="size-4" />}
      </Button>
    </div>
  );
}

function CuentaDialog({
  adelanto,
  empresa,
  onClose,
}: {
  adelanto: Adelanto | null;
  empresa?: string;
  onClose: () => void;
}) {
  return (
    <Dialog open={!!adelanto} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Datos para el pago</DialogTitle>
        </DialogHeader>
        {adelanto && (
          <div>
            <div className="rounded-lg bg-surface border border-border p-4 mb-4">
              <div className="text-xs text-muted-foreground uppercase tracking-wider">Beneficiario</div>
              <div className="font-semibold">{adelanto.empleadoNombre}</div>
              <div className="text-xs text-muted-foreground">
                CC {adelanto.empleadoCedula} · {empresa}
              </div>
            </div>
            <CopyRow label="Banco" value={adelanto.cuenta.banco} />
            <CopyRow label="Tipo de cuenta" value={adelanto.cuenta.tipo} />
            <CopyRow label="Número de cuenta" value={adelanto.cuenta.numero} />
            <CopyRow
              label="Monto a transferir"
              value={formatCOP(adelanto.montoNeto ?? adelanto.monto)}
            />
            <p className="mt-3 rounded-lg border border-primary/15 bg-primary/[0.04] px-3 py-2 text-xs text-muted-foreground">
              El empleado recibe el valor completo del adelanto. La comisión se
              descuenta aparte por nómina a través de la empresa.
            </p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function RechazoDialog({
  adelanto,
  empresa,
  onClose,
  onConfirm,
  loading = false,
}: {
  adelanto: Adelanto | null;
  empresa?: string;
  onClose: () => void;
  onConfirm: (motivo: string) => void | Promise<void>;
  loading?: boolean;
}) {
  const [motivo, setMotivo] = useState("");

  const handleOpenChange = (open: boolean) => {
    if (!open) {
      setMotivo("");
      onClose();
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const nota = motivo.trim();
    if (!nota || loading) return;
    await onConfirm(nota);
    setMotivo("");
  };

  return (
    <Dialog open={!!adelanto} onOpenChange={handleOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Rechazar solicitud</DialogTitle>
        </DialogHeader>
        {adelanto && (
          <form onSubmit={submit} className="space-y-4">
            <div className="rounded-lg bg-destructive/5 border border-destructive/20 p-4">
              <div className="text-sm font-medium">{adelanto.empleadoNombre}</div>
              <div className="text-xs text-muted-foreground mt-1">
                CC {adelanto.empleadoCedula}
                {empresa ? ` · ${empresa}` : ""} · {formatCOP(adelanto.monto)}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="motivo-rechazo">
                Motivo del rechazo <span className="text-destructive">*</span>
              </Label>
              <Textarea
                id="motivo-rechazo"
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                placeholder="Describe el motivo por el cual se rechaza esta solicitud…"
                rows={4}
                required
                minLength={5}
                className="resize-none"
              />
              <p className="text-xs text-muted-foreground">
                Este motivo quedará registrado y será visible al consultar la solicitud rechazada.
              </p>
            </div>

            <DialogFooter>
              <Button type="button" variant="ghost" onClick={onClose}>
                Cancelar
              </Button>
              <Button type="submit" variant="destructive" disabled={motivo.trim().length < 5 || loading}>
                {loading ? (
                  <>
                    <Loader2 className="size-4 animate-spin" />
                    Rechazando…
                  </>
                ) : (
                  "Confirmar rechazo"
                )}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

function MotivoRechazoDialog({
  adelanto,
  empresa,
  onClose,
}: {
  adelanto: Adelanto | null;
  empresa?: string;
  onClose: () => void;
}) {
  const [motivo, setMotivo] = useState<string | null>(null);
  const [fechaRechazo, setFechaRechazo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!adelanto) {
      setMotivo(null);
      setFechaRechazo(null);
      setError(null);
      setLoading(false);
      return;
    }

    // Fallback inmediato con lo que traiga el listado.
    setMotivo(adelanto.motivoRechazo?.trim() || null);
    setFechaRechazo(adelanto.fechaRechazo ?? null);
    setError(null);

    if (!isBackendUuid(adelanto.id)) return;

    let cancelled = false;
    setLoading(true);
    void getSolicitudAdmin(adelanto.id)
      .then((detalle) => {
        if (cancelled) return;
        const nota = detalle.motivo_rechazo?.trim() || null;
        setMotivo(nota);
        // El detalle admin no trae decidido_en; conservar fecha del listado si existe.
        if (!nota) {
          setError(null);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        // Si el listado ya tenía motivo, no bloquear la vista.
        if (!adelanto.motivoRechazo?.trim()) {
          setError(
            err instanceof ApiError
              ? err.message
              : "No se pudo cargar el motivo de rechazo.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [adelanto]);

  return (
    <Dialog open={!!adelanto} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Motivo del rechazo</DialogTitle>
        </DialogHeader>
        {adelanto && (
          <div className="space-y-4">
            <div className="rounded-lg bg-surface border border-border p-4">
              <div className="font-semibold">{adelanto.empleadoNombre}</div>
              <div className="text-xs text-muted-foreground mt-1">
                CC {adelanto.empleadoCedula}
                {empresa ? ` · ${empresa}` : ""}
              </div>
              {fechaRechazo && (
                <div className="text-xs text-muted-foreground mt-2 tabular">
                  Rechazado el{" "}
                  {new Date(fechaRechazo).toLocaleString("es-CO", {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}
                </div>
              )}
            </div>
            <div className="rounded-lg border border-destructive/20 bg-destructive/5 p-4 min-h-12">
              {loading && !motivo ? (
                <p className="text-sm text-muted-foreground flex items-center gap-2">
                  <Loader2 className="size-4 animate-spin" />
                  Cargando motivo…
                </p>
              ) : error && !motivo ? (
                <p className="text-sm text-destructive">{error}</p>
              ) : motivo ? (
                <p className="text-sm text-foreground whitespace-pre-wrap">{motivo}</p>
              ) : (
                <p className="text-sm text-muted-foreground">
                  No hay un motivo registrado para este rechazo.
                </p>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function ComprobanteUploadZone({
  file,
  onFileChange,
}: {
  file: File | null;
  onFileChange: (file: File | null) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const previewUrl = useMemo(() => {
    if (!file?.type.startsWith("image/")) return null;
    return URL.createObjectURL(file);
  }, [file]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const pickFile = (candidate: File | undefined) => {
    if (!candidate) return;
    const valid = candidate.type.startsWith("image/") || candidate.type === "application/pdf";
    if (!valid) return;
    onFileChange(candidate);
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    pickFile(e.dataTransfer.files[0]);
  };

  if (file) {
    const isImage = file.type.startsWith("image/");
    const isPdf = file.type === "application/pdf";

    return (
      <div className="w-full min-w-0 rounded-xl border border-success/30 bg-success/5 overflow-hidden">
        {isImage && previewUrl && (
          <div className="relative border-b border-success/20 bg-muted/20 overflow-hidden">
            <img
              src={previewUrl}
              alt="Vista previa del comprobante"
              className="mx-auto block max-h-28 sm:max-h-40 w-full max-w-full object-contain p-2"
            />
          </div>
        )}
        <div className="flex items-center gap-2 sm:gap-3 p-3 sm:p-4 min-w-0">
          <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-success/15 text-success">
            {isPdf ? <FileText className="size-5" /> : <ImageIcon className="size-5" />}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium truncate" title={file.name}>
              {file.name}
            </p>
            <p className="text-xs text-muted-foreground mt-0.5">
              {formatFileSize(file.size)} · Archivo listo
            </p>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-9 shrink-0 text-muted-foreground hover:text-destructive"
            onClick={() => onFileChange(null)}
            title="Quitar archivo"
          >
            <X className="size-4" />
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          inputRef.current?.click();
        }
      }}
      onClick={() => inputRef.current?.click()}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      className={cn(
        "relative flex w-full min-w-0 flex-col items-center justify-center gap-2.5 sm:gap-3 rounded-xl border-2 border-dashed px-4 py-6 sm:px-6 sm:py-8 text-center transition-colors cursor-pointer",
        dragging
          ? "border-primary bg-primary/10"
          : "border-border bg-surface-2/60 hover:border-primary/45 hover:bg-primary/5",
      )}
    >
      <input
        ref={inputRef}
        type="file"
        accept="image/*,application/pdf"
        className="sr-only"
        onChange={(e) => {
          pickFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <div className="flex size-14 items-center justify-center rounded-2xl bg-primary/10 text-primary shadow-sm">
        <Upload className="size-7" />
      </div>
      <div className="space-y-1">
        <p className="text-sm font-semibold text-foreground">Arrastra tu comprobante aquí</p>
        <p className="text-xs text-muted-foreground">
          o{" "}
          <span className="font-medium text-primary underline-offset-2 hover:underline">
            selecciona un archivo
          </span>{" "}
          en tu dispositivo
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2 text-[11px] text-muted-foreground">
        <span className="rounded-md border border-border bg-background px-2 py-0.5">JPG / PNG</span>
        <span className="rounded-md border border-border bg-background px-2 py-0.5">PDF</span>
      </div>
    </div>
  );
}

function PagoDialog({
  adelanto,
  desglose,
  onClose,
  onPagar,
  loading = false,
}: {
  adelanto: Adelanto | null;
  desglose: DesgloseAdelanto | null;
  onClose: () => void;
  onPagar: (file: File) => void | Promise<void>;
  loading?: boolean;
}) {
  const [file, setFile] = useState<File | null>(null);

  const handleOpenChange = (open: boolean) => {
    if (!open) {
      setFile(null);
      onClose();
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file || loading) return;
    try {
      await onPagar(file);
      setFile(null);
      onClose();
    } catch {
      // El error se muestra en la página principal.
    }
  };

  return (
    <Dialog open={!!adelanto} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-xl gap-4 p-6 rounded-3xl">
        <DialogHeader className="pr-8">
          <DialogTitle className="text-xl font-bold tracking-tight">Registrar pago</DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground mt-0.5">
            Adjunta el comprobante de la transferencia bancaria para cerrar esta solicitud.
          </DialogDescription>
        </DialogHeader>
        {adelanto && (
          <form onSubmit={submit} className="space-y-5 min-w-0">
            <div className="rounded-2xl border border-border/80 bg-surface/80 p-4 sm:p-5 min-w-0 shadow-xs">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Beneficiario
                  </p>
                  <p className="text-base font-medium text-foreground truncate mt-1">
                    {adelanto.empleadoNombre}
                  </p>
                  <p className="text-xs text-muted-foreground truncate mt-0.5 font-mono">
                    {adelanto.cuenta.banco} · {adelanto.cuenta.numero}
                  </p>
                </div>
                <div className="flex items-center justify-between gap-3 sm:block sm:text-right shrink-0 border-t border-border/60 pt-3 sm:border-0 sm:pt-0">
                  <p className="text-xs text-muted-foreground sm:hidden">Total a transferir</p>
                  <div>
                    <p className="hidden sm:block text-xs text-muted-foreground font-medium">
                      Monto a transferir
                    </p>
                    <p className="text-xl sm:text-2xl font-normal tabular font-mono text-primary tracking-tight">
                      {adelanto.montoNeto != null && adelanto.montoNeto > 0
                        ? formatCOP(adelanto.montoNeto)
                        : desglose
                          ? formatCOP(desglose.totalARecibir)
                          : formatCOP(adelanto.monto)}
                    </p>
                    {desglose && (
                      <p className="text-xs text-muted-foreground tabular font-mono mt-0.5">
                        Solicitado {formatCOP(desglose.montoSolicitado)}
                      </p>
                    )}
                  </div>
                </div>
              </div>
              {desglose && (
                <div className="mt-4 overflow-hidden rounded-xl border border-primary/20 bg-primary/[0.04] dark:bg-primary/[0.08]">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-primary/15 bg-primary/[0.05] dark:bg-primary/[0.12] text-muted-foreground">
                        <th className="py-2 px-3.5 text-left font-medium text-muted-foreground">Cuotas</th>
                        <th className="py-2 px-3.5 text-right font-medium text-muted-foreground">Valor cuota</th>
                        <th className="py-2 px-3.5 text-right font-medium text-muted-foreground">Comisión total</th>
                        <th className="py-2 px-3.5 text-right font-medium text-muted-foreground">Monto solicitado</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td className="py-2.5 px-3.5 text-left font-normal tabular font-mono text-foreground text-sm">
                          {desglose.numeroCuotas}
                        </td>
                        <td className="py-2.5 px-3.5 text-right font-normal tabular font-mono text-foreground text-sm">
                          {formatCOP(desglose.valorCuota)}
                        </td>
                        <td className="py-2.5 px-3.5 text-right font-normal tabular font-mono text-foreground text-sm">
                          {desglose.esGratis || desglose.valorComision === 0 ? (
                            <span className="inline-flex items-center rounded-md bg-emerald-500/10 px-1.5 py-0.5 text-xs font-normal text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                              Gratis ($0)
                            </span>
                          ) : (
                            formatCOP(desglose.valorComision)
                          )}
                        </td>
                        <td className="py-2.5 px-3.5 text-right font-normal tabular font-mono text-foreground text-sm">
                          {formatCOP(desglose.montoSolicitado)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}
              {desglose && (
                <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
                  Transferirás al empleado el monto completo solicitado. La
                  empresa descontará por nómina el capital de la cuota más la
                  comisión correspondiente y luego liquidará ambos valores con
                  Cerebiia.
                </p>
              )}
            </div>

            <div className="space-y-2 min-w-0">
              <Label className="text-xs font-medium">Comprobante de pago</Label>
              <ComprobanteUploadZone file={file} onFileChange={setFile} />
            </div>

            <div className="flex items-start gap-3 rounded-2xl border border-success/25 bg-success/5 px-4 py-3 min-w-0">
              <CircleCheck className="size-4 sm:size-5 shrink-0 text-success mt-0.5" />
              <p className="text-xs leading-relaxed text-muted-foreground min-w-0">
                Al confirmar, la solicitud pasará automáticamente a estado{" "}
                <span className="font-medium text-success">Pagado</span> y no podrá modificarse
                después.
              </p>
            </div>

            <DialogFooter className="gap-2 pt-2 sm:pt-0">
              <Button
                type="button"
                variant="ghost"
                className="w-full sm:w-auto rounded-xl"
                onClick={() => handleOpenChange(false)}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={!file || loading}
                className="w-full sm:w-auto sm:min-w-[10.5rem] rounded-xl font-semibold shadow-xs cursor-pointer"
              >
                {loading ? (
                  <>
                    <Loader2 className="size-4 animate-spin" />
                    Registrando…
                  </>
                ) : (
                  <>
                    <Upload className="size-4" />
                    Confirmar pago
                  </>
                )}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
