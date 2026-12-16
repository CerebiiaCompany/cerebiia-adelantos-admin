import { apiRequest } from "./client";

/** Banco del catálogo de dispersión (vista super admin). */
export interface BancoAdmin {
  id: string;
  nombre: string;
  /** Código ACH/compensación. `null` si el destino no tiene (p. ej. llaves). */
  codigo: string | null;
  /** Si hoy se le puede enviar dinero. */
  habilitado: boolean;
  /** Empleados que tienen su cuenta en este banco. */
  empleados: number;
  created_at: string;
  updated_at: string;
}

export interface CambioBanco {
  id: string;
  banco_id: string;
  banco_nombre: string;
  /** creacion | actualizacion | habilitacion | deshabilitacion */
  accion: string;
  cambios: { campo: string; etiqueta: string; valor_anterior: string; valor_nuevo: string }[];
  actor_nombre: string;
  created_at: string;
}

export interface GuardarBancoPayload {
  nombre?: string;
  /** Cadena vacía o `null` = sin código. */
  codigo?: string | null;
  habilitado?: boolean;
}

const BASE = "/empleados/admin/bancos/";

export function listarBancosAdmin() {
  return apiRequest<BancoAdmin[]>(BASE, { auth: true });
}

export function crearBanco(
  payload: Required<Pick<GuardarBancoPayload, "nombre">> & GuardarBancoPayload,
) {
  return apiRequest<BancoAdmin>(BASE, {
    method: "POST",
    auth: true,
    body: JSON.stringify(payload),
  });
}

export function actualizarBanco(bancoId: string, payload: GuardarBancoPayload) {
  return apiRequest<BancoAdmin>(`${BASE}${encodeURIComponent(bancoId)}/`, {
    method: "PATCH",
    auth: true,
    body: JSON.stringify(payload),
  });
}

export function listarHistorialBancos(bancoId?: string) {
  const query = bancoId ? `?banco_id=${encodeURIComponent(bancoId)}` : "";
  return apiRequest<CambioBanco[]>(`${BASE}historial/${query}`, { auth: true });
}
