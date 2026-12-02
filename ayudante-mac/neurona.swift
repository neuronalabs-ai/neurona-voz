// Neurona Voz · la pastilla: un panel chico, siempre encima, que suena la voz de la llamada y enseña su estado
// («Conectando», «Te escucho», «Pensando», «Hablando») con un botón «Colgar». Vive dentro de la mini-app, no en la
// ventana de Neurona: así suena con la ventana cerrada (V0: el audio de la página arranca sin un clic).
// La página es pastilla/index.html con el reproductor de Jarvis (voice-out.js, sin cambios), en Contents/Resources.
//
// Órdenes que agrega a las del ayudante de Jarvis (main.swift las pasa aquí):
//   {"cmd":"pastilla","on":true|false}                  mostrar u ocultar
//   {"cmd":"pastilla_estado","estado":"...","texto":"..."} el estado de la llamada
//   {"cmd":"voz","id":"...","rate":24000,"pcm":"<base64>"}  un trozo de su voz; {"cmd":"voz","stop":true} la calla;
//                                                        {"cmd":"voz","id":"...","end":true} esa respuesta ya llegó toda
// Eventos que agrega: {"type":"colgar"} (tocaron «Colgar»), {"type":"pastilla","lista":true} (la página cargó),
// {"type":"pong","pid":…} (respuesta a {"cmd":"ping"}) y {"type":"pastilla_audio","sonando":…} (a {"cmd":"pastilla_sonando"}).
import AVFoundation
import AppKit
import Foundation
import Speech
import WebKit

final class Pastilla: NSObject, WKScriptMessageHandler {
    static let shared = Pastilla()
    private var panel: NSPanel?
    private var web: WKWebView?
    private var lista = false
    private var pendientes: [String] = [] // lo que llegó antes de que cargara la página

    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) {
        guard let s = m.body as? String else { return }
        switch s {
        case "colgar": emit(["type": "colgar"])
        case "lista":
            lista = true
            for js in pendientes { web?.evaluateJavaScript(js) }
            pendientes = []
            emit(["type": "pastilla", "lista": true])
        default: break
        }
    }

    private func crear() {
        guard panel == nil else { return }
        let conf = WKWebViewConfiguration()
        conf.mediaTypesRequiringUserActionForPlayback = []
        conf.userContentController.add(self, name: "neurona")
        let ancho: CGFloat = 300, alto: CGFloat = 64
        let w = WKWebView(frame: NSRect(x: 0, y: 0, width: ancho, height: alto), configuration: conf)
        w.setValue(false, forKey: "drawsBackground")
        let p = NSPanel(contentRect: NSRect(x: 0, y: 0, width: ancho, height: alto),
                        styleMask: [.nonactivatingPanel, .borderless], backing: .buffered, defer: false)
        p.level = .floating
        p.isOpaque = false
        p.backgroundColor = .clear
        p.hasShadow = true
        p.isMovableByWindowBackground = true
        p.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
        p.contentView = w
        if let f = NSScreen.main?.visibleFrame { p.setFrameOrigin(NSPoint(x: f.maxX - ancho - 24, y: f.minY + 24)) }
        panel = p
        web = w
        if let dir = Bundle.main.resourceURL?.appendingPathComponent("pastilla"),
           FileManager.default.fileExists(atPath: dir.appendingPathComponent("index.html").path) {
            w.loadFileURL(dir.appendingPathComponent("index.html"), allowingReadAccessTo: dir)
        } else {
            log("pastilla: no encuentro pastilla/index.html en el paquete")
        }
    }

    func mostrar(_ on: Bool) {
        if on { crear(); panel?.orderFrontRegardless() } else { panel?.orderOut(nil) }
    }

    func sonando() {
        guard lista, let web else { return emit(["type": "pastilla_audio", "lista": false]) }
        web.evaluateJavaScript("JSON.stringify({ sonando: window.Jarvis.voiceOut.playing(), nivel: window.Jarvis.voiceOut.level() })") { r, _ in
            let d = (r as? String).flatMap { try? JSONSerialization.jsonObject(with: Data($0.utf8)) as? [String: Any] } ?? [:]
            emit(["type": "pastilla_audio", "lista": true].merging(d) { a, _ in a })
        }
    }

    /// Llama una función de la página con un objeto JSON (lo que no cabe aún espera a que cargue).
    func pagina(_ fn: String, _ obj: [String: Any]) {
        crear()
        guard let d = try? JSONSerialization.data(withJSONObject: obj), let j = String(data: d, encoding: .utf8) else { return }
        let js = "window.neurona && window.neurona.\(fn)(\(j))"
        if lista { web?.evaluateJavaScript(js) } else { pendientes.append(js) }
    }
}

/// Las órdenes nuevas de Neurona; las de Jarvis siguen en main.swift. Corre en el hilo principal.
func neuronaCmd(_ msg: [String: Any]) {
    switch msg["cmd"] as? String {
    case "pastilla": Pastilla.shared.mostrar(msg["on"] as? Bool == true)
    case "pastilla_estado": Pastilla.shared.pagina("estado", msg)
    case "voz": Pastilla.shared.pagina("voz", msg)
    case "ping": emit(["type": "pong", "pid": Int(getpid())])
    // Permisos a nombre de «Neurona Voz». El oído de «Oye Nuri» nunca los pide (Jarvis): sin micrófono permitido no
    // escucha. Los pide esta orden (Ajustes › Voz en vivo › Probar) o la primera llamada. Responde {"type":"perms",…}.
    case "permisos": emit(permStatus())
    case "pedir_permisos":
        AVCaptureDevice.requestAccess(for: .audio) { _ in
            if permStatus()["speechNeeded"] as? Bool == true {
                SFSpeechRecognizer.requestAuthorization { _ in DispatchQueue.main.async { emit(permStatus()) } }
            } else { DispatchQueue.main.async { emit(permStatus()) } }
        }
    // Para las pruebas: ¿la página está sonando? (sin oírla: el reproductor dice si tiene audio en curso).
    case "pastilla_sonando": Pastilla.shared.sonando()
    default: break
    }
}
