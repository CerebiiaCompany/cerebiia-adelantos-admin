import { cn } from "@/lib/utils";

type Props = {
  /** Momento de la última carga exitosa; null mientras no ha cargado nada. */
  lastUpdated: Date | null;
  /** true si el último refresco automático falló. */
  failed?: boolean;
  className?: string;
};

function hora(d: Date): string {
  return d.toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

/** Indica que la página se actualiza sola y cuándo fue la última vez. */
export function AutoRefreshIndicator({ lastUpdated, failed = false, className }: Props) {
  return (
    <span
      className={cn("inline-flex items-center gap-2 text-xs text-muted-foreground", className)}
      aria-live="polite"
      title="La información se actualiza sola cada 15 segundos"
    >
      <span className="relative flex size-2">
        {!failed && (
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-500 opacity-60" />
        )}
        <span
          className={cn(
            "relative inline-flex size-2 rounded-full",
            failed ? "bg-amber-500" : "bg-emerald-500",
          )}
        />
      </span>
      {failed
        ? "Sin conexión, reintentando…"
        : lastUpdated
          ? `En vivo · actualizado ${hora(lastUpdated)}`
          : "En vivo"}
    </span>
  );
}
