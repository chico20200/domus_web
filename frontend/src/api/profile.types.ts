// src/api/profile.types.ts

// Lo que devuelve GET /api/profiles/me
export interface Profile {
  id: string
  nombres: string
  apellidos: string
  /** Nombres y apellidos juntos; lo arma la base (migración 027) y no se escribe */
  nombre: string
  telefono: string
  /** Enlace firmado de la foto de perfil (T17), válido una hora; null si no tiene */
  foto_url: string | null
}

/**
 * Estado de la cuenta de usuario (Figura 1.2). Es solo de la persona: desde la Etapa 8
 * (T4) no hay "inactiva" por no tener caja. Ver `lib/cuentaUsuario.ts`
 */
export type EstadoCuentaUsuario = "pendiente" | "activa" | "bloqueada"

export interface EstadoCuenta {
  estado: EstadoCuentaUsuario
  /** Solo en una cuenta bloqueada: el motivo que escribió la administración */
  motivo: string | null
  /** Solo en una cuenta bloqueada: desde cuándo */
  desde: string | null
}

export interface GetProfileResponse {
  profile: Profile
  estado_cuenta: EstadoCuenta
  es_admin_sistema: boolean
}

// Lo que envías en PUT /api/profiles/me
// Todos opcionales — el backend solo actualiza los que lleguen
export interface UpdateProfileRequest {
  nombres?: string
  apellidos?: string
  telefono?: string
}

/** PUT y DELETE /api/profiles/me/foto, y lo mismo para la foto de la caja */
export interface FotoResponse {
  message: string
  foto_url: string | null
}

export interface UpdateProfileResponse {
  message: string
  profile: Profile
}
