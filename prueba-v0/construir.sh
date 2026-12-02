#!/bin/bash
# Compila la mini-app de prueba V0. Sin firmar el paquete: en esta Mac `codesign` está bajo el candado del Operador
# (26-nov). El binario arm64 lleva la firma ad-hoc que pone el enlazador (linker-signed), sin hardened runtime.
# En el paquete real (A7) va ad-hoc + hardened runtime + entitlements.plist (com.apple.security.device.audio-input;
# sin ese permiso, con hardened runtime macOS niega el micrófono en silencio).
set -euo pipefail
cd "$(dirname "$0")"
APP=build/NeuronaVozPrueba.app
rm -rf build && mkdir -p "$APP/Contents/MacOS"
swiftc -O -target arm64-apple-macosx15.0 -o "$APP/Contents/MacOS/NeuronaVozPrueba" Ayudante.swift
cp Info.plist "$APP/Contents/Info.plist"
printf 'APPL????' > "$APP/Contents/PkgInfo"
/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$APP/Contents/Info.plist"
