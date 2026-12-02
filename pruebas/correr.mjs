#!/usr/bin/env node
// Corre las pruebas del módulo (npm test): las del núcleo (pruebas/*.test.mjs), las traídas de Jarvis
// (pruebas/jarvis/*.test.mjs) y, si el ayudante está compilado (ayudante-mac/construir.sh), sus pruebas propias
// (--test-wake con «Oye Nuri», --test-gain, --test-mics). Cada una en su proceso; se detiene en la primera que falla.
// La prueba con grabaciones de «Oye Nuri» va aparte: npm run despertar.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui = dirname(fileURLToPath(import.meta.url));
const pruebas = [
  ...readdirSync(aqui).filter((f) => f.endsWith('.test.mjs')).sort().map((f) => [process.execPath, [join(aqui, f)]]),
  ...readdirSync(join(aqui, 'jarvis')).filter((f) => f.endsWith('.test.mjs')).sort().map((f) => [process.execPath, [join(aqui, 'jarvis', f)]]),
];
const ayudante = join(aqui, '..', 'ayudante-mac', 'build', 'neurona-voz');
if (existsSync(ayudante)) for (const p of ['--test-wake', '--test-gain', '--test-mics']) pruebas.push([ayudante, [p]]);
else console.log('(sin ayudante compilado: corre ayudante-mac/construir.sh para probar también el oído)');

for (const [bin, args] of pruebas) {
  const r = spawnSync(bin, args, { encoding: 'utf8', timeout: 120_000 });
  const nombre = args.length === 1 && args[0].startsWith('--') ? `ayudante ${args[0]}` : args[0].slice(aqui.length + 1);
  if (r.status !== 0) { console.log(`FALLA ${nombre}\n${r.stdout}\n${r.stderr}`); process.exit(1); }
  console.log(`ok ${nombre}: ${r.stdout.trim().split('\n').pop()}`);
}
console.log(`\n${pruebas.length} pruebas en verde`);
