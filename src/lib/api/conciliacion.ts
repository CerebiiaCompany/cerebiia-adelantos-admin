import { apiRequest } from "./client";

/** Conciliación diaria de la cartera y bitácora de dinero por solicitud. */

export type EstadoConciliacion = "ok" | "seguimiento" | "alertas" | "critico";
export type SeveridadHallazgo = "critica" | "alta" | "media";

export type HallazgoApi = {
  codigo: string;
  severidad: SeveridadHallazgo;
  titulo: string;
  explicacion: string;
  cantidad: number;
  monto: string;
  ejemplos: Record<string, unknown>[];
};

export type EmpresaCarteraApi = {
  empresa_id: string;
  empresa_nombre: string;
  activa: boolean;
  desembolsado: string;
  en_transito: string;
  cobrado: string;
  pendiente: string;
  vencido: string;
  ultimo_pago_empresa: string | null;
};

export type ConciliacionApi = {
  fecha: string;
  ejecutado_en: string;
  estado: EstadoConciliacion;
  totales: Record<"desembolsado" | "en_transito" | "cobrado" | "pendiente" | "vencido", string>;
  empresas: EmpresaCarteraApi[];
  hallazgos: HallazgoApi[];
};

export type ConciliacionDiaApi = {
  fecha: string;
  estado: EstadoConciliacion;
  criticos: number;
  alertas: number;
  seguimiento: number;
};

export type ConciliacionResponse = {
  ultima: ConciliacionApi | null;
  historial: ConciliacionDiaApi[];
};

export type MovimientoDineroApi = {
  id: string;
  tipo: string;
  ocurrido_en: string;
  monto: string;
  estado_anterior: string | null;
  estado_nuevo: string | null;
  actor_nombre: string;
  lote_id: string | null;
  detalle: Record<string, unknown>;
};

export function getConciliacion() {
  return apiRequest<ConciliacionResponse>("/admin/conciliacion/", { auth: true });
}

export function ejecutarConciliacion() {
  return apiRequest<ConciliacionApi>("/admin/conciliacion/ejecutar/", {
    method: "POST",
    auth: true,
  });
}

export function getMovimientosSolicitud(solicitudId: string) {
  return apiRequest<{ results: MovimientoDineroApi[] }>(
    `/admin/solicitudes/${solicitudId}/movimientos/`,
    { auth: true },
  );
}
