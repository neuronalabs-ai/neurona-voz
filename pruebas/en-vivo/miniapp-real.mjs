#!/usr/bin/env node
// Prueba de la mini-app compilada (ayudante-mac/build/NeuronaVoz.app), abierta como la abre el núcleo (`open -g -n`
// con tuberías), sin micrófono ni llave:
//   1) el oído real oye «Oye Nuri» en una grabación (--test-live: la grabación hace de cuarto) y avisa live_wake;
//   2) la pastilla aparece y su reproductor tiene audio en curso (un tono casi mudo: no molesta);
//   3) al cerrar la entrada, la mini-app se va sola.
//   node pruebas/en-vivo/miniapp-real.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { abrirMiniApp } from '../../nucleo/miniapp.mjs';

const aqui = dirname(fileURLToPath(import.meta.url));
const APP = process.env.NEURONA_VOZ_APP || join(aqui, '..', '..', 'ayudante-mac', 'build', 'NeuronaVoz.app');
const dir = mkdtempSync(join(tmpdir(), 'neurona-voz-miniapp-'));
const wav = join(dir, 'cuarto.wav');
// 3 s de silencio (para que llegue la orden de modo en vivo antes que la frase) y la frase.
execFileSync('say', ['-v', 'Paulina', '-o', wav, '--data-format=LEI16@16000', '[[slnc 3000]] Oye Nuri, ¿qué tengo hoy?']);

const t0 = Date.now();
const ms = () => `${String(Date.now() - t0).padStart(6)} ms`;
const eventos = [];
const hasta = async (fn, s, que) => { const l = Date.now() + s * 1000; while (!fn()) { if (Date.now() > l) throw new Error(`no pasó: ${que}`); await new Promise((r) => setTimeout(r, 50)); } };
const r = {};
let app;
try {
  app = await abrirMiniApp({ app: APP, carpeta: join(dir, 'tubos'), args: ['--test-live', wav, '--wake-name', 'Nuri', '--highlight', 'off'], log: (...a) => console.log(ms(), ...a) });
  console.log(`${ms()} tuberías conectadas`);
  app.on('evento', (m) => { eventos.push(m); if (m.type !== 'level') console.log(`${ms()} ← ${JSON.stringify(m).slice(0, 160)}`); });
  for (const o of [{ cmd: 'live_mode', on: true }, { cmd: 'wake_name', word: 'Nuri' }, { cmd: 'wake', on: true }, { cmd: 'ping' }]) app.enviar(o);
  await hasta(() => app.pid, 10, 'pong con el pid');
  r.pid = app.pid;
  r.padre = execFileSync('ps', ['-o', 'ppid=', '-p', String(app.pid)], { encoding: 'utf8' }).trim();
  await hasta(() => eventos.some((e) => e.type === 'live_wake'), 40, 'live_wake');
  r.oyoOyeNuri = true;
  r.msHastaOye = Date.now() - t0;
  // La pastilla con un tono de 1 s a 24 kHz casi mudo (amplitud 0.001).
  app.enviar({ cmd: 'pastilla', on: true });
  app.enviar({ cmd: 'pastilla_estado', estado: 'hablando', texto: 'Prueba de la pastilla' });
  await hasta(() => eventos.some((e) => e.type === 'pastilla' && e.lista), 10, 'que cargue la página');
  const b = Buffer.alloc(24000 * 2);
  for (let i = 0; i < 24000; i++) b.writeInt16LE(Math.round(Math.sin(i / 10) * 33), i * 2);
  app.enviar({ cmd: 'voz', id: 'prueba-1', rate: 24000, pcm: b.toString('base64') });
  await new Promise((res) => setTimeout(res, 400));
  app.enviar({ cmd: 'pastilla_sonando' });
  await hasta(() => eventos.some((e) => e.type === 'pastilla_audio'), 5, 'respuesta de la pastilla');
  r.pastillaSonando = eventos.find((e) => e.type === 'pastilla_audio').sonando === true;
  app.enviar({ cmd: 'voz', stop: true });
  app.enviar({ cmd: 'pastilla', on: false });
} catch (e) {
  r.error = e.message;
}
if (app) {
  await app.cerrar();
  await new Promise((res) => setTimeout(res, 2000));
  let vivo = false;
  if (r.pid) { try { process.kill(r.pid, 0); vivo = true; } catch { /* se fue */ } }
  r.seFueSola = r.pid ? !vivo : null;
  if (vivo) process.kill(r.pid, 'SIGTERM');
}
rmSync(dir, { recursive: true, force: true });
console.log(`\nRESULTADO ${JSON.stringify(r)}`);
const ok = r.oyoOyeNuri && r.padre === '1' && r.pastillaSonando && r.seFueSola;
console.log(ok ? 'MINI-APP EN VERDE' : 'MINI-APP CON FALLAS');
process.exit(ok ? 0 : 1);
