import { useEffect, useState } from "react";
import { Loader2, ShieldCheck } from "lucide-react";
import { formatCOP } from "@/lib/admin-store";
import { getMovimientosSolicitud, type MovimientoDineroApi } from "@/lib/api/conciliacion";
import { formatFechaSolicitud } from "@/lib/cuotas-adelanto";
import { cn } from "@/lib/utils";

/** Qué significa cada movimiento, en palabras del admin. */
const TIPO: Record<string, { label: string; tono: string }> = {
  solicitud_creada: { label: "Solicitud creada", tono: "bg-muted-foreground" },
  en_revision: { label: "En revisión", tono: "bg-muted-foreground" },
  aprobada: { label: "Aprobada", tono: "bg-info" },
  rechazada: { label: "Rechazada", tono: "bg-destructive" },
  exportada_al_banco: { label: "Enviada al banco", tono: "bg-info" },
  copia_descargada: { label: "Copia del lote descargada", tono: "bg-muted-foreground" },
  pago_confirmado: { label: "Pago al empleado confirmado", tono: "bg-success" },
  pago_fallido: { label: "Pago rebotado", tono: "bg-destructive" },
  cuota_cobrada: { label: "Cuota cobrada a la empresa", tono: "bg-success" },
  pago_empresa_registrado: { label: "Pago de empresa registrado", tono: "bg-success" },
};

function resumenDetalle(m: MovimientoDineroApi): string | null {
  const d = m.detalle;
  if (m.tipo === "exportada_al_banco" || m.tipo === "copia_descargada") {
    const partes = [d.banco, d.tipo_cuenta, d.numero_cuenta].filter(Boolean);
    return partes.length ? `Cuenta destino: ${partes.join(" · ")}` : null;
  }
  if (m.tipo === "pago_fallido" || m.tipo === "rechazada") {
    return d.motivo ? `Motivo: ${String(d.motivo)}` : null;
  }
  if (m.tipo === "cuota_cobrada" && d.numero) {
    return `Cuota ${String(d.numero)} · capital ${formatCOP(Number(d.capital))} + comisión ${formatCOP(Number(d.comision))}`;
  }
  if (m.tipo === "pago_confirmado" && d.via === "comprobante") return "Con comprobante";
  return null;
}

/**
 * Bitácora de dinero de una solicitud: cada movimiento con monto, quién y cuándo.
 * Los registros no se pueden editar ni borrar.
 */
export function MovimientosDinero({ solicitudId }: { solicitudId: string }) {
  const [items, setItems] = useState<MovimientoDineroApi[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let vigente = true;
    setItems(null);
    setError(false);
    getMovimientosSolicitud(solicitudId)
      .then((r) => vigente && setItems(r.results))
      .catch(() => vigente && setError(true));
    return () => {
      vigente = false;
    };
  }, [solicitudId]);

  return (
    <section className="rounded-2xl border border-border/80 p-4 sm:p-5 space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-foreground">Movimientos de dinero</h3>
        <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
          <ShieldCheck className="size-3.5" /> Registro inalterable
        </span>
      </div>
      {items === null && !error && (
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin" /> Cargando movimientos…
        </p>
      )}
      {error && <p className="text-xs text-destructive">No se pudieron cargar los movimientos.</p>}
      {items?.length === 0 && (
        <p className="text-xs text-muted-foreground">Sin movimientos registrados.</p>
      )}
      {items && items.length > 0 && (
        <ol className="relative space-y-3 border-l border-border pl-4">
          {items.map((m) => {
            const tipo = TIPO[m.tipo] ?? { label: m.tipo, tono: "bg-muted-foreground" };
            const extra = resumenDetalle(m);
            return (
              <li key={m.id} className="relative">
                <span
                  className={cn(
                    "absolute -left-[21px] top-1.5 size-2.5 rounded-full ring-2 ring-background",
                    tipo.tono,
                  )}
                />
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <span className="text-sm font-medium text-foreground">{tipo.label}</span>
                  <span className="text-sm font-semibold tabular">
                    {formatCOP(Number(m.monto))}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">
                  {formatFechaSolicitud(m.ocurrido_en)} · {m.actor_nombre}
                  {m.detalle.reconstruido ? " · reconstruido del historial" : ""}
                </p>
                {extra && <p className="mt-0.5 text-xs text-foreground/80">{extra}</p>}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
