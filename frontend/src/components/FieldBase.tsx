import { useId, type ReactNode } from "react"
import type { LucideIcon } from "lucide-react"
import { InfoTip, type TextoAyuda } from "./InfoTip"

/**
 * Base común de los campos de formulario (especificaciones §3.1, Field).
 *
 * Pone la etiqueta, el asterisco de obligatorio, la ayuda, el error y el ícono, y le pasa
 * al control (input, select, textarea) las props que lo conectan con todo eso:
 * id asociado a la etiqueta, aria-describedby hacia la ayuda o el error, aria-invalid,
 * y las clases. Los colores salen de los tokens, así que siguen el modo oscuro solos.
 *
 * Uso:
 *   <FieldBase label="Correo" error={error}>
 *     {(control) => <input {...control} type="email" value={v} onChange={...} />}
 *   </FieldBase>
 */

export interface ControlProps {
  id: string
  className: string
  disabled?: boolean
  "aria-required"?: true
  "aria-invalid"?: true
  "aria-describedby"?: string
}

export interface FieldBaseProps {
  label: string
  /**
   * Oculta la etiqueta a la vista; el lector de pantalla la sigue leyendo. Solo para
   * controles cuyo sentido ya da el contexto, como el rol dentro de una fila de miembro
   */
  ocultarEtiqueta?: boolean
  /** Si no se pasa, se genera uno con useId */
  id?: string
  /** Texto de ayuda bajo el campo. Si hay error, se muestra el error en su lugar */
  hint?: string
  /** Ayuda en contexto junto a la etiqueta (§8) */
  ayuda?: TextoAyuda
  error?: string
  required?: boolean
  disabled?: boolean
  /** Ícono decorativo a la derecha del control */
  icon?: LucideIcon
  /**
   * Botón a la derecha del control, en lugar del ícono (por ejemplo, mostrar u ocultar la
   * contraseña). Si se pasa, `icon` se ignora
   */
  accion?: ReactNode
  children: (control: ControlProps) => ReactNode
}

const CONTROL_BASE = [
  "min-h-11 w-full rounded-lg border bg-surface px-3 py-2",
  "text-base text-primary placeholder:text-muted",
  "outline-none transition-colors",
  "focus:ring-1",
  "disabled:cursor-not-allowed disabled:opacity-50",
].join(" ")

const CONTROL_NORMAL = "border-control focus:border-focus focus:ring-focus"
const CONTROL_ERROR = "border-destructivo focus:border-destructivo focus:ring-destructivo"

export function FieldBase({
  label,
  ocultarEtiqueta = false,
  id,
  hint,
  ayuda,
  error,
  required = false,
  disabled = false,
  icon,
  accion,
  children,
}: FieldBaseProps) {
  const Icon = accion ? undefined : icon
  const autoId = useId()
  const controlId = id ?? autoId
  const mensajeId = `${controlId}-mensaje`

  const mensaje = error || hint
  const hayError = Boolean(error)

  const control: ControlProps = {
    id: controlId,
    // pr-9 (36 px, excepción documentada en T4): 12 px de margen + 16 px del ícono + 8 px de
    // separación. El botón de `accion` mide lo mismo: 4 px de margen + 32 px de botón, con el
    // ícono centrado, así que el texto queda igual de lejos del ojo que de un ícono
    className: [
      CONTROL_BASE,
      hayError ? CONTROL_ERROR : CONTROL_NORMAL,
      accion || Icon ? "pr-9" : "",
    ].join(" "),
    disabled: disabled || undefined,
    "aria-required": required || undefined,
    "aria-invalid": hayError || undefined,
    "aria-describedby": mensaje ? mensajeId : undefined,
  }

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <label
          htmlFor={controlId}
          className={`text-base font-semibold text-primary ${ocultarEtiqueta ? "sr-only" : ""}`}
        >
          {label}
          {required && (
            <span className="ml-1 text-destructivo" aria-hidden="true">
              *
            </span>
          )}
        </label>
        {ayuda && !ocultarEtiqueta && <InfoTip ayuda={ayuda} />}
      </div>

      <div className="relative">
        {children(control)}
        {Icon && (
          <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center">
            <Icon
              size={16}
              aria-hidden="true"
              className={hayError ? "text-destructivo" : "text-muted"}
            />
          </span>
        )}
        {accion && <div className="absolute inset-y-0 right-1 flex items-center">{accion}</div>}
      </div>

      {mensaje && (
        <p
          id={mensajeId}
          className={`text-sm ${hayError ? "font-medium text-destructivo" : "text-secondary"}`}
        >
          {mensaje}
        </p>
      )}
    </div>
  )
}
