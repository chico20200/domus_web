// src/api/creditos.types.ts
// Los valores del enum estado_credito de la base
// "rechazado" (E9-T2, migración 032) es final: una solicitud que no se aprobó
export type EstadoCredito = "pendiente" | "activo" | "pagado" | "vencido" | "rechazado"

/** Cuotas vencidas sin pagar, calculadas al leer el crédito (T13). null si está al día */
export interface MoraCredito {
  cuotas_vencidas: number
  monto_vencido: number
  /** Vencimiento de la cuota atrasada más antigua */
  desde: string
}

export interface Credito {
  id: string
  /** 1, 2, 3… dentro de la caja, en el orden de solicitud. Lo pone la base (007) */
  numero: number
  caja_id: string
  socio_id: string
  monto_solicitado: number
  tasa_interes: number
  plazo_meses: number
  monto_total: number
  cuota_mensual: number
  saldo_pendiente: number
  estado: EstadoCredito
  mora?: MoraCredito | null
  fecha_desembolso?: string | null
  fecha_vencimiento?: string | null
  aprobado_por?: string | null
  /** Ruta de la foto del desembolso (038); null en los créditos aprobados antes */
  comprobante_desembolso?: string | null
  /** Solo en una solicitud rechazada (E9-T2): fecha, quién y por qué */
  rechazado_en?: string | null
  rechazado_por?: string | null
  motivo_rechazo?: string | null
  /** El nombre de quien la rechazó; solo en el detalle, null si ya no comparte la caja */
  rechazado_por_nombre?: string | null
  created_at?: string
  updated_at?: string
  socios?: {
    nombre: string
    apellido: string
    cedula?: string
  }
}

import type { PagoCredito } from "./pagos.types"

// Responses
export interface GetCreditosResponse {
  creditos: Credito[]
}
/** "Mis créditos" del socio (T27): sin ficha vinculada no hay créditos que mostrar */
export interface GetMisCreditosResponse {
  vinculado: boolean
  creditos: Credito[]
}
export interface GetCreditoResponse {
  credito: Credito
  pagos: PagoCredito[]
}

/** Reglas de crédito de la caja (T12; tasa desde la 037). null: sin monto máximo */
export interface ConfigCredito {
  /** Tasa anual (%) de las solicitudes nuevas; 12 por defecto */
  tasa_interes: number
  monto_maximo_credito: number | null
}

export interface GuardarConfigCreditoResponse extends ConfigCredito {
  message: string
}

/** La tasa no se manda: es la de la caja (037) */
export interface CreateCreditoRequest {
  socio_id: string
  monto_solicitado: number
  plazo_meses: number
}

export interface CreateCreditoResponse {
  message: string
  credito: Credito
}

export interface ChangeEstadoResponse {
  message: string
  credito: Credito
}
