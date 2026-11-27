import { apiRequest } from "./client";

/** Política de liberación de cupo por empresa (crédito con días de gracia). */
const BASE = "/admin/liberacion-cupo";

export type PoliticaLiberacionApi = {
  empresa_id: string;
  liberacion_automatica: boolean;
  dia_liberacion: number;
  dias_gracia_pago: number;
  updated_at: string | null;
};

export type EstadoLiberacionEmpresaApi = {
  empresa_id: string;
  empresa_nombre: string;
  politica: PoliticaLiberacionApi;
  dias_mora: number;
  corte_impago_mas_antiguo: string | null;
  monto_vencido: string;
  cuotas_vencidas: number;
  ultimo_pago_en: string | null;
  cuotas_retenidas: number;
  monto_retenido: string;
  liberacion_permitida: boolean;
  motivo_bloqueo: string | null;
  proxima_liberacion: string | null;
};

export type ResultadoLiberacionApi = {
  empresa_id: string;
  resultado: "liberada" | "bloqueada_mora" | "sin_pendientes" | "no_corresponde" | "error";
  cuotas: number;
  monto: string;
  dias_mora: number;
  motivo: string | null;
};

export type LiberacionCupoApi = {
  id: string;
  empresa_id: string;
  empresa_nombre: string;
  periodo: string;
  tipo: "automatica" | "pago_empresa";
  resultado: "liberada" | "bloqueada_mora";
  cuotas: number;
  empleados: number;
  monto: string;
  dias_mora: number;
  motivo: string | null;
  ejecutado_por_nombre: string;
  pago_fecha: string | null;
  pago_registrado_en: string | null;
  pago_registrado_por_nombre: string | null;
  pago_referencia: string | null;
  ultima_verificacion_en: string | null;
  resuelto_en: string | null;
  created_at: string;
};

export type HistorialLiberacionesApi = {
  count: number;
  page: number;
  page_size: number;
  results: LiberacionCupoApi[];
};

export function getEstadoLiberacion(empresaId: string) {
  return apiRequest<EstadoLiberacionEmpresaApi>(`${BASE}/empresas/${empresaId}/`, { auth: true });
}

export function actualizarPoliticaLiberacion(
  empresaId: string,
  payload: Pick<
    PoliticaLiberacionApi,
    "liberacion_automatica" | "dia_liberacion" | "dias_gracia_pago"
  >,
) {
  return apiRequest<EstadoLiberacionEmpresaApi>(`${BASE}/empresas/${empresaId}/`, {
    method: "PUT",
    auth: true,
    body: JSON.stringify(payload),
  });
}

export function ejecutarLiberacion(empresaId: string) {
  return apiRequest<ResultadoLiberacionApi>(`${BASE}/empresas/${empresaId}/ejecutar/`, {
    method: "POST",
    auth: true,
  });
}

export function getHistorialLiberaciones(empresaId: string, page = 1, pageSize = 20) {
  return apiRequest<HistorialLiberacionesApi>(
    `${BASE}/historial/?empresa_id=${empresaId}&page=${page}&page_size=${pageSize}`,
    { auth: true },
  );
}
