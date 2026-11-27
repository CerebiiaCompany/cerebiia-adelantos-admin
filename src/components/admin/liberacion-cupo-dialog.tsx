import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  History,
  Loader2,
  Play,
  ShieldAlert,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatCOP } from "@/lib/admin-store";
import { ApiError } from "@/lib/api/errors";
import {
  actualizarPoliticaLiberacion,
  ejecutarLiberacion,
  getEstadoLiberacion,
  getHistorialLiberaciones,
  type EstadoLiberacionEmpresaApi,
  type LiberacionCupoApi,
} from "@/lib/api/liberacion-cupo";
import { cn } from "@/lib/utils";

type Props = {
  empresa: { empresa_id: string; empresa_nombre: string } | null;
  onOpenChange: (open: boolean) => void;
  onChanged?: () => void;
};

function fmtFecha(iso: string | null, withTime = false): string {
  if (!iso) return "—";
  // Fechas "YYYY-MM-DD" sin hora: evitar corrimiento por zona horaria.
  const d = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T12:00:00`) : new Date(iso);
  return d.toLocaleString(
    "es-CO",
    withTime ? { dateStyle: "medium", timeStyle: "short" } : { dateStyle: "medium" },
  );
}

function errMsg(err: unknown, fallback: string) {
  return err instanceof ApiError ? err.message : fallback;
}

export function LiberacionCupoDialog({ empresa, onOpenChange, onChanged }: Props) {
  const [estado, setEstado] = useState<EstadoLiberacionEmpresaApi | null>(null);
  const [historial, setHistorial] = useState<LiberacionCupoApi[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState(false);
  const [auto, setAuto] = useState(false);
  const [dia, setDia] = useState("1");
  const [gracia, setGracia] = useState("30");

  const load = useCallback(async () => {
    if (!empresa) return;
    setLoading(true);
    try {
      const [e, h] = await Promise.all([
        getEstadoLiberacion(empresa.empresa_id),
        getHistorialLiberaciones(empresa.empresa_id),
      ]);
      setEstado(e);
      setHistorial(h.results);
      setAuto(e.politica.liberacion_automatica);
      setDia(String(e.politica.dia_liberacion));
      setGracia(String(e.politica.dias_gracia_pago));
    } catch (err) {
      toast.error(errMsg(err, "No se pudo cargar la liberación de cupo."));
    } finally {
      setLoading(false);
    }
  }, [empresa]);

  useEffect(() => {
    if (empresa) void load();
    else setEstado(null);
  }, [empresa, load]);

  const diaNum = Number(dia);
  const graciaNum = Number(gracia);
  const valido =
    Number.isInteger(diaNum) &&
    diaNum >= 1 &&
    diaNum <= 28 &&
    Number.isInteger(graciaNum) &&
    graciaNum >= 1 &&
    graciaNum <= 180;
  const pol = estado?.politica;
  const dirty =
    !!pol &&
    (pol.liberacion_automatica !== auto ||
      pol.dia_liberacion !== diaNum ||
      pol.dias_gracia_pago !== graciaNum);

  const guardar = async () => {
    if (!empresa || !valido) return;
    setSaving(true);
    try {
      const e = await actualizarPoliticaLiberacion(empresa.empresa_id, {
        liberacion_automatica: auto,
        dia_liberacion: diaNum,
        dias_gracia_pago: graciaNum,
      });
      setEstado(e);
      toast.success("Política de liberación guardada");
      onChanged?.();
    } catch (err) {
      toast.error(errMsg(err, "No se pudo guardar la política."));
    } finally {
      setSaving(false);
    }
  };

  const ejecutar = async () => {
    if (!empresa) return;
    setRunning(true);
    try {
      const r = await ejecutarLiberacion(empresa.empresa_id);
      const mensajes: Record<string, string> = {
        liberada: `Cupo liberado: ${r.cuotas} cuota(s) por ${formatCOP(Number(r.monto))}.`,
        bloqueada_mora: r.motivo ?? "Bloqueada por mora.",
        sin_pendientes: "No hay cupo retenido de meses cerrados para liberar.",
        no_corresponde:
          "La liberación automática está desactivada o aún no llega el día configurado.",
        error: "Ocurrió un error al ejecutar la liberación.",
      };
      (r.resultado === "liberada" ? toast.success : toast.warning)(mensajes[r.resultado]);
      await load();
      onChanged?.();
    } catch (err) {
      toast.error(errMsg(err, "No se pudo ejecutar la liberación."));
    } finally {
      setRunning(false);
    }
  };

  return (
    <Dialog open={!!empresa} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CalendarClock className="size-5 text-primary" />
            Liberación de cupo · {empresa?.empresa_nombre}
          </DialogTitle>
          <DialogDescription>
            Libera el cupo de los empleados cada mes aunque la empresa aún no haya pagado, mientras
            su mora no supere los días de gracia.
          </DialogDescription>
        </DialogHeader>

        {loading && !estado ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin inline mr-2" />
            Cargando…
          </p>
        ) : estado ? (
          <Tabs defaultValue="config">
            <TabsList>
              <TabsTrigger value="config">Configuración y estado</TabsTrigger>
              <TabsTrigger value="historial">
                <History className="size-4 mr-1.5" />
                Trazabilidad
              </TabsTrigger>
            </TabsList>

            <TabsContent value="config" className="space-y-4 mt-4">
              <EstadoCartera estado={estado} />

              <div className="rounded-xl border border-border p-4 space-y-4">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <Label htmlFor="auto-switch" className="text-sm font-semibold">
                      Liberación automática mensual
                    </Label>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Desde el día configurado, el cupo consumido en meses anteriores vuelve a los
                      empleados. La empresa sigue debiendo esas cuotas hasta que registres su pago.
                    </p>
                  </div>
                  <Switch id="auto-switch" checked={auto} onCheckedChange={setAuto} />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="dia-lib" className="text-xs">
                      Día del mes para liberar (1–28)
                    </Label>
                    <Input
                      id="dia-lib"
                      type="number"
                      min={1}
                      max={28}
                      value={dia}
                      onChange={(e) => setDia(e.target.value)}
                      disabled={!auto}
                      className="h-9"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="gracia" className="text-xs">
                      Días de gracia de pago (1–180)
                    </Label>
                    <Input
                      id="gracia"
                      type="number"
                      min={1}
                      max={180}
                      value={gracia}
                      onChange={(e) => setGracia(e.target.value)}
                      disabled={!auto}
                      className="h-9"
                    />
                  </div>
                </div>
                <p className="text-xs text-muted-foreground rounded-lg bg-muted/50 px-3 py-2">
                  La mora se cuenta desde la fecha de corte de la cuota impaga más antigua. Ej.: con
                  20 días de gracia, una empresa que paga noviembre el 15 de diciembre sigue
                  recibiendo la liberación; si el 1 de enero noviembre sigue sin pagar (32 días), el
                  cupo no se libera hasta que pague.
                </p>
                {!valido && auto && (
                  <p className="text-xs text-destructive">
                    Revisa los valores: día entre 1 y 28, gracia entre 1 y 180 días.
                  </p>
                )}
                <div className="flex flex-wrap justify-end gap-2">
                  <Button
                    variant="outline"
                    onClick={() => void ejecutar()}
                    disabled={running || dirty || !pol?.liberacion_automatica}
                    title={dirty ? "Guarda los cambios primero" : "Aplica la regla ahora mismo"}
                  >
                    {running ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <Play className="size-4" />
                    )}
                    Ejecutar ahora
                  </Button>
                  <Button onClick={() => void guardar()} disabled={!dirty || !valido || saving}>
                    {saving && <Loader2 className="size-4 animate-spin" />}
                    Guardar
                  </Button>
                </div>
              </div>
            </TabsContent>

            <TabsContent value="historial" className="mt-4">
              <HistorialList items={historial} />
            </TabsContent>
          </Tabs>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function EstadoCartera({ estado }: { estado: EstadoLiberacionEmpresaApi }) {
  const bloqueada = estado.politica.liberacion_automatica && !estado.liberacion_permitida;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <Dato
          label="Días de mora"
          value={String(estado.dias_mora)}
          tone={
            estado.dias_mora > estado.politica.dias_gracia_pago
              ? "bad"
              : estado.dias_mora > 0
                ? "warn"
                : "ok"
          }
        />
        <Dato label="Vencido sin pagar" value={formatCOP(Number(estado.monto_vencido))} />
        <Dato label="Último pago" value={fmtFecha(estado.ultimo_pago_en)} />
        <Dato
          label="Cupo retenido"
          value={formatCOP(Number(estado.monto_retenido))}
          hint={`${estado.cuotas_retenidas} cuota(s)`}
        />
      </div>
      {bloqueada ? (
        <div className="flex gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">
          <ShieldAlert className="size-4 shrink-0 mt-0.5" />
          <span>{estado.motivo_bloqueo}</span>
        </div>
      ) : estado.politica.liberacion_automatica ? (
        <div className="flex gap-2 rounded-lg border border-success/30 bg-success/5 px-3 py-2 text-xs">
          <CheckCircle2 className="size-4 shrink-0 mt-0.5 text-success" />
          <span>
            Dentro de la gracia. Próxima liberación automática:{" "}
            <strong>{fmtFecha(estado.proxima_liberacion)}</strong>.
          </span>
        </div>
      ) : (
        <div className="flex gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
          <AlertTriangle className="size-4 shrink-0 mt-0.5" />
          <span>
            Liberación automática desactivada: el cupo solo se libera cuando registras el pago de la
            empresa.
          </span>
        </div>
      )}
    </div>
  );
}

function Dato({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "ok" | "warn" | "bad";
}) {
  return (
    <div className="rounded-lg border border-border px-3 py-2">
      <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</div>
      <div
        className={cn(
          "text-sm font-semibold tabular mt-0.5",
          tone === "bad" && "text-destructive",
          tone === "warn" && "text-amber-600",
          tone === "ok" && "text-success",
        )}
      >
        {value}
      </div>
      {hint && <div className="text-[11px] text-muted-foreground">{hint}</div>}
    </div>
  );
}

function HistorialList({ items }: { items: LiberacionCupoApi[] }) {
  if (!items.length) {
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">
        Aún no hay liberaciones registradas para esta empresa.
      </p>
    );
  }
  return (
    <ul className="space-y-2">
      {items.map((h) => {
        const bloqueo = h.resultado === "bloqueada_mora";
        const titulo = bloqueo
          ? "Liberación bloqueada por mora"
          : h.tipo === "automatica"
            ? "Cupo liberado automáticamente (a crédito)"
            : "Pago de la empresa registrado";
        return (
          <li
            key={h.id}
            className={cn(
              "rounded-lg border px-3 py-2.5 text-xs space-y-1",
              bloqueo ? "border-destructive/30 bg-destructive/5" : "border-border",
            )}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-sm">{titulo}</span>
              <span className="text-muted-foreground tabular">{fmtFecha(h.created_at, true)}</span>
            </div>
            <div className="text-muted-foreground">
              Periodo {h.periodo} · {h.cuotas} cuota(s) · {h.empleados} empleado(s) ·{" "}
              {formatCOP(Number(h.monto))}
              {h.tipo === "pago_empresa" || h.resultado === "liberada"
                ? ` · por ${h.ejecutado_por_nombre}`
                : ""}
            </div>
            {bloqueo && (
              <div className="text-destructive">
                {h.motivo}
                <div className="text-muted-foreground mt-0.5">
                  Última verificación: {fmtFecha(h.ultima_verificacion_en, true)}
                  {h.resuelto_en ? ` · Resuelto: ${fmtFecha(h.resuelto_en, true)}` : " · Abierto"}
                </div>
              </div>
            )}
            {!bloqueo && h.tipo === "automatica" && (
              <div className={h.pago_fecha ? "text-success" : "text-amber-700"}>
                {h.pago_fecha
                  ? `Empresa pagó el ${fmtFecha(h.pago_fecha)}${h.pago_referencia ? ` · Ref. ${h.pago_referencia}` : ""}`
                  : "Pendiente de pago por la empresa"}
              </div>
            )}
            {h.tipo === "pago_empresa" && (
              <div className="text-success">
                Pagó el {fmtFecha(h.pago_fecha)}
                {h.pago_referencia ? ` · Ref. ${h.pago_referencia}` : ""}
                {h.motivo ? ` · ${h.motivo}` : ""}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
