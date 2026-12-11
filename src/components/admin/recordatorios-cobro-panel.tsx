import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { AlertTriangle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatCOP } from "@/lib/admin-store";
import { ApiError } from "@/lib/api/errors";
import {
  actualizarCorreosCobro,
  getRecordatoriosCobro,
  type RecordatorioCobroApi,
  type RecordatoriosEmpresaApi,
} from "@/lib/api/liberacion-cupo";
import { cn } from "@/lib/utils";

const ESTADO: Record<RecordatorioCobroApi["estado"], { label: string; className: string }> = {
  enviado: { label: "Enviado", className: "text-success" },
  enviando: { label: "Enviando", className: "text-muted-foreground" },
  fallido: { label: "No salió", className: "text-destructive" },
};

function fmtFechaHora(iso: string): string {
  return new Date(iso).toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short" });
}

function fmtPeriodo(periodo: string): string {
  const [anio, mes] = periodo.split("-").map(Number);
  return new Date(anio, mes - 1, 1).toLocaleDateString("es-CO", { month: "long", year: "numeric" });
}

const MAX_CORREOS = 3;

/** Elige hasta 3 correos para los recordatorios; sin ninguno se usa el de ingreso. */
function CorreosCobroForm({
  empresaId,
  data,
  onSaved,
}: {
  empresaId: string;
  data: RecordatoriosEmpresaApi;
  onSaved: (data: RecordatoriosEmpresaApi) => void;
}) {
  const [correos, setCorreos] = useState(() =>
    Array.from({ length: MAX_CORREOS }, (_, i) => data.correos_cobro[i] ?? ""),
  );
  const [saving, setSaving] = useState(false);
  const limpios = correos.map((c) => c.trim()).filter(Boolean);
  const sinCambios = limpios.join() === data.correos_cobro.join();

  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const nuevo = await actualizarCorreosCobro(empresaId, limpios);
      setCorreos(Array.from({ length: MAX_CORREOS }, (_, i) => nuevo.correos_cobro[i] ?? ""));
      onSaved(nuevo);
      toast.success("Correos de cobro guardados");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "No se pudieron guardar los correos.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={guardar} className="rounded-lg border border-border px-3 py-3 space-y-3">
      <div>
        <div className="text-sm font-semibold">¿A quién le llegan los recordatorios?</div>
        <p className="text-xs text-muted-foreground mt-1">
          Escribe hasta {MAX_CORREOS} correos de quienes hacen los pagos. Si no pones ninguno,
          llegan al correo con el que la empresa entra al portal:{" "}
          <strong className="break-all">{data.correo_ingreso}</strong>
        </p>
      </div>
      {correos.map((correo, i) => (
        <div key={i} className="space-y-1">
          <Label htmlFor={`correo-cobro-${i}`} className="text-xs">
            Correo {i + 1}
          </Label>
          <Input
            id={`correo-cobro-${i}`}
            type="email"
            value={correo}
            onChange={(e) => setCorreos(correos.map((c, j) => (j === i ? e.target.value : c)))}
            placeholder="pagos@empresa.com"
            disabled={saving}
          />
        </div>
      ))}
      <Button type="submit" size="sm" disabled={saving || sinCambios}>
        {saving && <Loader2 className="size-4 animate-spin mr-2" />}
        Guardar correos
      </Button>
      <p className="text-xs text-muted-foreground">
        Los recordatorios salen al cerrar el mes, antes de vencer, cada 3 días durante la gracia y
        cada semana en mora, de lunes a viernes.
      </p>
    </form>
  );
}

/** Correos de cobro que ha recibido la empresa y a qué dirección llegan. */
export function RecordatoriosCobroPanel({ empresaId }: { empresaId: string }) {
  const [data, setData] = useState<RecordatoriosEmpresaApi | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelado = false;
    setData(null);
    setError(null);
    getRecordatoriosCobro(empresaId)
      .then((r) => {
        if (!cancelado) setData(r);
      })
      .catch((err) => {
        if (!cancelado)
          setError(err instanceof ApiError ? err.message : "No se pudieron cargar los correos.");
      });
    return () => {
      cancelado = true;
    };
  }, [empresaId]);

  if (error) return <p className="py-6 text-center text-sm text-destructive">{error}</p>;
  if (!data) {
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin inline mr-2" />
        Cargando correos…
      </p>
    );
  }

  return (
    <div className="space-y-4">
      {!data.configurado && (
        <div className="flex gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <AlertTriangle className="size-4 shrink-0 mt-0.5" />
          <span>
            Los recordatorios están apagados: falta configurar Brevo en el servidor. Esta empresa no
            está recibiendo correos de cobro.
          </span>
        </div>
      )}
      <CorreosCobroForm key={empresaId} empresaId={empresaId} data={data} onSaved={setData} />

      {data.recordatorios.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          Todavía no se le ha enviado ningún recordatorio.
        </p>
      ) : (
        <ul className="space-y-2">
          {data.recordatorios.map((r) => (
            <li key={r.id} className="rounded-lg border border-border px-3 py-2 text-xs space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-semibold">
                  {r.concepto === "saldo" ? "Saldo de un pago incompleto" : fmtPeriodo(r.periodo)}
                  {", "}
                  <span className="tabular">{formatCOP(Number(r.monto))}</span>
                </span>
                <span className={cn("font-semibold", ESTADO[r.estado].className)}>
                  {ESTADO[r.estado].label}
                </span>
              </div>
              {r.asunto && <div>{r.asunto}</div>}
              <div className="text-muted-foreground break-all">
                {fmtFechaHora(r.enviado_en ?? r.created_at)}, a {r.destinatarios}
              </div>
              {r.error && <div className="text-destructive break-words">{r.error}</div>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
