# Neurona Voz

La voz en vivo de Neurona en Mac. Dices **«Oye Nuri»**, te contesta con voz, lo interrumpes cuando quieras y **cuelga
solo** cuando dejas de hablar. Es un módulo aparte dentro de Neurona, apagado de fábrica: sin llave de Gemini no corre
nada ni se pide el micrófono.

Sale de [Jarvis](https://github.com/EricTechPro/jarvis) (Eric Tech, sobre Roamies de Ken Kai) y se publica con su misma
licencia, **AGPL-3.0**. Créditos en [`CREDITOS.md`](CREDITOS.md); qué cambiamos, en [`NOTICE`](NOTICE).

## Cómo está hecho

```
motor de Neurona ──(entrada: configuración y llave)──▶ núcleo (Node: nucleo/arrancar.mjs)
                                                          │  open -g -n + dos tuberías con nombre
                                                          ▼
                                       mini-app «Neurona Voz» (ai.neuronalabs.voz)
                                       · oído de «Oye Nuri», dentro de la Mac (no manda nada a internet)
                                       · micrófono de la llamada, con cancelación de eco de Apple
                                       · pastilla: estado, botón «Colgar» y la voz que suena
núcleo ◀──────────────────────────────▶ Gemini Live (con la llave del cliente, solo durante la llamada)
núcleo ──funciones──▶ cerebro de Neurona (consultar, encargar, estado, ficha), por su puerta local
```

- La Mac pide el micrófono **a nombre de «Neurona Voz»**, porque el núcleo la abre con `open` (prueba V0, en `prueba-v0/`).
- La llave de Gemini solo la recibe el núcleo, por la primera línea de su entrada. Nunca por argumentos, variables ni
  archivos. La mini-app no la ve.
- Si el motor muere, se cierra la entrada del núcleo; el núcleo cuelga, cierra la tubería y la mini-app se va sola.

### Cuándo cuelga

Jarvis solo colgaba con el atajo, al dormir la Mac o al salir. Aquí también cuelga solo:

| Qué pasa | Cuándo |
|---|---|
| Nadie habla (ni tú ni ella, y el cerebro no está trabajando) | A los 40 s |
| Dices «gracias, es todo» | Ella usa la función `colgar`, se despide y cuelga al terminar de sonar (tope 10 s) |
| Tocas «Colgar» en la pastilla, usas el atajo ⌃⌥, la Mac se duerme o se apaga la voz | Al momento |

### Interrumpir

Si le hablas encima, se calla en cuanto oye 150 ms de voz fuerte, sin esperar a Gemini. También mientras suena el final
de su respuesta, que Gemini ya mandó completo. El umbral es el de Jarvis y es una suposición del autor: hay que
calibrarlo con micrófono y bocinas reales.

## Carpetas

| Carpeta | Qué |
|---|---|
| `ayudante-mac/` | El ayudante de voz de Jarvis (Swift) con «Oye Nuri» en español, y la pastilla (`neurona.swift`). `construir.sh` compila la mini-app |
| `nucleo/` | La llamada con Gemini de Jarvis (`live`, `livecall`, `livebrain`) y lo nuestro: `voz.mjs`, `miniapp.mjs`, `arrancar.mjs`, `herramientas.mjs`, `reglas.md` |
| `pastilla/` | La página de la pastilla y el reproductor de Jarvis (`voice-out.js`, sin cambios) |
| `pruebas/` | `npm test`; `despertar/` (grabaciones de «Oye Nuri»); `en-vivo/` (con la mini-app y con Gemini de verdad) |
| `prueba-v0/` | La prueba de a nombre de quién pide la Mac el micrófono |

## Uso

```bash
npm install
./ayudante-mac/construir.sh          # build/NeuronaVoz.app y build/neurona-voz
npm test                             # núcleo, pruebas de Jarvis y el oído (--test-wake)
npm run despertar                    # «Oye Nuri»: 20 positivas, 25 negativas, 2 de «radio» y 15 en inglés, grabadas con say (--macos15: reconocedor de macOS 15)
node pruebas/en-vivo/miniapp-real.mjs                      # la mini-app de verdad, sin micrófono ni llave
<llave en la primera línea> | node pruebas/en-vivo/llamada-real.mjs   # una llamada real con Gemini (cuesta centavos)
```

El motor de Neurona arranca el núcleo así (una línea JSON en su entrada, y la entrada abierta como vigía):

```json
{ "llave": "<Gemini>", "app": "<ruta a NeuronaVoz.app>", "carpeta": "<carpeta privada>",
  "cerebro": { "modulo": "<ruta a cerebro.mjs>", "url": "http://127.0.0.1:<puerto>", "token": "<credencial de voz>" },
  "nombre": "Nuri", "silencioS": 40, "topeLlamadaMin": 15, "topeDiaMin": 60 }
```

Después acepta `{"cmd":"llamar"}`, `{"cmd":"colgar"}` y `{"cmd":"pedir_permisos"}`. Registra en la salida de errores,
una línea JSON por evento, sin lo dicho.

## Lo que hay que saber

- **Solo Mac.** En Jarvis la llamada con Gemini y la cancelación de eco existen solo en Mac.
- **Tope de minutos.** Una llamada cuelga sola a los 15 min y todas las del día suman como mucho 60 min (se cambian en
  la configuración). Al llegar, cuelga y avisa en la pastilla; con el día agotado, «Oye Nuri» avisa y no abre. Lo
  usado se guarda en `uso-voz.json` de la carpeta privada (solo fecha y milisegundos).
- **«Oye Nuri» escucha solo con el micrófono ya permitido.** El oído nunca pide permisos. Los pide `pedir_permisos`
  (el botón «Probar» de Ajustes) o la primera llamada.
- **Cada compilación con cambios vuelve a pedir los permisos** (la Mac los ata a la huella exacta). Se recompila solo si
  cambia el código.
- El modelo de Gemini Live es de vista previa (`gemini-3.8-live`, el de Jarvis). Si Google lo cambia, la voz avisa
  «Se cortó la llamada con Gemini» y lo demás de Neurona sigue igual.
- Mientras la llamada está abierta, tu voz viaja a Google; la pastilla está a la vista todo ese tiempo.
