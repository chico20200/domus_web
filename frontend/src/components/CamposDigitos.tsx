import { IdCard, Phone } from "lucide-react"
import { TextField } from "./TextField"
import { filtrarDigitos } from "../lib/validacion"

/**
 * Cédula y teléfono (Etapa 8, T3; revisión del 50 %). Los mismos controles en el perfil y
 * en la ficha del socio al crearla, editarla o reactivarla: solo dejan teclear dígitos
 * (lo pegado con espacios o guiones queda limpio) y hasta 10. Quien envía aplica la regla
 * completa con `validarCedula` o `validarTelefono` (el mismo en el perfil y en la ficha).
 */

interface CampoDigitosProps {
  value: string
  /** Recibe el valor ya filtrado: solo dígitos */
  onChange: (valor: string) => void
  error?: string
  hint?: string
  required?: boolean
  autoComplete?: string
}

export function CampoCedula({ value, onChange, error, hint, required = true }: CampoDigitosProps) {
  return (
    <TextField
      label="Cédula"
      value={value}
      onChange={(e) => onChange(filtrarDigitos(e.target.value).slice(0, 10))}
      inputMode="numeric"
      autoComplete="off"
      placeholder="10 dígitos"
      icon={IdCard}
      hint={hint}
      error={error}
      required={required}
    />
  )
}

export function CampoTelefono({
  value,
  onChange,
  error,
  hint = "Opcional.",
  required,
  autoComplete = "off",
}: CampoDigitosProps) {
  return (
    <TextField
      label="Teléfono"
      type="tel"
      value={value}
      onChange={(e) => onChange(filtrarDigitos(e.target.value).slice(0, 10))}
      inputMode="numeric"
      autoComplete={autoComplete}
      placeholder="09XXXXXXXX"
      icon={Phone}
      hint={hint}
      error={error}
      required={required}
    />
  )
}
