import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  AlertOctagon,
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  Clock,
  Loader2,
  RefreshCw,
  Scale,
} from "lucide-react";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { AdminMetricCard } from "@/components/admin/admin-metric-card";
import { Button } from "@/components/ui/button";
import { formatCOP } from "@/lib/admin-store";
import { ApiError } from "@/lib/api/errors";
import {
  ejecutarConciliacion,
  getConciliacion,
  type ConciliacionApi,
  type ConciliacionDiaApi,
  type EstadoConciliacion,
  type HallazgoApi,
  type SeveridadHallazgo,
} from "@/lib/api/conciliacion";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/admin/conciliacion")({
  head: () => ({ meta: [{ title: "Conciliación — Panel" }] }),
  component: ConciliacionPage,
});

const ESTADO: Record<
  EstadoConciliacion,
  { titulo: string; texto: string; clase: string; icon: typeof CheckCircle2 }
> = {
  ok: {
    titulo: "La cartera cuadra",
    texto: "Lo desembolsado, lo cobrado y lo pendiente coinciden. No hay nada que revisar.",
    clase: "border-success/30 bg-success/[0.07] text-success",
    icon: CheckCircle2,
  },
  seguimiento: {
    titulo: "Cuadra, con puntos de seguimiento",
    texto: "No hay dinero en riesgo, pero hay registros que conviene revisar.",
    clase: "border-info/30 bg-info/[0.07] text-info",
    icon: Clock,
  },
  alertas: {
    titulo: "Hay alertas para revisar hoy",
    texto: "Hay situaciones que pueden terminar en dinero sin cobrar si no se atienden.",
    clase:
      "border-amber-400/40 bg-amber-50 text-amber-800 dark:bg-amber-950/30 dark:text-amber-200",
    icon: AlertTriangle,
  },
  critico: {
    titulo: "Hay dinero en riesgo",
    texto: "La conciliación encontró casos de posible pérdida. Revísalos con contabilidad hoy.",
    clase: "border-destructive/40 bg-destructive/[0.07] text-destructive",
    icon: AlertOctagon,
  },
};

const SEVERIDAD: Record<SeveridadHallazgo, { label: string; clase: string; orden: number }> = {
  critica: { label: "Crítico", clase: "bg-destructive text-destructive-foreground", orden: 0 },
  alta: { label: "Alerta", clase: "bg-amber-500 text-white", orden: 1 },
  media: { label: "Seguimiento", clase: "bg-info/15 text-info", orden: 2 },
};

const DIA_COLOR: Record<EstadoConciliacion, string> = {
  ok: "bg-success",
  seguimiento: "bg-info",
  alertas: "bg-amber-500",
  critico: "bg-destructive",
};

const COLUMNAS_EJEMPLO: Record<string, string> = {
  empresa: "Empresa",
  documento: "Documento",
  empleado: "Empleado",
  estado_solicitud: "Estado",
  monto: "Monto",
  fecha_corte: "Corte",
  cobrada_en: "Cobrada",
  exportado_en: "Enviado",
  veces: "Veces",
  periodo: "Periodo",
  esperado: "Esperado",
  recibido: "Recibido",
  nota: "Nota",
};

function formatValor(clave: string, valor: unknown): string {
  if (valor === null || valor === undefined || valor === "") return "—";
  const v = String(valor);
  if (["monto", "esperado", "recibido", "prestado", "capital_cuotas"].includes(clave)) {
    return formatCOP(Number(v));
  }
  if (["cobrada_en", "exportado_en"].includes(clave)) {
    return new Date(v).toLocaleDateString("es-CO", { timeZone: "America/Bogota" });
  }
  return v;
}

function fechaLarga(iso: string): string {
  return new Date(`${iso}T12:00:00`).toLocaleDateString("es-CO", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
}

function ConciliacionPage() {
  const [data, setData] = useState<ConciliacionApi | null>(null);
  const [historial, setHistorial] = useState<ConciliacionDiaApi[]>([]);
  const [cargando, setCargando] = useState(true);
  const [ejecutando, setEjecutando] = useState(false);

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      const r = await getConciliacion();
      setData(r.ultima);
      setHistorial(r.historial);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "No se pudo cargar la conciliación.");
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const conciliarAhora = async () => {
    setEjecutando(true);
    try {
      const r = await ejecutarConciliacion();
      setData(r);
      toast.success("Conciliación actualizada.");
      void cargar();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "No se pudo conciliar.");
    } finally {
      setEjecutando(false);
    }
  };

  const activos = (data?.hallazgos ?? [])
    .filter((h) => h.cantidad > 0)
    .sort((a, b) => SEVERIDAD[a.severidad].orden - SEVERIDAD[b.severidad].orden);
  const sinNovedad = (data?.hallazgos ?? []).filter((h) => h.cantidad === 0);

  return (
    <div className="admin-page">
      <AdminPageHeader
        eyebrow="Finanzas"
        title="Conciliación"
        subtitle="Cada mañana se cuadra lo desembolsado, lo cobrado y lo pendiente de cada empresa."
        aside={
          <Button onClick={() => void conciliarAhora()} disabled={ejecutando} className="gap-1.5">
            {ejecutando ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <RefreshCw className="size-4" />
            )}
            Conciliar ahora
          </Button>
        }
      />

      {cargando && !data && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Cargando conciliación…
        </p>
      )}

      {!cargando && !data && (
        <div className="admin-panel-card p-8 text-center space-y-3">
          <Scale className="mx-auto size-8 text-muted-foreground" />
          <p className="font-medium">Todavía no hay conciliaciones</p>
          <p className="text-sm text-muted-foreground">
            Se generan solas cada mañana. Puedes generar la primera ahora.
          </p>
        </div>
      )}

      {data && (
        <>
          <EstadoBanner data={data} />

          <div className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-5">
            <AdminMetricCard
              label="Desembolsado"
              icon={ArrowUpRight}
              iconTone="wallet"
              value={formatCOP(Number(data.totales.desembolsado))}
              sub="Confirmado por el banco"
            />
            <AdminMetricCard
              label="En tránsito"
              icon={Clock}
              value={formatCOP(Number(data.totales.en_transito))}
              sub="Enviado sin confirmar"
            />
            <AdminMetricCard
              label="Cobrado"
              icon={ArrowDownLeft}
              iconTone="success"
              value={formatCOP(Number(data.totales.cobrado))}
              sub="Pagado por empresas"
            />
            <AdminMetricCard
              label="Por cobrar"
              icon={Scale}
              iconTone="trending"
              accent
              value={formatCOP(Number(data.totales.pendiente))}
              sub="Capital + comisión"
            />
            <AdminMetricCard
              label="Vencido"
              icon={AlertTriangle}
              value={formatCOP(Number(data.totales.vencido))}
              sub="Corte ya pasó"
            />
          </div>

          <section className="space-y-3">
            <h2 className="admin-section-title">
              {activos.length ? "Qué revisar" : "Revisiones del día"}
            </h2>
            {activos.map((h) => (
              <HallazgoCard key={h.codigo} hallazgo={h} />
            ))}
            {sinNovedad.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {sinNovedad.map((h) => (
                  <span
                    key={h.codigo}
                    className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3 py-1 text-xs text-muted-foreground"
                  >
                    <CheckCircle2 className="size-3.5 text-success" />
                    {h.titulo}
                  </span>
                ))}
              </div>
            )}
          </section>

          <EmpresasTabla data={data} />
          <Historial dias={historial} />
        </>
      )}
    </div>
  );
}

function EstadoBanner({ data }: { data: ConciliacionApi }) {
  const e = ESTADO[data.estado];
  const Icon = e.icon;
  return (
    <div className={cn("flex items-start gap-3 rounded-2xl border px-4 py-4 sm:px-5", e.clase)}>
      <Icon className="mt-0.5 size-6 shrink-0" />
      <div className="min-w-0">
        <p className="font-display text-lg font-semibold leading-tight">{e.titulo}</p>
        <p className="mt-1 text-sm text-foreground/80">{e.texto}</p>
        <p className="mt-2 text-xs text-muted-foreground">
          Conciliación del {fechaLarga(data.fecha)} · generada{" "}
          {new Date(data.ejecutado_en).toLocaleTimeString("es-CO", {
            hour: "numeric",
            minute: "2-digit",
            timeZone: "America/Bogota",
          })}
        </p>
      </div>
    </div>
  );
}

function HallazgoCard({ hallazgo: h }: { hallazgo: HallazgoApi }) {
  const [abierto, setAbierto] = useState(h.severidad === "critica");
  const sev = SEVERIDAD[h.severidad];
  const columnas = Array.from(
    new Set(h.ejemplos.flatMap((e) => Object.keys(e)).filter((k) => k in COLUMNAS_EJEMPLO)),
  );
  return (
    <div className="admin-panel-card-flush overflow-hidden">
      <button
        type="button"
        onClick={() => setAbierto((v) => !v)}
        className="flex w-full items-start gap-3 px-4 py-3.5 text-left hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-expanded={abierto}
      >
        <span
          className={cn(
            "mt-0.5 shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold",
            sev.clase,
          )}
        >
          {sev.label}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-medium text-foreground">{h.titulo}</span>
          <span className="mt-0.5 block text-sm text-muted-foreground">{h.explicacion}</span>
        </span>
        <span className="shrink-0 text-right">
          <span className="block font-semibold tabular">{formatCOP(Number(h.monto))}</span>
          <span className="block text-xs text-muted-foreground tabular">
            {h.cantidad} caso{h.cantidad === 1 ? "" : "s"}
          </span>
        </span>
        <ChevronDown
          className={cn(
            "mt-1 size-4 shrink-0 text-muted-foreground transition-transform",
            abierto && "rotate-180",
          )}
        />
      </button>
      {abierto && h.ejemplos.length > 0 && (
        <div className="admin-table-scroll border-t border-border">
          <table className="admin-table">
            <thead className="admin-table-head">
              <tr>
                {columnas.map((c) => (
                  <th key={c} className="admin-table-th text-left">
                    {COLUMNAS_EJEMPLO[c]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {h.ejemplos.map((ej, i) => (
                <tr key={i}>
                  {columnas.map((c) => (
                    <td key={c} className="whitespace-nowrap text-sm tabular">
                      {formatValor(c, ej[c])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {h.cantidad > h.ejemplos.length && (
            <p className="border-t border-border px-4 py-2 text-xs text-muted-foreground">
              Se muestran {h.ejemplos.length} de {h.cantidad}. El listado completo sale con el
              comando <code>auditar_cartera</code>.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function EmpresasTabla({ data }: { data: ConciliacionApi }) {
  return (
    <div className="admin-panel-card-flush">
      <div className="admin-card-toolbar">
        <h2 className="admin-section-title">Cartera por empresa</h2>
        <span className="text-sm text-muted-foreground">{data.empresas.length} empresas</span>
      </div>
      <div className="admin-table-scroll">
        <table className="admin-table">
          <thead className="admin-table-head">
            <tr>
              <th className="admin-table-th text-left">Empresa</th>
              <th className="admin-table-th text-right">Desembolsado</th>
              <th className="admin-table-th text-right">En tránsito</th>
              <th className="admin-table-th text-right">Cobrado</th>
              <th className="admin-table-th text-right">Por cobrar</th>
              <th className="admin-table-th text-right">Vencido</th>
              <th className="admin-table-th text-left">Último pago</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {data.empresas.map((e) => (
              <tr key={e.empresa_id}>
                <td>
                  <div className="admin-table-cell-title">{e.empresa_nombre}</div>
                  {!e.activa && (
                    <div className="text-xs font-medium text-destructive">Suspendida</div>
                  )}
                </td>
                <td className="text-right tabular">{formatCOP(Number(e.desembolsado))}</td>
                <td className="text-right tabular text-muted-foreground">
                  {formatCOP(Number(e.en_transito))}
                </td>
                <td className="text-right tabular">{formatCOP(Number(e.cobrado))}</td>
                <td className="text-right tabular font-semibold">
                  {formatCOP(Number(e.pendiente))}
                </td>
                <td
                  className={cn(
                    "text-right tabular",
                    Number(e.vencido) > 0
                      ? "font-semibold text-destructive"
                      : "text-muted-foreground",
                  )}
                >
                  {formatCOP(Number(e.vencido))}
                </td>
                <td className="whitespace-nowrap text-sm text-muted-foreground">
                  {e.ultimo_pago_empresa
                    ? new Date(`${e.ultimo_pago_empresa}T12:00:00`).toLocaleDateString("es-CO")
                    : "Sin pagos"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Historial({ dias }: { dias: ConciliacionDiaApi[] }) {
  if (dias.length < 2) return null;
  const ordenados = [...dias].reverse();
  return (
    <div className="admin-panel-card p-4 space-y-3">
      <h2 className="admin-section-title">Últimos {ordenados.length} días</h2>
      <div className="flex flex-wrap gap-1.5" role="list">
        {ordenados.map((d) => (
          <span
            key={d.fecha}
            role="listitem"
            title={`${fechaLarga(d.fecha)}: ${ESTADO[d.estado].titulo}${
              d.criticos ? ` · ${d.criticos} crítico(s)` : ""
            }${d.alertas ? ` · ${d.alertas} alerta(s)` : ""}`}
            className={cn("size-5 rounded", DIA_COLOR[d.estado])}
          />
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        Verde: cuadra · azul: seguimiento · ámbar: alertas · rojo: dinero en riesgo.
      </p>
    </div>
  );
}
