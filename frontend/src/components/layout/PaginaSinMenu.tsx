import type { ReactNode } from "react"
import { Moon, Sun } from "lucide-react"
import { useTheme } from "../../context/ThemeContext"
import { BotonIcono } from "./BotonIcono"
import { InfoTip, type TextoAyuda } from "../InfoTip"
import { MenuCuenta } from "./MenuCuenta"

/**
 * Contenedor de las páginas con sesión iniciada pero sin caja elegida, que no tienen
 * barra lateral (hoy, "Mis cajas"). Es el equivalente de `PageShell` para ellas:
 * barra superior con el logo, `acciones`, el cambio de tema y el menú de la cuenta (ver
 * perfil, cambiar contraseña y cerrar sesión; Etapa 8, T5), y el contenido centrado
 * con el ancho `formulario` (640 px), o `completo` (1200 px) para tablas, como el panel de
 * administración. El título va como <h1> sobre el contenido.
 */

interface Props {
  titulo: string
  descripcion?: string
  /** Ayuda en contexto junto al título (§8) */
  ayuda?: TextoAyuda
  /** formulario: 640 px (por defecto). completo: 1200 px, para tablas */
  ancho?: "formulario" | "completo"
  /** Botones a la derecha de la barra superior, como "Administración" */
  acciones?: ReactNode
  children: ReactNode
}

export function PaginaSinMenu({
  titulo,
  descripcion,
  ayuda,
  ancho = "formulario",
  acciones,
  children,
}: Props) {
  const { isDark, toggleTheme } = useTheme()
  return (
    <div className="min-h-screen bg-base">
      {/* Bajo 640 px (E9-T10) el nombre DOMUS queda solo para el lector de pantalla y los
          botones no parten su texto, para que "Administración" o "Mis cajas" quepan a 360 px */}
      <header className="flex h-16 items-center justify-between gap-2 border-b border-base bg-surface px-4 sm:gap-4 md:px-6">
        <div className="flex items-center gap-3">
          <img src="/domus-icono.svg" alt="" className="h-9 w-auto" />
          <span className="text-lg font-bold text-primary max-sm:sr-only">DOMUS</span>
        </div>
        <div className="flex items-center gap-2 whitespace-nowrap">
          {acciones}
          <BotonIcono
            icono={isDark ? Sun : Moon}
            etiqueta={isDark ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
            onClick={toggleTheme}
          />
          <MenuCuenta />
        </div>
      </header>
      <main
        className={`mx-auto flex w-full flex-col gap-8 px-4 py-12 ${ancho === "completo" ? "max-w-completo" : "max-w-formulario"}`}
      >
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <h1 className="text-3xl font-bold tracking-tight text-primary">{titulo}</h1>
            {ayuda && <InfoTip ayuda={ayuda} />}
          </div>
          {descripcion && <p className="text-sm text-secondary">{descripcion}</p>}
        </div>
        {children}
      </main>
    </div>
  )
}
