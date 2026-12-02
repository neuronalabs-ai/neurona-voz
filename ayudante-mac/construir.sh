#!/bin/bash
# Compila la mini-app «Neurona Voz» (ai.neuronalabs.voz): el ayudante de voz de Jarvis con «Oye Nuri» y la pastilla.
#   build/neurona-voz        el ayudante suelto, para las pruebas (--test-wake, --wake-file)
#   build/NeuronaVoz.app     la mini-app que abre el motor con `open -g -n --stdin … --stdout …`
# Sin firmar el paquete: en esta Mac `codesign` está bajo el candado del Operador. El binario arm64 lleva la firma
# ad-hoc del enlazador. El paquete que se entrega (pieza A7) se firma ad-hoc con hardened runtime y entitlements.plist
# (sin com.apple.security.device.audio-input, con hardened runtime macOS niega el micrófono en silencio).
# Cada compilación con un cambio cambia la huella y la Mac vuelve a pedir los permisos: recompilar solo si cambia el código.
set -euo pipefail
cd "$(dirname "$0")"
ARCH="${ARCH:-arm64}"
APP=build/NeuronaVoz.app
rm -rf "$APP" && mkdir -p build "$APP/Contents/MacOS" "$APP/Contents/Resources/pastilla"
# main.swift primero (tiene el código de arriba), como lo compila Jarvis (src-tauri/build.rs).
swiftc -O -swift-version 5 -target "$ARCH-apple-macos14.0" -o build/neurona-voz \
  main.swift buddy.swift ink.swift livemic.swift neurona.swift screens.swift shot.swift wave.swift
cp build/neurona-voz "$APP/Contents/MacOS/NeuronaVoz"
cp Info.plist "$APP/Contents/Info.plist"
printf 'APPL????' > "$APP/Contents/PkgInfo"
cp ../pastilla/index.html ../pastilla/voice-out.js "$APP/Contents/Resources/pastilla/"
cp ../LICENSE "$APP/Contents/Resources/LICENSE"
[ -f ../NOTICE ] && cp ../NOTICE "$APP/Contents/Resources/NOTICE"
echo "listo: $APP ($(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$APP/Contents/Info.plist"))"
