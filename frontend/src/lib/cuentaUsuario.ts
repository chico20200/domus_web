// src/lib/cuentaUsuario.ts
import type { BadgeTono } from "../components/Badge"
import type { EstadoCuentaUsuario } from "../api/profile.types"
import { conPunto } from "./texto"

/**
 * Estado de la cuenta de usuario en DOMUS (Figura 1.2, HU-A03), distinto del estado de una
 * cuenta de ahorro (`lib/ahorros.ts`). Lo calcula el backend (`utils/cuentaSistema.js`).
 * Tonos de `Badge` por significado: activa al día (ok), pendiente por hacer (alerta) y
 * bloqueada (destructivo). Es el estado de la persona, no de sus cajas: desde la Etapa 8
 * (T4, revisión del 50 %) no tener caja ya no la deja "inactiva"; eso se ve en Mis cajas.
 */
export const ESTADO_USUARIO: Record<
  EstadoCuentaUsuario,
  { etiqueta: string; tono: BadgeTono; motivo: string }
> = {
  activa: {
    etiqueta: "Activa",
    tono: "ok",
    motivo: "Tu correo está confirmado y puedes usar DOMUS.",
  },
  pendiente: {
    etiqueta: "Pendiente",
    tono: "alerta",
    motivo: "Falta confirmar el correo con el enlace que se envió al crear la cuenta.",
  },
  bloqueada: {
    etiqueta: "Bloqueada",
    tono: "destructivo",
    motivo: "La administración de DOMUS deshabilitó la cuenta.",
  },
}

/** Motivo para mostrar: el del bloqueo si lo hay, si no el que corresponde al estado */
export function motivoEstado(estado: EstadoCuentaUsuario, motivo: string | null) {
  if (estado === "bloqueada" && motivo) return `Motivo del bloqueo: ${conPunto(motivo)}`
  return ESTADO_USUARIO[estado].motivo
}
