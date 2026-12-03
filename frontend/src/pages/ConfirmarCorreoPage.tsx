// src/pages/ConfirmarCorreoPage.tsx
import { useEffect, useState } from "react"
import { useNavigate } from "react-router-dom"
import { MailCheck, TriangleAlert } from "lucide-react"
import { authService } from "../api/auth.service"
import { ApiError } from "../api/api.client"
import { PaginaAcceso, EnlaceAcceso } from "../components/layout/PaginaAcceso"
import { Button } from "../components/Button"

/**
 * Confirmar el correo de una cuenta nueva (HU-A01; Etapa 8, T12). El correo de registro
 * lleva aquí: /confirmar?token_hash=…&type=email. El enlace se usa recién cuando la
 * persona pulsa el botón; antes se usaba al abrirlo, y un escáner de correo (los
 * "vínculos seguros" de Outlook) lo gastaba antes que ella. Al confirmar, va al inicio de
 * sesión con el aviso de que ya puede entrar.
 */
function tokenDelEnlace(): string | null {
  const p = new URLSearchParams(window.location.search)
  const tokenHash = p.get("token_hash")
  return tokenHash && (p.get("type") === "email" || p.get("type") === "signup") ? tokenHash : null
}

export default function ConfirmarCorreoPage() {
  const navigate = useNavigate()
  const [tokenHash] = useState(tokenDelEnlace)
  const [vencido, setVencido] = useState(false)
  const [error, setError] = useState("")
  const [cargando, setCargando] = useState(false)

  // El enlace no se queda en la barra de direcciones ni en el historial
  useEffect(() => {
    if (tokenHash) history.replaceState(null, "", location.pathname)
  }, [tokenHash])

  async function confirmar() {
    if (!tokenHash) return
    setCargando(true)
    setError("")
    try {
      await authService.confirmarCorreo(tokenHash)
      navigate("/login?confirmado", { replace: true })
    } catch (err) {
      if (err instanceof ApiError && err.datos.codigo === "enlace_vencido") setVencido(true)
      else setError(err instanceof Error ? err.message : "No se pudo confirmar el correo")
      setCargando(false)
    }
  }

  if (!tokenHash || vencido) {
    return (
      <PaginaAcceso
        titulo="El enlace no es válido"
        icono={
          <span className="mb-2 flex size-12 items-center justify-center rounded-full bg-surface-2 text-destructivo">
            <TriangleAlert size={24} aria-hidden="true" />
          </span>
        }
        descripcion="El enlace para confirmar el correo está incompleto, venció o ya se usó. Si ya confirmaste tu correo, inicia sesión. Si no, inicia sesión igual y te ofreceremos enviarte otro."
      >
        <p className="text-sm">
          <EnlaceAcceso a="/login">Ir a iniciar sesión</EnlaceAcceso>
        </p>
      </PaginaAcceso>
    )
  }

  return (
    <PaginaAcceso
      titulo="Confirma tu correo"
      icono={
        <span className="mb-2 flex size-12 items-center justify-center rounded-full bg-surface-2 text-accion-texto">
          <MailCheck size={24} aria-hidden="true" />
        </span>
      }
      descripcion="Pulsa el botón para activar tu cuenta de DOMUS. Después entras con tu correo y tu contraseña."
    >
      <div className="flex flex-col gap-3">
        <Button label="Confirmar mi correo" onClick={confirmar} loading={cargando} fullWidth />
        <p role="alert" className="text-sm text-destructivo empty:hidden">
          {error}
        </p>
      </div>
    </PaginaAcceso>
  )
}
