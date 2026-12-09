import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  Banknote,
  CheckCheck,
  Download,
  FileSpreadsheet,
  Loader2,
  RefreshCw,
  Search,
  Send,
} from "lucide-react";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { AdelantosStat } from "@/components/admin/adelantos-filters-panel";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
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
import { formatCOP } from "@/lib/admin-store";
import { ESTADO_BADGE_CLASSES } from "@/lib/adelanto-estado";
import { listarEmpresas } from "@/lib/api/empresas";
import { ApiError } from "@/lib/api/errors";
import {
  confirmarPagos,
  descargarCopiaLote,
  exportarDispersion,
  getColaDispersion,
  reportarPagoFallido,
  type FilaDispersionApi,
  type GrupoDispersion,
} from "@/lib/api/dispersion";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/admin/pagos")({
  head: () => ({ meta: [{ title: "Dispersión de pagos — Panel" }] }),
  component: PagosPage,
});

const PAGE_SIZE = 100;
const MOTIVOS_RAPIDOS = [
  "Cuenta inexistente",
  "Cuenta cancelada o inactiva",
  "El documento no coincide con el titular de la cuenta",
  "Cuenta embargada o bloqueada",
  "Tipo de cuenta incorrecto",
];

const ESTADO_PAGO_LABEL: Record<FilaDispersionApi["estado"], string> = {
  solicitado: "Por pagar",
  en_revision: "Por pagar",
  aprobado: "Enviado al banco",
  pagado: "Pagado",
  rechazado: "Rechazado",
};

type Tab = "por_pagar" | "enviadas" | "fallidos";

function errMsg(err: unknown, fallback: string): string {
  return err instanceof ApiError ? err.message : fallback;
}

function sumMonto(rows: FilaDispersionApi[]): number {
  return rows.reduce((acc, r) => acc + (Number(r.monto_a_transferir) || 0), 0);
}

function fmtFecha(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("es-CO", { dateStyle: "short", timeStyle: "short" });
}

/** Cola completa de un grupo (por pagar / enviadas) con filtro por empresa. */
function useCola(grupo: GrupoDispersion, empresaId: string) {
  const [rows, setRows] = useState<FilaDispersionApi[]>([]);
  const [total, setTotal] = useState(0);
  const [truncado, setTruncado] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getColaDispersion({
        grupo,
        empresa_id: empresaId === "all" ? undefined : empresaId,
      });
      setRows(data.results);
      setTotal(data.total);
      setTruncado(data.truncado);
    } catch (err) {
      setError(errMsg(err, "No se pudo cargar la lista de pagos."));
    } finally {
      setLoading(false);
    }
  }, [grupo, empresaId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { rows, total, truncado, loading, error, reload };
}

function PagosPage() {
  const [tab, setTab] = useState<Tab>("por_pagar");
  const [empresaId, setEmpresaId] = useState("all");
  const [empresas, setEmpresas] = useState<{ id: string; nombre: string }[]>([]);

  const porPagar = useCola("por_pagar", empresaId);
  const enviadas = useCola("enviadas", empresaId);

  // Último lote exportado en esta sesión: permite "marcar todos como pagados" en un clic.
  const [ultimoLote, setUltimoLote] = useState<{ ids: string[]; monto: number } | null>(null);
  const [fallido, setFallido] = useState<FilaDispersionApi | null>(null);

  useEffect(() => {
    void listarEmpresas()
      .then((rows) =>
        setEmpresas(
          rows
            .map((e) => ({ id: e.id, nombre: e.nombre }))
            .sort((a, b) => a.nombre.localeCompare(b.nombre)),
        ),
      )
      .catch(() => setEmpresas([]));
  }, []);

  const reloadAll = useCallback(() => {
    void porPagar.reload();
    void enviadas.reload();
  }, [porPagar, enviadas]);

  const onExported = (ids: string[], monto: number) => {
    setUltimoLote({ ids, monto });
    reloadAll();
    setTab("enviadas");
  };

  return (
    <div className="admin-page">
      <AdminPageHeader
        eyebrow="Operaciones"
        title="Dispersión de pagos"
        subtitle="Selecciona las solicitudes, exporta el Excel para el banco y marca los pagos como realizados. Si algún pago rebota, repórtalo con su motivo."
        aside={
          <div className="flex items-center gap-2">
            <Select value={empresaId} onValueChange={setEmpresaId}>
              <SelectTrigger className="h-9 w-[220px]">
                <SelectValue placeholder="Todas las empresas" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas las empresas</SelectItem>
                {empresas.map((e) => (
                  <SelectItem key={e.id} value={e.id}>
                    {e.nombre}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button variant="outline" size="sm" className="h-9" onClick={reloadAll}>
              <RefreshCw className="size-4" />
              Actualizar
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        <AdelantosStat
          label="Por pagar"
          value={porPagar.total}
          loading={porPagar.loading}
          highlight
        />
        <AdelantosStat
          label="Monto por pagar"
          value={sumMonto(porPagar.rows)}
          format="currency"
          loading={porPagar.loading}
        />
        <AdelantosStat
          label="Enviadas al banco"
          value={enviadas.total}
          loading={enviadas.loading}
        />
        <AdelantosStat
          label="Monto enviado"
          value={sumMonto(enviadas.rows)}
          format="currency"
          loading={enviadas.loading}
        />
      </div>

      <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)}>
        <TabsList>
          <TabsTrigger value="por_pagar">
            1. Por pagar{porPagar.total ? ` (${porPagar.total})` : ""}
          </TabsTrigger>
          <TabsTrigger value="enviadas">
            2. Enviadas al banco{enviadas.total ? ` (${enviadas.total})` : ""}
          </TabsTrigger>
          <TabsTrigger value="fallidos">3. Pagos fallidos</TabsTrigger>
        </TabsList>

        <TabsContent value="por_pagar" className="mt-4">
          <ColaTable
            key={`por_pagar-${empresaId}`}
            cola={porPagar}
            variant="por_pagar"
            onExported={onExported}
            onChanged={reloadAll}
            onReportarFallido={setFallido}
          />
        </TabsContent>

        <TabsContent value="enviadas" className="mt-4 space-y-4">
          {ultimoLote && (
            <UltimoLoteBanner
              lote={ultimoLote}
              onDone={() => {
                setUltimoLote(null);
                reloadAll();
              }}
            />
          )}
          <ColaTable
            key={`enviadas-${empresaId}`}
            cola={enviadas}
            variant="enviadas"
            onExported={onExported}
            onChanged={reloadAll}
            onReportarFallido={setFallido}
          />
        </TabsContent>

        <TabsContent value="fallidos" className="mt-4">
          <BuscarPorDocumento onReportarFallido={setFallido} />
        </TabsContent>
      </Tabs>

      <PagoFallidoDialog
        fila={fallido}
        onClose={() => setFallido(null)}
        onDone={() => {
          setFallido(null);
          reloadAll();
        }}
      />
    </div>
  );
}

function UltimoLoteBanner({
  lote,
  onDone,
}: {
  lote: { ids: string[]; monto: number };
  onDone: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  return (
    <div className="flex flex-col sm:flex-row sm:items-center gap-3 rounded-xl border border-success/30 bg-success/5 px-4 py-3">
      <FileSpreadsheet className="size-5 text-success shrink-0" />
      <div className="flex-1 min-w-0 text-sm">
        <p className="font-medium">
          Lote exportado: {lote.ids.length} pagos por {formatCOP(lote.monto)}
        </p>
        <p className="text-xs text-muted-foreground">
          Envía el Excel al banco. Cuando el banco confirme la dispersión, márcalos como pagados. Si
          alguno rebota, repórtalo antes o después en "Pagos fallidos".
        </p>
      </div>
      <Button onClick={() => setConfirming(true)} className="shrink-0">
        <CheckCheck className="size-4" />
        Marcar todos como pagados
      </Button>
      <ConfirmarPagosDialog
        open={confirming}
        ids={lote.ids}
        monto={lote.monto}
        onClose={() => setConfirming(false)}
        onDone={onDone}
      />
    </div>
  );
}

function ColaTable({
  cola,
  variant,
  onExported,
  onChanged,
  onReportarFallido,
}: {
  cola: ReturnType<typeof useCola>;
  variant: "por_pagar" | "enviadas";
  onExported: (ids: string[], monto: number) => void;
  onChanged: () => void;
  onReportarFallido: (fila: FilaDispersionApi) => void;
}) {
  const { rows, total, truncado, loading, error } = cola;
  const [filtro, setFiltro] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [exporting, setExporting] = useState(false);
  const [confirmExport, setConfirmExport] = useState(false);
  const [confirmPagos, setConfirmPagos] = useState(false);

  // Si la lista cambia, conservar solo seleccionados que sigan existiendo.
  useEffect(() => {
    const ids = new Set(rows.map((r) => r.solicitud_id));
    setSelected((prev) => new Set([...prev].filter((id) => ids.has(id))));
  }, [rows]);

  const visibles = useMemo(() => {
    const q = filtro.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.empleado_documento.toLowerCase().includes(q) ||
        r.empleado_nombre.toLowerCase().includes(q) ||
        r.empresa_nombre.toLowerCase().includes(q),
    );
  }, [rows, filtro]);

  useEffect(() => setPage(1), [filtro]);

  // Banco deshabilitado: el pago queda retenido (no se puede exportar) hasta que
  // el empleado actualice su cuenta. El backend también lo bloquea.
  const retenida = useCallback(
    (r: FilaDispersionApi) => variant === "por_pagar" && r.banco_habilitado === false,
    [variant],
  );
  const seleccionables = useMemo(() => visibles.filter((r) => !retenida(r)), [visibles, retenida]);
  const retenidas = useMemo(() => rows.filter(retenida).length, [rows, retenida]);

  const totalPages = Math.max(1, Math.ceil(visibles.length / PAGE_SIZE));
  const pageRows = visibles.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const seleccionadas = useMemo(
    () => rows.filter((r) => selected.has(r.solicitud_id)),
    [rows, selected],
  );
  const montoSeleccionado = sumMonto(seleccionadas);
  const allVisibleSelected =
    seleccionables.length > 0 && seleccionables.every((r) => selected.has(r.solicitud_id));
  const someVisibleSelected = seleccionables.some((r) => selected.has(r.solicitud_id));

  const toggleAll = (checked: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const r of seleccionables) {
        if (checked) next.add(r.solicitud_id);
        else next.delete(r.solicitud_id);
      }
      return next;
    });
  };

  const toggleOne = (id: string, checked: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const doExport = async () => {
    const ids = seleccionadas.map((r) => r.solicitud_id);
    setExporting(true);
    if (variant !== "por_pagar") {
      // Ya enviadas: solo una COPIA marcada; nunca un lote nuevo (sería doble pago).
      try {
        const filename = await descargarCopiaLote(ids);
        toast.success(`Copia descargada: ${filename}`, {
          description: "Es solo para consulta: no la envíes otra vez al banco.",
        });
      } catch (err) {
        toast.error(errMsg(err, "No se pudo descargar la copia."));
      } finally {
        setExporting(false);
      }
      return;
    }
    try {
      const filename = await exportarDispersion(ids);
      toast.success(`Excel generado: ${filename}`, {
        description: `${ids.length} pagos por ${formatCOP(montoSeleccionado)}.`,
      });
      setConfirmExport(false);
      setSelected(new Set());
      onExported(ids, montoSeleccionado);
    } catch (err) {
      toast.error(errMsg(err, "No se pudo generar el Excel."));
      onChanged();
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="admin-panel-card-flush">
      <div className="admin-card-toolbar flex-wrap gap-3">
        <div className="min-w-0">
          <h2 className="admin-section-title">
            {variant === "por_pagar" ? "Solicitudes por pagar" : "Enviadas al banco"}
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5 hidden sm:block">
            {variant === "por_pagar"
              ? "Al exportar, las solicitudes pasan a “Enviado al banco” sin revisión manual."
              : "Pagos incluidos en un Excel y pendientes de confirmación del banco."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 ml-auto">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
            <Input
              value={filtro}
              onChange={(e) => setFiltro(e.target.value)}
              placeholder="Documento, nombre o empresa"
              className="h-9 pl-8 w-[240px]"
            />
          </div>
          {variant === "por_pagar" ? (
            <Button
              disabled={!seleccionadas.length || exporting}
              onClick={() => setConfirmExport(true)}
            >
              <Download className="size-4" />
              Exportar Excel ({seleccionadas.length})
            </Button>
          ) : (
            <>
              <Button
                variant="outline"
                disabled={!seleccionadas.length || exporting}
                onClick={() => void doExport()}
                title="Copia de consulta de lo ya enviado. No la envíes otra vez al banco."
              >
                {exporting ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Download className="size-4" />
                )}
                Descargar copia
              </Button>
              <Button disabled={!seleccionadas.length} onClick={() => setConfirmPagos(true)}>
                <CheckCheck className="size-4" />
                Marcar como pagadas ({seleccionadas.length})
              </Button>
            </>
          )}
        </div>
      </div>

      {seleccionadas.length > 0 && (
        <div className="flex items-center justify-between gap-3 border-b border-border bg-primary/[0.04] px-4 py-2 text-sm">
          <span>
            <span className="font-semibold tabular">{seleccionadas.length}</span> seleccionadas ·{" "}
            <span className="font-semibold tabular">{formatCOP(montoSeleccionado)}</span>
          </span>
          <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}>
            Limpiar selección
          </Button>
        </div>
      )}

      {error && <p className="px-4 py-3 text-sm text-destructive">{error}</p>}
      {retenidas > 0 && (
        <p className="px-4 py-2 text-xs text-amber-700 bg-amber-50 border-b border-amber-200">
          {retenidas} pago(s) retenido(s): el banco del empleado no está habilitado. No se pueden
          exportar hasta que el empleado actualice su banco y número de cuenta.
        </p>
      )}
      {truncado && (
        <p className="px-4 py-2 text-xs text-amber-700 bg-amber-50 border-b border-amber-200">
          Se muestran las {rows.length} más antiguas de {total}. Procesa este lote y actualiza para
          ver las siguientes.
        </p>
      )}

      <div className="admin-table-scroll">
        <table className="admin-table">
          <thead className="admin-table-head">
            <tr>
              <th className="admin-table-th w-10 text-center">
                <Checkbox
                  checked={
                    allVisibleSelected ? true : someVisibleSelected ? "indeterminate" : false
                  }
                  onCheckedChange={(v) => toggleAll(v === true)}
                  aria-label="Seleccionar todas"
                  disabled={!seleccionables.length}
                />
              </th>
              <th className="admin-table-th text-left">Empleado</th>
              <th className="admin-table-th text-left hidden md:table-cell">Empresa</th>
              <th className="admin-table-th text-left">Banco / cuenta</th>
              <th className="admin-table-th text-right">Monto a transferir</th>
              <th className="admin-table-th text-left hidden lg:table-cell">
                {variant === "por_pagar" ? "Solicitado" : "Exportado"}
              </th>
              <th className="admin-table-th text-right">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {loading && !rows.length ? (
              <tr>
                <td colSpan={7} className="admin-table-empty">
                  <Loader2 className="size-4 animate-spin inline mr-2" />
                  Cargando…
                </td>
              </tr>
            ) : pageRows.length === 0 ? (
              <tr>
                <td colSpan={7} className="admin-table-empty">
                  {variant === "por_pagar"
                    ? "No hay solicitudes pendientes de pago."
                    : "No hay pagos enviados al banco pendientes de confirmar."}
                </td>
              </tr>
            ) : (
              pageRows.map((r) => (
                <tr
                  key={r.solicitud_id}
                  className={cn(
                    "hover:bg-muted/30",
                    selected.has(r.solicitud_id) && "bg-primary/[0.04]",
                  )}
                >
                  <td className="text-center">
                    <Checkbox
                      checked={selected.has(r.solicitud_id)}
                      onCheckedChange={(v) => toggleOne(r.solicitud_id, v === true)}
                      aria-label={`Seleccionar ${r.empleado_nombre}`}
                      disabled={retenida(r)}
                      title={retenida(r) ? "Retenida: banco no habilitado" : undefined}
                    />
                  </td>
                  <td>
                    <div className="admin-table-cell-title">{r.empleado_nombre}</div>
                    <div className="admin-table-cell-note tabular">
                      {r.empleado_tipo_documento.toUpperCase()} {r.empleado_documento}
                    </div>
                  </td>
                  <td className="hidden md:table-cell text-muted-foreground">{r.empresa_nombre}</td>
                  <td>
                    <div className="text-sm">{r.banco_nombre}</div>
                    <div className="admin-table-cell-note tabular font-mono">
                      {r.tipo_cuenta === "corriente" ? "Corriente" : "Ahorros"} · {r.numero_cuenta}
                    </div>
                    {retenida(r) && (
                      <span className="mt-1 inline-block rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                        Retenida · banco no habilitado
                      </span>
                    )}
                  </td>
                  <td className="text-right admin-table-cell-money tabular text-primary font-semibold">
                    {formatCOP(Number(r.monto_a_transferir))}
                  </td>
                  <td className="hidden lg:table-cell text-muted-foreground tabular text-sm">
                    {fmtFecha(variant === "por_pagar" ? r.created_at : r.exportado_en)}
                  </td>
                  <td className="text-right">
                    {variant === "enviadas" && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-8 text-destructive hover:text-destructive hover:bg-destructive/10"
                        onClick={() => onReportarFallido(r)}
                      >
                        <AlertTriangle className="size-4 sm:mr-1.5" />
                        <span className="hidden sm:inline">Pago fallido</span>
                      </Button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {visibles.length > PAGE_SIZE && (
        <div className="flex items-center justify-between gap-3 border-t border-border px-4 py-3">
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
          >
            Anterior
          </Button>
          <p className="text-sm text-muted-foreground tabular-nums">
            {page} / {totalPages} · {visibles.length} reg.
          </p>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => p + 1)}
          >
            Siguiente
          </Button>
        </div>
      )}

      <AlertDialog
        open={confirmExport}
        onOpenChange={(o) => !o && !exporting && setConfirmExport(false)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Exportar {seleccionadas.length} pagos</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm text-muted-foreground">
                <p>
                  Se descargará el Excel para el banco con{" "}
                  <span className="font-semibold text-foreground">
                    {seleccionadas.length} pagos por {formatCOP(montoSeleccionado)}
                  </span>
                  .
                </p>
                <p>
                  Las solicitudes pasarán a <strong>Enviado al banco</strong> y no volverán a
                  aparecer en “Por pagar”, para evitar pagarlas dos veces.
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={exporting}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={exporting}
              onClick={(e) => {
                e.preventDefault();
                void doExport();
              }}
            >
              {exporting ? (
                <>
                  <Loader2 className="size-4 mr-2 animate-spin" />
                  Generando…
                </>
              ) : (
                <>
                  <Send className="size-4 mr-2" />
                  Exportar
                </>
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <ConfirmarPagosDialog
        open={confirmPagos}
        ids={seleccionadas.map((r) => r.solicitud_id)}
        monto={montoSeleccionado}
        onClose={() => setConfirmPagos(false)}
        onDone={() => {
          setSelected(new Set());
          onChanged();
        }}
      />
    </div>
  );
}

function ConfirmarPagosDialog({
  open,
  ids,
  monto,
  onClose,
  onDone,
}: {
  open: boolean;
  ids: string[];
  monto: number;
  onClose: () => void;
  onDone: () => void;
}) {
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    setLoading(true);
    try {
      const res = await confirmarPagos(ids);
      toast.success(`${res.pagadas.length} pagos marcados como pagados`, {
        description: `Total ${formatCOP(Number(res.monto_total))}. Los empleados fueron notificados.`,
      });
      if (res.omitidas.length) {
        toast.warning(`${res.omitidas.length} solicitudes no se marcaron`, {
          description:
            "Ya no estaban en “Enviado al banco” (p. ej. se reportaron como pago fallido).",
        });
      }
      onClose();
      onDone();
    } catch (err) {
      toast.error(errMsg(err, "No se pudieron marcar los pagos."));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AlertDialog open={open} onOpenChange={(o) => !o && !loading && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Marcar {ids.length} pagos como pagados</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="space-y-2 text-sm text-muted-foreground">
              <p>
                Confirma que el banco realizó la dispersión de{" "}
                <span className="font-semibold text-foreground">
                  {ids.length} pagos por {formatCOP(monto)}
                </span>
                .
              </p>
              <p>
                Cada empleado recibirá la notificación de pago. Si después algún pago rebota, podrás
                reportarlo en “Pagos fallidos”.
              </p>
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={loading}>Cancelar</AlertDialogCancel>
          <AlertDialogAction
            disabled={loading || !ids.length}
            onClick={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            {loading ? (
              <>
                <Loader2 className="size-4 mr-2 animate-spin" />
                Marcando…
              </>
            ) : (
              "Confirmar pagos"
            )}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function BuscarPorDocumento({
  onReportarFallido,
}: {
  onReportarFallido: (fila: FilaDispersionApi) => void;
}) {
  const [documento, setDocumento] = useState("");
  const [buscado, setBuscado] = useState<string | null>(null);
  const [rows, setRows] = useState<FilaDispersionApi[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const buscar = useCallback(async (doc: string) => {
    const q = doc.trim();
    if (!q) return;
    setLoading(true);
    setError(null);
    try {
      const data = await getColaDispersion({ grupo: "transferidas", documento: q });
      setRows([...data.results].reverse()); // más recientes primero
      setBuscado(q);
    } catch (err) {
      setError(errMsg(err, "No se pudo buscar la solicitud."));
    } finally {
      setLoading(false);
    }
  }, []);

  return (
    <div className="admin-panel-card-flush">
      <div className="admin-card-toolbar flex-wrap gap-3">
        <div className="min-w-0">
          <h2 className="admin-section-title">Reportar pago fallido</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Busca por número de documento la solicitud cuyo pago rebotó. El empleado recibirá el
            motivo y el valor vuelve a su cupo disponible. Si ya estaba en una cuenta de cobro sin
            pagar, se retira y tendrás que subir el PDF corregido en Control de pagos.
          </p>
        </div>
        <form
          className="flex items-center gap-2 ml-auto"
          onSubmit={(e) => {
            e.preventDefault();
            void buscar(documento);
          }}
        >
          <Input
            value={documento}
            onChange={(e) => setDocumento(e.target.value.replace(/\s/g, ""))}
            placeholder="Número de documento"
            inputMode="numeric"
            className="h-9 w-[220px]"
          />
          <Button type="submit" disabled={!documento.trim() || loading}>
            {loading ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />}
            Buscar
          </Button>
        </form>
      </div>

      {error && <p className="px-4 py-3 text-sm text-destructive">{error}</p>}

      <div className="admin-table-scroll">
        <table className="admin-table">
          <thead className="admin-table-head">
            <tr>
              <th className="admin-table-th text-left">Empleado</th>
              <th className="admin-table-th text-left hidden md:table-cell">Empresa</th>
              <th className="admin-table-th text-left">Banco / cuenta</th>
              <th className="admin-table-th text-right">Monto</th>
              <th className="admin-table-th text-center">Estado</th>
              <th className="admin-table-th text-right">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {buscado === null ? (
              <tr>
                <td colSpan={6} className="admin-table-empty">
                  Ingresa un número de documento para buscar.
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="admin-table-empty">
                  No hay pagos enviados o realizados para el documento {buscado}.
                </td>
              </tr>
            ) : (
              rows.map((r) => {
                const puedeReportar = r.estado === "aprobado" || r.estado === "pagado";
                return (
                  <tr key={r.solicitud_id} className="hover:bg-muted/30">
                    <td>
                      <div className="admin-table-cell-title">{r.empleado_nombre}</div>
                      <div className="admin-table-cell-note tabular">
                        {r.empleado_tipo_documento.toUpperCase()} {r.empleado_documento} ·{" "}
                        {fmtFecha(r.created_at)}
                      </div>
                    </td>
                    <td className="hidden md:table-cell text-muted-foreground">
                      {r.empresa_nombre}
                    </td>
                    <td>
                      <div className="text-sm">{r.banco_nombre}</div>
                      <div className="admin-table-cell-note tabular font-mono">
                        {r.tipo_cuenta === "corriente" ? "Corriente" : "Ahorros"} ·{" "}
                        {r.numero_cuenta}
                      </div>
                    </td>
                    <td className="text-right admin-table-cell-money tabular">
                      {formatCOP(Number(r.monto_a_transferir))}
                    </td>
                    <td className="text-center">
                      <span
                        className={cn(
                          "inline-flex items-center text-xs font-medium rounded-md border px-2 py-0.5",
                          ESTADO_BADGE_CLASSES[r.estado],
                        )}
                      >
                        {r.pago_fallido_en ? "Pago fallido" : ESTADO_PAGO_LABEL[r.estado]}
                      </span>
                      {r.estado === "rechazado" && r.motivo_rechazo && (
                        <p
                          className="text-xs text-destructive/90 mt-1 line-clamp-2 max-w-[220px] mx-auto"
                          title={r.motivo_rechazo}
                        >
                          {r.motivo_rechazo}
                        </p>
                      )}
                    </td>
                    <td className="text-right">
                      {puedeReportar && (
                        <Button
                          size="sm"
                          variant="destructive"
                          className="h-8"
                          onClick={() => onReportarFallido(r)}
                        >
                          <AlertTriangle className="size-4 mr-1.5" />
                          Reportar fallido
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function PagoFallidoDialog({
  fila,
  onClose,
  onDone,
}: {
  fila: FilaDispersionApi | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const [motivo, setMotivo] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!fila) setMotivo("");
  }, [fila]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fila || motivo.trim().length < 5) return;
    setLoading(true);
    try {
      await reportarPagoFallido(fila.solicitud_id, motivo.trim());
      toast.success("Pago reportado como fallido", {
        description: `${fila.empleado_nombre} fue notificado con el motivo.`,
      });
      onDone();
    } catch (err) {
      toast.error(errMsg(err, "No se pudo reportar el pago fallido."));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={!!fila} onOpenChange={(o) => !o && !loading && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Banknote className="size-5 text-destructive" />
            Reportar pago fallido
          </DialogTitle>
          <DialogDescription>
            La solicitud quedará rechazada, el monto vuelve al cupo del empleado y se le notifica el
            motivo.
          </DialogDescription>
        </DialogHeader>
        {fila && (
          <form onSubmit={submit} className="space-y-4">
            <div className="rounded-lg bg-destructive/5 border border-destructive/20 p-4 text-sm">
              <div className="font-medium">{fila.empleado_nombre}</div>
              <div className="text-xs text-muted-foreground mt-1 tabular">
                {fila.empleado_tipo_documento.toUpperCase()} {fila.empleado_documento} ·{" "}
                {fila.banco_nombre} {fila.numero_cuenta} ·{" "}
                {formatCOP(Number(fila.monto_a_transferir))}
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="motivo-fallido">
                Motivo <span className="text-destructive">*</span>
              </Label>
              <div className="flex flex-wrap gap-1.5">
                {MOTIVOS_RAPIDOS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMotivo(m)}
                    className={cn(
                      "rounded-full border px-2.5 py-1 text-xs transition-colors",
                      motivo === m
                        ? "border-destructive bg-destructive/10 text-destructive"
                        : "border-border hover:bg-muted",
                    )}
                  >
                    {m}
                  </button>
                ))}
              </div>
              <Textarea
                id="motivo-fallido"
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                placeholder="Ej.: El banco informa que la cuenta está cancelada."
                rows={3}
                maxLength={500}
                className="resize-none"
              />
              <p className="text-xs text-muted-foreground">
                El empleado verá este motivo en su notificación.
              </p>
            </div>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={onClose} disabled={loading}>
                Cancelar
              </Button>
              <Button
                type="submit"
                variant="destructive"
                disabled={motivo.trim().length < 5 || loading}
              >
                {loading ? (
                  <>
                    <Loader2 className="size-4 animate-spin" />
                    Reportando…
                  </>
                ) : (
                  "Confirmar pago fallido"
                )}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
