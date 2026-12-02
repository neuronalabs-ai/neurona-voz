#!/usr/bin/env node
// Prueba con Gemini de verdad (cuesta unos centavos de la llave): el núcleo (voz.mjs) con una mini-app falsa que, en
// lugar del micrófono, manda frases grabadas con `say` a ritmo real. Nada suena en la Mac: su voz solo se cuenta.
//
//   <la llave en la primera línea de la entrada> | node pruebas/en-vivo/llamada-real.mjs [--silencio-s 40]
//   (en esta Mac: ~/Backups/boveda/boveda llave GEMINI_API_KEY <nombre> | node pruebas/en-vivo/llamada-real.mjs)
//
// Comprueba, en una llamada real: 1) contesta y se llama Nuri; 2) interrumpirla la calla (corte local y el aviso de
// Gemini); 3) cuelga sola tras el silencio; 4) en otra llamada, «gracias, es todo» hace que use `colgar` y cuelgue.
import { execFileSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { geminiConnect } from '../../nucleo/live.mjs';
import { createVoz } from '../../nucleo/voz.mjs';

const aqui = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const SILENCIO_S = Number(args[args.indexOf('--silencio-s') + 1]) || 40;
const llave = await new Promise((r) => createInterface({ input: process.stdin }).once('line', (l) => r(l.trim())));
if (!llave) { console.error('falta la llave en la entrada'); process.exit(2); }

const t0 = Date.now();
const ms = () => `${String(((Date.now() - t0) / 1000).toFixed(1)).padStart(6)} s`;
const dir = mkdtempSync(join(tmpdir(), 'neurona-voz-real-'));

// Una frase de Paulina a 16 kHz s16le mono, sin la cabecera WAV (la de say mide 4096 bytes: se busca el bloque «data»).
function frase(texto, n) {
  const f = join(dir, `f${n}.wav`);
  execFileSync('say', ['-v', 'Paulina', '-o', f, '--data-format=LEI16@16000', texto]);
  const b = readFileSync(f);
  const i = b.indexOf(Buffer.from('data'));
  return b.subarray(i + 8);
}
const TRAMA = 640; // 20 ms
const silencio = Buffer.alloc(TRAMA);
const fuerte = (pcm) => { const o = Buffer.from(pcm); for (let i = 0; i < o.length; i += 2) o.writeInt16LE(Math.max(-32768, Math.min(32767, o.readInt16LE(i) * 3)), i); return o; };

// La mini-app falsa: el micrófono es una cola de audio que se manda a ritmo real mientras la llamada lo pide.
const app = new EventEmitter();
let capturando = false, cola = Buffer.alloc(0), cortes = [], estados = [];
const voces = { trozos: 0, ms: 0 };
app.enviar = (o) => {
  if (o.cmd === 'live_capture') { capturando = o.on; console.log(`${ms()} micrófono ${o.on ? 'abierto' : 'cerrado'}`); }
  if (o.cmd === 'voz' && o.pcm) { voces.trozos++; voces.ms += (Buffer.byteLength(o.pcm, 'base64') / 2 / (o.rate || 24000)) * 1000; }
  if (o.cmd === 'voz' && o.stop) { cortes.push(Date.now()); console.log(`${ms()} pastilla: ¡calla! (corte)`); }
  if (o.cmd === 'pastilla_estado') estados.push(o.estado);
  if (o.cmd === 'pastilla') console.log(`${ms()} pastilla ${o.on ? 'visible' : 'oculta'}`);
};
app.cerrar = async () => {};
setInterval(() => {
  if (!capturando) return;
  let t = silencio;
  if (cola.length) { if (!empezoCola) empezoCola = Date.now(); t = cola.subarray(0, TRAMA); cola = cola.subarray(TRAMA); if (t.length < TRAMA) t = Buffer.concat([t, Buffer.alloc(TRAMA - t.length)]); }
  app.emit('evento', { type: 'pcm', data: t.toString('base64') });
}, 20);
let empezoCola = 0; // cuándo salió la primera trama de lo último que se dijo
const decir = (pcm) => { cola = Buffer.concat([cola, pcm]); empezoCola = 0; };
// Las frases se graban antes de empezar: `say` bloquea y, a media llamada, frenaría el micrófono falso.
const F = {
  nombre: frase('Hola, ¿cómo te llamas?', 1),
  larga: frase('Cuéntame con detalle, en varias frases, cómo se hace una buena taza de café de olla.', 2),
  encima: fuerte(frase('Espera, espera, para un momento por favor.', 3)),
  adios: frase('Gracias Nuri, eso es todo, adiós.', 4),
};

// El transporte real, con un oído para la prueba: lo que dijo cada quien y los avisos de Gemini.
let dijoElla = '', oyo = '', interrumpida = [], herramientas = [], turnos = 0;
const connect = async (params) => {
  const cb = params.callbacks;
  return geminiConnect(llave)({ ...params, callbacks: { ...cb, onmessage: (m) => {
    const c = m.serverContent;
    if (c?.outputTranscription?.text) dijoElla += c.outputTranscription.text;
    if (c?.inputTranscription?.text) oyo += c.inputTranscription.text;
    if (c?.interrupted) { interrumpida.push(Date.now()); console.log(`${ms()} Gemini: interrumpida`); }
    if (c?.turnComplete) { turnos++; console.log(`${ms()} turno ${turnos} · oyó «${oyo.trim()}» · dijo «${dijoElla.trim()}»`); oyo = ''; dijoElla = ''; }
    if (m.toolCall) for (const f of m.toolCall.functionCalls ?? []) { herramientas.push(f.name); console.log(`${ms()} función: ${f.name}`); }
    cb.onmessage(m);
  } } });
};

const finales = [];
const voz = createVoz({
  miniapp: app, llave, connect, silencioMs: SILENCIO_S * 1000,
  reglas: readFileSync(join(aqui, '..', '..', 'nucleo', 'reglas.md'), 'utf8').replaceAll('{{NOMBRE}}', 'Nuri').replaceAll('{{IDIOMA}}', 'español de México'),
  aviso: (r, t) => console.log(`${ms()} AVISO ${r}: ${t}`),
  registro: (tipo, d) => { if (tipo === 'live_error') console.log(`${ms()} error de la llamada: ${JSON.stringify(d)}`); if (tipo === 'live_end') { finales.push(d.why); console.log(`${ms()} colgó: ${d.why} (${JSON.stringify(d)})`); } },
});
voz.arrancar();
const hasta = async (fn, s, que) => { const l = Date.now() + s * 1000; while (!fn()) { if (Date.now() > l) throw new Error(`no pasó: ${que}`); await new Promise((r) => setTimeout(r, 50)); } };
const resultado = {};

try {
  // 1) Contesta y dice su nombre.
  voz.llamar();
  await hasta(() => capturando, 20, 'abrir la llamada');
  decir(F.nombre);
  await hasta(() => turnos >= 1 && voces.trozos > 0, 40, 'que conteste');
  resultado.contesta = voces.trozos > 0;
  // 2) Interrumpirla: una pregunta de respuesta larga y, cuando ya está hablando, hablarle encima.
  const antes = voces.trozos;
  decir(F.larga);
  await hasta(() => voces.trozos > antes + 15, 40, 'que empiece a contestar largo');
  decir(F.encima);
  await hasta(() => empezoCola, 2, 'que salga la primera trama');
  const encima = empezoCola;
  await hasta(() => cortes.some((t) => t >= encima), 10, 'el corte');
  resultado.corteMs = cortes.find((t) => t >= encima) - encima;
  await hasta(() => interrumpida.some((t) => t >= encima), 10, 'el aviso de Gemini').catch((e) => console.log(`${ms()} ${e.message}`));
  resultado.interrumpidaGeminiMs = interrumpida.find((t) => t >= encima) ? interrumpida.find((t) => t >= encima) - encima : null;
  resultado.corteFueLocal = resultado.interrumpidaGeminiMs === null || resultado.corteMs < resultado.interrumpidaGeminiMs;
  // 3) Silencio hasta que cuelgue sola.
  const callado = Date.now();
  await hasta(() => finales.length >= 1, SILENCIO_S + 60, 'colgar por silencio');
  resultado.colgo1 = finales[0];
  resultado.segundosHastaColgar = Math.round((Date.now() - callado) / 1000);
  resultado.micCerradoTrasColgar = !capturando;
  // 4) Otra llamada: «gracias, es todo» → usa colgar y cuelga al terminar de despedirse.
  voz.llamar();
  await hasta(() => capturando, 20, 'abrir la segunda llamada');
  decir(F.adios);
  await hasta(() => finales.length >= 2, 40, 'colgar tras la despedida');
  resultado.colgo2 = finales[1];
  resultado.usoColgar = herramientas.includes('colgar');
} catch (e) {
  resultado.error = e.message;
}
await voz.apagar();
rmSync(dir, { recursive: true, force: true });
resultado.voz = { trozos: voces.trozos, segundos: Math.round(voces.ms / 100) / 10 };
console.log(`\nRESULTADO ${JSON.stringify(resultado)}`);
const ok = resultado.contesta && resultado.corteMs < 500 && resultado.colgo1 === 'silencio' && resultado.micCerradoTrasColgar
  && resultado.colgo2 === 'despedida' && resultado.usoColgar;
console.log(ok ? 'LLAMADA REAL EN VERDE' : 'LLAMADA REAL CON FALLAS');
process.exit(ok ? 0 : 1);
