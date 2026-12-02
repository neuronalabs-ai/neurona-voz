#!/usr/bin/env node
// Prueba V0 · abre la mini-app como la abriría el motor (scripts/servidor/voz.mjs): con `open -g` por LaunchServices,
// igual que el cerebro abre las manos (server/src/manos/adaptadores/casa.ts › argumentosOpen), y con su entrada y
// salida en tuberías con nombre (`open --stdin/--stdout`), para no tocar el Swift de Jarvis.
//
//   node lanzar-como-motor.mjs [eco] [pedir_mic] [pedir_voz] [pastilla] [--esperar <s>]
//
// Imprime cada evento de la mini-app. Al final cierra la entrada y comprueba que la mini-app se fue sola.
import { execFile, execFileSync } from 'node:child_process'
import { createReadStream, mkdtempSync, rmSync } from 'node:fs'
import { open } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const APP = process.env.V0_APP || join(dirname(fileURLToPath(import.meta.url)), 'build', 'NeuronaVozPrueba.app')
const args = process.argv.slice(2)
const i = args.indexOf('--esperar')
const esperarS = i >= 0 ? Number(args[i + 1]) : 5
const ordenes = args.filter((a, k) => !a.startsWith('--') && (i < 0 || k !== i + 1))

const dir = mkdtempSync(join(tmpdir(), 'neurona-voz-v0-'))  // 0700, como DATOS/voz/ en la real
const entrada = join(dir, 'entrada'), salida = join(dir, 'salida')
execFileSync('mkfifo', ['-m', '600', entrada, salida])
const t0 = Date.now()
const ms = () => `${String(Date.now() - t0).padStart(5)} ms`

// -n: sin él, si ya hay una mini-app viva, `open` la reusa y las tuberías nuevas nunca se conectan (probado 2-dic).
execFile('open', ['-g', '-n', '--stdin', entrada, '--stdout', salida, '--env', 'NEURONA_VOZ_PRUEBA=1', APP], (e, so, se) => {
  console.log(`${ms()} open terminó${e ? ` con error: ${se || e.message}` : ' bien'}`)
})

// Abrir las dos puntas sin bloquear: cada open() de una tubería espera a que la otra punta exista.
const [escritor, lector] = await Promise.all([open(entrada, 'w'), open(salida, 'r')])
console.log(`${ms()} tuberías conectadas`)
let pid = 0
const eventos = []
let resto = ''
createReadStream(null, { fd: lector.fd, encoding: 'utf8' }).on('data', (d) => {
  resto += d
  let n
  while ((n = resto.indexOf('\n')) >= 0) {
    const l = resto.slice(0, n); resto = resto.slice(n + 1)
    try { const ev = JSON.parse(l); eventos.push(ev); if (ev.pid) pid = ev.pid } catch { /* */ }
    console.log(`${ms()} ← ${l}`)
  }
})
const mandar = async (o) => { console.log(`${ms()} → ${JSON.stringify(o)}`); await escritor.write(JSON.stringify(o) + '\n') }

await new Promise(r => setTimeout(r, 800))
await mandar({ cmd: 'estado' })
for (const o of ordenes) await mandar(o === 'eco' ? { cmd: 'eco', texto: 'hola desde el motor' } : { cmd: o })
await new Promise(r => setTimeout(r, esperarS * 1000))

if (pid) {
  try { console.log(`${ms()} proceso: ${execFileSync('ps', ['-o', 'pid=,ppid=,comm=', '-p', String(pid)], { encoding: 'utf8' }).trim()}`) } catch { console.log(`${ms()} proceso ${pid}: ya no existe`) }
}
console.log(`${ms()} cierro la entrada (como si el motor se apagara)`)
await escritor.close()
await new Promise(r => setTimeout(r, 1500))
let vivo = false
if (pid) { try { process.kill(pid, 0); vivo = true } catch { /* */ } }
console.log(`${ms()} ¿la mini-app sigue viva tras cerrar la entrada? ${vivo ? 'SÍ (mal)' : 'no (bien)'}`)
if (vivo) process.kill(pid, 'SIGTERM')
rmSync(dir, { recursive: true, force: true })
process.exit(0)
