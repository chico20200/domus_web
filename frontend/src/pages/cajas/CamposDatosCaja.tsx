import { TextField } from "../../components/TextField"
import { TextareaField } from "../../components/TextareaField"
import { LARGO_DESCRIPCION_CAJA, MINIMO_DESCRIPCION_CAJA } from "../../lib/validacion"

/**
 * Nombre y descripción de la caja: los mismos campos en el asistente de creación
 * (PasoDatos) y al editarlos en Configuración (DatosCajaModal, E9-T9). Las reglas están en
 * lib/validacion.ts (validarNombreCaja y validarDescripcionCaja), las mismas del backend
 * y de la base (029 y 034).
 */

/** El largo máximo del nombre (034) */
const LARGO_NOMBRE = 80

export interface ValoresDatosCaja {
  nombre: string
  descripcion: string
}

interface Props {
  valores: ValoresDatosCaja
  onCambiar: (campo: keyof ValoresDatosCaja, valor: string) => void
  errores: Partial<Record<keyof ValoresDatosCaja, string>>
}

export function CamposDatosCaja({ valores, onCambiar, errores }: Props) {
  return (
    <>
      <TextField
        label="Nombre de la caja"
        name="nombre"
        value={valores.nombre}
        onChange={(e) => onCambiar("nombre", e.target.value)}
        placeholder="Caja Comunitaria Norte"
        hint="De 3 a 80 caracteres: letras, números, espacios, punto, guion, apóstrofo, º, ° y &."
        maxLength={LARGO_NOMBRE}
        error={errores.nombre}
        required
      />
      <TextareaField
        label="Descripción"
        name="descripcion"
        value={valores.descripcion}
        onChange={(e) => onCambiar("descripcion", e.target.value)}
        placeholder="Caja de ahorro de las familias del barrio La Floresta"
        hint={`Para quién es la caja y qué hace, en al menos ${MINIMO_DESCRIPCION_CAJA} caracteres. La ven todos sus miembros al elegirla.`}
        maxLength={LARGO_DESCRIPCION_CAJA}
        rows={2}
        error={errores.descripcion}
        required
      />
    </>
  )
}
