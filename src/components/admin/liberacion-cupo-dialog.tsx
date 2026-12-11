import { useCallback, useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  BellRing,
  CalendarClock,
  CheckCircle2,
  History,
  Mail,
  Loader2,
  Play,
  ReceiptText,
  ShieldAlert,
  Wallet,
} from "lucide-react";
import { RecordatoriosCobroPanel } from "@/components/admin/recordatorios-cobro-panel";
import { SaldoEmpresaPanel } from "@/components/admin/saldo-empresa-panel";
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
  ESTADO_CARTERA_CLASSES,
  ESTADO_CARTERA_LABEL,
  ESTADO_PERIODO_CLASSES,
  ESTADO_PERIODO_LABEL,
  getControlCobroEmpresa,
  getEstadoLiberacion,
  getCambiosPolitica,
  getHistorialLiberaciones,
  type AlertaCobroApi,
  type ControlCobroEmpresaApi,
  type EstadoLiberacionEmpresaApi,
  type CambioPoliticaApi,
  type LiberacionCupoApi,
  type PeriodoCobroApi,
  type ResultadoLiberacionApi,
} from "@/lib/api/liberacion-cupo";
import { cn } from "@/lib/utils";

type Props = {
  empresa: { empresa_id: string; empresa_nombre: string } | null;
  onOpenChange: (open: boolean) => void;
  onChanged?: () => void;
};

const MESES = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

function fmtPeriodo(periodo: string): string {
  const [anio, mes] = periodo.split("-").map(Number);
  return `${MESES[mes - 1] ?? periodo} ${anio}`;
}

function fmtFecha(iso: string | null, withTime = false): string {
  if (!iso) return "—";
  // Fechas "YYYY-MM-DD" sin hora: evitar corrimiento por zona horaria.
  const d = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T12:00:00`) : new Date(iso);
  return d.toLocaleString(
    "es-CO",
    withTime ? { dateStyle: "medium", timeStyle: "short" } : { dateStyle: "medium" },
  );
}

function fmtDiasVsVencimiento(dias: number | null): string {
  if (dias === null) return "—";
  if (dias === 0) return "el día del vencimiento";
  return dias < 0 ? `${-dias} día(s) antes` : `${dias} día(s) tarde`;
}

function errMsg(err: unknown, fallback: string) {
  return err instanceof ApiError ? err.message : fallback;
}

function mensajeResultado(r: ResultadoLiberacionApi): string {
  const retenido = `${r.cuotas_retenidas} cuota(s) por ${formatCOP(Number(r.monto_retenido))}`;
  switch (r.resultado) {
    case "liberada":
      return `Cupo liberado: ${r.cuotas} cuota(s) por ${formatCOP(Number(r.monto))}.`;
    case "liberada_parcial":
      return `Liberado ${formatCOP(Number(r.monto))}; quedan retenidas ${retenido} por el límite de crédito.`;
    case "limitada_credito":
      return r.motivo ?? `Límite de crédito alcanzado: retenidas ${retenido}.`;
    case "bloqueada_mora":
      return r.motivo ?? "Bloqueada por mora.";
    case "sin_pendientes":
      return "No hay cupo retenido de meses cerrados para liberar.";
    case "no_corresponde":
      return "La liberación automática está desactivada o aún no llega el día configurado.";
    default:
      return "Ocurrió un error al ejecutar la liberación.";
  }
}

export function LiberacionCupoDialog({ empresa, onOpenChange, onChanged }: Props) {
  const [estado, setEstado] = useState<EstadoLiberacionEmpresaApi | null>(null);
  const [control, setControl] = useState<ControlCobroEmpresaApi | null>(null);
  const [historial, setHistorial] = useState<LiberacionCupoApi[]>([]);
  const [cambios, setCambios] = useState<CambioPoliticaApi[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState(false);
  const [auto, setAuto] = useState(true);
  const [dia, setDia] = useState("1");
  const [plazo, setPlazo] = useState("30");
  const [gracia, setGracia] = useState("10");
  const [limite, setLimite] = useState("");
  const [bloquearMora, setBloquearMora] = useState(true);
  // Corte de cartera inicial como "YYYY-MM" (input type=month); "" = sin corte.
  const [cobroDesde, setCobroDesde] = useState("");

  const load = useCallback(async () => {
    if (!empresa) return;
    setLoading(true);
    try {
      const [e, c, h, cp] = await Promise.all([
        getEstadoLiberacion(empresa.empresa_id),
        getControlCobroEmpresa(empresa.empresa_id),
        getHistorialLiberaciones(empresa.empresa_id),
        getCambiosPolitica(empresa.empresa_id),
      ]);
      setEstado(e);
      setControl(c);
      setHistorial(h.results);
      setCambios(cp);
      setAuto(e.politica.liberacion_automatica);
      setDia(String(e.politica.dia_liberacion));
      setPlazo(String(e.politica.plazo_pago_dias));
      setGracia(String(e.politica.dias_gracia_pago));
      setLimite(
        e.politica.limite_credito ? String(Math.round(Number(e.politica.limite_credito))) : "",
      );
      setBloquearMora(e.politica.bloquear_adelantos_en_mora);
      setCobroDesde(e.politica.cobro_desde?.slice(0, 7) ?? "");
    } catch (err) {
      toast.error(errMsg(err, "No se pudo cargar el control de cobro."));
    } finally {
      setLoading(false);
    }
  }, [empresa]);

  useEffect(() => {
    if (empresa) void load();
    else {
      setEstado(null);
      setControl(null);
    }
  }, [empresa, load]);

  const diaNum = Number(dia);
  const plazoNum = Number(plazo);
  const graciaNum = Number(gracia);
  const limiteTxt = limite.replace(/\D/g, "");
  const limiteNum = limiteTxt ? Number(limiteTxt) : null;
  const valido =
    Number.isInteger(diaNum) &&
    diaNum >= 1 &&
    diaNum <= 28 &&
    Number.isInteger(plazoNum) &&
    plazoNum >= 0 &&
    plazoNum <= 90 &&
    Number.isInteger(graciaNum) &&
    graciaNum >= 0 &&
    graciaNum <= 60 &&
    (limiteNum === null || limiteNum > 0);
  const pol = estado?.politica;
  const limiteActual = pol?.limite_credito ? Math.round(Number(pol.limite_credito)) : null;
  const dirty =
    !!pol &&
    (pol.liberacion_automatica !== auto ||
      pol.dia_liberacion !== diaNum ||
      pol.plazo_pago_dias !== plazoNum ||
      pol.dias_gracia_pago !== graciaNum ||
      limiteActual !== limiteNum ||
      pol.bloquear_adelantos_en_mora !== bloquearMora ||
      (pol.cobro_desde?.slice(0, 7) ?? "") !== cobroDesde);

  const guardar = async () => {
    if (!empresa || !valido) return;
    setSaving(true);
    try {
      const e = await actualizarPoliticaLiberacion(empresa.empresa_id, {
        liberacion_automatica: auto,
        dia_liberacion: diaNum,
        plazo_pago_dias: plazoNum,
        dias_gracia_pago: graciaNum,
        limite_credito: limiteNum === null ? null : limiteNum.toFixed(2),
        bloquear_adelantos_en_mora: bloquearMora,
        cobro_desde: cobroDesde ? `${cobroDesde}-01` : null,
      });
      setEstado(e);
      toast.success("Condiciones de cobro guardadas");
      await load();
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
      (r.resultado === "liberada" ? toast.success : toast.warning)(mensajeResultado(r));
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
      <DialogContent className="sm:max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CalendarClock className="size-5 text-primary" />
            Cobro y liberación de cupo · {empresa?.empresa_nombre}
          </DialogTitle>
          <DialogDescription>
            El 1.º de cada mes se libera el cupo de los empleados aunque la empresa no haya pagado.
            Aquí controlas qué periodo pagó la empresa, cuándo y contra qué vencimiento.
          </DialogDescription>
        </DialogHeader>

        {loading && !estado ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin inline mr-2" />
            Cargando…
          </p>
        ) : estado ? (
          <Tabs defaultValue="periodos">
            <TabsList>
              <TabsTrigger value="periodos">
                <ReceiptText className="size-4 mr-1.5" />
                Pagos por periodo
              </TabsTrigger>
              <TabsTrigger value="saldo">
                <Wallet className="size-4 mr-1.5" />
                Saldo
              </TabsTrigger>
              <TabsTrigger value="correos">
                <Mail className="size-4 mr-1.5" />
                Correos
              </TabsTrigger>
              <TabsTrigger value="config">Condiciones</TabsTrigger>
              <TabsTrigger value="historial">
                <History className="size-4 mr-1.5" />
                Trazabilidad
              </TabsTrigger>
            </TabsList>

            <TabsContent value="periodos" className="space-y-4 mt-4">
              <ResumenCartera estado={estado} />
              {control && Number(control.saldo_pendiente) > 0 && (
                <Aviso tone="warn" icon={<Wallet className="size-4 shrink-0" />}>
                  Además de los periodos, la empresa tiene un saldo pendiente de{" "}
                  <strong>{formatCOP(Number(control.saldo_pendiente))}</strong> por pagos parciales.
                  Se suma a lo esperado en su próximo pago (pestaña Saldo).
                </Aviso>
              )}
              {control && Number(control.saldo_a_favor) > 0 && (
                <Aviso tone="ok" icon={<Wallet className="size-4 shrink-0" />}>
                  La empresa tiene <strong>{formatCOP(Number(control.saldo_a_favor))}</strong> a
                  favor: se descuenta de lo esperado en su próximo pago.
                </Aviso>
              )}
              <PeriodosTable control={control} />
            </TabsContent>

            <TabsContent value="saldo" className="mt-4">
              <SaldoEmpresaPanel
                empresaId={estado.empresa_id}
                onChanged={() => {
                  void load();
                  onChanged?.();
                }}
              />
            </TabsContent>

            <TabsContent value="correos" className="mt-4">
              <RecordatoriosCobroPanel empresaId={estado.empresa_id} />
            </TabsContent>

            <TabsContent value="config" className="space-y-4 mt-4">
              <div className="rounded-xl border border-border p-4 space-y-4">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <Label htmlFor="auto-switch" className="text-sm font-semibold">
                      Liberación automática mensual (a crédito)
                    </Label>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Activa por defecto. Desde el día configurado, el cupo consumido en meses
                      anteriores vuelve a los empleados. La empresa sigue debiendo esas cuotas hasta
                      que registres su pago.
                    </p>
                  </div>
                  <Switch id="auto-switch" checked={auto} onCheckedChange={setAuto} />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Campo
                    id="dia-lib"
                    label="Día del mes para liberar (1–28)"
                    value={dia}
                    onChange={setDia}
                    disabled={!auto}
                  />
                  <Campo
                    id="plazo"
                    label="Plazo de pago tras el cierre del mes (0–90 días)"
                    value={plazo}
                    onChange={setPlazo}
                  />
                  <Campo
                    id="gracia"
                    label="Días de gracia después del vencimiento (0–60)"
                    value={gracia}
                    onChange={setGracia}
                    disabled={!auto}
                  />
                  <div className="space-y-1.5">
                    <Label htmlFor="limite" className="text-xs">
                      Límite de crédito (COP, vacío = sin límite)
                    </Label>
                    <Input
                      id="limite"
                      inputMode="numeric"
                      placeholder="Sin límite"
                      value={limiteTxt ? Number(limiteTxt).toLocaleString("es-CO") : ""}
                      onChange={(e) => setLimite(e.target.value)}
                      className="h-9"
                    />
                    <p className="text-[11px] text-muted-foreground">
                      Cuenta todo lo que la empresa debe, incluido el mes en curso. Al llegar, sus
                      empleados no pueden pedir más adelantos hasta que pague.
                    </p>
                  </div>
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label htmlFor="cobro-desde" className="text-xs">
                      Controlar cobro desde (los meses anteriores se dan por saldados)
                    </Label>
                    <Input
                      id="cobro-desde"
                      type="month"
                      value={cobroDesde}
                      onChange={(e) => setCobroDesde(e.target.value)}
                      className="h-9 sm:max-w-xs"
                    />
                    <p className="text-[11px] text-muted-foreground">
                      Al activar el control, todas las empresas arrancaron al día desde el mes en
                      curso. Vacío = se controla desde el primer adelanto.
                    </p>
                  </div>
                </div>
                <div className="flex items-start justify-between gap-4 rounded-lg border border-border px-3 py-2.5">
                  <div>
                    <Label htmlFor="bloquear-mora" className="text-sm font-semibold">
                      Pausar adelantos nuevos si la empresa entra en mora
                    </Label>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Si un periodo sigue sin pagar después del vencimiento + gracia, sus empleados
                      no pueden pedir adelantos nuevos hasta que registres el pago. El empleado ve
                      un mensaje neutro, sin el detalle de la deuda.
                    </p>
                  </div>
                  <Switch
                    id="bloquear-mora"
                    checked={bloquearMora}
                    onCheckedChange={setBloquearMora}
                  />
                </div>
                <p className="text-xs text-muted-foreground rounded-lg bg-muted/50 px-3 py-2">
                  Ejemplo con plazo {plazoNum || 30} y gracia {graciaNum}: lo que los empleados
                  usaron en noviembre vence el{" "}
                  {plazoNum === 30 ? "30 de diciembre" : `${plazoNum} días después del 30-nov`}. Si
                  la empresa paga noviembre el 15 de diciembre y diciembre el 20 de enero, está al
                  día y el cupo se libera cada 1.º de mes. Si un periodo sigue sin pagar más de{" "}
                  {graciaNum} día(s) después de su vencimiento, el cupo deja de liberarse hasta que
                  pague. El límite de crédito evita que la empresa llegue a deber más de ese monto.
                </p>
                {!valido && (
                  <p className="text-xs text-destructive">
                    Revisa los valores: día 1–28, plazo 0–90, gracia 0–60 y límite mayor a 0.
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
              <div className="space-y-5">
                <CambiosCondiciones items={cambios} />
                <div>
                  <h3 className="text-sm font-semibold mb-2">Liberaciones, bloqueos y pagos</h3>
                  <HistorialList items={historial} />
                </div>
              </div>
            </TabsContent>
          </Tabs>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function Campo({
  id,
  label,
  value,
  onChange,
  disabled,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-xs">
        {label}
      </Label>
      <Input
        id={id}
        type="number"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        className="h-9"
      />
    </div>
  );
}

function ResumenCartera({ estado }: { estado: EstadoLiberacionEmpresaApi }) {
  const pol = estado.politica;
  const bloqueada = pol.liberacion_automatica && !estado.liberacion_permitida;
  const comp = estado.comportamiento;
  const promedio = comp.promedio_dias_vs_vencimiento
    ? Number(comp.promedio_dias_vs_vencimiento)
    : null;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={cn(
            "rounded-full border px-2.5 py-0.5 text-xs font-semibold",
            ESTADO_CARTERA_CLASSES[estado.estado_cartera],
          )}
        >
          {ESTADO_CARTERA_LABEL[estado.estado_cartera]}
        </span>
        {estado.periodo_impago_mas_antiguo && (
          <span className="text-xs text-muted-foreground">
            Periodo impago más antiguo:{" "}
            <strong>{fmtPeriodo(estado.periodo_impago_mas_antiguo)}</strong> · vence{" "}
            {fmtFecha(estado.vencimiento_impago_mas_antiguo)}
          </span>
        )}
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <Dato
          label="Por cobrar"
          value={formatCOP(Number(estado.monto_por_cobrar))}
          hint="Meses cerrados sin pagar"
        />
        <Dato
          label="Vencido"
          value={formatCOP(Number(estado.monto_vencido))}
          hint={`${estado.dias_mora} día(s) de mora`}
          tone={
            estado.dias_mora > pol.dias_gracia_pago ? "bad" : estado.dias_mora > 0 ? "warn" : "ok"
          }
        />
        <Dato
          label="Deuda total"
          value={formatCOP(Number(estado.deuda_total))}
          hint={
            estado.credito_disponible === null
              ? "Sin límite"
              : `Disponible ${formatCOP(Number(estado.credito_disponible))}`
          }
          tone={
            estado.credito_disponible !== null && Number(estado.credito_disponible) <= 0
              ? "bad"
              : undefined
          }
        />
        <Dato
          label="Puntualidad"
          value={comp.periodos_pagados ? `${comp.a_tiempo}/${comp.periodos_pagados} a tiempo` : "—"}
          hint={
            promedio === null
              ? `Último pago ${fmtFecha(estado.ultimo_pago_en)}`
              : `Promedio ${fmtDiasVsVencimiento(Math.round(promedio))}`
          }
          tone={comp.tarde > 0 ? "warn" : comp.periodos_pagados ? "ok" : undefined}
        />
      </div>
      {bloqueada ? (
        <Aviso tone="bad" icon={<ShieldAlert className="size-4 shrink-0 mt-0.5" />}>
          {estado.motivo_bloqueo}
        </Aviso>
      ) : pol.liberacion_automatica ? (
        <Aviso tone="ok" icon={<CheckCircle2 className="size-4 shrink-0 mt-0.5 text-success" />}>
          Próxima liberación automática: <strong>{fmtFecha(estado.proxima_liberacion)}</strong>.
          {estado.cuotas_retenidas > 0 &&
            ` Hay ${formatCOP(Number(estado.monto_retenido))} retenidos (${estado.cuotas_retenidas} cuota(s)).`}
        </Aviso>
      ) : (
        <Aviso tone="muted" icon={<AlertTriangle className="size-4 shrink-0 mt-0.5" />}>
          Liberación automática desactivada: el cupo solo se libera cuando registras el pago de la
          empresa.
        </Aviso>
      )}
      {estado.adelantos_suspendidos && (
        <Aviso tone="bad" icon={<ShieldAlert className="size-4 shrink-0 mt-0.5" />}>
          <strong>Adelantos nuevos pausados</strong> para los empleados de esta empresa hasta que se
          registre el pago del periodo en mora.
        </Aviso>
      )}
      {estado.alertas.length > 0 && (
        <Aviso tone="warn" icon={<BellRing className="size-4 shrink-0 mt-0.5" />}>
          {estado.alertas
            .map((a) =>
              a.tipo === "por_vencer"
                ? `${nombreAlerta(a)} vence en ${a.dias} día(s)`
                : `${nombreAlerta(a)}: ${a.dias} día(s) vencido${a.tipo === "en_mora" ? " (en mora)" : ""}`,
            )
            .join(" · ")}
          . La empresa y los administradores reciben estos avisos automáticamente.
        </Aviso>
      )}
    </div>
  );
}

function nombreAlerta(a: AlertaCobroApi): string {
  return a.concepto === "saldo" ? "Saldo de un pago incompleto" : fmtPeriodo(a.periodo);
}

function PeriodosTable({ control }: { control: ControlCobroEmpresaApi | null }) {
  if (!control) return null;
  if (!control.periodos.length) {
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">
        Esta empresa aún no tiene adelantos desembolsados por cobrar.
      </p>
    );
  }
  return (
    <div className="rounded-xl border border-border overflow-x-auto">
      <table className="w-full min-w-[44rem] text-xs">
        <thead className="bg-muted/50 text-[11px] uppercase tracking-wide text-muted-foreground">
          <tr>
            <th className="px-3 py-2 text-left">Periodo</th>
            <th className="px-3 py-2 text-left">Estado</th>
            <th className="px-3 py-2 text-right">Cobro</th>
            <th className="px-3 py-2 text-left">Vence</th>
            <th className="px-3 py-2 text-left">Pago de la empresa</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {control.periodos.map((p) => (
            <PeriodoRow key={p.periodo} p={p} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PeriodoRow({ p }: { p: PeriodoCobroApi }) {
  const pagado = p.estado === "pagado" || p.estado === "pagado_tarde";
  return (
    <tr className="align-top">
      <td className="px-3 py-2.5">
        <div className="font-semibold capitalize">{fmtPeriodo(p.periodo)}</div>
        <div className="text-muted-foreground">
          {p.cuotas} cuota(s) · {p.empleados} empleado(s)
        </div>
        {p.liberado_a_credito_en && (
          <div className="text-muted-foreground">
            Cupo liberado {fmtFecha(p.liberado_a_credito_en)}
          </div>
        )}
      </td>
      <td className="px-3 py-2.5">
        <span
          className={cn(
            "inline-block rounded-full border px-2 py-0.5 font-semibold",
            ESTADO_PERIODO_CLASSES[p.estado],
          )}
        >
          {ESTADO_PERIODO_LABEL[p.estado]}
        </span>
        {p.estado === "por_vencer" && p.dias_para_vencer !== null && (
          <div className="text-muted-foreground mt-1">Faltan {p.dias_para_vencer} día(s)</div>
        )}
        {(p.estado === "en_gracia" || p.estado === "en_mora") && (
          <div className="text-destructive mt-1">{p.dias_mora} día(s) de mora</div>
        )}
      </td>
      <td className="px-3 py-2.5 text-right tabular">
        <div className="font-semibold">{formatCOP(Number(p.total))}</div>
        {!pagado && Number(p.monto_pagado) > 0 && (
          <div className="text-success">Pagado {formatCOP(Number(p.monto_pagado))}</div>
        )}
        {!pagado && Number(p.pendiente) > 0 && p.estado !== "en_curso" && (
          <div className="text-amber-700">Pendiente {formatCOP(Number(p.pendiente))}</div>
        )}
      </td>
      <td className="px-3 py-2.5">
        <div>{fmtFecha(p.fecha_vencimiento)}</div>
        <div className="text-muted-foreground">Gracia hasta {fmtFecha(p.fecha_limite_gracia)}</div>
      </td>
      <td className="px-3 py-2.5">
        {p.pagos.length === 0 ? (
          <span className="text-muted-foreground">Sin pagos registrados</span>
        ) : (
          <ul className="space-y-1">
            {p.pagos.map((pago) => (
              <li key={pago.id}>
                <span className="font-semibold">{fmtFecha(pago.pago_fecha)}</span>
                {pago.monto_recibido && ` · ${formatCOP(Number(pago.monto_recibido))}`}
                {pago.referencia && (
                  <span className="text-muted-foreground"> · Ref. {pago.referencia}</span>
                )}
                {pago.registrado_por_nombre && (
                  <div className="text-muted-foreground">Registró {pago.registrado_por_nombre}</div>
                )}
              </li>
            ))}
          </ul>
        )}
        {pagado && (
          <div
            className={cn(
              "mt-1 font-medium",
              p.estado === "pagado" ? "text-success" : "text-amber-700",
            )}
          >
            {fmtDiasVsVencimiento(p.dias_pago_vs_vencimiento)}
          </div>
        )}
      </td>
    </tr>
  );
}

function Aviso({
  tone,
  icon,
  children,
}: {
  tone: "ok" | "warn" | "bad" | "muted";
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex gap-2 rounded-lg border px-3 py-2 text-xs",
        tone === "bad" && "border-destructive/30 bg-destructive/5 text-destructive",
        tone === "warn" && "border-amber-300/60 bg-amber-50 text-amber-800",
        tone === "ok" && "border-success/30 bg-success/5",
        tone === "muted" && "border-border bg-muted/40 text-muted-foreground",
      )}
    >
      {icon}
      <span>{children}</span>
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
        const bloqueo = h.resultado === "bloqueada_mora" || h.resultado === "limitada_credito";
        const titulo =
          h.resultado === "bloqueada_mora"
            ? "Liberación bloqueada por mora"
            : h.resultado === "limitada_credito"
              ? "Cupo retenido por límite de crédito"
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
                {h.pago_monto_recibido ? ` · ${formatCOP(Number(h.pago_monto_recibido))}` : ""}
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

function CambiosCondiciones({ items }: { items: CambioPoliticaApi[] }) {
  return (
    <div>
      <h3 className="text-sm font-semibold mb-2">Cambios de condiciones</h3>
      {items.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          Sin cambios registrados: la empresa tiene las condiciones por defecto.
        </p>
      ) : (
        <ul className="space-y-2">
          {items.map((c) => (
            <li key={c.id} className="rounded-lg border border-border px-3 py-2 text-xs space-y-1">
              <div className="flex flex-wrap justify-between gap-2 text-muted-foreground">
                <span>
                  Por <strong className="text-foreground">{c.cambiado_por_nombre}</strong>
                </span>
                <span className="tabular">{fmtFecha(c.created_at, true)}</span>
              </div>
              {c.cambios.map((x) => (
                <div key={x.campo}>
                  {x.etiqueta}:{" "}
                  <span className="line-through text-muted-foreground">{x.antes}</span> →{" "}
                  <strong>{x.despues}</strong>
                </div>
              ))}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
