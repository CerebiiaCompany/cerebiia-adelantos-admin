import { apiRequest } from "./client";

/**
 * Liberación de cupo a crédito y control de cobro a empresas.
 *
 * Periodo = mes de la fecha de corte (YYYY-MM). Vence `plazo_pago_dias` después
 * del cierre del mes; la mora se cuenta desde el vencimiento.
 */
const BASE = "/admin/liberacion-cupo";

export type PoliticaLiberacionApi = {
  empresa_id: string;
  liberacion_automatica: boolean;
  dia_liberacion: number;
  plazo_pago_dias: number;
  dias_gracia_pago: number;
  /** Tope de TODO lo que la empresa puede deber (incluye el mes en curso); null = sin límite. */
  limite_credito: string | null;
  /** En mora (vencido + gracia) sus empleados no pueden pedir adelantos nuevos. */
  bloquear_adelantos_en_mora: boolean;
  /** Corte de cartera inicial (YYYY-MM-01): lo anterior se da por saldado. */
  cobro_desde: string | null;
  updated_at: string | null;
};

export type EstadoCarteraApi = "al_dia" | "por_vencer" | "en_gracia" | "en_mora";

export type EstadoPeriodoCobroApi =
  | "en_curso"
  | "por_vencer"
  | "en_gracia"
  | "en_mora"
  | "pagado"
  | "pagado_tarde"
  | "saldado_inicial";

export type ComportamientoPagoApi = {
  periodos_pagados: number;
  a_tiempo: number;
  tarde: number;
  /** Negativo = paga antes del vencimiento. */
  promedio_dias_vs_vencimiento: string | null;
  max_dias_retraso: number;
};

export type AlertaCobroApi = {
  periodo: string;
  tipo: "por_vencer" | "vencido" | "en_mora";
  monto_pendiente: string;
  fecha_vencimiento: string;
  fecha_limite_gracia: string;
  dias: number;
  /** "saldo" = lo que faltó de un pago incompleto. */
  concepto?: "periodo" | "saldo";
};

export type EstadoLiberacionEmpresaApi = {
  empresa_id: string;
  empresa_nombre: string;
  politica: PoliticaLiberacionApi;
  estado_cartera: EstadoCarteraApi;
  dias_mora: number;
  periodo_impago_mas_antiguo: string | null;
  vencimiento_impago_mas_antiguo: string | null;
  corte_impago_mas_antiguo: string | null;
  monto_vencido: string;
  cuotas_vencidas: number;
  monto_por_cobrar: string;
  ultimo_pago_en: string | null;
  cuotas_retenidas: number;
  monto_retenido: string;
  exposicion_credito: string;
  /** Todo lo que debe hoy: meses sin pagar, mes en curso, solicitudes por enviar y saldo. */
  deuda_total: string;
  credito_disponible: string | null;
  liberacion_permitida: boolean;
  motivo_bloqueo: string | null;
  proxima_liberacion: string | null;
  comportamiento: ComportamientoPagoApi;
  alertas: AlertaCobroApi[];
  /** Empresa en mora con bloqueo activo: sus empleados no pueden pedir adelantos. */
  adelantos_suspendidos: boolean;
};

export type ResultadoLiberacionApi = {
  empresa_id: string;
  resultado:
    | "liberada"
    | "liberada_parcial"
    | "limitada_credito"
    | "bloqueada_mora"
    | "sin_pendientes"
    | "no_corresponde"
    | "error";
  cuotas: number;
  monto: string;
  dias_mora: number;
  motivo: string | null;
  cuotas_retenidas: number;
  monto_retenido: string;
};

export type LiberacionCupoApi = {
  id: string;
  empresa_id: string;
  empresa_nombre: string;
  periodo: string;
  tipo: "automatica" | "pago_empresa";
  resultado: "liberada" | "bloqueada_mora" | "limitada_credito";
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
  pago_monto_esperado?: string | null;
  pago_monto_recibido?: string | null;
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

export type PagoEmpresaApi = {
  id: string;
  periodo: string;
  pago_fecha: string | null;
  monto_esperado: string | null;
  monto_recibido: string | null;
  referencia: string | null;
  nota: string | null;
  cuotas: number;
  registrado_por_nombre: string | null;
  registrado_en: string | null;
};

export type PeriodoCobroApi = {
  periodo: string;
  estado: EstadoPeriodoCobroApi;
  fecha_cierre: string;
  fecha_vencimiento: string;
  fecha_limite_gracia: string;
  cuotas: number;
  cuotas_pagadas: number;
  empleados: number;
  capital: string;
  comision: string;
  total: string;
  monto_pagado: string;
  pendiente: string;
  primer_pago: string | null;
  ultimo_pago: string | null;
  dias_para_vencer: number | null;
  dias_mora: number;
  /** Negativo = pagó antes del vencimiento; positivo = días de retraso. */
  dias_pago_vs_vencimiento: number | null;
  liberado_a_credito_en: string | null;
  pagos: PagoEmpresaApi[];
};

export type ControlCobroEmpresaApi = {
  empresa_id: string;
  empresa_nombre: string;
  politica: PoliticaLiberacionApi;
  estado_cartera: EstadoCarteraApi;
  dias_mora: number;
  monto_vencido: string;
  monto_por_cobrar: string;
  comportamiento: ComportamientoPagoApi;
  periodos: PeriodoCobroApi[];
  pagos_sin_periodo: PagoEmpresaApi[];
  saldo_pendiente: string;
  saldo_a_favor: string;
};

export type CarteraEmpresaApi = {
  empresa_id: string;
  empresa_nombre: string;
  empresa_nit: string;
  /** false = suspendida, pero todavía debe dinero. */
  empresa_activa: boolean;
  liberacion_automatica: boolean;
  estado_cartera: EstadoCarteraApi;
  dias_mora: number;
  periodo_impago_mas_antiguo: string | null;
  vencimiento_impago_mas_antiguo: string | null;
  monto_vencido: string;
  monto_por_cobrar: string;
  exposicion_credito: string;
  /** Todo lo que debe hoy: meses sin pagar, mes en curso, solicitudes por enviar y saldo. */
  deuda_total: string;
  limite_credito: string | null;
  ultimo_pago_en: string | null;
  promedio_dias_vs_vencimiento: string | null;
  adelantos_suspendidos: boolean;
  saldo_pendiente: string;
  saldo_a_favor: string;
};

export type SaludLiberacionApi = {
  estado: "ok" | "atrasada" | "sin_ejecuciones";
  mensaje: string;
  ultima_ejecucion: {
    id: string;
    origen: string;
    iniciado_en: string;
    finalizado_en: string | null;
    empresas_evaluadas: number;
    liberadas: number;
    bloqueadas: number;
    limitadas: number;
    errores: number;
    alertas_enviadas: number;
    detalle_error: string | null;
  } | null;
};

export type ActualizarPoliticaPayload = {
  liberacion_automatica: boolean;
  dia_liberacion: number;
  plazo_pago_dias: number;
  dias_gracia_pago: number;
  limite_credito: string | null;
  bloquear_adelantos_en_mora: boolean;
  cobro_desde: string | null;
};

export function getEstadoLiberacion(empresaId: string) {
  return apiRequest<EstadoLiberacionEmpresaApi>(`${BASE}/empresas/${empresaId}/`, { auth: true });
}

export function actualizarPoliticaLiberacion(
  empresaId: string,
  payload: ActualizarPoliticaPayload,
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

export function getControlCobroEmpresa(empresaId: string) {
  return apiRequest<ControlCobroEmpresaApi>(`${BASE}/empresas/${empresaId}/periodos/`, {
    auth: true,
  });
}

export function getCarteraEmpresas(estado?: EstadoCarteraApi) {
  const qs = estado ? `?estado=${estado}` : "";
  return apiRequest<CarteraEmpresaApi[]>(`${BASE}/cartera/${qs}`, { auth: true });
}

export function getSaludLiberacion() {
  return apiRequest<SaludLiberacionApi>(`${BASE}/salud/`, { auth: true });
}

export const ESTADO_CARTERA_LABEL: Record<EstadoCarteraApi, string> = {
  al_dia: "Al día",
  por_vencer: "Por vencer",
  en_gracia: "Vencido (en gracia)",
  en_mora: "En mora",
};

export const ESTADO_CARTERA_CLASSES: Record<EstadoCarteraApi, string> = {
  al_dia: "border-success/30 bg-success/10 text-success",
  por_vencer: "border-sky-300/60 bg-sky-50 text-sky-700",
  en_gracia: "border-amber-300/60 bg-amber-50 text-amber-700",
  en_mora: "border-destructive/30 bg-destructive/10 text-destructive",
};

export const ESTADO_PERIODO_LABEL: Record<EstadoPeriodoCobroApi, string> = {
  en_curso: "Mes en curso",
  por_vencer: "Por vencer",
  en_gracia: "Vencido (en gracia)",
  en_mora: "En mora",
  pagado: "Pagado a tiempo",
  pagado_tarde: "Pagado tarde",
  saldado_inicial: "Saldado (antes del control)",
};

export const ESTADO_PERIODO_CLASSES: Record<EstadoPeriodoCobroApi, string> = {
  en_curso: "border-border bg-muted/50 text-muted-foreground",
  por_vencer: "border-sky-300/60 bg-sky-50 text-sky-700",
  en_gracia: "border-amber-300/60 bg-amber-50 text-amber-700",
  en_mora: "border-destructive/30 bg-destructive/10 text-destructive",
  pagado: "border-success/30 bg-success/10 text-success",
  pagado_tarde: "border-amber-300/60 bg-amber-50 text-amber-800",
  saldado_inicial: "border-border bg-muted/50 text-muted-foreground",
};

export type CambioPoliticaApi = {
  id: string;
  cambiado_por_nombre: string;
  created_at: string;
  cambios: { campo: string; etiqueta: string; antes: string; despues: string }[];
};

/** Historial (inmutable) de cambios de condiciones de cobro de la empresa. */
export function getCambiosPolitica(empresaId: string) {
  return apiRequest<CambioPoliticaApi[]>(`${BASE}/empresas/${empresaId}/cambios/`, {
    auth: true,
  });
}

export type RecordatorioCobroApi = {
  id: string;
  concepto: "periodo" | "saldo";
  periodo: string;
  monto: string;
  /** Separados por coma, como salieron en ese envío. */
  destinatarios: string;
  asunto: string;
  estado: "enviando" | "enviado" | "fallido";
  error: string | null;
  created_at: string;
  enviado_en: string | null;
};

export type RecordatoriosEmpresaApi = {
  /** false = falta configurar Brevo en el servidor: no sale ningún correo. */
  configurado: boolean;
  /** Correo con el que la empresa entra al portal. */
  correo_ingreso: string;
  /** Hasta 3; vacío = los recordatorios llegan al correo de ingreso. */
  correos_cobro: string[];
  recordatorios: RecordatorioCobroApi[];
};

/** Correos de cobro enviados a la empresa. */
export function getRecordatoriosCobro(empresaId: string) {
  return apiRequest<RecordatoriosEmpresaApi>(`${BASE}/empresas/${empresaId}/recordatorios/`, {
    auth: true,
  });
}

export function actualizarCorreosCobro(empresaId: string, correos: string[]) {
  return apiRequest<RecordatoriosEmpresaApi>(`${BASE}/empresas/${empresaId}/recordatorios/`, {
    method: "PUT",
    auth: true,
    body: JSON.stringify({ correos }),
  });
}

export type TipoMovimientoSaldoApi = "diferencia_pago" | "abono" | "condonacion" | "devolucion";

export type MovimientoSaldoApi = {
  id: string;
  tipo: TipoMovimientoSaldoApi;
  etiqueta: string;
  /** + la empresa debe más; - debe menos / saldo a favor. */
  monto: string;
  saldo_anterior: string;
  saldo_resultante: string;
  fecha: string;
  periodo: string | null;
  referencia: string | null;
  nota: string | null;
  registrado_por_nombre: string;
  created_at: string;
};

export type SaldoEmpresaApi = {
  empresa_id: string;
  /** + la empresa debe; - saldo a favor de la empresa. */
  saldo: string;
  saldo_pendiente: string;
  saldo_a_favor: string;
  movimientos: MovimientoSaldoApi[];
};

export type RegistrarMovimientoSaldoPayload = {
  tipo: "abono" | "condonacion" | "devolucion";
  monto: string;
  fecha: string;
  referencia?: string;
  nota?: string;
};

/** Saldo corriente de la empresa (pagos parciales, abonos, saldo a favor). */
export function getSaldoEmpresa(empresaId: string) {
  return apiRequest<SaldoEmpresaApi>(`${BASE}/empresas/${empresaId}/saldo/`, { auth: true });
}

export function registrarMovimientoSaldo(
  empresaId: string,
  payload: RegistrarMovimientoSaldoPayload,
) {
  return apiRequest<SaldoEmpresaApi>(`${BASE}/empresas/${empresaId}/saldo/`, {
    method: "POST",
    auth: true,
    body: JSON.stringify(payload),
  });
}
