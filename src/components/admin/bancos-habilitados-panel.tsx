import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { History, Landmark, Loader2, Pencil, Plus, Search } from "lucide-react";
import {
  actualizarBanco,
  crearBanco,
  listarBancosAdmin,
  listarHistorialBancos,
  type BancoAdmin,
  type CambioBanco,
} from "@/lib/api/bancos";
import { ApiError } from "@/lib/api/errors";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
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

const ACCION_LABEL: Record<string, string> = {
  creacion: "Creado",
  actualizacion: "Editado",
  habilitacion: "Habilitado",
  deshabilitacion: "Deshabilitado",
};

function mensajeError(err: unknown, fallback: string): string {
  return err instanceof ApiError ? err.message : fallback;
}

function formatFecha(iso: string): string {
  return new Date(iso).toLocaleString("es-CO", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

type EditorState = { modo: "crear" } | { modo: "editar"; banco: BancoAdmin } | null;

/**
 * Bancos habilitados para dispersión: el super admin crea, edita, habilita y
 * deshabilita bancos. Solo los habilitados se ofrecen a empresas y empleados;
 * los empleados con un banco deshabilitado no pueden pedir adelantos y su
 * dispersión queda retenida hasta que actualicen la cuenta. Todo queda en el
 * historial con quién y cuándo.
 */
export function BancosHabilitadosPanel() {
  const [bancos, setBancos] = useState<BancoAdmin[]>([]);
  const [historial, setHistorial] = useState<CambioBanco[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busqueda, setBusqueda] = useState("");
  const [editor, setEditor] = useState<EditorState>(null);
  const [confirmar, setConfirmar] = useState<BancoAdmin | null>(null);
  const [guardandoId, setGuardandoId] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    setError(null);
    try {
      const [b, h] = await Promise.all([listarBancosAdmin(), listarHistorialBancos()]);
      setBancos(b);
      setHistorial(h);
    } catch (err) {
      setError(mensajeError(err, "No se pudo cargar el catálogo de bancos."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    if (!q) return bancos;
    return bancos.filter(
      (b) => b.nombre.toLowerCase().includes(q) || (b.codigo ?? "").toLowerCase().includes(q),
    );
  }, [bancos, busqueda]);

  const habilitados = bancos.filter((b) => b.habilitado).length;

  const cambiarEstado = async (banco: BancoAdmin, habilitado: boolean) => {
    setGuardandoId(banco.id);
    try {
      await actualizarBanco(banco.id, { habilitado });
      toast.success(`${banco.nombre} ${habilitado ? "habilitado" : "deshabilitado"}`);
      await cargar();
    } catch (err) {
      toast.error(mensajeError(err, "No se pudo actualizar el banco."));
    } finally {
      setGuardandoId(null);
    }
  };

  const onToggle = (banco: BancoAdmin, habilitado: boolean) => {
    // Deshabilitar afecta a empleados reales: se confirma explicando el efecto.
    if (!habilitado && banco.empleados > 0) {
      setConfirmar(banco);
      return;
    }
    void cambiarEstado(banco, habilitado);
  };

  return (
    <div className="admin-panel-card-flush">
      <div className="admin-card-toolbar flex-wrap gap-3">
        <div>
          <h2 className="admin-section-title text-lg flex items-center gap-2">
            <Landmark className="h-5 w-5" /> Bancos habilitados para dispersión
          </h2>
          <p className="admin-section-subtitle text-sm mt-1">
            Solo los bancos habilitados se ofrecen a empresas y empleados. Si un empleado tiene un
            banco deshabilitado, no puede pedir adelantos y su pago queda retenido hasta que
            actualice su cuenta.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="secondary">
            {habilitados} de {bancos.length} habilitados
          </Badge>
          <Button size="sm" onClick={() => setEditor({ modo: "crear" })}>
            <Plus className="h-4 w-4 mr-1" /> Nuevo banco
          </Button>
        </div>
      </div>

      <div className="px-4 sm:px-6 pb-3">
        <div className="relative max-w-sm">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar por nombre o código…"
            className="pl-9"
          />
        </div>
      </div>

      {error && (
        <p className="mx-4 sm:mx-6 mb-3 text-sm text-destructive rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2">
          {error}
        </p>
      )}

      <div className="admin-table-scroll">
        <table className="admin-table min-w-[40rem]">
          <thead className="admin-table-head">
            <tr>
              <th className="admin-table-th text-left">Banco</th>
              <th className="admin-table-th text-left">Código</th>
              <th className="admin-table-th text-right">Empleados</th>
              <th className="admin-table-th text-left">Estado</th>
              <th className="admin-table-th text-right">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={5} className="admin-table-td text-center text-muted-foreground">
                  <Loader2 className="inline h-4 w-4 animate-spin mr-2" /> Cargando bancos…
                </td>
              </tr>
            ) : filtrados.length === 0 ? (
              <tr>
                <td colSpan={5} className="admin-table-td text-center text-muted-foreground">
                  No hay bancos que coincidan.
                </td>
              </tr>
            ) : (
              filtrados.map((banco) => (
                <tr key={banco.id} className="admin-table-row">
                  <td className="admin-table-td font-medium">{banco.nombre}</td>
                  <td className="admin-table-td font-mono text-sm">
                    {banco.codigo || <span className="text-muted-foreground">—</span>}
                  </td>
                  <td className="admin-table-td text-right tabular-nums">{banco.empleados}</td>
                  <td className="admin-table-td">
                    <div className="flex items-center gap-2">
                      <Switch
                        checked={banco.habilitado}
                        disabled={guardandoId === banco.id}
                        onCheckedChange={(v) => onToggle(banco, v)}
                        aria-label={`${banco.habilitado ? "Deshabilitar" : "Habilitar"} ${banco.nombre}`}
                      />
                      <Badge variant={banco.habilitado ? "default" : "outline"}>
                        {banco.habilitado ? "Habilitado" : "Deshabilitado"}
                      </Badge>
                    </div>
                  </td>
                  <td className="admin-table-td text-right">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setEditor({ modo: "editar", banco })}
                      aria-label={`Editar ${banco.nombre}`}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="border-t border-border px-4 sm:px-6 py-4">
        <h3 className="text-sm font-semibold flex items-center gap-2 mb-3">
          <History className="h-4 w-4" /> Trazabilidad del catálogo
        </h3>
        {historial.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aún no hay cambios registrados.</p>
        ) : (
          <ul className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {historial.map((c) => (
              <li key={c.id} className="rounded-lg border border-border px-3 py-2 text-sm">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <Badge variant="outline">{ACCION_LABEL[c.accion] ?? c.accion}</Badge>
                  <span className="font-medium">{c.banco_nombre}</span>
                  <span className="text-muted-foreground">
                    por {c.actor_nombre || "—"} · {formatFecha(c.created_at)}
                  </span>
                </div>
                {c.accion !== "creacion" && c.cambios.length > 0 && (
                  <p className="mt-1 text-muted-foreground">
                    {c.cambios
                      .map((x) => `${x.etiqueta}: ${x.valor_anterior || "—"} → ${x.valor_nuevo}`)
                      .join(" · ")}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <BancoEditorDialog
        estado={editor}
        onClose={() => setEditor(null)}
        onSaved={async () => {
          setEditor(null);
          await cargar();
        }}
      />

      <AlertDialog open={confirmar !== null} onOpenChange={(open) => !open && setConfirmar(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Deshabilitar {confirmar?.nombre}?</AlertDialogTitle>
            <AlertDialogDescription>
              {confirmar?.empleados} empleado(s) tienen su cuenta en este banco. Desde ahora no
              podrán solicitar adelantos hasta que cambien su banco y número de cuenta, y sus
              solicitudes pendientes de pago quedarán retenidas en la dispersión.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (confirmar) void cambiarEstado(confirmar, false);
                setConfirmar(null);
              }}
            >
              Deshabilitar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function BancoEditorDialog({
  estado,
  onClose,
  onSaved,
}: {
  estado: EditorState;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [nombre, setNombre] = useState("");
  const [codigo, setCodigo] = useState("");
  const [habilitado, setHabilitado] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
    if (estado?.modo === "editar") {
      setNombre(estado.banco.nombre);
      setCodigo(estado.banco.codigo ?? "");
      setHabilitado(estado.banco.habilitado);
    } else {
      setNombre("");
      setCodigo("");
      setHabilitado(true);
    }
  }, [estado]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const n = nombre.trim();
    const c = codigo.trim();
    if (!n) {
      setError("El nombre es obligatorio.");
      return;
    }
    setGuardando(true);
    setError(null);
    try {
      if (estado?.modo === "editar") {
        await actualizarBanco(estado.banco.id, { nombre: n, codigo: c || null });
        toast.success("Banco actualizado");
      } else {
        await crearBanco({ nombre: n, codigo: c || null, habilitado });
        toast.success("Banco creado");
      }
      await onSaved();
    } catch (err) {
      setError(mensajeError(err, "No se pudo guardar el banco."));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Dialog open={estado !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{estado?.modo === "editar" ? "Editar banco" : "Nuevo banco"}</DialogTitle>
            <DialogDescription>
              El código es el código ACH/compensación que usa el archivo de dispersión. Es opcional
              (las llaves, por ejemplo, no tienen código).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="banco-nombre">Nombre</Label>
            <Input
              id="banco-nombre"
              value={nombre}
              maxLength={100}
              onChange={(e) => setNombre(e.target.value)}
              placeholder="Ej.: Bancolombia"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="banco-codigo">Código (opcional)</Label>
            <Input
              id="banco-codigo"
              value={codigo}
              maxLength={20}
              onChange={(e) => setCodigo(e.target.value)}
              placeholder="Ej.: 007 — vacío si no aplica"
            />
          </div>
          {estado?.modo === "crear" && (
            <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2">
              <Label htmlFor="banco-habilitado">Habilitado para dispersión</Label>
              <Switch id="banco-habilitado" checked={habilitado} onCheckedChange={setHabilitado} />
            </div>
          )}
          {error && (
            <p className="text-sm text-destructive rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={guardando}>
              Cancelar
            </Button>
            <Button type="submit" disabled={guardando}>
              {guardando && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}
              Guardar
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
