// src/pages/Register.tsx
import { useState } from "react"
import { useLocation, useNavigate } from "react-router-dom"
import { Mail, MailCheck } from "lucide-react"
import { useAuth } from "../context/AuthContext"
import { authService } from "../api/auth.service"
import { ApiError } from "../api/api.client"
import { PaginaAcceso, EnlaceAcceso } from "../components/layout/PaginaAcceso"
import { Form } from "../components/Form"
import { TextField } from "../components/TextField"
import { Button } from "../components/Button"
import { IndicadorContrasena } from "../components/IndicadorContrasena"
import { ReenviarConfirmacion } from "./acceso/ReenviarConfirmacion"
import { CamposNombres, type ValorNombres } from "../components/CamposNombres"
import { limpiarNombres, validarContrasena, validarCorreo, validarNombres } from "../lib/validacion"

/**
 * Crear cuenta (HU-A01). Nombres y apellidos en dos campos (Etapa 8, T2): así la cuenta
 * nace con su nombre y el perfil lo muestra desde el primer día. La contraseña sigue la política de 8 caracteres con letras y
 * números, con el indicador de fortaleza debajo. La cuenta no entra hasta confirmar el
 * correo: al registrarse se muestra "Revisa tu correo", con la opción de reenviarlo.
 */

type Campo = "nombres" | "apellidos" | "email" | "password" | "confirm"

export default function Register() {
  const navigate = useNavigate()
  const { login } = useAuth()

  const [nombres, setNombres] = useState<ValorNombres>({ nombres: "", apellidos: "" })
  // Desde el inicio de sesión, con un correo sin cuenta, llega ya escrito
  const desdeLogin = (useLocation().state as { email?: unknown } | null)?.email
  const [email, setEmail] = useState(typeof desdeLogin === "string" ? desdeLogin : "")
  const [password, setPassword] = useState("")
  const [confirm, setConfirm] = useState("")
  const [errores, setErrores] = useState<Partial<Record<Campo, string>>>({})
  const [error, setError] = useState("")
  const [cargando, setCargando] = useState(false)
  // Correo al que se mandó el enlace de activación
  const [enviadoA, setEnviadoA] = useState<string | null>(null)
  // El correo ya tiene una cuenta: se ofrece entrar o recuperar la contraseña
  const [yaRegistrado, setYaRegistrado] = useState(false)

  function limpiar(campo: Campo) {
    setErrores((e) => ({ ...e, [campo]: undefined }))
  }

  async function crear() {
    const e: Partial<Record<Campo, string>> = {}
    if (validarNombres(nombres.nombres, "nombres"))
      e.nombres = validarNombres(nombres.nombres, "nombres")
    if (validarNombres(nombres.apellidos, "apellidos"))
      e.apellidos = validarNombres(nombres.apellidos, "apellidos")
    if (!email.trim()) e.email = "Escribe tu correo"
    else if (validarCorreo(email)) e.email = validarCorreo(email)
    if (validarContrasena(password)) e.password = validarContrasena(password)
    if (!e.password && password !== confirm) e.confirm = "Las contraseñas no coinciden"
    setErrores(e)
    setError("")
    setYaRegistrado(false)
    if (Object.keys(e).length > 0) return
    setCargando(true)
    try {
      const r = await authService.register({
        email: email.trim(),
        password,
        nombres: limpiarNombres(nombres.nombres),
        apellidos: limpiarNombres(nombres.apellidos),
      })
      if (r.confirmacion_pendiente) {
        setEnviadoA(email.trim())
        return
      }
      // Si Supabase no pidiera confirmar el correo, se entra directo
      await login(email.trim(), password)
      navigate("/perfil", { replace: true })
    } catch (err) {
      const mensaje = err instanceof Error ? err.message : "No se pudo crear la cuenta"
      // Si el backend rechaza un campo (nombres, apellidos o contraseña), el error va en él
      const campo = err instanceof ApiError ? err.datos.campo : undefined
      if (
        campo === "password" ||
        campo === "nombres" ||
        campo === "apellidos" ||
        campo === "email"
      ) {
        setErrores({ [campo]: mensaje })
        setYaRegistrado(err instanceof ApiError && err.datos.codigo === "correo_registrado")
      } else setError(mensaje)
      setCargando(false)
    }
  }

  if (enviadoA) {
    return (
      <PaginaAcceso
        titulo="Revisa tu correo"
        descripcion="Falta un paso para activar tu cuenta."
        icono={
          <span className="mb-2 flex size-12 items-center justify-center rounded-full bg-surface-2 text-estado-ok">
            <MailCheck size={24} aria-hidden="true" />
          </span>
        }
        pie={<EnlaceAcceso a="/login">Ir a iniciar sesión</EnlaceAcceso>}
      >
        <div className="flex flex-col gap-4">
          <p className="text-sm text-primary">
            Te enviamos un enlace a <strong className="font-medium">{enviadoA}</strong>. Ábrelo para
            activar la cuenta: hasta entonces no podrás iniciar sesión.
          </p>
          <p className="text-sm text-secondary">
            Si no llega en unos minutos, revisa la carpeta de correo no deseado o pide otro.
          </p>
          <ReenviarConfirmacion email={enviadoA} />
        </div>
      </PaginaAcceso>
    )
  }

  return (
    <PaginaAcceso
      titulo="Crear cuenta"
      descripcion="Con tu cuenta podrás crear una caja o unirte a la de tu organización."
      pie={
        <>
          ¿Ya tienes cuenta? <EnlaceAcceso a="/login">Inicia sesión</EnlaceAcceso>
        </>
      }
    >
      <Form
        onSubmit={crear}
        error={error}
        actions={<Button type="submit" label="Crear cuenta" loading={cargando} fullWidth />}
      >
        <CamposNombres
          valor={nombres}
          onChange={setNombres}
          errores={errores}
          onEditar={limpiar}
          autoFocus
        />
        <TextField
          label="Correo electrónico"
          type="email"
          name="email"
          autoComplete="email"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value)
            limpiar("email")
          }}
          placeholder="ana@cajacomunidad.ec"
          icon={Mail}
          error={errores.email}
          required
        />
        <div className="flex flex-col gap-2">
          <TextField
            label="Contraseña"
            type="password"
            name="new-password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value)
              limpiar("password")
            }}
            hint="Al menos 8 caracteres, con letras y números."
            error={errores.password}
            required
          />
          <IndicadorContrasena password={password} />
        </div>
        <TextField
          label="Confirmar contraseña"
          type="password"
          name="confirm-password"
          autoComplete="new-password"
          value={confirm}
          onChange={(e) => {
            setConfirm(e.target.value)
            limpiar("confirm")
          }}
          error={errores.confirm}
          required
        />
      </Form>
      {yaRegistrado && (
        <div className="flex flex-col gap-2 rounded-lg bg-surface-2 p-4 text-sm text-primary">
          <p>Si es tu correo, entra con tu contraseña o pide una nueva.</p>
          <p className="flex flex-wrap gap-x-4 gap-y-1">
            <EnlaceAcceso a="/login">Iniciar sesión</EnlaceAcceso>
            <EnlaceAcceso a="/forgot-password">¿Olvidaste tu contraseña?</EnlaceAcceso>
          </p>
        </div>
      )}
    </PaginaAcceso>
  )
}
