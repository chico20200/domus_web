import { useEffect, useState } from "react"
import { useLocation } from "react-router-dom"
import { Button } from "../../components/Button"
import { EnlaceAcceso } from "../../components/layout/PaginaAcceso"
import { ApiError } from "../../api/api.client"
import { authService } from "../../api/auth.service"

/**
 * Reenviar el correo de activación de una cuenta (HU-A01). Después de cada envío espera
 * un minuto antes de permitir otro, el mismo límite que pone Supabase por correo.
 *
 * Desde E9-T5 (C-01, opción A) el backend dice en qué estado está el correo: sin cuenta,
 * ya confirmado o pendiente. Con una cuenta pendiente afirma que el enlace salió; si no
 * pudo saber el estado, el aviso no lo afirma.
 */

const ESPERA_SEGUNDOS = 60

type Resultado = { tono: "ok" | "error"; texto: string; iniciarSesion?: boolean }

export function ReenviarConfirmacion({ email }: { email: string }) {
  const { pathname } = useLocation()
  const [enviando, setEnviando] = useState(false)
  const [espera, setEspera] = useState(0)
  const [resultado, setResultado] = useState<Resultado | null>(null)

  useEffect(() => {
    if (espera <= 0) return
    const t = setTimeout(() => setEspera((s) => s - 1), 1000)
    return () => clearTimeout(t)
  }, [espera])

  async function reenviar() {
    setEnviando(true)
    setResultado(null)
    try {
      const r = await authService.resendConfirmation(email)
      setResultado({
        tono: "ok",
        texto: r.enviado
          ? `Te enviamos otro enlace a ${email}. Revisa también el correo no deseado.`
          : `Si la cuenta de ${email} está sin confirmar, te llega otro enlace en unos minutos. Revisa también el correo no deseado.`,
      })
      setEspera(ESPERA_SEGUNDOS)
    } catch (err) {
      const confirmada = err instanceof ApiError && err.datos.codigo === "correo_confirmado"
      setResultado({
        tono: confirmada ? "ok" : "error",
        texto: err instanceof Error ? err.message : "No se pudo reenviar el correo",
        // En el login ya está el formulario; en otra página se lleva a él
        iniciarSesion: confirmada && pathname !== "/login",
      })
    } finally {
      setEnviando(false)
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div>
        <Button
          label={espera > 0 ? `Reenviar en ${espera} s` : "Reenviar el correo"}
          variant="secondary"
          onClick={reenviar}
          loading={enviando}
          disabled={espera > 0}
        />
      </div>
      <p
        role="status"
        className={`text-sm empty:hidden ${resultado?.tono === "error" ? "text-destructivo" : "text-secondary"}`}
      >
        {resultado?.texto}
        {resultado?.iniciarSesion && (
          <>
            {" "}
            <EnlaceAcceso a="/login">Ir a iniciar sesión</EnlaceAcceso>
          </>
        )}
      </p>
    </div>
  )
}
