import { useState } from "react"
import { Modal } from "../../components/Modal"
import { Form } from "../../components/Form"
import { Button } from "../../components/Button"
import { ApiError } from "../../api/api.client"
import { cajasService } from "../../api/cajas.service"
import { useCaja } from "../../context/CajaContext"
import { useNotif } from "../../context/NotifContext"
import {
  limpiarDescripcionCaja,
  limpiarNombreCaja,
  validarDescripcionCaja,
  validarNombreCaja,
} from "../../lib/validacion"
import { CamposDatosCaja, type ValoresDatosCaja } from "../cajas/CamposDatosCaja"

/**
 * Editar el nombre y la descripción de la caja (E9-T9, O-05). Solo el coordinador, en una
 * caja activa. Los mismos campos y reglas del asistente (CamposDatosCaja).
 *
 * Cada dato se revisa y se envía solo si cambió: una caja con un nombre de antes de la 034
 * o una descripción de antes de la 029 que no cumplen la regla puede cambiar el otro dato
 * sin tocar ese. El backend y la base hacen lo mismo.
 */

type Campo = keyof ValoresDatosCaja

export function DatosCajaModal({ onCerrar }: { onCerrar: () => void }) {
  const { cajaActiva, setCajaActiva } = useCaja()
  const { toast } = useNotif()
  const [valores, setValores] = useState<ValoresDatosCaja>({
    nombre: cajaActiva?.nombre ?? "",
    descripcion: cajaActiva?.descripcion ?? "",
  })
  const [errores, setErrores] = useState<Partial<Record<Campo, string>>>({})
  const [error, setError] = useState("")
  const [guardando, setGuardando] = useState(false)

  if (!cajaActiva) return null
  const caja = cajaActiva

  function cambiar(campo: Campo, valor: string) {
    setValores((v) => ({ ...v, [campo]: valor }))
    setErrores((e) => ({ ...e, [campo]: undefined }))
  }

  async function guardar() {
    setError("")
    const nombre = limpiarNombreCaja(valores.nombre)
    const descripcion = limpiarDescripcionCaja(valores.descripcion)
    const cambios: Partial<ValoresDatosCaja> = {}
    if (nombre !== limpiarNombreCaja(caja.nombre)) cambios.nombre = nombre
    if (descripcion !== limpiarDescripcionCaja(caja.descripcion ?? "")) {
      cambios.descripcion = descripcion
    }
    if (Object.keys(cambios).length === 0) {
      onCerrar()
      return
    }

    const e: Partial<Record<Campo, string>> = {}
    if (cambios.nombre !== undefined) {
      const problema = validarNombreCaja(cambios.nombre)
      if (problema) e.nombre = problema
    }
    if (cambios.descripcion !== undefined) {
      const problema = validarDescripcionCaja(cambios.descripcion)
      if (problema) e.descripcion = problema
    }
    setErrores(e)
    if (Object.keys(e).length > 0) return

    setGuardando(true)
    try {
      const r = await cajasService.actualizar(caja.id, cambios)
      // La barra lateral, el título del panel y la confirmación de eliminar usan la caja
      // activa: con el nombre nuevo se ponen al día sin recargar
      setCajaActiva({ ...caja, nombre: r.caja.nombre, descripcion: r.caja.descripcion })
      toast("exito", "Datos de la caja guardados")
      onCerrar()
    } catch (err) {
      // El backend dice de qué campo es el error cuando es de uno solo
      const campo = err instanceof ApiError ? err.datos.campo : undefined
      const mensaje = err instanceof Error ? err.message : "No se pudieron guardar los datos"
      if (campo === "nombre" || campo === "descripcion") setErrores({ [campo]: mensaje })
      else setError(mensaje)
      setGuardando(false)
    }
  }

  return (
    <Modal
      abierto
      onCerrar={onCerrar}
      titulo="Nombre y descripción de la caja"
      cerrarAlClicFuera={false}
    >
      <Form
        onSubmit={guardar}
        error={error}
        actions={
          <>
            <Button type="submit" label="Guardar cambios" loading={guardando} />
            <Button label="Cancelar" variant="ghost" onClick={onCerrar} disabled={guardando} />
          </>
        }
      >
        <p className="text-sm text-secondary">
          Todos los miembros ven el nombre y la descripción al elegir la caja.
        </p>
        <CamposDatosCaja valores={valores} onCambiar={cambiar} errores={errores} />
      </Form>
    </Modal>
  )
}
