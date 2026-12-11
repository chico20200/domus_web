// backend/pruebas/rutas_api.js
// Compara las rutas del servidor con los encabezados `###` de API.md (E9-T7).
// Se corre con `node backend/pruebas/rutas_api.js`, sin dependencias.
// Termina con código 1 si hay una ruta sin documentar o una documentada que no existe.
//
// Rutas reales: cada `app.use("/api/…", xRoutes)` de server.js da el prefijo de su archivo,
// y cada `router.METODO("…")` de ese archivo, la ruta. Los nombres de los parámetros no
// cuentan (`:id` y `:cajaId` son lo mismo): se comparan como `:`.
//
// Documentadas: cada encabezado `### METODO /api/…`. Un encabezado puede juntar varias
// rutas separadas por " · ", cada una con su método y su ruta completa.

const fs = require("fs")
const path = require("path")

const RAIZ = path.join(__dirname, "..")
const servidor = fs.readFileSync(path.join(RAIZ, "server.js"), "utf8")

// require de cada variable de rutas: authRoutes → routes/auth.routes
const archivos = {}
for (const [, variable, archivo] of servidor.matchAll(
  /const (\w+) = require\("\.\/(routes\/[\w.]+)"\)/g,
)) {
  archivos[variable] = archivo
}

const normalizar = (ruta) =>
  ruta
    .replace(/:\w+/g, ":")
    .replace(/\/+$/, "")
    .replace(/\/{2,}/g, "/")

const reales = new Map()
for (const [, prefijo, variable] of servidor.matchAll(
  /app\.use\(\s*"(\/api[^"]*)",(?:[^)]*\),)?\s*(\w+)\s*\)/g,
)) {
  const fuente = fs.readFileSync(path.join(RAIZ, `${archivos[variable]}.js`), "utf8")
  for (const [, metodo, ruta] of fuente.matchAll(
    /router\.(get|post|put|delete|patch)\(\s*"([^"]+)"/g,
  )) {
    const clave = `${metodo.toUpperCase()} ${normalizar(prefijo + ruta)}`
    reales.set(clave, `${archivos[variable]}.js`)
  }
}

const api = fs.readFileSync(path.join(RAIZ, "API.md"), "utf8")
const documentadas = new Set()
for (const [, encabezado] of api.matchAll(/^### (.+)$/gm)) {
  for (const parte of encabezado.split(" · ")) {
    const m = parte.match(/^(GET|POST|PUT|DELETE|PATCH) (\/api\/\S+)/)
    if (m) documentadas.add(`${m[1]} ${normalizar(m[2])}`)
  }
}

const sinDocumentar = [...reales.keys()].filter((r) => !documentadas.has(r)).sort()
const inexistentes = [...documentadas].filter((r) => !reales.has(r)).sort()

console.log(`Rutas en el servidor: ${reales.size}`)
console.log(`Rutas en API.md: ${documentadas.size}`)
console.log(`\nSin documentar (${sinDocumentar.length}):`)
for (const r of sinDocumentar) console.log(`  ${r}  (${reales.get(r)})`)
console.log(`\nDocumentadas que no existen (${inexistentes.length}):`)
for (const r of inexistentes) console.log(`  ${r}`)

if (sinDocumentar.length || inexistentes.length) process.exit(1)
console.log("\nAPI.md y el servidor coinciden.")
