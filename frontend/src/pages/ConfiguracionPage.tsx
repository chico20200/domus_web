// src/pages/ConfiguracionPage.tsx
import { useEffect, useState } from "react"
import { Pencil } from "lucide-react"
import { useNavigate } from "react-router-dom"
import { PageShell } from "../components/layout/PageShell"
import { Panel } from "../components/Panel"
import { Badge } from "../components/Badge"
import { Button } from "../components/Button"
import { useCaja } from "../context/CajaContext"
import { ETIQUETA_ROL } from "../lib/roles"
import { PeriodoCaja } from "./configuracion/PeriodoCaja"
import { CodigoInvitacion } from "./configuracion/CodigoInvitacion"
import { MiembrosCaja } from "./configuracion/MiembrosCaja"
import { CreditoCaja } from "./configuracion/CreditoCaja"
import { RepartoCaja } from "./configuracion/RepartoCaja"
import { FotoCaja } from "./configuracion/FotoCaja"
import { EliminarCaja } from "./configuracion/EliminarCaja"
import { DatosCajaModal } from "./configuracion/DatosCajaModal"
import { AYUDA } from "../lib/ayuda"

/**
 * Configuración de la caja activa. Cada sección es un componente que carga sus propios
 * datos, así un fallo en una no deja en blanco las demás.
 *
 * Periodo, reparto, créditos, invitaciones y eliminar la caja (al final, T10) son solo
 * del coordinador. La lista de miembros la ven todos. El coordinador también cambia el
 * nombre y la descripción de una caja activa (E9-T9).
 */
export default function ConfiguracionPage() {
  const navigate = useNavigate()
  const { cajaActiva } = useCaja()
  const [editando, setEditando] = useState(false)

  useEffect(() => {
    if (!cajaActiva) navigate("/cajas", { replace: true })
  }, [cajaActiva, navigate])

  if (!cajaActiva) return null

  const esCoordinador = cajaActiva.rol === "coordinador"
  // Una caja bloqueada o eliminada no cambia: la base tampoco lo deja (004)
  const activa = (cajaActiva.estado ?? "activa") === "activa"

  return (
    <PageShell titulo="Configuración" ancho="formulario">
      <Panel
        titulo={cajaActiva.nombre}
        descripcion={cajaActiva.descripcion || undefined}
        ayuda={esCoordinador && activa ? AYUDA.datosCaja : undefined}
        acciones={
          esCoordinador &&
          activa && (
            <Button
              label="Editar nombre y descripción"
              variant="secondary"
              icon={Pencil}
              onClick={() => setEditando(true)}
            />
          )
        }
      >
        <p className="flex items-center gap-2 text-sm text-secondary">
          Tu rol en esta caja: <Badge tono="neutral" label={ETIQUETA_ROL[cajaActiva.rol]} />
        </p>
        <FotoCaja cajaId={cajaActiva.id} puedeCambiar={esCoordinador} />
      </Panel>

      {esCoordinador && <PeriodoCaja cajaId={cajaActiva.id} />}
      {esCoordinador && <RepartoCaja cajaId={cajaActiva.id} />}
      {esCoordinador && <CreditoCaja cajaId={cajaActiva.id} />}
      {esCoordinador && <CodigoInvitacion cajaId={cajaActiva.id} />}
      <MiembrosCaja cajaId={cajaActiva.id} esCoordinador={esCoordinador} />
      {/* Solo una caja que opera se elimina: la bloqueada o la ya eliminada, no */}
      {esCoordinador && activa && (
        <EliminarCaja cajaId={cajaActiva.id} nombreCaja={cajaActiva.nombre} />
      )}
      {editando && <DatosCajaModal onCerrar={() => setEditando(false)} />}
    </PageShell>
  )
}
