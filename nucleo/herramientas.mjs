// Neurona Voz · lo que livebrain.mjs y livecall.mjs tomaban del resto de Jarvis (los paquetes gg-ai y gg-agent, su
// tools.mjs y su safety.mjs), reducido a lo que usan. La voz no lleva las herramientas de Jarvis: solo los botones que
// le pasa quien la arranca (los del cerebro de Neurona, cerebro.mjs, y `colgar`).
//
// Una herramienta tiene la forma que livebrain.mjs ya espera:
//   { name, description, parameters: { parse(args) }, parametersJsonSchema, execute(args, { signal, toolCallId }) }
// herramienta() la arma a partir de un esquema JSON, sin zod.

/** Las lentas por defecto: Gemini sigue platicando mientras corren (NON_BLOCKING). voz.mjs pasa las suyas. */
export const SLOW_TOOLS = new Set(['consultar']);

/** El esquema JSON de una herramienta: el suyo, o el de su esquema zod si lo trae (las pruebas de Jarvis usan zod). */
export function resolveToolSchema(tool) {
  const schema = tool.parametersJsonSchema ?? tool.rawInputSchema ?? zodSchema(tool.parameters);
  if (!schema) throw new Error(`${tool.name}: sin esquema`);
  return schema.type === 'object' && schema.properties === undefined ? { ...schema, properties: {} } : schema;
}

// Lo mismo que hace gg-ai con zod 4 (toJSONSchema), sin cargar zod aquí.
function zodSchema(p) {
  if (typeof p?.toJSONSchema !== 'function') return null;
  const strip = (n) => {
    if (Array.isArray(n)) return n.map(strip);
    if (n === null || typeof n !== 'object') return n;
    const out = {};
    for (const [k, v] of Object.entries(n)) {
      if (k === '$schema' || (k === 'additionalProperties' && v === false)) continue;
      if ((k === 'maximum' && v === Number.MAX_SAFE_INTEGER) || (k === 'minimum' && v === Number.MIN_SAFE_INTEGER)) continue;
      out[k] = strip(v);
    }
    return out;
  };
  return strip(p.toJSONSchema());
}

export function unknownToolMessage(name, available) {
  return `Unknown tool: ${name}. Available tools: ${[...available].sort().join(', ')}.`;
}

/**
 * El renglón del registro de una herramienta: nunca lo que se dijo. Solo cuántos caracteres trae cada argumento de
 * texto (en Jarvis, safety.mjs › toolLog tapaba el contenido de los archivos; aquí todo lo dicho es privado).
 */
export const toolLog = ({ turn, id, name, args }) => ({
  turn, id, name,
  args: Object.fromEntries(Object.entries(args ?? {}).map(([k, v]) => [k, typeof v === 'string' ? `[${v.length} chars]` : v])),
});

/**
 * Una herramienta para la llamada. schema: esquema JSON de sus argumentos (objeto). lenta: Gemini no la espera.
 * ejecutar(args, { signal }) devuelve texto (lo que Gemini dirá con sus palabras).
 */
export function herramienta({ nombre, descripcion, schema = { type: 'object', properties: {} }, lenta = false, ejecutar }) {
  const requeridos = schema.required ?? [];
  return {
    name: nombre,
    description: descripcion,
    lenta,
    parametersJsonSchema: schema,
    parameters: {
      parse(args) {
        const a = args ?? {};
        for (const k of requeridos) if (a[k] === undefined || a[k] === null || a[k] === '') throw new Error(`Falta «${k}».`);
        return a;
      },
    },
    execute: (args, opts) => ejecutar(args, opts),
  };
}
