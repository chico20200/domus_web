import { NavLink, useNavigate } from "react-router-dom"
import {
  House,
  Users,
  PiggyBank,
  CreditCard,
  Receipt,
  Landmark,
  PieChart,
  Settings,
  ChevronLeft,
  ChevronRight,
  Building2,
  ArrowLeftRight,
  X,
} from "lucide-react"
import { useCaja } from "../../context/CajaContext"
import { ETIQUETA_ROL, tieneRol } from "../../lib/roles"
import { Avatar } from "../Avatar"
import { useFotoCaja } from "../../lib/fotos"

type SidebarProps =
  | { movil?: false; abierto: boolean; onToggle: () => void; onCerrar?: never }
  /** Panel del menú en pantallas angostas (E9-T10): siempre expandido, sin contraer */
  | { movil: true; onCerrar: () => void; abierto?: never; onToggle?: never }

/**
 * Barra lateral: caja activa con el rol, navegación según el rol, cambiar de caja y
 * contraer. Contraída mide 56 px y solo muestra íconos; entonces cada enlace lleva su
 * nombre en aria-label y title.
 *
 * Desde la Etapa 8 (T6, revisión del 50 %): el encabezado dice en una frase quién eres en
 * la caja ("Coordinador de la caja" y su nombre), la página principal se llama Inicio y
 * no Dashboard, y "Cambiar caja" está dentro del apartado Cajas, con las demás secciones,
 * y no como un botón suelto en el pie. Sin caja elegida (por ejemplo, en Mi perfil desde
 * Mis cajas) no se muestran las secciones de una caja ni un rol que no se tiene.
 *
 * Siempre oscura (docs/IDENTIDAD_VISUAL.md): el <aside> lleva la clase `dark` fija, así que
 * dentro de él todos los tokens toman sus valores del modo oscuro, esté la aplicación en
 * claro o en oscuro. No necesita clases ni colores propios.
 *
 * El enlace activo se marca con fondo surface-2, texto en accion-texto y una barra de
 * 3 px a la izquierda (no con un fondo teñido, que no cumple AA con esta paleta).
 *
 * Bajo 768 px (E9-T10) AppLayout la muestra con `movil` dentro de un panel que se abre
 * desde la barra superior: mide siempre 224 px, no se contrae, lleva "Cerrar menú" y
 * avisa con `onCerrar` al elegir una sección, para que el panel se cierre.
 */
export function Sidebar(props: SidebarProps) {
  const { movil, onCerrar } = props
  const abierto = movil ? true : props.abierto
  const navigate = useNavigate()
  const { cajaActiva, salirDeCaja } = useCaja()
  const { fotoUrl, refrescar } = useFotoCaja(cajaActiva?.id ?? null)

  const rol = cajaActiva?.rol ?? "socio"
  const esTesorero = !!cajaActiva && tieneRol(rol, "tesorero")
  const conCaja = !!cajaActiva

  const navItems = [
    { to: "/dashboard", icon: House, label: "Inicio", visible: esTesorero },
    { to: "/socios", icon: Users, label: "Socios", visible: esTesorero },
    { to: "/ahorros", icon: PiggyBank, label: "Ahorros", visible: conCaja },
    { to: "/creditos", icon: CreditCard, label: "Créditos", visible: conCaja },
    { to: "/pagos", icon: Receipt, label: "Pagos", visible: esTesorero },
    { to: "/fondos", icon: Landmark, label: "Fondos", visible: esTesorero },
    { to: "/reportes", icon: PieChart, label: "Reportes", visible: esTesorero },
    // Mismo rol mínimo que las rutas de App.tsx (§9.4)
    { to: "/configuracion", icon: Settings, label: "Configuración", visible: esTesorero },
  ].filter((item) => item.visible)

  const botonPie =
    "flex w-full items-center gap-2 rounded-lg border border-base p-2 text-secondary transition-colors hover:bg-surface-2 hover:text-primary focus-visible:outline-2 focus-visible:outline-focus"
  // `sangria`: un enlace dentro de un apartado, como "Cambiar caja" en Cajas
  const claseEnlace = (activo: boolean, sangria = false) =>
    [
      "flex min-h-11 w-full items-center gap-3 border-l-[3px] py-2 pr-3 text-left text-base whitespace-nowrap transition-colors",
      sangria ? "pl-12" : "pl-[15px]",
      "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus",
      activo
        ? "border-accion-texto bg-surface-2 font-semibold text-accion-texto"
        : "border-transparent text-secondary hover:bg-surface-2 hover:text-primary",
    ].join(" ")
  const etiquetaCajas = conCaja ? "Cambiar caja" : "Mis cajas"

  return (
    <aside
      className={[
        // `dark` fijo: la barra usa los valores del modo oscuro en los dos modos
        "dark flex shrink-0 flex-col overflow-hidden border-r border-base bg-surface text-primary",
        movil
          ? "h-full w-56"
          : `transition-[width] duration-200 motion-reduce:transition-none ${abierto ? "w-56" : "w-14"}`,
      ].join(" ")}
    >
      {/* Caja activa */}
      <div className="flex h-16 shrink-0 items-center gap-3 border-b border-base px-3">
        <Avatar url={fotoUrl} icono={Building2} tamano="sm" forma="cuadro" onFalla={refrescar} />
        {abierto &&
          (cajaActiva ? (
            <div className="min-w-0" title={`${ETIQUETA_ROL[rol]} de la caja ${cajaActiva.nombre}`}>
              <p className="truncate text-xs text-secondary">{ETIQUETA_ROL[rol]} de la caja</p>
              <p className="line-clamp-2 text-sm leading-tight font-semibold text-primary">
                {cajaActiva.nombre}
              </p>
            </div>
          ) : (
            <p className="truncate text-sm text-secondary">Sin caja elegida</p>
          ))}
        {movil && (
          <button
            type="button"
            onClick={onCerrar}
            aria-label="Cerrar menú"
            title="Cerrar menú"
            className="ml-auto flex size-9 shrink-0 items-center justify-center rounded-lg text-secondary transition-colors hover:bg-surface-2 hover:text-primary focus-visible:outline-2 focus-visible:outline-focus"
          >
            <X size={18} aria-hidden="true" />
          </button>
        )}
      </div>

      <nav aria-label="Secciones de la caja" className="flex-1 overflow-y-auto py-2">
        {navItems.map(({ to, icon: Icon, label }) => (
          <NavLink
            key={to}
            to={to}
            aria-label={abierto ? undefined : label}
            title={abierto ? undefined : label}
            onClick={onCerrar}
            className={({ isActive }) => claseEnlace(isActive)}
          >
            <Icon size={18} className="shrink-0" aria-hidden="true" />
            {abierto && <span>{label}</span>}
          </NavLink>
        ))}

        {/* Cajas: un apartado con "Cambiar caja" (o "Mis cajas" si no hay caja elegida) */}
        <div className={conCaja ? "mt-2 border-t border-base pt-2" : undefined}>
          {abierto && (
            <p className="flex items-center gap-3 px-[18px] py-2 text-sm font-medium text-muted">
              <Building2 size={18} className="shrink-0" aria-hidden="true" />
              Cajas
            </p>
          )}
          <button
            type="button"
            onClick={() => {
              onCerrar?.()
              salirDeCaja()
              navigate("/cajas")
            }}
            aria-label={abierto ? undefined : etiquetaCajas}
            title={abierto ? undefined : etiquetaCajas}
            className={claseEnlace(false, abierto)}
          >
            <ArrowLeftRight size={abierto ? 16 : 18} className="shrink-0" aria-hidden="true" />
            {abierto && <span>{etiquetaCajas}</span>}
          </button>
        </div>
      </nav>

      {/* En el panel móvil no se contrae: se cierra con "Cerrar menú" */}
      {!movil && (
        <div className="flex shrink-0 flex-col gap-1 border-t border-base p-2">
          <button
            type="button"
            onClick={props.onToggle}
            aria-label={abierto ? "Contraer menú lateral" : "Expandir menú lateral"}
            aria-expanded={abierto}
            className={`${botonPie} justify-center`}
          >
            {abierto ? (
              <ChevronLeft size={16} aria-hidden="true" />
            ) : (
              <ChevronRight size={16} aria-hidden="true" />
            )}
          </button>
        </div>
      )}
    </aside>
  )
}
