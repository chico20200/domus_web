import { Sun, Moon, LogOut } from "lucide-react"
import { useNavigate } from "react-router-dom"
import { useTheme } from "../../context/ThemeContext"
import { useAuth } from "../../context/AuthContext"
import { useCaja } from "../../context/CajaContext"
import { CampanaPendientes } from "./CampanaPendientes"
import { BotonIcono } from "./BotonIcono"
import { Avatar } from "../Avatar"
import { inicialesCuenta } from "../../lib/texto"
import { useMiPerfil } from "../../lib/fotos"

interface TopBarProps {
  titulo: string
}

export function TopBar({ titulo }: TopBarProps) {
  const { isDark, toggleTheme } = useTheme()
  const { user, logout } = useAuth()
  const { cajaActiva } = useCaja()
  const navigate = useNavigate()

  const { perfil, refrescar } = useMiPerfil(user?.id ?? null)

  return (
    <header className="flex h-14 shrink-0 items-center gap-3 border-b border-base bg-surface px-6">
      <h1 className="min-w-0 flex-1 truncate text-xl font-semibold text-primary">{titulo}</h1>

      <div className="flex items-center gap-2">
        <BotonIcono
          icono={isDark ? Sun : Moon}
          etiqueta={isDark ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
          onClick={toggleTheme}
        />

        {/* Pendientes de la caja activa (T29, §13.4) */}
        {cajaActiva && <CampanaPendientes cajaId={cajaActiva.id} />}

        <button
          type="button"
          onClick={() => navigate("/perfil")}
          aria-label="Ir al perfil"
          title={user?.email}
          className="shrink-0 rounded-full transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          <Avatar
            url={perfil?.foto_url}
            texto={inicialesCuenta(perfil, user?.email)}
            tamano="sm"
            onFalla={refrescar}
          />
        </button>

        <BotonIcono icono={LogOut} etiqueta="Cerrar sesión" onClick={logout} />
      </div>
    </header>
  )
}
