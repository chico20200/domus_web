// src/api/auth.service.ts
import { apiClient } from "./api.client"
import type {
  LoginRequest,
  LoginResponse,
  RegisterRequest,
  RegisterResponse,
  MessageResponse,
} from "./auth.types"

export const authService = {
  // POST /api/auth/login
  async login(data: LoginRequest): Promise<LoginResponse> {
    const response = await apiClient.post<LoginResponse>("/auth/login", data)
    // Guarda el token para que api.client lo use en futuros requests
    localStorage.setItem("token", response.token)
    return response
  },

  // POST /api/auth/register
  async register(data: RegisterRequest): Promise<RegisterResponse> {
    return apiClient.post<RegisterResponse>("/auth/register", data)
  },

  // POST /api/auth/forgot-password
  async forgotPassword(email: string): Promise<MessageResponse> {
    return apiClient.post<MessageResponse>("/auth/forgot-password", { email })
  },

  // POST /api/auth/resend-confirmation
  // `enviado`: el backend sabe que la cuenta está sin confirmar y el enlace salió (E9-T5)
  async resendConfirmation(email: string): Promise<MessageResponse & { enviado?: boolean }> {
    return apiClient.post<MessageResponse & { enviado?: boolean }>("/auth/resend-confirmation", {
      email,
    })
  },

  // POST /api/auth/confirm  (enlace del correo de registro, Etapa 8, T12)
  async confirmarCorreo(tokenHash: string): Promise<MessageResponse> {
    return apiClient.post<MessageResponse>("/auth/confirm", { token_hash: tokenHash })
  },

  // POST /api/auth/reset-password  (enlace del correo de recuperación, Etapa 8, T12)
  async restablecerContrasena(tokenHash: string, password: string): Promise<MessageResponse> {
    return apiClient.post<MessageResponse>("/auth/reset-password", {
      token_hash: tokenHash,
      password,
    })
  },

  // POST /api/auth/update-password  (requiere token)
  async updatePassword(password: string): Promise<MessageResponse> {
    return apiClient.post<MessageResponse>("/auth/update-password", { password })
  },

  // POST /api/auth/change-password  (con la sesión abierta; pide la actual)
  async changePassword(actual: string, nueva: string): Promise<MessageResponse> {
    return apiClient.post<MessageResponse>("/auth/change-password", { actual, nueva })
  },

  // Cierra sesión localmente
  logout(): void {
    localStorage.removeItem("token")
  },

  // Lee el token guardado
  getToken(): string | null {
    return localStorage.getItem("token")
  },
}
