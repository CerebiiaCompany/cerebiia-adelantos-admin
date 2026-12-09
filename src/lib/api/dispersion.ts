import { apiDownload, apiRequest } from "./client";
import type { SolicitudAdelantoApi } from "./types";

/** Dispersión masiva de adelantos: exporte al banco → pagado / pago fallido. */
const BASE = "/admin/dispersion";

export type GrupoDispersion = "por_pagar" | "enviadas" | "pagadas" | "transferidas";

export type FilaDispersionApi = {
  solicitud_id: string;
  estado: "solicitado" | "en_revision" | "aprobado" | "pagado" | "rechazado";
  monto: string;
  monto_a_transferir: string;
  created_at: string;
  exportado_en: string | null;
  pagado_en: string | null;
  pago_fallido_en: string | null;
  motivo_rechazo: string | null;
  empleado_id: string;
  empleado_nombre: string;
  empleado_tipo_documento: string;
  empleado_documento: string;
  empleado_email: string;
  empleado_celular: string;
  banco_nombre: string;
  banco_codigo: string;
  /** false = banco deshabilitado: el pago queda retenido hasta que el empleado cambie su cuenta. */
  banco_habilitado: boolean;
  tipo_cuenta: string;
  numero_cuenta: string;
  empresa_id: string;
  empresa_nombre: string;
  empresa_nit: string;
};

export type ColaDispersionApi = {
  total: number;
  monto_total: string;
  truncado: boolean;
  results: FilaDispersionApi[];
};

export type ConfirmarPagosApi = {
  pagadas: string[];
  omitidas: { solicitud_id: string; estado: string | null; razon: string }[];
  monto_total: string;
};

export type ColaDispersionParams = {
  grupo: GrupoDispersion;
  empresa_id?: string;
  documento?: string;
};

function query(params: Record<string, string | undefined>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) q.set(k, v);
  const s = q.toString();
  return s ? `?${s}` : "";
}

export function getColaDispersion(params: ColaDispersionParams) {
  return apiRequest<ColaDispersionApi>(`${BASE}/cola/${query(params)}`, { auth: true });
}

function guardarArchivo(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Descarga el Excel del lote; las solicitudes quedan en estado "aprobado" (enviadas). */
export async function exportarDispersion(solicitudIds: string[]) {
  const { blob, filename } = await apiDownload(`${BASE}/exportar/`, {
    method: "POST",
    auth: true,
    body: JSON.stringify({ solicitud_ids: solicitudIds }),
  });
  const name = filename ?? `dispersion_adelantos_${new Date().toISOString().slice(0, 10)}.xlsx`;
  guardarArchivo(blob, name);
  return name;
}

/**
 * Copia del Excel de solicitudes YA enviadas al banco (no cambia estados).
 * El archivo sale marcado "COPIA": no debe volver a enviarse al banco.
 */
export async function descargarCopiaLote(solicitudIds: string[]) {
  const { blob, filename } = await apiDownload(`${BASE}/copia/`, {
    method: "POST",
    auth: true,
    body: JSON.stringify({ solicitud_ids: solicitudIds }),
  });
  const name =
    filename ?? `COPIA_NO_REENVIAR_dispersion_${new Date().toISOString().slice(0, 10)}.xlsx`;
  guardarArchivo(blob, name);
  return name;
}

export function confirmarPagos(solicitudIds: string[]) {
  return apiRequest<ConfirmarPagosApi>(`${BASE}/confirmar-pagos/`, {
    method: "POST",
    auth: true,
    body: JSON.stringify({ solicitud_ids: solicitudIds }),
  });
}

export function reportarPagoFallido(solicitudId: string, motivo: string) {
  return apiRequest<SolicitudAdelantoApi>(`${BASE}/solicitudes/${solicitudId}/pago-fallido/`, {
    method: "POST",
    auth: true,
    body: JSON.stringify({ motivo }),
  });
}
