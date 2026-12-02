// Neurona Voz: copiada de Jarvis (sidecar/test). Se quitó lo que prueba piezas de Jarvis que no viajan aquí
// (sidekick.mjs, el envoltorio en Rust, sus herramientas y agentes); el resto queda igual.
// The Live brain: Jarvis's own prompt and tools inside a Gemini Live call. A fake Live transport plays Gemini's side;
// the tools are the real ones from tools.mjs, so Allow, allowActions and skipAllow are the real gates. Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { z } from 'zod';
import { createLiveBrain, liveDeclarations } from '../../nucleo/livebrain.mjs';
// Las lentas de Jarvis (tools.mjs › SLOW_TOOLS): las pruebas de abajo las usan por nombre.
const SLOW_TOOLS = new Set(['web_search', 'web_fetch', 'see_photo', 'take_screenshot', 'read_window', 'act_in_app', 'run_command', 'search_files', 'list_windows']);

const noop = async () => {};
const base = { allowActions: () => true, ui: () => {}, openUrl: noop, onCommitments: noop, showList: noop, fmtWhen: String, commitmentsText: () => '', userName: 'Test' };

// Gemini's side of the socket, in the SDK's shape: connect({model, config, callbacks}) → session.
const fakeTransport = () => {
  const calls = [];
  const connect = async (params) => {
    const sent = [];
    const s = {
      params, sent,
      sendRealtimeInput: (m) => sent.push({ realtime: m }),
      sendClientContent: (m) => sent.push({ content: m }),
      sendToolResponse: (m) => sent.push({ tool: m }),
      close: () => {},
      server: (msg) => params.callbacks.onmessage(msg),
    };
    calls.push(s);
    return s;
  };
  return { connect, calls };
};
const until = async (fn, ms = 2000) => {
  const t0 = Date.now();
  while (!fn()) { if (Date.now() - t0 > ms) throw new Error('timed out'); await new Promise((r) => setTimeout(r, 5)); }
};
const responses = (s) => s.sent.filter((m) => m.tool).flatMap((m) => m.tool.functionResponses);
const callTool = (s, id, name, args) => s.server({ toolCall: { functionCalls: [{ id, name, args }] } });
const setup = ({ tools, system = () => 'You are Jarvis.', ...more } = {}) => {
  const t = fakeTransport();
  const out = [];
  const brain = createLiveBrain({ connect: t.connect, emit: (e) => out.push(e), key: 'k', tools, system, slow: SLOW_TOOLS, ...more });
  return { t, out, brain };
};
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'livebrain-'));

{ // A call Gemini cancels (they cut in) is aborted, and no answer is sent for it.
  let seen = null;
  const slowTool = { name: 'web_fetch', description: 'Fetch a page.', parameters: z.object({ url: z.string() }),
    execute: (args, { signal }) => new Promise((_, rej) => { seen = signal; signal.addEventListener('abort', () => rej(new Error('aborted'))); }) };
  const { t, out, brain } = setup({ tools: [slowTool] });
  await brain.start();
  const s = t.calls[0];
  callTool(s, 'w1', 'web_fetch', { url: 'https://example.com' });
  await until(() => seen);
  s.server({ toolCallCancellation: { ids: ['w1'] } });
  await until(() => out.some((e) => e.type === 'toolEnd'));
  assert.equal(seen.aborted, true);
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(responses(s), [], 'nothing answered for a cancelled call');
  brain.stop();
}

{ // A screenshot comes back to Gemini as a picture in the call, with its text as the tool's answer.
  const shot = { name: 'take_screenshot', description: 'Look at the screen.', parameters: z.object({}),
    execute: async () => ({ content: [{ type: 'text', text: 'Screenshot of the main display.' }, { type: 'image', mediaType: 'image/jpeg', data: 'SlBH' }] }) };
  const { t, brain } = setup({ tools: [shot] });
  await brain.start();
  const s = t.calls[0];
  callTool(s, 's1', 'take_screenshot', {});
  await until(() => responses(s).length);
  assert.deepEqual(s.sent.filter((m) => m.realtime?.video), [{ realtime: { video: { data: 'SlBH', mimeType: 'image/jpeg' } } }]);
  assert.deepEqual(responses(s), [{ id: 's1', name: 'take_screenshot', response: { output: 'Screenshot of the main display.' } }]);
  brain.stop();
}

{ // Agent news waits for a quiet moment: while she talks or a tool runs it's held, then it goes into the call as text.
  let finish;
  const wait = { name: 'list_windows', description: 'List windows.', parameters: z.object({}), execute: () => new Promise((r) => { finish = r; }) };
  const { t, brain } = setup({ tools: [wait] });
  await brain.start();
  const s = t.calls[0];
  const notes = () => s.sent.filter((m) => m.realtime?.text).map((m) => m.realtime.text);
  assert.equal(brain.quiet(), true);
  s.server({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: 'AQID' } }] } } });
  assert.equal(brain.quiet(), false, 'speaking is not quiet');
  brain.news('Agent "docs" finished.');
  assert.deepEqual(notes(), []);
  s.server({ serverContent: { turnComplete: true } });
  assert.deepEqual(notes(), ['Agent "docs" finished.'], 'sent once she stops talking');
  callTool(s, 'l1', 'list_windows', {});
  await until(() => finish);
  assert.equal(brain.quiet(), false, 'a running tool is not quiet');
  brain.news('Agent "mail" failed.');
  assert.equal(notes().length, 1);
  finish('Finder');
  await until(() => responses(s).length);
  assert.equal(notes().length, 1, 'still held while she answers the tool result');
  s.server({ serverContent: { turnComplete: true } });
  assert.equal(notes().length, 2);
  assert.equal(notes()[1], 'Agent "mail" failed.');
  brain.stop();
}

{ // Parallel calls in one turn get ONE toolResponse holding every answer, sent once the last is done: one per result
  // made her answer once per result (she said the same thing twice). A cancelled one is left out of the batch.
  const gates = {};
  const mk = (name) => ({ name, description: name, parameters: z.object({}), execute: (args, { signal, toolCallId }) => new Promise((res, rej) => { gates[toolCallId] = res; signal.addEventListener('abort', () => rej(new Error('aborted'))); }) });
  const { t, brain } = setup({ tools: [mk('read_window'), mk('list_windows'), mk('web_fetch')] });
  await brain.start();
  const s = t.calls[0];
  s.server({ toolCall: { functionCalls: [{ id: 'p1', name: 'read_window', args: {} }, { id: 'p2', name: 'list_windows', args: {} }, { id: 'p3', name: 'web_fetch', args: {} }] } });
  await until(() => gates.p1 && gates.p2 && gates.p3);
  gates.p1('window one');
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(s.sent.filter((m) => m.tool).length, 0, 'nothing sent while one of the batch still runs');
  s.server({ toolCallCancellation: { ids: ['p3'] } });
  gates.p2('two windows');
  await until(() => s.sent.some((m) => m.tool));
  await new Promise((r) => setTimeout(r, 20));
  const sent = s.sent.filter((m) => m.tool);
  assert.equal(sent.length, 1, 'one toolResponse');
  assert.deepEqual(sent[0].tool.functionResponses.map((r) => [r.id, r.response.output]), [['p1', 'window one'], ['p2', 'two windows']]);
  brain.stop();
}

{ // A slow call (NON_BLOCKING) never holds back a quick one's answer: Gemini waits on the quick one, so she'd go silent
  // for as long as act_in_app sits on an Allow prompt. And a call they cut off, whose tool ignores the abort, holds
  // nothing back either. toolEnd fires as its answer goes out, so a held drawing starts its wait from the answer.
  const gates = {};
  const mk = (name, { ignoresAbort = false } = {}) => ({ name, description: name, parameters: z.object({}), execute: (args, { signal, toolCallId }) => new Promise((res, rej) => { gates[toolCallId] = res; if (!ignoresAbort) signal.addEventListener('abort', () => rej(new Error('aborted'))); }) });
  const slow = new Set(['act_in_app', 'read_window', 'list_windows']);
  const { t, out, brain } = setup({ slow, tools: [mk('remember_commitment'), mk('draw'), mk('act_in_app'), mk('read_window'), mk('list_windows', { ignoresAbort: true })] });
  await brain.start();
  const s = t.calls[0];
  const answered = () => responses(s).map((r) => r.id);
  const ended = () => out.filter((e) => e.type === 'toolEnd').map((e) => e.id);
  s.server({ toolCall: { functionCalls: [{ id: 'q1', name: 'remember_commitment', args: {} }, { id: 'q2', name: 'draw', args: {} }, { id: 's1', name: 'act_in_app', args: {} }] } });
  await until(() => gates.q1 && gates.q2 && gates.s1);
  gates.q1('saved');
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(ended(), [], 'no toolEnd before its answer goes out');
  gates.q2('drawn');
  await until(() => answered().length === 2);
  assert.deepEqual(answered(), ['q1', 'q2'], 'the quick ones are answered while act_in_app still runs');
  assert.deepEqual(ended(), ['q1', 'q2']);
  gates.s1('done');
  await until(() => answered().length === 3);
  s.server({ toolCall: { functionCalls: [{ id: 'r1', name: 'read_window', args: {} }, { id: 'r2', name: 'list_windows', args: {} }] } });
  await until(() => gates.r1 && gates.r2);
  s.server({ toolCallCancellation: { ids: ['r2'] } });
  gates.r1('the window');
  await until(() => answered().includes('r1'));
  assert.ok(!answered().includes('r2'), 'the cancelled call gets no answer');
  assert.equal(out.find((e) => e.type === 'toolEnd' && e.id === 'r2')?.ok, false);
  brain.stop();
}

console.log('livebrain: ok');
