/**
 * Validaciones de datos de personas en Ecuador (HU-O01). Devuelven el mensaje de error
 * o "" si el valor es válido, para ponerlo directo en el `error` del campo.
 */

/** Quita espacios y guiones: "170 111-2223" → "1701112223" */
export function soloDigitos(valor: string) {
  return valor.replace(/[\s-]/g, "")
}

/**
 * Lo que se puede teclear en la cédula y el teléfono (Etapa 8, T3): solo dígitos. Lo
 * pegado con espacios o guiones queda limpio; las letras no entran.
 */
export function filtrarDigitos(valor: string) {
  return valor.replace(/\D/g, "")
}

/**
 * Cédula ecuatoriana: 10 dígitos, provincia 01–24 o 30 (registrados en el exterior),
 * tercer dígito menor que 6 (persona natural) y dígito verificador del módulo 10.
 */
export function validarCedula(valor: string): string {
  const c = soloDigitos(valor)
  if (!c) return "Escribe la cédula"
  if (!/^\d{10}$/.test(c)) return "La cédula tiene 10 dígitos"
  const provincia = Number(c.slice(0, 2))
  if (!((provincia >= 1 && provincia <= 24) || provincia === 30)) {
    return "Los dos primeros dígitos no corresponden a una provincia"
  }
  if (Number(c[2]) >= 6) return "El tercer dígito de una cédula va de 0 a 5"
  let suma = 0
  for (let i = 0; i < 9; i++) {
    let p = Number(c[i]) * (i % 2 === 0 ? 2 : 1)
    if (p > 9) p -= 9
    suma += p
  }
  const verificador = (10 - (suma % 10)) % 10
  return verificador === Number(c[9]) ? "" : "La cédula no es válida: revisa los dígitos"
}

/**
 * Teléfono opcional de la ficha: celular de 10 dígitos (09…) o fijo de 9 con el código de
 * provincia (02…07). Desde la migración 028 ya no se acepta la forma con +593: el campo
 * admite solo dígitos, hasta 10.
 */
export function validarTelefono(valor: string): string {
  const t = soloDigitos(valor)
  if (!t) return ""
  if (/^09\d{8}$/.test(t) || /^0[2-7]\d{7}$/.test(t)) return ""
  return "Usa un celular de 10 dígitos (09…) o un fijo de 9 con el código de provincia"
}

/**
 * Dirección de la ficha (Etapa 8, T3; migración 028): opcional salvo al reactivar; si se
 * escribe, al menos 5 caracteres y 3 letras. "Calle 1" o "Quito" sí, "." o "s/n" no.
 */
export function validarDireccion(valor: string, obligatoria = false): string {
  const d = limpiarNombres(valor)
  if (!d) return obligatoria ? "Escribe su dirección actual" : ""
  const letras = d.replace(/[^\p{L}]/gu, "").length
  if (d.length < 5 || letras < 3) {
    return "Escribe una dirección real: al menos 5 caracteres, con calle o sector"
  }
  if (d.length > 160) return "La dirección tiene hasta 160 caracteres"
  return ""
}

/** Correo opcional, con la forma básica nombre@dominio.algo */
export function validarCorreo(valor: string): string {
  const e = valor.trim()
  if (!e) return ""
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? "" : "Revisa el correo: falta la @ o el dominio"
}

/**
 * Nombres o apellidos de una cuenta (Etapa 8, T1–T2; migración 027) o de una ficha (T3;
 * migración 028): obligatorios, solo
 * letras, con espacios, tildes, ñ, apóstrofo y guion ("María José", "O'Neil",
 * "Ruiz-Tagle"), de 3 a 60 caracteres. La misma regla validan el backend
 * (backend/utils/nombres.js) y la base (private.validar_nombres).
 */
export function validarNombres(
  valor: string,
  que: "nombres" | "apellidos",
  de: "cuenta" | "ficha" = "cuenta",
): string {
  // En la cuenta habla la persona ("Tus nombres"); en la ficha, quien la registra ("Los
  // nombres"), igual que private.validar_nombre_ficha (028)
  const sujeto = de === "cuenta" ? `Tus ${que}` : `Los ${que}`
  const n = limpiarNombres(valor)
  if (!n) return de === "cuenta" ? `Escribe tus ${que}` : `Escribe los ${que}`
  if (!/^[\p{L}][\p{L}' -]*$/u.test(n)) return `${sujeto} llevan solo letras y espacios`
  if (n.length < 3) return `${sujeto} tienen al menos 3 caracteres`
  if (n.length > 60) return `${sujeto} tienen hasta 60 caracteres`
  return ""
}

/** Sin espacios al inicio ni al final, y uno solo entre palabras */
export function limpiarNombres(valor: string) {
  return valor.trim().replace(/\s+/g, " ")
}

/** Lo que se puede teclear en nombres y apellidos: letras, espacio, apóstrofo y guion */
export function filtrarNombres(valor: string) {
  return valor.replace(/[^\p{L}' -]/gu, "")
}

/**
 * Nombre de la caja (HU004, E9-T3): de 3 a 80 caracteres con letras (con tildes y ñ),
 * números del 0 al 9, espacios, punto, guion, apóstrofo, º, ° y &, y al menos 3 letras o
 * números. La misma regla, en el mismo orden y con los mismos mensajes, validan el backend
 * (backend/utils/validacion.js, errorNombreCaja) y la base (private.validar_caja, 034).
 */
export function validarNombreCaja(valor: string): string {
  const n = limpiarNombreCaja(valor)
  if (!n) return "Escribe el nombre de la caja"
  // Se cuentan caracteres, como length en la base
  const largo = [...n].length
  if (largo < 3 || largo > 80) return "El nombre tiene de 3 a 80 caracteres"
  if (!/^[\p{L}0-9 .'º°&-]+$/u.test(n)) {
    return "El nombre lleva letras, números, espacios, punto, guion, apóstrofo, º, ° o &"
  }
  // º cuenta como letra en JavaScript y en la base: se descuenta a mano
  if ((n.match(/[\p{L}0-9]/gu) ?? []).filter((c) => c !== "º").length < 3) {
    return "El nombre lleva al menos 3 letras o números"
  }
  return ""
}

/**
 * El nombre como lo guarda la base: tildes en su forma compuesta (NFC), sin espacios en
 * los extremos y uno solo entre palabras
 */
export function limpiarNombreCaja(valor: string) {
  return valor.normalize("NFC").trim().replace(/\s+/g, " ")
}

/** Largos de la descripción de la caja: los mismos del backend y de la base (029) */
export const MINIMO_DESCRIPCION_CAJA = 20
export const LARGO_DESCRIPCION_CAJA = 300

/** La descripción como la guarda la base: forma compuesta y sin espacios de más */
export function limpiarDescripcionCaja(valor: string) {
  return valor.normalize("NFC").trim().replace(/\s+/g, " ")
}

/** Descripción de la caja (029): de 20 a 300 caracteres. Mismos mensajes que el backend */
export function validarDescripcionCaja(valor: string): string {
  const d = limpiarDescripcionCaja(valor)
  if (!d) return "Cuenta en una frase para quién es la caja y qué hace"
  const largo = [...d].length
  if (largo < MINIMO_DESCRIPCION_CAJA) {
    return `Cuenta en al menos ${MINIMO_DESCRIPCION_CAJA} caracteres para quién es la caja y qué hace`
  }
  if (largo > LARGO_DESCRIPCION_CAJA) {
    return `La descripción tiene hasta ${LARGO_DESCRIPCION_CAJA} caracteres`
  }
  return ""
}

/** Teléfono del perfil (HU016): opcional, y si se escribe, exactamente 10 dígitos */
export function validarTelefonoPerfil(valor: string): string {
  const t = soloDigitos(valor)
  if (!t) return ""
  return /^\d{10}$/.test(t) ? "" : "El teléfono tiene exactamente 10 dígitos"
}

/**
 * Política de contraseña (HU-A01): al menos 8 caracteres, con letras y números. La misma
 * regla valida el backend (backend/utils/contrasena.js) al registrar y al restablecer.
 */
export const REQUISITOS_CONTRASENA: { texto: string; cumple: (p: string) => boolean }[] = [
  { texto: "Al menos 8 caracteres", cumple: (p) => p.length >= 8 },
  { texto: "Una letra", cumple: (p) => /\p{L}/u.test(p) },
  { texto: "Un número", cumple: (p) => /\d/.test(p) },
]

export function validarContrasena(valor: string): string {
  if (!valor) return "Escribe una contraseña"
  if (valor.length < 8) return "Usa al menos 8 caracteres"
  if (!REQUISITOS_CONTRASENA.every((r) => r.cumple(valor))) {
    return "Combina letras y números"
  }
  return ""
}

export type FuerzaContrasena = "vacia" | "debil" | "aceptable" | "fuerte"

/**
 * Qué tan difícil de adivinar es la contraseña, para el indicador. Débil: no cumple la
 * política. Aceptable: la cumple. Fuerte: además tiene 12 caracteres o más y mezcla
 * mayúsculas con minúsculas o lleva algún símbolo.
 */
export function fuerzaContrasena(valor: string): FuerzaContrasena {
  if (!valor) return "vacia"
  if (validarContrasena(valor)) return "debil"
  const mezcla = /\p{Lu}/u.test(valor) && /\p{Ll}/u.test(valor)
  const simbolo = /[^\p{L}\d]/u.test(valor)
  return valor.length >= 12 && (mezcla || simbolo) ? "fuerte" : "aceptable"
}
