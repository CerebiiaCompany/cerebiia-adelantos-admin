import React, { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { ApiError } from "@/lib/api/errors";
import { formatCOP } from "@/lib/admin-store";
import { liberarCuotasEmpresa } from "@/lib/api/admin";
import { getControlCobroEmpresa, type PeriodoCobroApi } from "@/lib/api/liberacion-cupo";
import { cn } from "@/lib/utils";
import type { ControlPagoEmpresaApi, LiberarCuotasResponse } from "@/lib/api/types";
import { toast } from "sonner";
import {
  AlertTriangle,
  Building2,
  Calendar,
  CheckCircle2,
  Coins,
  Info,
  Loader2,
  ShieldCheck,
  Wallet,
} from "lucide-react";

/** Respuesta 409 del backend cuando lo pagado no coincide con lo que se libera. */
type PagoNoCuadra = { esperado: number; recibido: number; periodo: number; saldoAnterior: number };

function leerPagoNoCuadra(err: unknown): PagoNoCuadra | null {
  if (!(err instanceof ApiError) || err.status !== 409) return null;
  const body = err.body as Record<string, unknown> | undefined;
  if (!body || body.codigo !== "pago_no_cuadra") return null;
  const esperado = Number(body.monto_esperado);
  return {
    esperado,
    recibido: Number(body.monto_recibido),
    periodo: body.monto_periodo !== undefined ? Number(body.monto_periodo) : esperado,
    saldoAnterior: Number(body.saldo_anterior ?? 0),
  };
}

function soloDigitos(v: string): string {
  return v.replace(/[^\d]/g, "");
}

function hoyLocal(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const ESTADO_MES: Record<string, string> = {
  en_curso: "Mes en curso, aún no termina",
  por_vencer: "Por vencer",
  en_gracia: "Vencido, en días de gracia",
  en_mora: "En mora",
};

/** "2026-11" → "noviembre 2026" */
function nombreMes(periodo: string): string {
  const [anio, mes] = periodo.split("-").map(Number);
  const nombre = new Date(anio, mes - 1, 1).toLocaleDateString("es-CO", { month: "long" });
  return `${nombre} ${anio}`;
}

interface LiberarPagosDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  empresa: ControlPagoEmpresaApi | null;
  onSuccess?: (res: LiberarCuotasResponse, periodo: string) => void;
}

export function LiberarPagosDialog({
  open,
  onOpenChange,
  empresa,
  onSuccess,
}: LiberarPagosDialogProps) {
  const [montoRecibido, setMontoRecibido] = useState("");
  const [noCuadra, setNoCuadra] = useState<PagoNoCuadra | null>(null);
  const [aceptarDiferencia, setAceptarDiferencia] = useState(false);
  const [referenciaPago, setReferenciaPago] = useState("");
  const [fechaPago, setFechaPago] = useState(hoyLocal());
  const [nota, setNota] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Saldo corriente de la empresa: + debe de pagos parciales; - saldo a favor.
  const [saldoEmpresa, setSaldoEmpresa] = useState(0);

  // Meses con cuotas sin pagar, del más antiguo al más reciente.
  const [meses, setMeses] = useState<PeriodoCobroApi[]>([]);
  const [cargandoMeses, setCargandoMeses] = useState(false);
  // El mes se elige aquí y no se hereda del filtro de la página: la empresa paga a
  // mitad de un mes lo del mes anterior y era fácil registrarlo en el que no era.
  const [periodo, setPeriodo] = useState("");

  const empresaId = empresa?.empresa_id;
  const mesElegido = meses.find((m) => m.periodo === periodo);
  const totalCobrar = Number(mesElegido?.pendiente) || 0;
  // Lo esperado = lo del periodo + el saldo que la empresa traía (o - su saldo a favor).
  const totalEsperado = Math.max(totalCobrar + saldoEmpresa, 0);
  const mesAnteriorSinPagar =
    mesElegido && meses[0].periodo !== periodo ? meses[0].periodo : null;

  function elegirMes(mes: PeriodoCobroApi, saldo: number) {
    const esperado = Math.max(Number(mes.pendiente) + saldo, 0);
    setPeriodo(mes.periodo);
    setMontoRecibido(esperado > 0 ? String(Math.round(esperado)) : "");
    setNoCuadra(null);
    setAceptarDiferencia(false);
    setError(null);
  }

  React.useEffect(() => {
    if (!open || !empresaId) return;
    let cancelado = false;
    setMeses([]);
    setPeriodo("");
    setSaldoEmpresa(0);
    setMontoRecibido("");
    setReferenciaPago("");
    setNota("");
    setFechaPago(hoyLocal());
    setNoCuadra(null);
    setAceptarDiferencia(false);
    setError(null);
    setCargandoMeses(true);
    getControlCobroEmpresa(empresaId)
      .then((r) => {
        if (cancelado) return;
        const saldo = Number(r.saldo_pendiente) - Number(r.saldo_a_favor);
        const pendientes = r.periodos
          .filter((p) => Number(p.pendiente) > 0 && p.estado !== "saldado_inicial")
          .sort((a, b) => a.periodo.localeCompare(b.periodo));
        setSaldoEmpresa(saldo);
        setMeses(pendientes);
        // Con un solo mes no hay nada que confundir; con varios se obliga a elegir.
        if (pendientes.length === 1) elegirMes(pendientes[0], saldo);
      })
      .catch(() => {
        if (!cancelado) setError("No se pudieron cargar los meses pendientes. Cierra e intenta de nuevo.");
      })
      .finally(() => {
        if (!cancelado) setCargandoMeses(false);
      });
    return () => {
      cancelado = true;
    };
  }, [open, empresaId]);

  const montoNumero = Number(montoRecibido || 0);
  const requiereNota = aceptarDiferencia && !nota.trim();

  const handleConfirm = async () => {
    if (!empresa) return;
    if (!periodo) {
      setError("Elige el mes que pagó la empresa.");
      return;
    }
    if (!montoRecibido) {
      setError("Escribe el monto que pagó la empresa.");
      return;
    }
    if (montoNumero > 0 && !referenciaPago.trim()) {
      setError("Escribe la referencia de la transferencia tal como aparece en el banco.");
      return;
    }
    if (requiereNota) {
      setError("Para aceptar la diferencia escribe en las observaciones por qué.");
      return;
    }
    try {
      setSubmitting(true);
      setError(null);

      const [anioStr, mesStr] = periodo.split("-");
      const anio = parseInt(anioStr, 10);
      const mes = parseInt(mesStr, 10);

      const res = await liberarCuotasEmpresa({
        empresa_id: empresa.empresa_id,
        periodo,
        anio,
        mes,
        numero_cuota: undefined,
        referencia_pago: referenciaPago.trim() || undefined,
        nota: nota.trim() || undefined,
        fecha_pago: fechaPago || undefined,
        monto_recibido: montoNumero.toFixed(2),
        aceptar_diferencia: aceptarDiferencia,
      });

      toast.success(
        res.message ||
          `Pago de ${nombreMes(periodo)} registrado para ${empresa.empresa_nombre}.`,
        {
          duration: 5000,
        },
      );

      onOpenChange(false);
      onSuccess?.(res, periodo);
    } catch (err: unknown) {
      const diferencia = leerPagoNoCuadra(err);
      if (diferencia) {
        setNoCuadra(diferencia);
        setError(null);
        return;
      }
      const msg =
        (err as { message?: string })?.message ||
        "No se pudo registrar el pago. Intenta nuevamente.";
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  if (!open || !empresa) {
    return null;
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto p-0 rounded-2xl border bg-background shadow-2xl">
        {/* HEADER */}
        <div className="p-6 border-b bg-gradient-to-br from-emerald-500/10 via-background to-blue-500/5 dark:from-emerald-950/30 dark:via-background dark:to-blue-950/20">
          <div className="flex items-start gap-4">
            <div className="size-12 rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-700 text-white grid place-items-center shadow-lg shadow-emerald-600/20 shrink-0">
              <Coins className="size-6" />
            </div>
            <div>
              <DialogTitle className="text-xl font-bold tracking-tight text-foreground flex items-center gap-2">
                Registrar pago de la empresa
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground mt-1">
                Elige el mes que pagó y confirma el valor que recibiste.
              </DialogDescription>
            </div>
          </div>
        </div>

        <div className="p-6 space-y-5">
          {/* BANNER EXPLICATIVO */}
          <div className="rounded-xl border border-blue-200/70 bg-blue-50/60 dark:border-blue-900/50 dark:bg-blue-950/30 p-3.5 flex items-start gap-3 text-xs leading-relaxed text-blue-900 dark:text-blue-200">
            <Info className="size-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-blue-950 dark:text-blue-100">
                ¿Qué pasa al registrar el pago?
              </p>
              <p className="mt-0.5 text-blue-800/90 dark:text-blue-300/90">
                Solo se saldan los adelantos del <strong>mes que elijas</strong>. Sus cuotas quedan pagadas y la cuenta de cobro, verificada. El cupo del mes en curso{" "}
                <strong>no cambia</strong>: se renueva solo al empezar cada mes.
              </p>
            </div>
          </div>

          <fieldset className="space-y-2" disabled={submitting}>
            <legend className="text-xs font-semibold text-foreground">
              ¿Qué mes pagó la empresa?
            </legend>
            {cargandoMeses ? (
              <p className="flex items-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="size-3.5 animate-spin" /> Cargando meses pendientes…
              </p>
            ) : meses.length === 0 ? (
              !error && (
                <p className="text-xs text-muted-foreground">
                  Esta empresa no tiene meses pendientes de pago.
                </p>
              )
            ) : (
              meses.map((m) => (
                <label
                  key={m.periodo}
                  className={cn(
                    "flex items-center gap-3 rounded-xl border p-3 cursor-pointer transition-colors",
                    m.periodo === periodo
                      ? "border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30"
                      : "border-border/80 hover:bg-muted/40",
                  )}
                >
                  <input
                    type="radio"
                    name="mes-pagado"
                    className="size-4 accent-emerald-600"
                    checked={m.periodo === periodo}
                    onChange={() => elegirMes(m, saldoEmpresa)}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-foreground first-letter:uppercase">
                      {nombreMes(m.periodo)}
                    </span>
                    <span className="block text-[11px] text-muted-foreground">
                      {ESTADO_MES[m.estado] ?? "Pendiente"}
                    </span>
                  </span>
                  <span className="text-sm font-semibold tabular-nums text-foreground">
                    {formatCOP(Number(m.pendiente))}
                  </span>
                </label>
              ))
            )}
            {(mesElegido?.estado === "en_curso" || mesAnteriorSinPagar) && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-300/80 bg-amber-50/80 p-3 text-xs text-amber-950 dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-100">
                <AlertTriangle className="size-4 shrink-0 text-amber-600" />
                <p>
                  {mesElegido?.estado === "en_curso" &&
                    `El mes de ${nombreMes(periodo)} todavía no termina. `}
                  {mesAnteriorSinPagar &&
                    `La empresa aún debe ${nombreMes(mesAnteriorSinPagar)}. `}
                  Confirma que el pago sí es de {nombreMes(periodo)}.
                </p>
              </div>
            )}
          </fieldset>

          {/* TARJETA DE RESUMEN DE LA EMPRESA */}
          <div className="rounded-xl border border-border/80 bg-muted/30 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <Building2 className="size-4 text-primary" />
                {empresa.empresa_nombre}
              </div>
              <span className="text-xs font-mono text-muted-foreground">
                NIT: {empresa.empresa_nit || "—"}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2 border-t border-border/50 text-xs">
              <div>
                <p className="text-muted-foreground flex items-center gap-1">
                  <Calendar className="size-3" /> Mes que paga
                </p>
                <p className="font-semibold text-foreground mt-0.5">
                  {periodo ? nombreMes(periodo) : "Sin elegir"}
                </p>
              </div>
              <div>
                <p className="text-muted-foreground flex items-center gap-1">
                  <Wallet className="size-3" /> Total del mes
                </p>
                <p className="font-semibold text-primary mt-0.5">{formatCOP(totalCobrar)}</p>
              </div>
              {saldoEmpresa !== 0 && (
                <div>
                  <p className="text-muted-foreground flex items-center gap-1">
                    <Coins className="size-3" />
                    {saldoEmpresa > 0 ? "Saldo pendiente" : "Saldo a favor"}
                  </p>
                  <p
                    className={
                      saldoEmpresa > 0
                        ? "font-semibold text-amber-600 mt-0.5"
                        : "font-semibold text-emerald-600 mt-0.5"
                    }
                  >
                    {saldoEmpresa > 0 ? "+" : "−"}
                    {formatCOP(Math.abs(saldoEmpresa))}
                  </p>
                </div>
              )}
              {saldoEmpresa !== 0 && (
                <div>
                  <p className="text-muted-foreground flex items-center gap-1">
                    <Wallet className="size-3" /> Total esperado
                  </p>
                  <p className="font-semibold text-primary mt-0.5">{formatCOP(totalEsperado)}</p>
                </div>
              )}
              <div>
                <p className="text-muted-foreground flex items-center gap-1">
                  <CheckCircle2 className="size-3" /> Empleados
                </p>
                <p className="font-semibold text-foreground mt-0.5">
                  {mesElegido?.empleados ?? "—"}
                </p>
              </div>
            </div>
          </div>

          {/* MONTO RECIBIDO: se concilia contra capital + comisión de las cuotas */}
          <div className="space-y-1.5">
            <Label htmlFor="monto-recibido" className="text-xs font-semibold text-foreground">
              Monto que pagó la empresa
            </Label>
            <Input
              id="monto-recibido"
              inputMode="numeric"
              value={montoRecibido ? Number(montoRecibido).toLocaleString("es-CO") : ""}
              onChange={(e) => {
                setMontoRecibido(soloDigitos(e.target.value));
                setNoCuadra(null);
                setAceptarDiferencia(false);
              }}
              placeholder="Ej. 1.250.000"
              className="h-9 text-sm rounded-xl w-full sm:w-56 tabular-nums"
              disabled={submitting}
            />
            <p className="text-[11px] text-muted-foreground">
              Se compara con lo que se libera (capital + comisión de las cuotas del periodo) más el
              saldo pendiente de la empresa. Si no coincide, el sistema te lo muestra antes de
              registrar nada; la diferencia aceptada queda como saldo para el próximo pago.
            </p>
          </div>

          {noCuadra && (
            <div className="rounded-xl border border-amber-300/80 bg-amber-50/80 p-3.5 text-xs text-amber-950 dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-100 space-y-2.5">
              <div className="flex items-start gap-2">
                <AlertTriangle className="size-4 shrink-0 text-amber-600 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-semibold">El pago no coincide con lo que se va a liberar</p>
                  <p>
                    Esperado <strong>{formatCOP(noCuadra.esperado)}</strong> · recibido{" "}
                    <strong>{formatCOP(noCuadra.recibido)}</strong> · diferencia{" "}
                    <strong>{formatCOP(noCuadra.recibido - noCuadra.esperado)}</strong>
                  </p>
                  {noCuadra.saldoAnterior !== 0 && (
                    <p>
                      Lo esperado incluye {formatCOP(noCuadra.periodo)} del periodo y{" "}
                      {noCuadra.saldoAnterior > 0
                        ? `${formatCOP(noCuadra.saldoAnterior)} de saldo pendiente`
                        : `−${formatCOP(-noCuadra.saldoAnterior)} de saldo a favor`}
                      .
                    </p>
                  )}
                  <p>
                    Revisa el monto. Si la diferencia es correcta (por ejemplo, la empresa pagará el
                    saldo después), acéptala y explica el motivo en las observaciones: queda como
                    saldo de la empresa y se suma (o descuenta) en su próximo pago. Si falta dinero y
                    no lo paga a tiempo, la empresa entra en mora.
                  </p>
                </div>
              </div>
              <label className="flex items-center gap-2 font-medium cursor-pointer">
                <Checkbox
                  checked={aceptarDiferencia}
                  onCheckedChange={(v) => setAceptarDiferencia(v === true)}
                  disabled={submitting}
                />
                Acepto la diferencia y la explico en las observaciones
              </label>
            </div>
          )}

          {/* FECHA REAL DEL PAGO (trazabilidad y cálculo de mora) */}
          <div className="space-y-1.5">
            <Label htmlFor="fecha-pago" className="text-xs font-semibold text-foreground">
              Fecha en que la empresa pagó
            </Label>
            <Input
              id="fecha-pago"
              type="date"
              value={fechaPago}
              max={hoyLocal()}
              onChange={(e) => setFechaPago(e.target.value)}
              className="h-9 text-xs rounded-xl w-full sm:w-56"
              disabled={submitting}
            />
            <p className="text-[11px] text-muted-foreground">
              Queda registrada en la trazabilidad y se usa para calcular la mora de la empresa.
            </p>
          </div>

          {/* REFERENCIA (obligatoria: cruza el pago con el banco) Y OBSERVACIONES */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="ref-pago" className="text-xs font-semibold text-foreground">
                Referencia de la transferencia
              </Label>
              <Input
                id="ref-pago"
                value={referenciaPago}
                onChange={(e) => setReferenciaPago(e.target.value)}
                placeholder="Ej. TRX-938210 / Comprobante 450"
                className="h-9 text-xs rounded-xl"
                disabled={submitting}
              />
            </div>
            <div className="space-y-1.5">
              <Label
                htmlFor="nota-liberacion"
                className="text-xs font-medium text-muted-foreground"
              >
                {aceptarDiferencia
                  ? "Observaciones (obligatorio)"
                  : "Observaciones internas (opcional)"}
              </Label>
              <Input
                id="nota-liberacion"
                value={nota}
                onChange={(e) => setNota(e.target.value)}
                placeholder="Ej. Recibido por Bancolombia"
                className="h-9 text-xs rounded-xl"
                disabled={submitting}
              />
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-destructive/10 border border-destructive/30 text-xs text-destructive">
              {error}
            </div>
          )}
        </div>

        {/* FOOTER */}
        <DialogFooter className="p-4 border-t bg-muted/20 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={submitting}
            className="rounded-xl"
          >
            Cancelar
          </Button>
          <Button
            type="button"
            onClick={handleConfirm}
            disabled={
              submitting || !periodo || !montoRecibido || (!!noCuadra && !aceptarDiferencia) || requiereNota
            }
            className="rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white shadow-md shadow-emerald-600/20 font-semibold"
          >
            {submitting ? (
              <>
                <Loader2 className="size-4 mr-2 animate-spin" />
                Registrando…
              </>
            ) : (
              <>
                <ShieldCheck className="size-4 mr-2" />
                {periodo ? `Registrar pago de ${nombreMes(periodo)}` : "Elige el mes"}
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
