// src/api/comprobantes.service.ts
import { apiClient } from "./api.client"

/**
 * Fotos de comprobantes. Desde la Etapa 11 (migración 038) la foto es obligatoria y va
 * antes que el dinero: se sube primero (subirAntes), el servidor devuelve su ruta y el
 * registro viaja con esa ruta. Si el registro falla, el servidor borra la foto.
 *
 * Los registros viejos sin foto pueden recibir una después desde el historial (subir).
 * Para verlas se pide un enlace firmado que dura pocos minutos: no tienen dirección pública.
 */

/** De quién es la foto que se sube antes de registrar: un socio o un fondo */
export type CarpetaComprobante = { socioId: string } | { fondoId: string }

/** Dónde está el comprobante de algo ya registrado */
export type DestinoComprobante =
  | { tipo: "movimiento"; cajaId: string; cuentaId: string; id: string }
  | { tipo: "pago"; cajaId: string; creditoId: string; id: string }
  | { tipo: "fondo"; cajaId: string; fondoId: string; id: string }
  | { tipo: "desembolso"; cajaId: string; creditoId: string }
  | { tipo: "liquidacion"; cajaId: string; socioId: string; id: string }

function ruta(d: DestinoComprobante) {
  switch (d.tipo) {
    case "movimiento":
      return `/cajas/${d.cajaId}/cuentas/${d.cuentaId}/movimientos/${d.id}/comprobante`
    case "pago":
      return `/cajas/${d.cajaId}/creditos/${d.creditoId}/pagos/${d.id}/comprobante`
    case "fondo":
      return `/cajas/${d.cajaId}/fondos/${d.fondoId}/movimientos/${d.id}/comprobante`
    case "desembolso":
      return `/cajas/${d.cajaId}/creditos/${d.creditoId}/desembolso/comprobante`
    case "liquidacion":
      return `/cajas/${d.cajaId}/socios/${d.socioId}/salida/liquidaciones/${d.id}/comprobante`
  }
}

export const comprobantesService = {
  /** Agrega la foto a un registro viejo que no la tiene (solo movimiento y pago) */
  subir(destino: DestinoComprobante, imagen: Blob) {
    return apiClient.subirImagen<{ message: string }>(ruta(destino), imagen)
  },

  async enlace(destino: DestinoComprobante): Promise<string> {
    const { url } = await apiClient.get<{ url: string }>(ruta(destino))
    return url
  },

  /** Sube la foto antes de registrar y devuelve su ruta en el bucket */
  async subirAntes(cajaId: string, carpeta: CarpetaComprobante, imagen: Blob): Promise<string> {
    const valor = "fondoId" in carpeta ? `fondo:${carpeta.fondoId}` : `socio:${carpeta.socioId}`
    const { ruta } = await apiClient.subirImagen<{ ruta: string }>(
      `/cajas/${cajaId}/comprobantes?carpeta=${encodeURIComponent(valor)}`,
      imagen,
    )
    return ruta
  },
}

/**
 * Sube la foto y después registra con su ruta. Si algo falla, lanza el error tal cual:
 * el dinero no quedó registrado y la foto la borra el servidor. Quien llama conserva la
 * foto en el formulario para reintentar.
 */
export async function registrarConComprobante<T>(
  cajaId: string,
  carpeta: CarpetaComprobante,
  imagen: Blob,
  registrar: (ruta: string) => Promise<T>,
): Promise<T> {
  const ruta = await comprobantesService.subirAntes(cajaId, carpeta, imagen)
  return registrar(ruta)
}
