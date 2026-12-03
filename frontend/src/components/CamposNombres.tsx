import { TextField } from "./TextField"
import { filtrarNombres } from "../lib/validacion"

/**
 * Nombres y apellidos de una cuenta, en dos campos (Etapa 8, T2; revisión del 50 %).
 * Los mismos controles al registrarse y al editar el perfil: no dejan teclear números ni
 * signos (solo letras, espacio, apóstrofo y guion) y admiten hasta 60 caracteres. La
 * regla completa (al menos 3 caracteres) la aplica quien envía, con `validarNombres`.
 */

export interface ValorNombres {
  nombres: string
  apellidos: string
}

interface CamposNombresProps {
  valor: ValorNombres
  onChange: (valor: ValorNombres) => void
  errores?: Partial<Record<keyof ValorNombres, string>>
  /** Para limpiar el error de un campo al escribir en él */
  onEditar?: (campo: keyof ValorNombres) => void
  autoFocus?: boolean
}

export function CamposNombres({
  valor,
  onChange,
  errores = {},
  onEditar,
  autoFocus,
}: CamposNombresProps) {
  function cambiar(campo: keyof ValorNombres, texto: string) {
    onChange({ ...valor, [campo]: filtrarNombres(texto) })
    onEditar?.(campo)
  }

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <TextField
        label="Nombres"
        name="given-name"
        autoComplete="given-name"
        value={valor.nombres}
        onChange={(e) => cambiar("nombres", e.target.value)}
        maxLength={60}
        placeholder="Ana María"
        error={errores.nombres}
        required
        autoFocus={autoFocus}
      />
      <TextField
        label="Apellidos"
        name="family-name"
        autoComplete="family-name"
        value={valor.apellidos}
        onChange={(e) => cambiar("apellidos", e.target.value)}
        maxLength={60}
        placeholder="Torres Andrade"
        error={errores.apellidos}
        required
      />
    </div>
  )
}
