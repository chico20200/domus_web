// src/pages/ProfilePage.tsx
import { useCallback, useEffect, useState } from "react"
import { Pencil } from "lucide-react"
import { useAuth } from "../context/AuthContext"
import { useNotif } from "../context/NotifContext"
import { ApiError } from "../api/api.client"
import { profileService } from "../api/profile.service"
import type { EstadoCuenta, Profile } from "../api/profile.types"
import { Avatar } from "../components/Avatar"
import { inicialesCuenta } from "../lib/texto"
import { EditorFoto } from "../components/EditorFoto"
import { publicarMiPerfil } from "../lib/fotos"
import { PageShell } from "../components/layout/PageShell"
import { Panel } from "../components/Panel"
import { Button } from "../components/Button"
import { Form } from "../components/Form"
import { CamposNombres, type ValorNombres } from "../components/CamposNombres"
import { CampoTelefono } from "../components/CamposDigitos"
import { LoadingState } from "../components/LoadingState"
import { Badge } from "../components/Badge"
import { useDatos } from "../lib/useDatos"
import { AYUDA } from "../lib/ayuda"
import { ESTADO_USUARIO, motivoEstado } from "../lib/cuentaUsuario"
import { limpiarNombres, soloDigitos, validarNombres, validarTelefono } from "../lib/validacion"

/**
 * Mi perfil: solo los datos de la persona (Etapa 8, T4; revisión del 50 %). Foto,
 * nombres, apellidos y teléfono (HU016; dos campos desde la Etapa 8) y el estado de la
 * cuenta con su motivo (HU-A03). Las cajas y el rol en cada una están en Mis cajas; la
 * contraseña y cerrar sesión, en el menú del avatar (T5). El
 * correo es el de inicio de sesión y no se edita aquí.
 */
export default function ProfilePage() {
  const { user } = useAuth()
  const { toast } = useNotif()
  const cargar = useCallback(() => profileService.getMe(), [])
  const { datos, cargando, error, recargar } = useDatos(cargar)
  const perfil = datos?.profile
  const [editando, setEditando] = useState(false)

  // Lo que se lee aquí es lo más nuevo: la barra superior lo toma de aquí
  useEffect(() => {
    if (user && perfil)
      publicarMiPerfil(user.id, {
        nombres: perfil.nombres,
        apellidos: perfil.apellidos,
        nombre: perfil.nombre,
        foto_url: perfil.foto_url,
      })
  }, [user, perfil])

  if (cargando) {
    return (
      <PageShell titulo="Mi perfil" ancho="formulario">
        <LoadingState texto="Cargando tu perfil…" />
      </PageShell>
    )
  }

  if (error || !datos || !perfil) {
    return (
      <PageShell titulo="Mi perfil" ancho="formulario">
        <Panel>
          <p className="text-sm text-secondary">No se pudo cargar tu perfil: {error}</p>
          <div>
            <Button label="Reintentar" variant="secondary" onClick={recargar} />
          </div>
        </Panel>
      </PageShell>
    )
  }

  const correo = user?.email ?? ""

  return (
    <PageShell titulo="Mi perfil" ancho="formulario">
      <Panel>
        <div className="flex min-w-0 flex-col gap-1">
          {/* En el teléfono el nombre y el correo bajan de línea; desde 768 px se cortan */}
          <p className="text-xl font-semibold break-words text-primary md:truncate">
            {perfil.nombre || "Sin nombre"}
          </p>
          <p className="text-sm break-all text-secondary md:truncate">{correo}</p>
        </div>
        <EditorFoto
          avatar={
            <Avatar
              url={perfil.foto_url}
              texto={inicialesCuenta(perfil, correo)}
              tamano="lg"
              onFalla={recargar}
            />
          }
          tieneFoto={Boolean(perfil.foto_url)}
          onSubir={async (imagen) => {
            await profileService.subirFoto(imagen)
            await recargar()
          }}
          onQuitar={async () => {
            await profileService.quitarFoto()
            await recargar()
          }}
        />
      </Panel>

      {editando ? (
        <EditarDatos
          perfil={perfil}
          onCancelar={() => setEditando(false)}
          onGuardado={async () => {
            setEditando(false)
            await recargar()
            toast("exito", "Perfil actualizado")
          }}
        />
      ) : (
        <Panel
          titulo="Datos personales"
          acciones={
            <Button
              label="Editar"
              variant="secondary"
              icon={Pencil}
              onClick={() => setEditando(true)}
            />
          }
        >
          <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {[
              ["Nombre completo", perfil.nombre],
              ["Teléfono", perfil.telefono],
              ["Correo", correo],
            ].map(([etiqueta, valor]) => (
              <div key={etiqueta} className="flex flex-col gap-1">
                <dt className="text-xs text-secondary">{etiqueta}</dt>
                <dd className={valor ? "text-sm text-primary" : "text-sm text-muted"}>
                  {valor || "Sin registrar"}
                </dd>
              </div>
            ))}
          </dl>
        </Panel>
      )}

      <EstadoDeLaCuenta estado={datos.estado_cuenta} />
    </PageShell>
  )
}

type Errores = Partial<Record<"nombres" | "apellidos" | "telefono", string>>

function EditarDatos({
  perfil,
  onCancelar,
  onGuardado,
}: {
  perfil: Profile
  onCancelar: () => void
  onGuardado: () => void | Promise<void>
}) {
  const [nombres, setNombres] = useState<ValorNombres>({
    nombres: perfil.nombres ?? "",
    apellidos: perfil.apellidos ?? "",
  })
  const [telefono, setTelefono] = useState(perfil.telefono ?? "")
  const [errores, setErrores] = useState<Errores>({})
  const [errorGeneral, setErrorGeneral] = useState("")
  const [guardando, setGuardando] = useState(false)

  async function guardar() {
    const e: Errores = {}
    const en = validarNombres(nombres.nombres, "nombres")
    if (en) e.nombres = en
    const ea = validarNombres(nombres.apellidos, "apellidos")
    if (ea) e.apellidos = ea
    // La regla de la ficha (E9-T4). Solo si cambió, como la base: un teléfono de antes que
    // no la cumple no impide cambiar los nombres
    if (soloDigitos(telefono) !== soloDigitos(perfil.telefono ?? "")) {
      const et = validarTelefono(telefono)
      if (et) e.telefono = et
    }
    setErrores(e)
    setErrorGeneral("")
    if (Object.keys(e).length > 0) return
    setGuardando(true)
    try {
      await profileService.updateMe({
        nombres: limpiarNombres(nombres.nombres),
        apellidos: limpiarNombres(nombres.apellidos),
        telefono: soloDigitos(telefono),
      })
      await onGuardado()
    } catch (err) {
      // El backend dice de qué campo es el error cuando es de uno solo
      const campo = err instanceof ApiError ? err.datos.campo : undefined
      const mensaje = err instanceof Error ? err.message : "No se pudo guardar el perfil"
      if (campo === "telefono") setErrores({ telefono: mensaje })
      else setErrorGeneral(mensaje)
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Panel titulo="Editar datos personales">
      <Form
        onSubmit={guardar}
        error={errorGeneral}
        actions={
          <>
            <Button type="submit" label="Guardar cambios" loading={guardando} />
            <Button label="Cancelar" variant="ghost" onClick={onCancelar} />
          </>
        }
      >
        <CamposNombres
          valor={nombres}
          onChange={setNombres}
          errores={errores}
          onEditar={(campo) => setErrores((er) => ({ ...er, [campo]: undefined }))}
          autoFocus
        />
        <CampoTelefono
          value={telefono}
          onChange={(valor) => {
            setTelefono(valor)
            setErrores((er) => ({ ...er, telefono: undefined }))
          }}
          autoComplete="tel"
          hint="Opcional. Celular de 10 dígitos (09…) o fijo de 9 con el código de provincia."
          error={errores.telefono}
        />
      </Form>
    </Panel>
  )
}

/** Estado de la cuenta y su motivo (HU-A03). Sin caja se ve Inactiva, no en blanco */
function EstadoDeLaCuenta({ estado }: { estado: EstadoCuenta }) {
  const { etiqueta, tono } = ESTADO_USUARIO[estado.estado]
  return (
    <Panel titulo="Estado de la cuenta" ayuda={AYUDA.estadoCuenta}>
      <div className="flex flex-col items-start gap-2">
        <Badge label={etiqueta} tono={tono} />
        <p className="text-sm text-secondary">{motivoEstado(estado.estado, estado.motivo)}</p>
      </div>
    </Panel>
  )
}
