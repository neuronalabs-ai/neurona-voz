# Prueba V0 · micrófono de la mini-app «Neurona Voz»

Prueba mínima, no es el módulo. Comprueba tres cosas antes de construir P1-P4:

1. A nombre de quién pide macOS el micrófono y el reconocimiento de voz cuando el motor abre la mini-app con `open`.
2. Si el motor puede hablar con la mini-app por su entrada y salida (tuberías con nombre), sin tocar el Swift de Jarvis.
3. Si la pastilla (un panel con una página web) puede sonar sin un clic previo.

Bundle de prueba: `dev.neuronalabs.voz-prueba-v0` («Neurona Voz Prueba»). No es `ai.arbrain.*` ni el real (`ai.neuronalabs.voz`).

```bash
./construir.sh                                        # compila build/NeuronaVozPrueba.app (sin firmar el paquete: ver construir.sh)
node lanzar-como-motor.mjs eco                        # tuberías: ida y vuelta, y se cierra sola al cerrar la entrada
node lanzar-como-motor.mjs pastilla --esperar 4       # ¿la página puede sonar sin clic?
node lanzar-como-motor.mjs pedir_mic pedir_voz --esperar 60   # la Mac pregunta; alguien tiene que dar «Permitir»
```

Evidencia del 2-dic en `evidencia/tcc-2dic.txt`. Resultado y decisiones en
`~/Development/neurona-construccion/VOZ-V0-2DIC.md`.

Para quitar el permiso que quedó dado a la prueba (solo a esta prueba, nada más):

```bash
tccutil reset Microphone dev.neuronalabs.voz-prueba-v0
tccutil reset SpeechRecognition dev.neuronalabs.voz-prueba-v0
```
