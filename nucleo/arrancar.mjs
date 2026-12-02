#!/usr/bin/env node
// Neurona Voz · la entrada del núcleo. La arranca el motor de Neurona (scripts/servidor/voz.mjs) como hijo, con el
// Node que Neurona ya trae, solo si la voz está prendida y hay llave:
//
//   node nucleo/arrancar.mjs        (y en su entrada, UNA línea JSON con la configuración)
//
// La primera línea de la entrada trae la configuración y los secretos (nunca por argumentos, variables ni archivos:
// esos se ven con `ps` o quedan en disco):
//   { "llave": "<Gemini>", "app": "<ruta a NeuronaVoz.app>", "carpeta": "<carpeta privada>",
//     "cerebro": { "modulo": "<ruta a cerebro.mjs>", "url": "http://127.0.0.1:<puerto>", "token": "<credencial>" },
//     "nombre": "Nuri", "voz": "<voz de Gemini>", "silencioS": 40, "topeLlamadaMin": 15, "topeDiaMin": 60, "idioma": "es" }
// «idioma» ('es' o 'en', el que la persona eligió en Neurona) decide el idioma de los avisos, la pastilla y de la voz.
// Lo usado en el día (tope M1) se guarda en <carpeta>/uso-voz.json: solo la fecha y los milisegundos.
// Después, la entrada queda abierta como vigía: cuando el motor muere o la cierra, el núcleo cuelga, cierra la
// mini-app (que se va sola) y sale. Registros en la salida de errores, una línea JSON cada uno, sin lo dicho.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { abrirMiniApp } from './miniapp.mjs';
import { createVoz, herramientasDeCerebro, idiomaDe } from './voz.mjs';

const aqui = dirname(fileURLToPath(import.meta.url));
const registro = (tipo, datos = {}) => process.stderr.write(`${JSON.stringify({ t: new Date().toISOString(), tipo, ...datos })}\n`);

const lineas = createInterface({ input: process.stdin });
const primera = await new Promise((res) => { lineas.once('line', res); lineas.once('close', () => res(null)); });
if (!primera) { registro('sin_configuracion'); process.exit(2); }
let conf;
try { conf = JSON.parse(primera); } catch { registro('configuracion_invalida'); process.exit(2); }
if (!conf.llave) { registro('sin_llave'); process.exit(2); }
if (!conf.app || !conf.carpeta) { registro('falta_app_o_carpeta'); process.exit(2); }

let herramientas = [];
if (conf.cerebro?.modulo) {
  const { HERRAMIENTAS, crearCerebro } = await import(pathToFileURL(conf.cerebro.modulo).href);
  const cerebro = crearCerebro({ url: conf.cerebro.url, token: conf.cerebro.token });
  herramientas = herramientasDeCerebro(HERRAMIENTAS, (nombre, args) => cerebro.ejecutar(nombre, args));
}
const nombre = conf.nombre || 'Nuri';
const idioma = idiomaDe(conf.idioma);
const reglas = readFileSync(join(aqui, 'reglas.md'), 'utf8').replaceAll('{{NOMBRE}}', nombre)
  .replaceAll('{{IDIOMA}}', idioma === 'en' ? 'inglés (English, US)' : 'español de México');

const miniapp = await abrirMiniApp({ app: conf.app, carpeta: conf.carpeta, args: ['--highlight', 'off', '--no-mute'], log: registro });
const voz = createVoz({
  miniapp, llave: conf.llave, reglas, herramientas, nombre, voz: conf.voz || undefined,
  silencioMs: (Number(conf.silencioS) || 40) * 1000,
  topeLlamadaMs: (Number(conf.topeLlamadaMin) || 15) * 60_000,
  topeDiaMs: (Number(conf.topeDiaMin) || 60) * 60_000,
  usoDia: {
    leer: () => { try { return JSON.parse(readFileSync(join(conf.carpeta, 'uso-voz.json'), 'utf8')); } catch { return null; } },
    guardar: (u) => writeFileSync(join(conf.carpeta, 'uso-voz.json'), JSON.stringify(u), { mode: 0o600 }),
  },
  idioma,
  aviso: (razon) => registro('aviso', { razon }),
  registro,
});
voz.arrancar();
registro('lista', { botones: herramientas.map((h) => h.name) });

let saliendo = false;
const salir = async (por) => {
  if (saliendo) return;
  saliendo = true;
  registro('apagando', { por });
  await voz.apagar().catch(() => {});
  process.exit(0);
};
lineas.on('line', (l) => { // órdenes del motor: {"cmd":"llamar"} / {"cmd":"colgar"} / {"cmd":"pedir_permisos"}
  try {
    const m = JSON.parse(l);
    if (m.cmd === 'llamar') voz.llamar();
    else if (m.cmd === 'colgar') voz.colgar('motor');
    else if (m.cmd === 'pedir_permisos') voz.pedirPermisos();
  } catch { /* línea que no es JSON */ }
});
lineas.on('close', () => salir('entrada_cerrada'));
miniapp.on('cerrada', () => salir('miniapp_cerrada'));
for (const s of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(s, () => salir(s));
