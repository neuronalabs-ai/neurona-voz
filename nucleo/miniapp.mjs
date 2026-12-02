// Neurona Voz · abre la mini-app «Neurona Voz» y habla con ella por dos tuberías con nombre (prueba V0, 2-dic):
//   open -g -n --stdin <entrada> --stdout <salida> --stderr <registro> NeuronaVoz.app --args …
// Con `open` la Mac pide el micrófono a nombre de la mini-app y no de quien la lanzó. -n siempre: sin él, `open` reusa
// una mini-app viva y las tuberías nuevas nunca se conectan. Las tuberías se abren con tiempo límite (si la mini-app no
// arranca, abrir una tubería espera para siempre). Al cerrar la entrada, la mini-app se va sola.
import { execFile, execFileSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { chmodSync, mkdirSync, rmSync } from 'node:fs';
import { open } from 'node:fs/promises';
import { join } from 'node:path';

/**
 * app: ruta a NeuronaVoz.app. carpeta: carpeta privada para las tuberías y el registro (se crea con permisos 700).
 * args: argumentos para el ayudante. Devuelve { enviar(obj), cerrar(), pid, on('evento'|'cerrada', fn) }.
 */
export async function abrirMiniApp({ app, carpeta, args = [], esperaMs = 15_000, log = () => {} }) {
  mkdirSync(carpeta, { recursive: true, mode: 0o700 });
  chmodSync(carpeta, 0o700);
  const entrada = join(carpeta, 'entrada'), salida = join(carpeta, 'salida'), registro = join(carpeta, 'mini-app.log');
  rmSync(entrada, { force: true }); rmSync(salida, { force: true });
  execFileSync('mkfifo', ['-m', '600', entrada, salida]);

  execFile('open', ['-g', '-n', '--stdin', entrada, '--stdout', salida, '--stderr', registro, app, '--args', ...args], (e, _so, se) => {
    if (e) log('open falló', String(se || e.message).slice(0, 300));
  });

  // Cada open() de una tubería espera a la otra punta. Si la mini-app no llega a tiempo, abrimos la otra punta nosotros
  // para soltar la espera y avisamos del error.
  let vencido = false;
  const timer = setTimeout(() => {
    vencido = true;
    open(entrada, 'r').then((h) => h.close(), () => {});
    open(salida, 'w').then((h) => h.close(), () => {});
  }, esperaMs);
  const [escritor, lector] = await Promise.all([open(entrada, 'w'), open(salida, 'r')]);
  clearTimeout(timer);
  if (vencido) {
    await escritor.close().catch(() => {}); await lector.close().catch(() => {});
    throw new Error(`La mini-app de voz no arrancó en ${Math.round(esperaMs / 1000)} s`);
  }

  const ev = new EventEmitter();
  ev.pid = 0; ev.cerrada = false; // el pid llega con {"type":"pong"}
  let resto = '';
  // Del FileHandle mismo: con createReadStream(null, { fd }) el FileHandle queda suelto y el recolector cierra la tubería.
  const flujo = lector.createReadStream({ encoding: 'utf8', autoClose: true });
  flujo.on('data', (d) => {
    resto += d;
    let n;
    while ((n = resto.indexOf('\n')) >= 0) {
      const l = resto.slice(0, n); resto = resto.slice(n + 1);
      if (!l.trim()) continue;
      let m;
      try { m = JSON.parse(l); } catch { continue; }
      if (m.pid) ev.pid = m.pid;
      ev.emit('evento', m);
    }
  });
  const fin = () => { if (!ev.cerrada) { ev.cerrada = true; ev.emit('cerrada'); } };
  flujo.on('end', fin); flujo.on('close', fin); flujo.on('error', fin);

  let cola = Promise.resolve();
  return Object.assign(ev, {
    /** Una orden JSON por línea, en orden. */
    enviar(obj) {
      if (ev.cerrada) return;
      const linea = JSON.stringify(obj) + '\n';
      cola = cola.then(() => escritor.write(linea)).catch(() => fin());
    },
    /** Cierra la entrada: la mini-app dice adiós y se va sola. */
    async cerrar() {
      await cola.catch(() => {});
      await escritor.close().catch(() => {});
      rmSync(entrada, { force: true }); rmSync(salida, { force: true });
    },
  });
}
