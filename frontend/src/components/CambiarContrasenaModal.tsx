import { useState } from "react"
import { Modal } from "./Modal"
import { Form } from "./Form"
import { TextField } from "./TextField"
import { Button } from "./Button"
import { IndicadorContrasena } from "./IndicadorContrasena"
import { authService } from "../api/auth.service"
import { ApiError } from "../api/api.client"
import { useNotif } from "../context/NotifContext"
import { validarContrasena } from "../lib/validacion"

/**
 * Cambiar la contraseña con la sesión abierta (Etapa 8, T5; revisión del 50 %). Se abre
 * desde el menú de la cuenta. Pide la actual, y la nueva cumple la misma política que el
 * registro (HU-A01). La sesión sigue abierta después del cambio.
 */

type Campo = "actual" | "nueva" | "confirmar"

export function CambiarContrasenaModal({ onCerrar }: { onCerrar: () => void }) {
  const { toast } = useNotif()
  const [valores, setValores] = useState<Record<Campo, string>>({
    actual: "",
    nueva: "",
    confirmar: "",
  })
  const [errores, setErrores] = useState<Partial<Record<Campo, string>>>({})
  const [errorGeneral, setErrorGeneral] = useState("")
  const [guardando, setGuardando] = useState(false)

  function cambiar(campo: Campo) {
    return (e: { target: { value: string } }) => {
      setValores((v) => ({ ...v, [campo]: e.target.value }))
      if (errores[campo]) setErrores((er) => ({ ...er, [campo]: undefined }))
    }
  }

  async function guardar() {
    const e: Partial<Record<Campo, string>> = {}
    if (!valores.actual) e.actual = "Escribe tu contraseña actual"
    const en = validarContrasena(valores.nueva)
    if (en) e.nueva = en
    else if (valores.nueva === valores.actual) {
      e.nueva = "La nueva contraseña tiene que ser distinta de la actual"
    } else if (valores.nueva !== valores.confirmar) {
      e.confirmar = "Las contraseñas no coinciden"
    }
    setErrores(e)
    setErrorGeneral("")
    if (Object.keys(e).length > 0) return
    setGuardando(true)
    try {
      await authService.changePassword(valores.actual, valores.nueva)
      toast("exito", "Contraseña cambiada")
      onCerrar()
    } catch (err) {
      const mensaje = err instanceof Error ? err.message : "No se pudo cambiar la contraseña"
      const campo = err instanceof ApiError ? err.datos.campo : undefined
      if (campo === "actual" || campo === "nueva") setErrores({ [campo]: mensaje })
      else setErrorGeneral(mensaje)
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Modal
      abierto
      onCerrar={onCerrar}
      titulo="Cambiar contraseña"
      descripcion="Tu sesión sigue abierta después del cambio. La próxima vez entras con la nueva."
      cerrarAlClicFuera={false}
    >
      <Form
        onSubmit={guardar}
        error={errorGeneral}
        actions={
          <>
            <Button type="submit" label="Cambiar contraseña" loading={guardando} />
            <Button label="Cancelar" variant="ghost" onClick={onCerrar} />
          </>
        }
      >
        <TextField
          label="Contraseña actual"
          type="password"
          name="current-password"
          autoComplete="current-password"
          value={valores.actual}
          onChange={cambiar("actual")}
          error={errores.actual}
          required
        />
        <div className="flex flex-col gap-2">
          <TextField
            label="Nueva contraseña"
            type="password"
            name="new-password"
            autoComplete="new-password"
            value={valores.nueva}
            onChange={cambiar("nueva")}
            hint="Al menos 8 caracteres, con letras y números."
            error={errores.nueva}
            required
          />
          <IndicadorContrasena password={valores.nueva} />
        </div>
        <TextField
          label="Confirmar contraseña"
          type="password"
          name="confirm-password"
          autoComplete="new-password"
          value={valores.confirmar}
          onChange={cambiar("confirmar")}
          error={errores.confirmar}
          required
        />
      </Form>
    </Modal>
  )
}
