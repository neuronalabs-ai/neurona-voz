// Neurona Voz · el núcleo: une la mini-app (micrófono, «Oye Nuri», pastilla) con la llamada de Gemini Live de Jarvis
// (livecall.mjs + livebrain.mjs + live.mjs) y los botones del cerebro. Nuestro, AGPL-3.0 como el resto del módulo.
//
//   mini-app ──live_wake / live_toggle──▶ abre la llamada          mini-app ◀──live_capture── la llamada pide el micrófono
//   mini-app ──pcm (16 kHz)────────────▶ llamada ─▶ Gemini          pastilla ◀──voz (24 kHz)── su voz
//   pastilla ──colgar──────────────────▶ cuelga                     Gemini ──función──▶ cerebro (consultar, encargar…)
//
// Lo que agrega a Jarvis: COLGAR SOLO. Jarvis solo cuelga con el atajo, al dormir la Mac o al salir; con «Oye Nuri»
// eso dejaba el micrófono abierto hacia Google (y cobrando). Aquí cuelga: tras `silencioMs` sin que nadie hable (ni
// la persona ni ella, sin herramientas corriendo), cuando ella usa la función `colgar` («gracias, es todo») y su
// despedida terminó de sonar, con el botón «Colgar» de la pastilla, al dormir la Mac y al apagar.
// Y el TOPE (pre-mortem M1): una llamada no pasa de `topeLlamadaMs` y el día no pasa de `topeDiaMs` de llamadas;
// al llegar cuelga y avisa en la pastilla. Con el día agotado, «Oye Nuri» avisa y no abre. Lo usado en el día se
// guarda con `usoDia` (arrancar.mjs: un archivo en la carpeta privada), así que sobrevive a reinicios.
import { createLiveBrain } from './livebrain.mjs';
import { CUT_IN, createLiveCall, liveErrorText } from './livecall.mjs';
import { DEFAULT_LIVE_MODEL } from './voicemode.mjs';
import { DEFAULT_WAKE_NAME } from './wakename.mjs';
import { herramienta } from './herramientas.mjs';

export const SILENCIO_MS = 40_000; // Fable: colgar tras 30 a 45 s sin voz
export const DESPEDIDA_TOPE_MS = 10_000; // si tras `colgar` no termina su turno, cuelga igual
export const TOPE_LLAMADA_MS = 15 * 60_000; // una llamada: 15 min
export const TOPE_DIA_MS = 60 * 60_000; // todas las del día: 60 min

// Los avisos en español (livecall.mjs los trae en inglés y ofreciendo el modo «Classic», que aquí no existe).
export const AVISOS = {
  key: 'La llave de Gemini no sirvió. Revísala en Ajustes › Voz en vivo.',
  quota: 'Gemini cortó: tu cuenta de Google llegó a su límite de saldo o cupo. Cuando Google lo permita, di «Oye» y mi nombre y seguimos.',
  network: 'No pude conectar con Gemini. Revisa el internet.',
  dropped: 'Se cortó la llamada con Gemini (puede ser su límite de tiempo o la conexión). Di «Oye» y mi nombre para seguir.',
  mic: 'No pude usar el micrófono para la llamada.',
  mic_permission: 'La Mac no deja usar el micrófono. Permite «Neurona Voz» en Ajustes del Sistema › Privacidad › Micrófono.',
  tope_llamada: 'Colgué: la llamada llegó a su tope de minutos. Di «Oye» y mi nombre para seguir.',
  tope_dia: 'Por hoy ya se usaron los minutos de voz. Mañana se renuevan.',
};
// Lo mismo en inglés, para quien eligió inglés en Neurona (decisión del 2-dic: la voz en el idioma de la persona).
export const AVISOS_EN = {
  key: 'Your Gemini key didn\'t work. Check it in Settings › Live voice.',
  quota: 'Gemini cut the call: your Google account hit its balance or quota limit. When Google allows it, say “Hey” and my name and we\'ll pick up.',
  network: 'I couldn\'t reach Gemini. Check your internet.',
  dropped: 'The call with Gemini dropped (it may be its time limit or the connection). Say “Hey” and my name to keep going.',
  mic: 'I couldn\'t use the microphone for the call.',
  mic_permission: 'Your Mac won\'t let me use the microphone. Allow “Neurona Voz” in System Settings › Privacy › Microphone.',
  tope_llamada: 'I hung up: the call reached its minute limit. Say “Hey” and my name to keep going.',
  tope_dia: 'Today\'s voice minutes are used up. They renew tomorrow.',
};
// Lo que se lee en la pastilla, por idioma.
const PASTILLA = {
  es: { nota: 'Tu voz viaja a Google mientras la llamada está abierta', boton: 'Colgar',
    estados: { conectando: 'Conectando…', escuchando: 'Te escucho', pensando: 'Pensando…', hablando: 'Hablando', aviso: 'Aviso' } },
  en: { nota: 'Your voice goes to Google while the call is open', boton: 'Hang up',
    estados: { conectando: 'Connecting…', escuchando: 'Listening', pensando: 'Thinking…', hablando: 'Speaking', aviso: 'Notice' } },
};
/** 'en' para inglés (en, en-US, english…); cualquier otra cosa, 'es'. Pura. */
export const idiomaDe = (v) => (/^en(\b|[-_]|glish)/i.test(String(v ?? '').trim()) ? 'en' : 'es');
/** Día local AAAA-MM-DD (el tope del día se renueva a medianoche de la Mac). */
const diaDe = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
/** Uso del día en memoria (pruebas, o sin carpeta). */
export const usoEnMemoria = () => { let u = { dia: '', ms: 0 }; return { leer: () => u, guardar: (x) => { u = x; } }; };
const razonDe = (texto) => Object.keys(AVISOS).find((r) => liveErrorText(r) === texto) ?? 'dropped';

// Volumen (RMS, fracción de la escala) y duración en ms de una trama del micrófono: 16 kHz s16le mono en base64.
const nivel = (data) => {
  const b = Buffer.from(data, 'base64'), n = b.length >> 1;
  let s = 0;
  for (let i = 0; i < n; i++) { const v = b.readInt16LE(i * 2) / 32768; s += v * v; }
  return { rms: n ? Math.sqrt(s / n) : 0, ms: n / 16 };
};

const ESTADO_PASTILLA = { connecting: 'conectando', listening: 'escuchando', thinking: 'pensando', speaking: 'hablando' };

/**
 * Los botones del cerebro (cerebro.mjs › HERRAMIENTAS, forma {name, description, parameters, lenta}) como
 * herramientas de la llamada, todas por el mismo ejecutar(nombre, args) que regresa texto hablable.
 */
export function herramientasDeCerebro(botones, ejecutar) {
  return botones.map((b) => herramienta({
    nombre: b.name, descripcion: b.description, schema: b.parameters, lenta: !!b.lenta,
    ejecutar: (args, { signal } = {}) => ejecutar(b.name, args, { signal }),
  }));
}

/**
 * miniapp: lo que regresa abrirMiniApp (o uno falso en pruebas): { enviar(obj), on('evento'|'cerrada'), cerrar() }.
 * llave: la de Gemini (valor o función). reglas: el texto de sistema (valor o función). herramientas: las de la llamada
 * (sin `colgar`, que se agrega aquí). connect: el transporte de Gemini (pruebas). aviso(razon, texto): un error para
 * quien arrancó la voz. registro(tipo, datos): nunca lleva lo dicho, solo conteos.
 */
export function createVoz({
  miniapp, llave, reglas = '', herramientas = [], nombre = DEFAULT_WAKE_NAME, voz, modelo = DEFAULT_LIVE_MODEL, connect,
  silencioMs = SILENCIO_MS, despedidaTopeMs = DESPEDIDA_TOPE_MS, aviso = () => {}, registro = () => {}, ahora = Date.now,
  pulsoMs = 1000, topeLlamadaMs = TOPE_LLAMADA_MS, topeDiaMs = TOPE_DIA_MS, usoDia = usoEnMemoria(), idioma = 'es',
}) {
  const lengua = idiomaDe(idioma);
  const avisos = lengua === 'en' ? AVISOS_EN : AVISOS;
  const textos = PASTILLA[lengua];
  let actividad = 0, sonandoHasta = 0, colgarDesde = 0, avisoTimer = null, apagada = false, fuerteMs = 0, abiertaDesde = 0;
  /** Ms ya usados hoy (sin la llamada abierta). */
  const usadoHoy = (t = ahora()) => { const u = usoDia.leer() ?? {}; return u.dia === diaDe(t) ? Number(u.ms) || 0 : 0; };
  /** Suma la llamada que se cerró al uso del día (una sola vez por llamada). */
  function contar(t = ahora()) {
    if (!abiertaDesde) return;
    const ms = Math.max(0, t - abiertaDesde);
    abiertaDesde = 0;
    try { usoDia.guardar({ dia: diaDe(t), ms: usadoHoy(t) + ms }); } catch { /* sin disco: el tope de la llamada sigue */ }
    registro('uso_voz', { ms, hoyMs: usadoHoy(t) });
  }
  const toca = () => { actividad = ahora(); };
  const app = (obj) => miniapp.enviar(obj);

  const colgar = herramienta({
    nombre: 'colgar',
    descripcion: 'Cuelga la llamada. Úsala cuando la persona se despide o dice que ya es todo (por ejemplo «gracias, es todo», «eso es todo», «adiós»). Primero despídete en una frase corta.',
    ejecutar: async () => { colgarDesde = ahora(); return 'Colgando. Ya te despediste: no digas nada más.'; },
  });
  const todas = [...herramientas, colgar];
  const lentas = new Set(todas.filter((t) => t.lenta).map((t) => t.name));

  const llamada = createLiveCall({
    makeBrain: async (emit) => createLiveBrain({
      emit: (e) => { observar(e); emit(e); },
      key: llave, model: modelo, voice: voz, connect, tools: todas, slow: lentas, system: reglas,
      speechLang: lengua === 'en' ? 'en-US' : 'es-MX',
    }),
    ui: (m) => pastilla(m),
    send: (m) => { if (m.type === 'live_capture') app({ cmd: 'live_capture', on: !!m.on }); },
    ask: async ({ placeholder }) => { avisar(razonDe(placeholder)); return false; },
    toClassic: () => {},
    hangUpHint: '',
    log: (tipo, datos) => registro(tipo, datos),
  });

  // Lo que cuenta como «alguien habla»: palabras de la persona, la voz de ella, una herramienta.
  function observar(e) {
    if (e.type === 'turn' || e.type === 'tool' || e.type === 'toolEnd' || (e.type === 'caption' && e.who === 'user')) toca();
    if (e.type === 'state' && e.state === 'listening' && !actividad) toca(); // la llamada recién abierta
    if (e.type === 'audio') {
      toca();
      const ms = (Buffer.byteLength(e.pcm ?? '', 'base64') / 2 / (e.rate || 24000)) * 1000;
      sonandoHasta = Math.max(sonandoHasta, ahora()) + ms;
    }
  }

  function pastilla(m) {
    if (m.kind === 'speech') {
      if (m.stop) return app({ cmd: 'voz', stop: true });
      if (m.end) return app({ cmd: 'voz', id: m.id, end: true });
      app({ cmd: 'pastilla_estado', estado: 'hablando' });
      return app({ cmd: 'voz', id: m.id, rate: m.rate, pcm: m.pcm });
    }
    if (m.kind !== 'live' || !m.state) return;
    if (m.state === 'closed') return app({ cmd: 'pastilla', on: false });
    if (m.state === 'connecting') { clearTimeout(avisoTimer); app({ cmd: 'pastilla', on: true }); }
    const estado = ESTADO_PASTILLA[m.state] ?? m.state;
    app({ cmd: 'pastilla_estado', estado, etiqueta: textos.estados[estado], texto: textos.nota, boton: textos.boton });
  }

  function avisar(razon) {
    const texto = avisos[razon] ?? avisos.dropped;
    aviso(razon, texto);
    app({ cmd: 'pastilla', on: true });
    app({ cmd: 'pastilla_estado', estado: 'aviso', etiqueta: textos.estados.aviso, texto, boton: textos.boton });
    clearTimeout(avisoTimer);
    avisoTimer = setTimeout(() => { if (!llamada.open) app({ cmd: 'pastilla', on: false }); }, 6000);
  }

  // Interrumpirla también mientras suena el final de su respuesta. livecall.mjs corta solo mientras Gemini sigue
  // mandando esa respuesta; Gemini la manda más rápido de lo que suena, así que la cola que ya está en la pastilla no se
  // podía cortar. Mismo umbral que Jarvis (CUT_IN: 150 ms de voz fuerte).
  function oir(data) {
    llamada.pcm(data);
    if (ahora() >= sonandoHasta) { fuerteMs = 0; return; }
    const { rms, ms } = nivel(data);
    fuerteMs = rms >= CUT_IN.rms ? fuerteMs + ms : 0;
    if (fuerteMs < CUT_IN.holdMs) return;
    fuerteMs = 0; sonandoHasta = ahora();
    app({ cmd: 'voz', stop: true });
    registro('corte_local', {});
  }

  function abrir(por) {
    if (llamada.open || apagada) return false;
    if (usadoHoy() >= topeDiaMs) { registro('tope', { cual: 'dia', por }); avisar('tope_dia'); return false; }
    actividad = 0; sonandoHasta = 0; colgarDesde = 0; abiertaDesde = ahora();
    registro('llamada', { por });
    llamada.toggle();
    return true;
  }
  function cuelga(por) {
    colgarDesde = 0;
    const r = llamada.hangUp(por);
    contar();
    return r;
  }

  // Cada segundo: ¿toca colgar?
  const pulso = setInterval(() => {
    if (!llamada.open) { contar(); return; } // se cerró sola (Gemini cortó): igual cuenta
    const t = ahora();
    if (abiertaDesde) {
      const cual = t - abiertaDesde >= topeLlamadaMs ? 'llamada' : usadoHoy(t) + (t - abiertaDesde) >= topeDiaMs ? 'dia' : '';
      if (cual) { registro('tope', { cual }); cuelga(`tope_${cual}`); avisar(`tope_${cual}`); return; }
    }
    if (llamada.busy() && !colgarDesde) { toca(); return; } // ella habla o piensa, o corre una herramienta
    if (colgarDesde) {
      const termino = !llamada.busy() && t >= sonandoHasta + 300;
      if (termino || t - colgarDesde >= despedidaTopeMs) cuelga('despedida');
      return;
    }
    if (actividad && t - Math.max(actividad, sonandoHasta) >= silencioMs) cuelga('silencio');
  }, pulsoMs);
  pulso.unref?.();

  miniapp.on('evento', (m) => {
    switch (m.type) {
      case 'live_wake': if (llamada.wakeOk()) abrir('oye'); return; // durante una llamada nunca cuelga
      case 'live_toggle': if (llamada.open) cuelga('atajo'); else abrir('atajo'); return;
      case 'pcm': return oir(m.data);
      case 'colgar': return void cuelga('boton');
      case 'sleep': return void cuelga('sleep');
      case 'perms': return registro('permisos', { mic: m.mic, voz: m.speech });
      case 'error':
        if (m.code === 'live_mic') return void llamada.fail(m.reason === 'permission' ? 'mic_permission' : 'mic', m.message);
        if (m.code === 'permission') return avisar('mic_permission');
        return registro('error_ayudante', { code: m.code, reason: m.reason });
      default:
    }
  });
  miniapp.on('cerrada', () => { if (!apagada) { registro('miniapp_cerrada', {}); cuelga('miniapp'); } });

  return {
    llamada,
    /** Configura el ayudante: modo en vivo, nombre y oído encendido. */
    arrancar() {
      app({ cmd: 'live_mode', on: true });
      app({ cmd: 'pill', on: false });
      app({ cmd: 'mute', on: false });
      app({ cmd: 'wake_name', word: nombre || DEFAULT_WAKE_NAME });
      app({ cmd: 'wake', on: true });
      app({ cmd: 'ping' });
      app({ cmd: 'permisos' }); // «Oye Nuri» solo escucha con el micrófono ya permitido
    },
    /** Pide a la Mac micrófono (y reconocimiento de voz si hace falta) a nombre de «Neurona Voz». */
    pedirPermisos: () => app({ cmd: 'pedir_permisos' }),
    /** Abre una llamada a mano (prueba de Ajustes, o el atajo). */
    llamar: () => abrir('mano'),
    colgar: (por = 'mano') => cuelga(por),
    /** Cuelga y cierra la mini-app (al apagar la voz o el motor). */
    async apagar() {
      apagada = true;
      clearInterval(pulso); clearTimeout(avisoTimer);
      cuelga('quit');
      app({ cmd: 'wake', on: false });
      await miniapp.cerrar();
    },
  };
}
