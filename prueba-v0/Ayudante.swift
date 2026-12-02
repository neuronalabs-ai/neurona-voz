// Prueba V0 · ayudante mínimo de micrófono para la mini-app «Neurona Voz».
// Solo sirve para comprobar, en la Mac, a nombre de quién pide macOS el micrófono y el reconocimiento de voz
// cuando la mini-app la abre el motor con `open`, y si el ida y vuelta por la entrada y salida del proceso
// (tuberías con nombre) funciona. Mismo formato que el ayudante de Jarvis: órdenes JSON por línea en la entrada,
// eventos JSON por línea en la salida, y se cierra solo cuando la entrada se cierra.
import AVFoundation
import AppKit
import Foundation
import Speech
import WebKit

setvbuf(stdout, nil, _IOLBF, 0)

func emitir(_ o: [String: Any]) {
    guard let d = try? JSONSerialization.data(withJSONObject: o), let l = String(data: d, encoding: .utf8) else { return }
    print(l)
}

func nombreMic(_ s: AVAuthorizationStatus) -> String {
    switch s { case .notDetermined: return "sin_decidir"; case .restricted: return "restringido"; case .denied: return "negado"; case .authorized: return "permitido"; @unknown default: return "?" }
}

func nombreVoz(_ s: SFSpeechRecognizerAuthorizationStatus) -> String {
    switch s { case .notDetermined: return "sin_decidir"; case .restricted: return "restringido"; case .denied: return "negado"; case .authorized: return "permitido"; @unknown default: return "?" }
}

func estado() -> [String: Any] {
    [
        "tipo": "estado",
        "bundle": Bundle.main.bundleIdentifier ?? "(sin bundle)",
        "nombre": (Bundle.main.object(forInfoDictionaryKey: "CFBundleDisplayName") as? String) ?? ProcessInfo.processInfo.processName,
        "pid": Int(getpid()),
        "ppid": Int(getppid()),
        "mic": nombreMic(AVCaptureDevice.authorizationStatus(for: .audio)),
        "voz": nombreVoz(SFSpeechRecognizer.authorizationStatus()),
    ]
}

// La pastilla: un panel chico con una página que intenta sonar sin que nadie haya hecho clic.
final class Pastilla: NSObject, WKScriptMessageHandler {
    var panel: NSPanel?
    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) {
        emitir(["tipo": "pastilla", "resultado": m.body])
    }
    func abrir() {
        let conf = WKWebViewConfiguration()
        conf.mediaTypesRequiringUserActionForPlayback = []
        conf.userContentController.add(self, name: "v0")
        let web = WKWebView(frame: NSRect(x: 0, y: 0, width: 220, height: 60), configuration: conf)
        let p = NSPanel(contentRect: NSRect(x: 40, y: 40, width: 220, height: 60), styleMask: [.nonactivatingPanel, .titled], backing: .buffered, defer: false)
        p.title = "Prueba V0"
        p.level = .floating
        p.contentView = web
        p.orderFrontRegardless()
        panel = p
        // Tono de 0.3 s casi inaudible (volumen 0.02): lo que importa es si el navegador deja reproducir sin clic.
        let html = """
        <html><body style="font:12px -apple-system;margin:8px">Prueba V0<script>
        const r = {};
        try {
          const ctx = new AudioContext(); r.audioContext = ctx.state;
          const o = ctx.createOscillator(), g = ctx.createGain(); g.gain.value = 0.02; o.connect(g); g.connect(ctx.destination);
          o.start(); o.stop(ctx.currentTime + 0.3);
          ctx.resume().then(() => { r.audioContextTrasResume = ctx.state; enviar(); }, e => { r.resumeError = String(e); enviar(); });
        } catch (e) { r.error = String(e); enviar(); }
        let enviado = false;
        function enviar(){ if (enviado) return; enviado = true; window.webkit.messageHandlers.v0.postMessage(JSON.stringify(r)); }
        setTimeout(enviar, 1500);
        </script></body></html>
        """
        web.loadHTMLString(html, baseURL: nil)
    }
}
let pastilla = Pastilla()

if CommandLine.arguments.contains("--solo-estado") { emitir(estado()); exit(0) }

Thread.detachNewThread {
    while let linea = readLine() {
        guard let d = linea.data(using: .utf8), let m = (try? JSONSerialization.jsonObject(with: d)) as? [String: Any] else {
            emitir(["tipo": "error", "detalle": "línea no es JSON"]); continue
        }
        switch m["cmd"] as? String {
        case "eco": emitir(["tipo": "eco", "texto": m["texto"] ?? ""])
        case "estado": emitir(estado())
        case "pedir_mic":
            emitir(["tipo": "pidiendo", "que": "mic"])
            AVCaptureDevice.requestAccess(for: .audio) { ok in emitir(["tipo": "respuesta", "que": "mic", "ok": ok, "estado": nombreMic(AVCaptureDevice.authorizationStatus(for: .audio))]) }
        case "pedir_voz":
            emitir(["tipo": "pidiendo", "que": "voz"])
            SFSpeechRecognizer.requestAuthorization { s in emitir(["tipo": "respuesta", "que": "voz", "estado": nombreVoz(s)]) }
        case "pastilla": DispatchQueue.main.async { pastilla.abrir() }
        default: emitir(["tipo": "error", "detalle": "orden desconocida"])
        }
    }
    emitir(["tipo": "adios", "motivo": "la entrada se cerró"])
    exit(0)
}

emitir(["tipo": "listo"].merging(estado()) { a, _ in a })
NSApplication.shared.setActivationPolicy(.accessory)
NSApplication.shared.run()
