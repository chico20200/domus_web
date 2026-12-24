import type { ReactNode } from "react"
import { Moon, Sun } from "lucide-react"
import { Link } from "react-router-dom"
import { useTheme } from "../../context/ThemeContext"
import { BotonIcono } from "./BotonIcono"

/**
 * Contenedor de las páginas sin sesión: iniciar sesión, crear cuenta, recuperar y
 * restablecer la contraseña. Logo arriba, una tarjeta centrada de 384 px
 * (`max-w-acceso`) con el título como <h1>, y `pie` debajo de la tarjeta para enlaces
 * secundarios. El cambio de tema queda arriba a la derecha.
 */

interface Props {
  titulo: string
  descripcion?: ReactNode
  /** Ícono grande sobre el título, para las vistas de resultado ("Revisa tu correo") */
  icono?: ReactNode
  pie?: ReactNode
  children?: ReactNode
}

export function PaginaAcceso({ titulo, descripcion, icono, pie, children }: Props) {
  const { isDark, toggleTheme } = useTheme()
  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center bg-base px-4 py-16">
      <div className="fondo-panal absolute inset-0" aria-hidden="true" />
      <div className="fixed top-4 right-4 z-10 rounded-lg bg-surface">
        <BotonIcono
          icono={isDark ? Sun : Moon}
          etiqueta={isDark ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
          onClick={toggleTheme}
        />
      </div>
      <main className="relative w-full max-w-acceso">
        <div className="flex flex-col gap-6 rounded-xl border border-base bg-surface p-6">
          <div className="flex items-center gap-3">
            <img src="/domus-icono.svg" alt="" className="h-14 w-auto" />
            <span className="text-3xl font-bold tracking-tight text-primary">DOMUS</span>
          </div>
          <div className="flex flex-col gap-2">
            {icono}
            <h1 className="text-2xl font-bold tracking-tight text-primary">{titulo}</h1>
            {descripcion && <p className="text-base text-secondary">{descripcion}</p>}
          </div>
          {children}
          {pie && (
            <div className="border-t border-base pt-4 text-center text-base text-secondary">
              {pie}
            </div>
          )}
        </div>
      </main>
    </div>
  )
}

/**
 * Enlace de texto de las páginas de acceso, con el color de acción y foco visible.
 * `estado` viaja con la navegación sin quedar en la dirección (p. ej., el correo ya escrito).
 */
export function EnlaceAcceso({
  a,
  estado,
  children,
}: {
  a: string
  estado?: unknown
  children: ReactNode
}) {
  return (
    <Link
      to={a}
      state={estado}
      className="rounded-sm font-medium text-accion-texto hover:underline max-md:py-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      {children}
    </Link>
  )
}
