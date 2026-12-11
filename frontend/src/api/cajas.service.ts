// src/api/cajas.service.ts
import { apiClient } from "./api.client"
import type {
  Caja,
  GetMisCajasResponse,
  CreateCajaRequest,
  CreateCajaResponse,
  UnirseResponse,
  RequisitosEliminarCaja,
} from "./cajas.types"
import type { FotoResponse } from "./profile.types"

export const cajasService = {
  async getMisCajas(): Promise<GetMisCajasResponse> {
    return apiClient.get<GetMisCajasResponse>("/cajas/mis-cajas")
  },

  async crear(data: CreateCajaRequest): Promise<CreateCajaResponse> {
    return apiClient.post<CreateCajaResponse>("/cajas", data)
  },

  /**
   * Cambia el nombre, la descripción o los dos (E9-T9): solo el coordinador. Se envía solo
   * lo que cambió; el backend y la base revisan cada dato con las reglas del asistente
   */
  actualizar(
    cajaId: string,
    datos: { nombre?: string; descripcion?: string },
  ): Promise<{ message: string; caja: Caja }> {
    return apiClient.put<{ message: string; caja: Caja }>(`/cajas/${cajaId}`, datos)
  },

  /** Entra a una caja con un código de invitación; el código fija el rol */
  // POST /api/cajas/:cajaId/politicas
  aceptarPoliticas(cajaId: string, version: string): Promise<unknown> {
    return apiClient.post(`/cajas/${cajaId}/politicas`, { version })
  },

  async unirse(codigo: string): Promise<UnirseResponse> {
    return apiClient.post<UnirseResponse>("/cajas/unirse", { codigo })
  },

  // Foto de la caja (T17): la ven todos los miembros; la cambia el coordinador
  getFoto(cajaId: string): Promise<{ foto_url: string | null }> {
    return apiClient.get<{ foto_url: string | null }>(`/cajas/${cajaId}/foto`)
  },
  subirFoto(cajaId: string, imagen: Blob): Promise<FotoResponse> {
    return apiClient.subirImagen<FotoResponse>(`/cajas/${cajaId}/foto`, imagen, "PUT")
  },
  quitarFoto(cajaId: string): Promise<FotoResponse> {
    return apiClient.delete<FotoResponse>(`/cajas/${cajaId}/foto`)
  },

  // Eliminar la caja (Etapa 7, T9–T10): solo el coordinador
  /** Lo que falta: socios activos, créditos en curso, ahorros y fondos con saldo */
  requisitosEliminar(cajaId: string): Promise<RequisitosEliminarCaja> {
    return apiClient.get<RequisitosEliminarCaja>(`/cajas/${cajaId}/eliminacion`)
  },
  /** Quita de Mis cajas una caja eliminada (T11): la propia membresía, nada más */
  quitarDeMiLista(cajaId: string): Promise<{ message: string }> {
    return apiClient.post<{ message: string }>(`/cajas/${cajaId}/quitar-de-mi-lista`, {})
  },
  /** La base vuelve a revisar todo; `nombre` es el de la caja, escrito para confirmar */
  eliminar(cajaId: string, nombre: string): Promise<{ message: string }> {
    return apiClient.post<{ message: string }>(`/cajas/${cajaId}/eliminar`, { nombre })
  },
}
