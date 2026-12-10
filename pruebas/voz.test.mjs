// Neurona Voz · el núcleo (voz.mjs) con una mini-app falsa y un Gemini falso: «Oye Nuri» abre la llamada, el
// micrófono entra, su voz sale a la pastilla, interrumpirla la calla, y la llamada cuelga sola por silencio, por la
// función `colgar` cuando termina de despedirse, con el botón y al dormir la Mac. Run: npm test
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { herramienta } from '../nucleo/herramientas.mjs';
import { AVISOS, AVISOS_EN, createVoz, herramientasDeCerebro, idiomaDe } from '../nucleo/voz.mjs';

const until = async (fn, ms = 2000) => {
  const t0 = Date.now();
  while (!fn()) { if (Date.now() - t0 > ms) throw new Error('timed out'); await new Promise((r) => setTimeout(r, 5)); }
};
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

const miniappFalsa = () => {
  const ev = new EventEmitter();
  ev.enviadas = [];
  ev.cerrada = false;
  ev.enviar = (o) => ev.enviadas.push(o);
  ev.cerrar = async () => { ev.cerrada = true; };
  ev.dice = (m) => ev.emit('evento', m); // lo que manda el ayudante
  ev.ordenes = (cmd) => ev.enviadas.filter((o) => o.cmd === cmd);
  return ev;
};
const geminiFalso = () => {
  const calls = [];
  const connect = async (params) => {
    const s = {
      params, sent: [], closed: false,
      sendRealtimeInput: (m) => s.sent.push({ realtime: m }),
      sendToolResponse: (m) => s.sent.push({ tool: m }),
      close() { s.closed = true; },
      server: (msg) => params.callbacks.onmessage(msg),
    };
    calls.push(s);
    return s;
  };
  return { connect, calls };
};
// 21 ms de 16 kHz s16le mono, un seno a `nivel` de la escala, en base64 (lo que trae un {"type":"pcm"} del ayudante).
const trama = (nivel) => {
  const n = 336, b = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / 3) * nivel * 32767), i * 2);
  return b.toString('base64');
};
const suVoz = (ms = 500) => Buffer.alloc(Math.round(24 * ms) * 2).toString('base64'); // ms de silencio a 24 kHz

const armar = (mas = {}) => {
  const app = miniappFalsa(), g = geminiFalso(), avisos = [], reg = [];
  let reloj = 1_000_000;
  const voz = createVoz({
    miniapp: app, llave: 'llave-de-prueba', reglas: 'Te llamas Nuri.', connect: g.connect, pulsoMs: 5,
    silencioMs: 40_000, ahora: () => reloj, aviso: (r, t) => avisos.push([r, t]), registro: (t, d) => reg.push([t, d]), ...mas,
  });
  return { app, g, voz, avisos, reg, avanza: (ms) => { reloj += ms; }, s: () => g.calls.at(-1) };
};

{ // Arrancar: modo en vivo, el nombre Nuri y el oído encendido; nada de llamada ni de pastilla todavía.
  const { app, voz, g } = armar();
  voz.arrancar();
  assert.deepEqual(app.ordenes('live_mode'), [{ cmd: 'live_mode', on: true }]);
  assert.deepEqual(app.ordenes('wake_name'), [{ cmd: 'wake_name', word: 'Nuri' }]);
  assert.deepEqual(app.ordenes('wake'), [{ cmd: 'wake', on: true }]);
  assert.equal(g.calls.length, 0);
  assert.equal(app.ordenes('pastilla').length, 0);
  await voz.apagar();
}

{ // «Oye Nuri» abre la llamada: pastilla, micrófono, el micrófono entra a Gemini y su voz sale a la pastilla.
  const { app, voz, g, s } = armar();
  voz.arrancar();
  app.dice({ type: 'live_wake' });
  await until(() => g.calls.length === 1 && app.ordenes('live_capture').length);
  assert.deepEqual(app.ordenes('pastilla')[0], { cmd: 'pastilla', on: true });
  assert.deepEqual(app.ordenes('live_capture'), [{ cmd: 'live_capture', on: true }]);
  assert.match(s().params.config.systemInstruction, /Te llamas Nuri/);
  const decl = s().params.config.tools[0].functionDeclarations.map((d) => d.name);
  assert.deepEqual(decl, ['colgar'], 'sin cerebro, solo el botón de colgar');
  app.dice({ type: 'pcm', data: trama(0.01) });
  assert.equal(s().sent.at(-1).realtime.audio.mimeType, 'audio/pcm;rate=16000');
  s().server({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: suVoz(300) } }] } } });
  const voces = app.ordenes('voz');
  assert.equal(voces.at(-1).rate, 24000);
  assert.ok(voces.at(-1).pcm);
  assert.ok(app.ordenes('pastilla_estado').some((o) => o.estado === 'hablando'));
  // Otro «Oye Nuri» durante la llamada no la cuelga ni abre otra.
  app.dice({ type: 'live_wake' });
  await espera(20);
  assert.equal(g.calls.length, 1);
  assert.equal(voz.llamada.open, true);
  await voz.apagar();
}

{ // Interrumpirla: voz fuerte en el micrófono mientras ella habla la calla en cuanto suma 150 ms, sin esperar a Gemini.
  const { app, voz, g, s } = armar();
  voz.arrancar();
  app.dice({ type: 'live_wake' });
  await until(() => g.calls.length === 1 && app.ordenes('live_capture').length);
  s().server({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: suVoz(2000) } }] } } });
  const antes = app.ordenes('voz').filter((o) => o.stop).length;
  let ms = 0;
  while (app.ordenes('voz').filter((o) => o.stop).length === antes && ms < 1000) { app.dice({ type: 'pcm', data: trama(0.2) }); ms += 21; }
  assert.ok(ms <= 200, `se calló tras ${ms} ms de voz (debe ser menos de medio segundo)`);
  // El resto de esa respuesta ya no suena.
  const n = app.ordenes('voz').length;
  s().server({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: suVoz(300) } }] } } });
  assert.equal(app.ordenes('voz').length, n, 'lo que llega tarde de la respuesta cortada se tira');
  await voz.apagar();
}

{ // También se calla si le hablas encima cuando Gemini ya mandó toda la respuesta y solo falta que termine de sonar.
  const { app, voz, g, s, avanza } = armar();
  voz.arrancar();
  app.dice({ type: 'live_wake' });
  await until(() => g.calls.length === 1 && app.ordenes('live_capture').length);
  s().server({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: suVoz(5000) } }] } } });
  s().server({ serverContent: { turnComplete: true } }); // Gemini terminó de mandar; en la pastilla quedan ~5 s
  avanza(1000);
  const antes = app.ordenes('voz').filter((o) => o.stop).length;
  let ms = 0;
  while (app.ordenes('voz').filter((o) => o.stop).length === antes && ms < 1000) { app.dice({ type: 'pcm', data: trama(0.2) }); ms += 21; }
  assert.ok(ms <= 200, `se calló tras ${ms} ms`);
  // Ya callada, más voz no manda otro corte, y el silencio sigue contando desde lo último que dijo alguien.
  const n = app.ordenes('voz').filter((o) => o.stop).length;
  for (let i = 0; i < 20; i++) app.dice({ type: 'pcm', data: trama(0.2) });
  assert.equal(app.ordenes('voz').filter((o) => o.stop).length, n);
  await voz.apagar();
}

{ // Cuelga solo tras el silencio: nadie habla 40 s (ni ella) y la llamada se cierra, con el micrófono y la pastilla.
  const { app, voz, g, s, avanza, reg } = armar();
  voz.arrancar();
  app.dice({ type: 'live_wake' });
  await until(() => g.calls.length === 1 && app.ordenes('live_capture').length);
  s().server({ serverContent: { inputTranscription: { text: '¿Qué tengo hoy?' } } });
  avanza(30_000); await espera(30);
  assert.equal(voz.llamada.open, true, 'a los 30 s sigue');
  s().server({ serverContent: { inputTranscription: { text: ' y mañana' } } }); // habló otra vez: el reloj vuelve a cero
  avanza(39_000); await espera(30);
  assert.equal(voz.llamada.open, true, 'a los 39 s de la última palabra sigue');
  avanza(1_500); await until(() => !voz.llamada.open);
  assert.equal(s().closed, true, 'la sesión con Gemini se cerró');
  assert.deepEqual(app.ordenes('live_capture').at(-1), { cmd: 'live_capture', on: false });
  assert.deepEqual(app.ordenes('pastilla').at(-1), { cmd: 'pastilla', on: false });
  assert.ok(reg.some(([t, d]) => t === 'live_end' && d.why === 'silencio'));
  await voz.apagar();
}

{ // Mientras ella habla o el cerebro trabaja no cuelga, aunque pasen más de 40 s.
  let suelta;
  const lenta = herramienta({ nombre: 'consultar', descripcion: 'Pregunta al cerebro.', lenta: true, ejecutar: () => new Promise((r) => { suelta = r; }) });
  const { app, voz, g, s, avanza } = armar({ herramientas: [lenta] });
  voz.arrancar();
  app.dice({ type: 'live_wake' });
  await until(() => g.calls.length === 1 && app.ordenes('live_capture').length);
  s().server({ toolCall: { functionCalls: [{ id: 'c1', name: 'consultar', args: { pregunta: 'x' } }] } });
  await until(() => typeof suelta === 'function');
  avanza(90_000); await espera(30);
  assert.equal(voz.llamada.open, true, 'el cerebro sigue trabajando: no cuelga');
  suelta('Listo.');
  await until(() => s().sent.some((m) => m.tool));
  s().server({ serverContent: { turnComplete: true } });
  avanza(41_000); await until(() => !voz.llamada.open);
  await voz.apagar();
}

{ // «Gracias, es todo»: ella usa `colgar`, se despide, y en cuanto su despedida termina de sonar cuelga.
  const { app, voz, g, s, avanza, reg } = armar();
  voz.arrancar();
  app.dice({ type: 'live_wake' });
  await until(() => g.calls.length === 1 && app.ordenes('live_capture').length);
  s().server({ toolCall: { functionCalls: [{ id: 'k1', name: 'colgar', args: {} }] } });
  await until(() => s().sent.some((m) => m.tool?.functionResponses?.[0]?.name === 'colgar'));
  s().server({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: suVoz(1500) } }] } } });
  s().server({ serverContent: { turnComplete: true } });
  avanza(500); await espera(30);
  assert.equal(voz.llamada.open, true, 'su despedida todavía suena');
  avanza(1_400); await until(() => !voz.llamada.open);
  assert.ok(reg.some(([t, d]) => t === 'live_end' && d.why === 'despedida'));
  await voz.apagar();
}

{ // Si tras `colgar` no termina su turno, cuelga igual a los 10 s.
  const { app, voz, g, s, avanza } = armar();
  voz.arrancar();
  app.dice({ type: 'live_wake' });
  await until(() => g.calls.length === 1 && app.ordenes('live_capture').length);
  s().server({ toolCall: { functionCalls: [{ id: 'k1', name: 'colgar', args: {} }] } });
  await until(() => s().sent.some((m) => m.tool));
  avanza(9_000); await espera(30);
  assert.equal(voz.llamada.open, true);
  avanza(1_100); await until(() => !voz.llamada.open);
  await voz.apagar();
}

{ // El botón «Colgar» de la pastilla, el atajo y dormir la Mac cuelgan; el atajo también abre.
  for (const [evento, por] of [[{ type: 'colgar' }, 'boton'], [{ type: 'sleep' }, 'sleep'], [{ type: 'live_toggle' }, 'atajo']]) {
    const { app, voz, g, reg } = armar();
    voz.arrancar();
    app.dice({ type: 'live_toggle' });
    await until(() => g.calls.length === 1 && app.ordenes('live_capture').length);
    app.dice(evento);
    await until(() => !voz.llamada.open);
    assert.ok(reg.some(([t, d]) => t === 'live_end' && d.why === por), por);
    await voz.apagar();
  }
}

{ // Sin permiso de micrófono: aviso claro en español, en la pastilla y para el motor; la llamada se cuelga.
  const { app, voz, g, avisos } = armar();
  voz.arrancar();
  app.dice({ type: 'live_wake' });
  await until(() => g.calls.length === 1 && app.ordenes('live_capture').length);
  app.dice({ type: 'error', code: 'live_mic', reason: 'permission' });
  await until(() => avisos.length === 1);
  assert.deepEqual(avisos[0], ['mic_permission', AVISOS.mic_permission]);
  assert.equal(voz.llamada.open, false);
  assert.ok(app.ordenes('pastilla_estado').some((o) => o.estado === 'aviso' && /Micrófono/.test(o.texto)));
  await voz.apagar();
}

{ // Llave mala: Gemini cierra con 403 y queda el aviso de la llave.
  const { app, voz, avisos } = armar({
    connect: async () => { throw new Error('API key not valid. Please pass a valid API key. response: 403'); },
  });
  voz.arrancar();
  app.dice({ type: 'live_wake' });
  await until(() => avisos.length === 1);
  assert.equal(avisos[0][0], 'key');
  assert.equal(voz.llamada.open, false);
  await voz.apagar();
}

{ // Los botones del cerebro (forma de cerebro.mjs) llegan a Gemini y su respuesta vuelve con el mismo id.
  const botones = [
    { name: 'ficha', lenta: false, description: 'Resumen del día.', parameters: { type: 'object', properties: {} } },
    { name: 'consultar', lenta: true, description: 'Pregunta.', parameters: { type: 'object', properties: { pregunta: { type: 'string' } }, required: ['pregunta'] } },
  ];
  const llamadas = [];
  const herramientas = herramientasDeCerebro(botones, async (nombre, args) => { llamadas.push([nombre, args]); return nombre === 'ficha' ? 'Hoy: junta a las 5.' : 'Sí.'; });
  const { app, voz, g, s } = armar({ herramientas });
  voz.arrancar();
  app.dice({ type: 'live_wake' });
  await until(() => g.calls.length === 1 && app.ordenes('live_capture').length);
  const decl = s().params.config.tools[0].functionDeclarations;
  assert.deepEqual(decl.map((d) => d.name), ['ficha', 'consultar', 'colgar']);
  assert.equal(decl.find((d) => d.name === 'consultar').behavior, 'NON_BLOCKING', 'consultar es lenta: ella sigue platicando');
  assert.equal(decl.find((d) => d.name === 'ficha').behavior, undefined);
  s().server({ toolCall: { functionCalls: [{ id: 'f1', name: 'ficha', args: {} }] } });
  await until(() => s().sent.some((m) => m.tool));
  const r = s().sent.find((m) => m.tool).tool.functionResponses[0];
  assert.deepEqual([r.id, r.name, r.response.output], ['f1', 'ficha', 'Hoy: junta a las 5.']);
  s().server({ toolCall: { functionCalls: [{ id: 'q1', name: 'consultar', args: {} }] } });
  await until(() => s().sent.filter((m) => m.tool).length === 2);
  assert.match(s().sent.filter((m) => m.tool)[1].tool.functionResponses[0].response.error, /Falta «pregunta»/);
  assert.deepEqual(llamadas, [['ficha', {}]], 'sin la pregunta no se molesta al cerebro');
  await voz.apagar();
}

{ // Tope de la llamada (pre-mortem M1): aunque ella siga hablando, a los 15 min cuelga y avisa; el uso del día se guarda.
  const { app, voz, g, s, avisos, avanza, reg } = armar({ usoDia: (() => { let u = null; return { leer: () => u, guardar: (x) => { u = x; } }; })() });
  voz.arrancar();
  app.dice({ type: 'live_wake' });
  await until(() => g.calls.length === 1 && app.ordenes('live_capture').length);
  s().server({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: suVoz(300) } }] } } });
  avanza(14 * 60_000); await espera(20);
  assert.equal(voz.llamada.open, true, 'a los 14 min sigue');
  avanza(61_000); await until(() => !voz.llamada.open);
  assert.ok(avisos.some(([r]) => r === 'tope_llamada'));
  assert.ok(reg.some(([t, d]) => t === 'uso_voz' && d.ms >= 15 * 60_000));
  await voz.apagar();
}

{ // Tope del día: con 60 min ya usados hoy, «Oye Nuri» avisa y NO abre; al día siguiente vuelve a abrir.
  let u = null;
  const usoDia = { leer: () => u, guardar: (x) => { u = x; } };
  const { app, voz, g, avisos, avanza } = armar({ usoDia, topeDiaMs: 20 * 60_000, topeLlamadaMs: 15 * 60_000 });
  voz.arrancar();
  app.dice({ type: 'live_wake' }); // 1.ª llamada: 12 min
  await until(() => g.calls.length === 1 && app.ordenes('live_capture').length);
  avanza(12 * 60_000); voz.colgar(); await until(() => !voz.llamada.open);
  assert.equal(voz.llamar(), true); // 2.ª (a mano: tras colgar, el oído espera unos segundos reales): cuelga a los 8 min
  await until(() => g.calls.length === 2 && voz.llamada.open);
  avanza(8 * 60_000 + 1_000); await until(() => !voz.llamada.open);
  assert.ok(avisos.some(([r]) => r === 'tope_dia'), 'cuelga y avisa al llegar al tope del día');
  assert.equal(voz.llamar(), false, 'con el día agotado no abre otra llamada');
  await espera(20);
  assert.equal(g.calls.length, 2);
  avanza(24 * 60 * 60_000); // otro día
  assert.equal(voz.llamar(), true, 'al día siguiente se renueva');
  await until(() => g.calls.length === 3);
  await voz.apagar();
}

{ // En inglés (la persona eligió inglés): el tope avisa en inglés, la pastilla habla inglés y Gemini sabe el idioma.
  assert.equal(idiomaDe('en'), 'en'); assert.equal(idiomaDe('en-US'), 'en'); assert.equal(idiomaDe('English'), 'en');
  assert.equal(idiomaDe('es'), 'es'); assert.equal(idiomaDe(undefined), 'es'); assert.equal(idiomaDe('eng-x'), 'es');
  const { app, voz, g, s, avisos, avanza } = armar({ idioma: 'en', topeLlamadaMs: 60_000 });
  voz.arrancar();
  app.dice({ type: 'live_wake' });
  await until(() => g.calls.length === 1 && app.ordenes('live_capture').length);
  assert.match(s().params.config.systemInstruction, /set their language to American English/);
  assert.ok(app.ordenes('pastilla_estado').some((o) => o.etiqueta === 'Connecting…' && o.boton === 'Hang up' && /Google/.test(o.texto)));
  avanza(61_000); await until(() => !voz.llamada.open);
  assert.deepEqual(avisos.find(([r]) => r === 'tope_llamada'), ['tope_llamada', AVISOS_EN.tope_llamada]);
  assert.ok(app.ordenes('pastilla_estado').some((o) => o.estado === 'aviso' && o.etiqueta === 'Notice' && o.texto === AVISOS_EN.tope_llamada));
  assert.deepEqual(Object.keys(AVISOS_EN).sort(), Object.keys(AVISOS).sort(), 'cada aviso existe en los dos idiomas');
  await voz.apagar();
}

{ // Apagar: cuelga, apaga el oído y cierra la mini-app (que se va sola al cerrar su entrada).
  const { app, voz, g } = armar();
  voz.arrancar();
  app.dice({ type: 'live_wake' });
  await until(() => g.calls.length === 1);
  await voz.apagar();
  assert.equal(voz.llamada.open, false);
  assert.deepEqual(app.ordenes('wake').at(-1), { cmd: 'wake', on: false });
  assert.equal(app.cerrada, true);
  app.dice({ type: 'live_wake' });
  await espera(20);
  assert.equal(g.calls.length, 1, 'apagada no vuelve a llamar');
}

{ // Las reglas de la voz (nucleo/reglas.md): todo va al cerebro, la ficha es solo la agenda y el nombre es una plantilla.
  const { readFileSync } = await import('node:fs');
  const reglas = readFileSync(new URL('../nucleo/reglas.md', import.meta.url), 'utf8');
  assert.match(reglas, /\{\{NOMBRE\}\}/, 'el nombre viene de la configuración');
  assert.match(reglas, /\{\{IDIOMA\}\}/);
  assert.doesNotMatch(reglas, /axon|jackson/i, 'sin nombres propios de nadie');
  assert.doesNotMatch(reglas, /Tú eres solo la voz/, 'la regla vieja que la hacía contestar sola');
  assert.match(reglas, /Todo lo que la persona pida o pregunte va a tu cerebro/);
  assert.match(reglas, /Nunca digas que no puedes algo/);
  assert.match(reglas, /Solo la agenda de hoy[^\n]*`ficha`/);
  assert.match(reglas, /NO es una orden: no la encargues/);
  assert.match(reglas, /Tú nunca apruebas nada/);
  assert.match(reglas, /Mandar, pagar, borrar o publicar algo: siempre `consultar`/);
  assert.match(reglas, /No prometas avisarle cuando termine/);
  assert.match(reglas, /para que se entienda solo/);
  for (const b of ['consultar', 'encargar', 'estado', 'ficha', 'colgar']) assert.match(reglas, new RegExp(`\`${b}\``), b);
}

console.log('voz tests: passed');
