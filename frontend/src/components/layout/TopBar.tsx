import { Sun, Moon, Menu } from "lucide-react"
import { useTheme } from "../../context/ThemeContext"
import { useCaja } from "../../context/CajaContext"
import { CampanaPendientes } from "./CampanaPendientes"
import { BotonIcono } from "./BotonIcono"
import { MenuCuenta } from "./MenuCuenta"

interface TopBarProps {
  titulo: string
  /** Botón "Abrir menú", solo bajo 768 px (E9-T10). `controla` es el id del panel */
  menu?: { abierto: boolean; controla: string; onAbrir: () => void }
}

/**
 * Barra superior: título de la página, tema, campana de pendientes y menú de la cuenta.
 * Bajo 768 px (E9-T10) suma a la izquierda "Abrir menú", el título se corta con puntos
 * suspensivos y los botones crecen a 36 px para el dedo; desde 768 px no cambia nada.
 */
export function TopBar({ titulo, menu }: TopBarProps) {
  const { isDark, toggleTheme } = useTheme()
  const { cajaActiva } = useCaja()

  return (
    <header className="flex h-16 shrink-0 items-center gap-2 border-b border-base bg-surface px-4 md:gap-3 md:px-6">
      {menu && (
        <button
          type="button"
          onClick={menu.onAbrir}
          aria-label="Abrir menú"
          title="Abrir menú"
          aria-haspopup="dialog"
          aria-expanded={menu.abierto}
          aria-controls={menu.controla}
          className="-ml-1 flex size-10 shrink-0 items-center justify-center rounded-lg text-secondary transition-colors hover:bg-surface-2 hover:text-primary focus-visible:outline-2 focus-visible:outline-focus md:hidden"
        >
          <Menu size={20} aria-hidden="true" />
        </button>
      )}
      <h1 className="min-w-0 flex-1 truncate text-xl font-bold tracking-tight md:text-2xl text-primary">
        {titulo}
      </h1>

      <div className="flex items-center gap-2">
        <BotonIcono
          icono={isDark ? Sun : Moon}
          etiqueta={isDark ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
          onClick={toggleTheme}
        />

        {/* Pendientes de la caja activa (T29, §13.4) */}
        {cajaActiva && <CampanaPendientes cajaId={cajaActiva.id} />}

        {/* Ver perfil, cambiar contraseña y cerrar sesión (Etapa 8, T5) */}
        <MenuCuenta />
      </div>
    </header>
  )
}
