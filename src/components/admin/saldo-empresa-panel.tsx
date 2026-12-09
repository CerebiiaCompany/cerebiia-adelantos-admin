import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatCOP } from "@/lib/admin-store";
import { ApiError } from "@/lib/api/errors";
import {
  getSaldoEmpresa,
  registrarMovimientoSaldo,
  type RegistrarMovimientoSaldoPayload,
  type SaldoEmpresaApi,
} from "@/lib/api/liberacion-cupo";
import { cn } from "@/lib/utils";

type TipoManual = RegistrarMovimientoSaldoPayload["tipo"];

const TIPOS: { value: TipoManual; label: string; ayuda: string }[] = [
  {
    value: "abono",
    label: "Abono de la empresa",
    ayuda: "La empresa pagó parte o todo su saldo pendiente, sin que corresponda a un periodo.",
  },
  {
    value: "condonacion",
    label: "Condonación",
    ayuda: "Cerebiia da por saldado un pendiente (acuerdo comercial, redondeo). Exige nota.",
  },
  {
    value: "devolucion",
    label: "Devolución de saldo a favor",
    ayuda: "Cerebiia le devolvió a la empresa lo que pagó de más. Exige nota.",
  },
];

function hoyLocal(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function fmtFecha(iso: string): string {
  return new Date(`${iso}T12:00:00`).toLocaleDateString("es-CO", { dateStyle: "medium" });
}

/** Saldo corriente de la empresa: pagos parciales, abonos y saldo a favor. */
export function SaldoEmpresaPanel({
  empresaId,
  onChanged,
}: {
  empresaId: string;
  onChanged?: () => void;
}) {
  const [saldo, setSaldo] = useState<SaldoEmpresaApi | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [tipo, setTipo] = useState<TipoManual>("abono");
  const [monto, setMonto] = useState("");
  const [fecha, setFecha] = useState(hoyLocal());
  const [referencia, setReferencia] = useState("");
  const [nota, setNota] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setSaldo(await getSaldoEmpresa(empresaId));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "No se pudo cargar el saldo.");
    } finally {
      setLoading(false);
    }
  }, [empresaId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading && !saldo) {
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin inline mr-2" />
        Cargando saldo…
      </p>
    );
  }
  if (!saldo) return null;

  const pendiente = Number(saldo.saldo_pendiente);
  const aFavor = Number(saldo.saldo_a_favor);
  const disponibles = TIPOS.filter((t) => (t.value === "devolucion" ? aFavor > 0 : pendiente > 0));
  // Si el tipo elegido ya no aplica (p. ej. el saldo cambió de signo), se usa el primero válido.
  const tipoActivo: TipoManual = disponibles.some((t) => t.value === tipo)
    ? tipo
    : (disponibles[0]?.value ?? "abono");
  // Abono/condonación descuentan del pendiente; la devolución, del saldo a favor.
  const maximo = tipoActivo === "devolucion" ? aFavor : pendiente;
  const montoNum = Number(monto || 0);
  const exigeNota = tipoActivo !== "abono";
  // El abono es dinero que entró al banco: sin referencia no se puede cruzar.
  const exigeReferencia = tipoActivo === "abono";
  const valido =
    montoNum > 0 &&
    montoNum <= maximo &&
    (!exigeNota || nota.trim().length > 0) &&
    (!exigeReferencia || referencia.trim().length > 0);

  const registrar = async () => {
    if (!valido) return;
    setSaving(true);
    try {
      const r = await registrarMovimientoSaldo(empresaId, {
        tipo: tipoActivo,
        monto: montoNum.toFixed(2),
        fecha,
        referencia: referencia.trim() || undefined,
        nota: nota.trim() || undefined,
      });
      setSaldo(r);
      setMonto("");
      setReferencia("");
      setNota("");
      toast.success("Movimiento registrado");
      onChanged?.();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "No se pudo registrar el movimiento.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div className="rounded-lg border border-border px-3 py-2">
          <div className="text-[11px] uppercase tracking-wide text-muted-foreground">
            Saldo pendiente
          </div>
          <div
            className={cn(
              "text-sm font-semibold tabular mt-0.5",
              pendiente > 0 ? "text-amber-600" : "text-success",
            )}
          >
            {formatCOP(pendiente)}
          </div>
          <div className="text-[11px] text-muted-foreground">
            Pagos de periodo por debajo de lo cobrado
          </div>
        </div>
        <div className="rounded-lg border border-border px-3 py-2">
          <div className="text-[11px] uppercase tracking-wide text-muted-foreground">
            Saldo a favor de la empresa
          </div>
          <div className="text-sm font-semibold tabular mt-0.5">{formatCOP(aFavor)}</div>
          <div className="text-[11px] text-muted-foreground">
            Se descuenta solo del próximo pago de periodo
          </div>
        </div>
      </div>

      <p className="text-xs text-muted-foreground">
        Al registrar el pago de un periodo, lo esperado es lo del periodo{" "}
        <strong>más el saldo pendiente</strong> (o menos el saldo a favor). Si la empresa paga todo
        junto, el saldo queda en cero sin pasos extra.
      </p>

      {(pendiente > 0 || aFavor > 0) && (
        <div className="rounded-xl border border-border p-4 space-y-3">
          <h3 className="text-sm font-semibold flex items-center gap-2">
            <Wallet className="size-4 text-primary" />
            Registrar movimiento
          </h3>
          <div className="flex flex-wrap gap-2">
            {disponibles.map((t) => (
              <Button
                key={t.value}
                type="button"
                size="sm"
                variant={tipoActivo === t.value ? "default" : "outline"}
                onClick={() => setTipo(t.value)}
                disabled={saving}
              >
                {t.label}
              </Button>
            ))}
          </div>
          <p className="text-[11px] text-muted-foreground">
            {TIPOS.find((t) => t.value === tipoActivo)?.ayuda}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="saldo-monto" className="text-xs">
                Monto (máx. {formatCOP(maximo)})
              </Label>
              <Input
                id="saldo-monto"
                inputMode="numeric"
                value={monto ? Number(monto).toLocaleString("es-CO") : ""}
                onChange={(e) => setMonto(e.target.value.replace(/\D/g, ""))}
                className="h-9 tabular-nums"
                disabled={saving}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="saldo-fecha" className="text-xs">
                Fecha
              </Label>
              <Input
                id="saldo-fecha"
                type="date"
                value={fecha}
                max={hoyLocal()}
                onChange={(e) => setFecha(e.target.value)}
                className="h-9"
                disabled={saving}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="saldo-ref" className="text-xs">
                {exigeReferencia ? "Referencia (obligatoria)" : "Referencia (opcional)"}
              </Label>
              <Input
                id="saldo-ref"
                value={referencia}
                onChange={(e) => setReferencia(e.target.value)}
                placeholder="TRX-…"
                className="h-9"
                disabled={saving}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="saldo-nota" className="text-xs">
              {exigeNota ? "Nota (obligatoria)" : "Nota (opcional)"}
            </Label>
            <Textarea
              id="saldo-nota"
              value={nota}
              onChange={(e) => setNota(e.target.value)}
              rows={2}
              disabled={saving}
            />
          </div>
          {montoNum > maximo && (
            <p className="text-xs text-destructive">El monto supera el saldo disponible.</p>
          )}
          <div className="flex justify-end">
            <Button type="button" onClick={registrar} disabled={!valido || saving}>
              {saving && <Loader2 className="size-4 mr-2 animate-spin" />}
              Registrar
            </Button>
          </div>
        </div>
      )}

      <div>
        <h3 className="text-sm font-semibold mb-2">Movimientos de saldo</h3>
        {saldo.movimientos.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            Sin movimientos: todos los pagos han coincidido con lo cobrado.
          </p>
        ) : (
          <ul className="space-y-2">
            {saldo.movimientos.map((m) => {
              const monto = Number(m.monto);
              return (
                <li
                  key={m.id}
                  className="rounded-lg border border-border px-3 py-2 text-xs space-y-1"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-sm">
                      {m.etiqueta}
                      {m.periodo ? ` · ${m.periodo}` : ""}
                    </span>
                    <span
                      className={cn(
                        "tabular font-semibold",
                        monto > 0 ? "text-amber-600" : "text-success",
                      )}
                    >
                      {monto > 0 ? "+" : "−"}
                      {formatCOP(Math.abs(monto))}
                    </span>
                  </div>
                  <div className="text-muted-foreground">
                    {fmtFecha(m.fecha)} · por {m.registrado_por_nombre} · saldo{" "}
                    {formatCOP(Number(m.saldo_anterior))} → {formatCOP(Number(m.saldo_resultante))}
                    {m.referencia ? ` · Ref. ${m.referencia}` : ""}
                  </div>
                  {m.nota && <div className="text-muted-foreground">{m.nota}</div>}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
