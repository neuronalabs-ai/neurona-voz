#!/usr/bin/env node
// Prueba de «Oye Nuri» / «Hey Nuri» con grabaciones (pieza V2):
//
//   node pruebas/despertar/probar.mjs [--ayudante <binario>] [--grabar] [--solo positivas|negativas|radio|ingles] [--macos15]
//
// Graba cada frase de frases.mjs con `say` (16 kHz, solo la primera vez o con --grabar), la pasa por el oído real del
// ayudante (`--wake-file`, con el nombre «Nuri») y cuenta. --macos15 usa el reconocedor de macOS 15 (SFSpeechRecognizer)
// en una Mac más nueva. Termina con 1 si no llega a la meta: 18 de 20 positivas y
// 0 despertares en las negativas y la radio (las voces robóticas solo informan). Inglés: con el reconocedor en inglés,
// 18 de 20 y 0 despertares; cuenta aparte. Lo que escribió el reconocedor sale en pantalla para poder ajustar.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { INGLES, INGLES_NEGATIVAS, NEGATIVAS, POSITIVAS, RADIO, ROBOTICAS } from './frases.mjs';

const aqui = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const AYUDANTE = opt('--ayudante', join(aqui, '..', '..', 'ayudante-mac', 'build', 'neurona-voz'));
const NOMBRE = opt('--nombre', 'Nuri');
const MACOS15 = args.includes('--macos15') ? ['--legacy-recognizer'] : [];
const solo = opt('--solo', '');
const dir = join(aqui, 'grabaciones');
mkdirSync(dir, { recursive: true });

function grabar(tipo, i, [voz, ppm, frase]) {
  const f = join(dir, `${tipo}-${String(i + 1).padStart(2, '0')}.wav`);
  if (!existsSync(f) || args.includes('--grabar')) {
    // Un silencio antes, como en el cuarto: el oído ya está escuchando cuando la persona empieza a hablar.
    execFileSync('say', ['-v', voz, ...(ppm ? ['-r', String(ppm)] : []), '-o', f, '--data-format=LEI16@16000', `[[slnc 1000]] ${frase}`]);
  }
  return f;
}

function oir(f, ingles) {
  const idioma = ingles ? ['-AppleLanguages', '(en-US)'] : [];
  const out = execFileSync(AYUDANTE, ['--wake-name', NOMBRE, ...MACOS15, '--wake-file', f, ...idioma], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 120_000 });
  return JSON.parse(out.trim().split('\n').pop());
}

const grupos = [['positivas', POSITIVAS, true], ['negativas', NEGATIVAS, false], ['radio', RADIO, false], ['roboticas', ROBOTICAS, true],
  ['ingles', INGLES, true], ['ingles_negativas', INGLES_NEGATIVAS, false]].filter(([t]) => !solo || t.startsWith(solo));
const cuenta = {};
for (const [tipo, lista, quiere] of grupos) {
  let bien = 0;
  console.log(`\n== ${tipo} (${quiere ? 'deben despertar' : 'no deben despertar'})`);
  lista.forEach((frase, i) => {
    const r = oir(grabar(tipo, i, frase), tipo.startsWith('ingles'));
    const ok = r.woke === quiere;
    if (ok) bien++;
    console.log(`${ok ? 'ok  ' : 'FALLA'} ${tipo}-${String(i + 1).padStart(2, '0')} [${frase[0]}] despertó=${r.woke} oyó=«${r.heard}»${r.woke ? ` resto=«${r.rest}»` : ''}`);
  });
  cuenta[tipo] = { bien, total: lista.length };
}

console.log('\n== resultado');
for (const [t, { bien, total }] of Object.entries(cuenta)) console.log(`${t}: ${bien}/${total}`);
const p = cuenta.positivas, n = cuenta.negativas, r = cuenta.radio, ei = cuenta.ingles, en = cuenta.ingles_negativas;
const meta = (!p || p.bien >= 18) && (!n || n.bien === n.total) && (!r || r.bien === r.total)
  && (!ei || ei.bien >= ei.total - 2) && (!en || en.bien === en.total);
if (cuenta.roboticas) console.log('(roboticas: solo informa, no cuenta para la meta)');
console.log(meta ? 'META CUMPLIDA (18/20 positivas o más en cada idioma, 0 despertares falsos)' : 'NO llega a la meta');
process.exit(meta ? 0 : 1);
