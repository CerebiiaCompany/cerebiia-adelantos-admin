import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Loader2, RefreshCw, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatCOP } from "@/lib/admin-store";
import {
  ESTADO_CARTERA_CLASSES,
  ESTADO_CARTERA_LABEL,
  getCarteraEmpresas,
  getSaludLiberacion,
  type CarteraEmpresaApi,
  type EstadoCarteraApi,
  type SaludLiberacionApi,
} from "@/lib/api/liberacion-cupo";
import { cn } from "@/lib/utils";

type Props = {
  /** Cambia este valor para recargar (p. ej. después de registrar un pago). */
  refreshKey?: number;
  onOpenEmpresa: (empresa: { empresa_id: string; empresa_nombre: string }) => void;
};

const FILTROS: { value: EstadoCarteraApi | "todas"; label: string }[] = [
  { value: "todas", label: "Todas" },
  { value: "en_mora", label: "En mora" },
  { value: "en_gracia", label: "Vencidas" },
  { value: "por_vencer", label: "Por vencer" },
  { value: "al_dia", label: "Al día" },
];

function fmtFecha(iso: string | null): string {
  if (!iso) return "—";
  return new Date(`${iso}T12:00:00`).toLocaleDateString("es-CO", { dateStyle: "medium" });
}

function fmtPromedio(valor: string | null): string {
  if (valor === null) return "—";
  const dias = Math.round(Number(valor));
  if (dias === 0) return "el día del vencimiento";
  return dias < 0 ? `${-dias} d antes` : `${dias} d tarde`;
}

export function CarteraCobroPanel({ refreshKey = 0, onOpenEmpresa }: Props) {
  const [cartera, setCartera] = useState<CarteraEmpresaApi[]>([]);
  const [salud, setSalud] = useState<SaludLiberacionApi | null>(null);
  const [filtro, setFiltro] = useState<EstadoCarteraApi | "todas">("todas");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [c, s] = await Promise.all([getCarteraEmpresas(), getSaludLiberacion()]);
      setCartera(c);
      setSalud(s);
    } catch {
      setError("No se pudo cargar la cartera de empresas.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const conteo = useMemo(() => {
    const c: Record<string, number> = { todas: cartera.length };
    for (const e of cartera) c[e.estado_cartera] = (c[e.estado_cartera] ?? 0) + 1;
    return c;
  }, [cartera]);

  const totales = useMemo(
    () => ({
      // Incluye el saldo pendiente de pagos parciales.
      porCobrar: cartera.reduce(
        (s, e) => s + Number(e.monto_por_cobrar) + Number(e.saldo_pendiente ?? 0),
        0,
      ),
      vencido: cartera.reduce((s, e) => s + Number(e.monto_vencido), 0),
      deuda: cartera.reduce((s, e) => s + Number(e.deuda_total), 0),
    }),
    [cartera],
  );

  // Sin tope, los empleados pueden seguir pidiendo hasta que la empresa entre en mora.
  const sinTope = cartera.filter((e) => e.limite_credito === null && Number(e.deuda_total) > 0);

  const visibles =
    filtro === "todas" ? cartera : cartera.filter((e) => e.estado_cartera === filtro);

  return (
    <div className="admin-panel-card-flush mb-6">
      <div className="admin-card-toolbar flex-wrap gap-2">
        <h2 className="admin-section-title flex items-center gap-2">
          <Wallet className="size-4 text-primary" />
          Cartera de empresas
        </h2>
        <div className="flex items-center gap-2">
          {loading && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
          <Button variant="ghost" size="sm" onClick={() => void load()} disabled={loading}>
            <RefreshCw className="size-3.5" />
            Actualizar
          </Button>
        </div>
      </div>

      <div className="px-4 sm:px-5 pb-4 space-y-3">
        {salud && salud.estado !== "ok" && (
          <div className="flex gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">
            <AlertTriangle className="size-4 shrink-0 mt-0.5" />
            <span>
              <strong>Liberación automática: </strong>
              {salud.mensaje}
            </span>
          </div>
        )}
        {salud?.estado === "ok" && salud.ultima_ejecucion && (
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <CheckCircle2 className="size-3.5 text-success" />
            Liberación automática activa · última corrida{" "}
            {new Date(salud.ultima_ejecucion.iniciado_en).toLocaleString("es-CO", {
              dateStyle: "medium",
              timeStyle: "short",
            })}
            {salud.ultima_ejecucion.errores > 0 && ` · ${salud.ultima_ejecucion.errores} error(es)`}
          </p>
        )}
        {error && <p className="text-xs text-destructive">{error}</p>}

        {sinTope.length > 0 && (
          <div className="flex gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <AlertTriangle className="size-4 shrink-0 mt-0.5" />
            <span>
              <strong>
                {sinTope.length === 1
                  ? "1 empresa con deuda no tiene límite de crédito"
                  : `${sinTope.length} empresas con deuda no tienen límite de crédito`}
                :
              </strong>{" "}
              {sinTope
                .slice(0, 3)
                .map((e) => e.empresa_nombre)
                .join(", ")}
              {sinTope.length > 3 && "…"}. Haz clic en la empresa y fija cuánto estás dispuesto a
              prestarle como máximo.
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <Total label="Por cobrar (meses cerrados)" value={totales.porCobrar} />
          <Total
            label="Vencido"
            value={totales.vencido}
            tone={totales.vencido > 0 ? "bad" : undefined}
          />
          <Total label="Deuda total (incluye mes en curso)" value={totales.deuda} />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {FILTROS.map((f) => (
            <button
              key={f.value}
              type="button"
              onClick={() => setFiltro(f.value)}
              className={cn(
                "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                filtro === f.value
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-background hover:bg-muted",
              )}
            >
              {f.label} ({conteo[f.value] ?? 0})
            </button>
          ))}
        </div>
      </div>

      <div className="admin-table-scroll">
        <table className="admin-table min-w-[56rem]">
          <thead>
            <tr>
              <th>Empresa</th>
              <th>Estado</th>
              <th>Periodo más antiguo sin pagar</th>
              <th className="text-right">Por cobrar</th>
              <th className="text-right">Vencido</th>
              <th className="text-right">Deuda total</th>
              <th>Último pago</th>
              <th>Paga en promedio</th>
            </tr>
          </thead>
          <tbody>
            {visibles.length === 0 ? (
              <tr>
                <td colSpan={8} className="text-center text-sm text-muted-foreground py-6">
                  {loading ? "Cargando…" : "No hay empresas en este estado."}
                </td>
              </tr>
            ) : (
              visibles.map((e) => (
                <tr
                  key={e.empresa_id}
                  className="cursor-pointer hover:bg-muted/40"
                  onClick={() =>
                    onOpenEmpresa({ empresa_id: e.empresa_id, empresa_nombre: e.empresa_nombre })
                  }
                >
                  <td>
                    <div className="font-semibold">{e.empresa_nombre}</div>
                    {!e.empresa_activa && (
                      <div className="text-xs font-semibold text-destructive">
                        Suspendida, con deuda por cobrar
                      </div>
                    )}
                    <div className="text-xs text-muted-foreground">
                      NIT {e.empresa_nit}
                      {!e.liberacion_automatica && " · liberación automática desactivada"}
                    </div>
                  </td>
                  <td>
                    <span
                      className={cn(
                        "inline-block rounded-full border px-2 py-0.5 text-xs font-semibold",
                        ESTADO_CARTERA_CLASSES[e.estado_cartera],
                      )}
                    >
                      {ESTADO_CARTERA_LABEL[e.estado_cartera]}
                    </span>
                    {e.dias_mora > 0 && (
                      <div className="text-xs text-destructive mt-0.5">{e.dias_mora} d de mora</div>
                    )}
                    {e.adelantos_suspendidos && (
                      <div className="text-xs font-semibold text-destructive mt-0.5">
                        Adelantos pausados
                      </div>
                    )}
                  </td>
                  <td className="text-sm">
                    {e.periodo_impago_mas_antiguo ? (
                      <>
                        {e.periodo_impago_mas_antiguo}
                        <div className="text-xs text-muted-foreground">
                          Vence {fmtFecha(e.vencimiento_impago_mas_antiguo)}
                        </div>
                      </>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="text-right tabular">
                    {formatCOP(Number(e.monto_por_cobrar))}
                    {Number(e.saldo_pendiente) > 0 && (
                      <div className="text-[11px] text-amber-600">
                        + {formatCOP(Number(e.saldo_pendiente))} saldo
                      </div>
                    )}
                    {Number(e.saldo_a_favor) > 0 && (
                      <div className="text-[11px] text-success">
                        {formatCOP(Number(e.saldo_a_favor))} a favor
                      </div>
                    )}
                  </td>
                  <td
                    className={cn(
                      "text-right tabular",
                      Number(e.monto_vencido) > 0 && "text-destructive font-semibold",
                    )}
                  >
                    {formatCOP(Number(e.monto_vencido))}
                  </td>
                  <td className="text-right tabular">
                    {formatCOP(Number(e.deuda_total))}
                    {e.limite_credito ? (
                      <div
                        className={cn(
                          "text-xs",
                          Number(e.deuda_total) >= Number(e.limite_credito) * 0.8
                            ? "font-semibold text-destructive"
                            : "text-muted-foreground",
                        )}
                      >
                        de {formatCOP(Number(e.limite_credito))}
                      </div>
                    ) : (
                      <div className="text-xs text-amber-700">Sin límite</div>
                    )}
                  </td>
                  <td className="text-sm">{fmtFecha(e.ultimo_pago_en)}</td>
                  <td className="text-sm">{fmtPromedio(e.promedio_dias_vs_vencimiento)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Total({ label, value, tone }: { label: string; value: number; tone?: "bad" }) {
  return (
    <div className="rounded-lg border border-border px-3 py-2">
      <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className={cn("text-base font-semibold tabular", tone === "bad" && "text-destructive")}>
        {formatCOP(value)}
      </div>
    </div>
  );
}
