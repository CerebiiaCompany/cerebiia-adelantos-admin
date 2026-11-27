import { useEffect, useState } from "react";
import { formatFechaSolicitud } from "@/lib/cuotas-adelanto";
import { toast } from "sonner";
import { AlertTriangle, Loader2, Search } from "lucide-react";
import {
  getColaDispersion,
  reportarPagoFallido,
  type FilaDispersionApi,
} from "@/lib/api/dispersion";
import { ApiError } from "@/lib/api/errors";
import { formatCOP } from "@/lib/admin-store";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const MOTIVOS_RAPIDOS = [
  "Cuenta inexistente",
  "Cuenta cancelada o inactiva",
  "El documento no coincide con el titular de la cuenta",
  "Cuenta embargada o bloqueada",
  "Tipo de cuenta incorrecto",
];

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Si se abre desde una fila, se precarga la búsqueda con ese documento. */
  documentoInicial?: string;
  solicitudIdInicial?: string;
  onDone: () => void;
};

/**
 * Pago rebotado por el banco: busca la solicitud (aprobada o pagada) por documento,
 * la pasa a "rechazado" con motivo, devuelve el cupo y notifica al empleado.
 */
export function PagoRebotadoDialog({
  open,
  onOpenChange,
  documentoInicial,
  solicitudIdInicial,
  onDone,
}: Props) {
  const [documento, setDocumento] = useState("");
  const [resultados, setResultados] = useState<FilaDispersionApi[] | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [seleccion, setSeleccion] = useState<string | null>(null);
  const [motivo, setMotivo] = useState("");
  const [guardando, setGuardando] = useState(false);

  const buscar = async (doc: string, preseleccion?: string) => {
    const valor = doc.trim();
    if (!valor) return;
    setBuscando(true);
    setSeleccion(null);
    try {
      const cola = await getColaDispersion({ grupo: "transferidas", documento: valor });
      setResultados(cola.results);
      const unica = cola.results.length === 1 ? cola.results[0].solicitud_id : null;
      setSeleccion(
        preseleccion && cola.results.some((f) => f.solicitud_id === preseleccion)
          ? preseleccion
          : unica,
      );
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "No se pudo buscar la solicitud.");
    } finally {
      setBuscando(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    setMotivo("");
    setResultados(null);
    setSeleccion(null);
    setDocumento(documentoInicial ?? "");
    if (documentoInicial) void buscar(documentoInicial, solicitudIdInicial);
  }, [open, documentoInicial, solicitudIdInicial]);

  const confirmar = async () => {
    if (!seleccion || motivo.trim().length < 5) return;
    setGuardando(true);
    try {
      await reportarPagoFallido(seleccion, motivo.trim());
      toast.success("Adelanto rechazado por pago rebotado.", {
        description: "Se devolvió el cupo y se notificó al empleado para revisar sus datos.",
      });
      onOpenChange(false);
      onDone();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "No se pudo registrar el rebote.");
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !guardando && onOpenChange(v)}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AlertTriangle className="size-5 text-destructive" />
            Reportar pago rebotado
          </DialogTitle>
          <DialogDescription>
            Busca la solicitud por número de documento. Quedará rechazada con el motivo, el valor
            vuelve al cupo del empleado y se le notifica para que revise su información personal y
            bancaria.
          </DialogDescription>
        </DialogHeader>

        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void buscar(documento);
          }}
        >
          <Input
            value={documento}
            onChange={(e) => setDocumento(e.target.value)}
            placeholder="Número de documento"
            inputMode="numeric"
            autoFocus
          />
          <Button type="submit" variant="outline" disabled={buscando || !documento.trim()}>
            {buscando ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />}
            Buscar
          </Button>
        </form>

        {resultados && resultados.length === 0 && (
          <p className="text-sm text-muted-foreground">
            No hay adelantos aprobados o pagados para ese documento.
          </p>
        )}

        {resultados && resultados.length > 0 && (
          <div className="max-h-56 space-y-2 overflow-y-auto">
            {resultados.map((f) => (
              <button
                key={f.solicitud_id}
                type="button"
                onClick={() => setSeleccion(f.solicitud_id)}
                className={cn(
                  "w-full rounded-lg border px-3 py-2 text-left text-sm transition-colors",
                  seleccion === f.solicitud_id
                    ? "border-destructive bg-destructive/5"
                    : "border-border hover:bg-muted/40",
                )}
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="font-medium">{f.empleado_nombre}</span>
                  <span className="tabular font-semibold">
                    {formatCOP(Number(f.monto_a_transferir))}
                  </span>
                </div>
                <div className="text-xs text-muted-foreground">
                  {f.empleado_tipo_documento.toUpperCase()} {f.empleado_documento} ·{" "}
                  {f.empresa_nombre} · {f.banco_nombre} {f.tipo_cuenta} {f.numero_cuenta} ·{" "}
                  Solicitado el {formatFechaSolicitud(f.created_at)}
                  {f.pagado_en
                    ? ` · Pagado el ${formatFechaSolicitud(f.pagado_en)}`
                    : " · Aprobado"}
                </div>
              </button>
            ))}
          </div>
        )}

        {seleccion && (
          <div className="space-y-2">
            <Label htmlFor="motivo-rebote">Motivo del rechazo (lo verá el empleado)</Label>
            <div className="flex flex-wrap gap-1.5">
              {MOTIVOS_RAPIDOS.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMotivo(m)}
                  className={cn(
                    "rounded-full border px-2.5 py-1 text-xs",
                    motivo === m ? "border-destructive text-destructive" : "border-border",
                  )}
                >
                  {m}
                </button>
              ))}
            </div>
            <Textarea
              id="motivo-rebote"
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              placeholder="Ej.: El banco devolvió la transferencia: cuenta inexistente."
              rows={3}
            />
          </div>
        )}

        <DialogFooter>
          <Button
            type="button"
            variant="ghost"
            disabled={guardando}
            onClick={() => onOpenChange(false)}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={!seleccion || motivo.trim().length < 5 || guardando}
            onClick={() => void confirmar()}
          >
            {guardando && <Loader2 className="size-4 animate-spin" />}
            Rechazar y notificar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
