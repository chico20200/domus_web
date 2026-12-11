import { useState } from "react"
import { Mail } from "lucide-react"
import { Modal } from "../../components/Modal"
import { AYUDA } from "../../lib/ayuda"
import { Form } from "../../components/Form"
import { Button } from "../../components/Button"
import { TextField } from "../../components/TextField"
import { CamposNombres } from "../../components/CamposNombres"
import { CampoCedula, CampoTelefono } from "../../components/CamposDigitos"
import { ApiError } from "../../api/api.client"
import { sociosService } from "../../api/socios.service"
import type { Socio } from "../../api/socios.types"
import { fecha, hoyISO } from "../../lib/format"
import {
  limpiarNombres,
  soloDigitos,
  validarCedula,
  validarCorreo,
  validarDireccion,
  validarNombres,
  validarTelefono,
} from "../../lib/validacion"

/**
 * Registrar o editar la ficha de un socio (HU-O01). La ficha es el registro contable de
 * la persona en esta caja; la crea el tesorero o el coordinador porque no todo socio
 * tiene dispositivo. Se vincula a una cuenta de usuario cuando la persona entra a la caja
 * con un código de invitación y su correo coincide con el de la ficha.
 *
 * Con un socio inactivo, el mismo formulario lo reactiva (Etapa 7, T8): sus datos de
 * antes, para revisarlos, salvo la dirección, que se escribe de nuevo y es obligatoria.
 *
 * Nombres, cédula y teléfono usan los mismos controles que el registro y el perfil
 * (Etapa 8, T3). Al editar, cada dato se revisa solo si cambió, igual que la base
 * (migraciones 005 y 028): una ficha antigua que no cumple se sigue editando.
 */

interface Props {
  cajaId: string
  /** Sin socio: ficha nueva */
  socio?: Socio
  /** Reactivar la ficha inactiva (T8) en lugar de editarla */
  reactivar?: boolean
  onCerrar: () => void
  onGuardado: (socio: Socio) => void | Promise<void>
}

type Campo = "nombre" | "apellido" | "cedula" | "telefono" | "email" | "direccion" | "fecha_ingreso"
type Errores = Partial<Record<Campo, string>>

export function SocioModal({ cajaId, socio, reactivar = false, onCerrar, onGuardado }: Props) {
  const editando = !!socio
  const reactivando = !!socio && !socio.activo && reactivar
  const [form, setForm] = useState<Record<Campo, string>>({
    nombre: socio?.nombre ?? "",
    apellido: socio?.apellido ?? "",
    cedula: socio?.cedula ?? "",
    telefono: socio?.telefono ?? "",
    email: socio?.email ?? "",
    // Al reactivar, la dirección de antes puede ya no ser la suya: se escribe de nuevo
    direccion: reactivando ? "" : (socio?.direccion ?? ""),
    fecha_ingreso: socio?.fecha_ingreso ?? hoyISO(),
  })
  const [errores, setErrores] = useState<Errores>({})
  const [errorGeneral, setErrorGeneral] = useState("")
  const [guardando, setGuardando] = useState(false)

  function poner(campo: Campo, valor: string) {
    setForm((f) => ({ ...f, [campo]: valor }))
    if (errores[campo]) setErrores((er) => ({ ...er, [campo]: undefined }))
  }

  function cambiar(campo: Campo) {
    return (e: { target: { value: string } }) => poner(campo, e.target.value)
  }

  /** ¿Hay que revisar este dato? En una ficha nueva, siempre; al editar, si cambió */
  function revisar(campo: Campo, limpiar: (v: string) => string = limpiarNombres) {
    return (
      !editando || limpiar(form[campo]) !== limpiar((socio[campo as keyof Socio] as string) ?? "")
    )
  }

  function validar(): Errores {
    const e: Errores = {}
    if (revisar("nombre")) {
      const n = validarNombres(form.nombre, "nombres", "ficha")
      if (n) e.nombre = n
    }
    if (revisar("apellido")) {
      const a = validarNombres(form.apellido, "apellidos", "ficha")
      if (a) e.apellido = a
    }
    // Hay fichas antiguas con cédulas sin verificar
    if (revisar("cedula", soloDigitos)) {
      const c = validarCedula(form.cedula)
      if (c) e.cedula = c
    }
    if (revisar("telefono", soloDigitos)) {
      const t = validarTelefono(form.telefono)
      if (t) e.telefono = t
    }
    const m = validarCorreo(form.email)
    if (m) e.email = m
    // Al reactivar la dirección siempre se escribe de nuevo (el formulario empieza vacío)
    if (reactivando || revisar("direccion")) {
      const d = validarDireccion(form.direccion, reactivando)
      if (d) e.direccion = d
    }
    if (!editando && !form.fecha_ingreso) e.fecha_ingreso = "Indica la fecha de ingreso"
    if (!editando && form.fecha_ingreso > hoyISO()) {
      e.fecha_ingreso = "La fecha de ingreso no puede ser futura"
    }
    return e
  }

  async function enviar() {
    const e = validar()
    setErrores(e)
    setErrorGeneral("")
    if (Object.keys(e).length > 0) return
    const datos = {
      nombre: limpiarNombres(form.nombre),
      apellido: limpiarNombres(form.apellido),
      cedula: soloDigitos(form.cedula),
      telefono: soloDigitos(form.telefono),
      email: form.email.trim(),
      direccion: limpiarNombres(form.direccion),
    }
    setGuardando(true)
    try {
      const res = reactivando
        ? await sociosService.reactivar(cajaId, socio.id, datos)
        : editando
          ? await sociosService.actualizar(cajaId, socio.id, datos)
          : await sociosService.crear(cajaId, { ...datos, fecha_ingreso: form.fecha_ingreso })
      await onGuardado(res.socio)
    } catch (err) {
      // El backend dice de qué campo es el error cuando es de uno solo (E9-T4: teléfono)
      const campo = err instanceof ApiError ? err.datos.campo : undefined
      const mensaje = err instanceof Error ? err.message : "No se pudo guardar la ficha"
      if (campo === "telefono" || campo === "direccion") setErrores({ [campo]: mensaje })
      else setErrorGeneral(mensaje)
    } finally {
      setGuardando(false)
    }
  }

  const vinculado = !!socio?.user_id

  return (
    <Modal
      abierto
      onCerrar={onCerrar}
      titulo={
        reactivando
          ? `Reactivar a ${socio.nombre} ${socio.apellido}`
          : editando
            ? `Editar a ${socio.nombre} ${socio.apellido}`
            : "Registrar socio"
      }
      ayuda={reactivando ? AYUDA.reactivarSocio : editando ? undefined : AYUDA.crearSocio}
      descripcion={
        reactivando
          ? `Vuelve a la caja desde hoy. Revisa sus datos de antes y escribe su dirección actual.`
          : editando
            ? undefined
            : "La ficha es el registro contable de la persona en esta caja. Puede registrarse aunque la persona no use DOMUS."
      }
      ancho="amplio"
      cerrarAlClicFuera={false}
    >
      <Form
        onSubmit={enviar}
        error={errorGeneral}
        actions={
          <>
            <Button
              type="submit"
              label={
                reactivando ? "Reactivar socio" : editando ? "Guardar cambios" : "Registrar socio"
              }
              loading={guardando}
            />
            <Button label="Cancelar" variant="ghost" onClick={onCerrar} />
          </>
        }
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <CamposNombres
              de="ficha"
              valor={{ nombres: form.nombre, apellidos: form.apellido }}
              onChange={(v) => setForm((f) => ({ ...f, nombre: v.nombres, apellido: v.apellidos }))}
              errores={{ nombres: errores.nombre, apellidos: errores.apellido }}
              onEditar={(campo) =>
                setErrores((er) => ({
                  ...er,
                  [campo === "nombres" ? "nombre" : "apellido"]: undefined,
                }))
              }
            />
          </div>
          <CampoCedula
            value={form.cedula}
            onChange={(v) => poner("cedula", v)}
            error={errores.cedula}
          />
          <CampoTelefono
            value={form.telefono}
            onChange={(v) => poner("telefono", v)}
            hint="Opcional. Celular de 10 dígitos o fijo de 9."
            error={errores.telefono}
          />
          <div className="sm:col-span-2">
            <TextField
              label="Correo"
              type="email"
              value={form.email}
              onChange={cambiar("email")}
              autoComplete="off"
              placeholder="nombre@correo.com"
              icon={Mail}
              hint={
                vinculado
                  ? "La ficha ya está vinculada a una cuenta de DOMUS. Cambiar el correo no la desvincula."
                  : "Opcional. Si la persona entra a la caja con un código de invitación y usa este mismo correo, su cuenta de DOMUS se vincula a la ficha y puede ver sus ahorros."
              }
              error={errores.email}
            />
          </div>
          <div className="sm:col-span-2">
            <TextField
              label="Dirección"
              value={form.direccion}
              onChange={cambiar("direccion")}
              placeholder="Calle, número, sector"
              maxLength={160}
              hint={
                reactivando
                  ? socio.direccion
                    ? `Antes: ${socio.direccion}. Escríbela de nuevo, aunque no haya cambiado.`
                    : "Escribe dónde vive ahora."
                  : "Opcional. Calle, número y sector."
              }
              error={errores.direccion}
              required={reactivando}
            />
          </div>
          {reactivando ? (
            <div className="flex flex-col gap-1 text-sm sm:col-span-2">
              <span className="font-medium text-primary">Reingreso</span>
              <span className="text-secondary">
                Desde hoy. Su primer ingreso fue el {fecha(socio.fecha_ingreso)} y salió el{" "}
                {fecha(socio.fecha_salida)}; el reparto de intereses no lo cuenta en los meses en
                que estuvo fuera. Sus cuentas siguen cerradas: se reabren desde Ahorros.
              </span>
            </div>
          ) : editando ? (
            <div className="flex flex-col gap-1 text-sm">
              <span className="font-medium text-primary">Fecha de ingreso</span>
              <span className="text-secondary">
                {fecha(socio.fecha_ingreso)}. Solo el coordinador la corrige, con un motivo, desde
                el botón del calendario en la lista de socios.
              </span>
            </div>
          ) : (
            <TextField
              label="Fecha de ingreso"
              type="date"
              value={form.fecha_ingreso}
              onChange={cambiar("fecha_ingreso")}
              max={hoyISO()}
              error={errores.fecha_ingreso}
              required
            />
          )}
        </div>
      </Form>
    </Modal>
  )
}
