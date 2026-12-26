// Controle para macOS: uma janela que mostra a mesma tela do app (exportada para web)
// e faz, pela parte nativa, a conexão com a TV que a web não consegue fazer.
import AppKit
import WebKit

let mimeTypes: [String: String] = [
  "html": "text/html; charset=utf-8", "js": "text/javascript; charset=utf-8", "css": "text/css; charset=utf-8",
  "json": "application/json", "png": "image/png", "jpg": "image/jpeg", "svg": "image/svg+xml",
  "ttf": "font/ttf", "otf": "font/otf", "woff": "font/woff", "woff2": "font/woff2",
  "wav": "audio/wav", "mp3": "audio/mpeg", "ico": "image/x-icon", "map": "application/json",
]

/// Só redes locais: a parte nativa aceita o certificado próprio da TV, então não fala com mais nada.
func isLocalHost(_ host: String?) -> Bool {
  guard let host = host else { return false }
  let parts = host.split(separator: ".").compactMap { Int($0) }
  guard parts.count == 4, parts.allSatisfy({ $0 >= 0 && $0 <= 255 }) else { return false }
  if parts[0] == 10 { return true }
  if parts[0] == 192 && parts[1] == 168 { return true }
  if parts[0] == 172 && (16...31).contains(parts[1]) { return true }
  return false
}

/// Entrega os arquivos da tela (pasta web dentro do app) no endereço aro://app/.
final class SchemeHandler: NSObject, WKURLSchemeHandler {
  let root: URL
  init(root: URL) { self.root = root.standardizedFileURL }

  func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
    guard let url = task.request.url else { return }
    var path = url.path
    if path.isEmpty || path == "/" { path = "/index.html" }
    var file = root.appendingPathComponent(path).standardizedFileURL
    if !file.path.hasPrefix(root.path + "/") || !FileManager.default.fileExists(atPath: file.path) {
      file = root.appendingPathComponent("index.html")
    }
    guard let data = try? Data(contentsOf: file) else {
      task.didFailWithError(NSError(domain: "aro", code: 404))
      return
    }
    let mime = mimeTypes[file.pathExtension.lowercased()] ?? "application/octet-stream"
    let response = HTTPURLResponse(
      url: url, statusCode: 200, httpVersion: "HTTP/1.1",
      headerFields: ["Content-Type": mime, "Content-Length": "\(data.count)", "Cache-Control": "no-cache"])!
    task.didReceive(response)
    task.didReceive(data)
    task.didFinish()
  }

  func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}

/// Ponte com a TV: WebSocket (aceitando o certificado dela) e o pedido de abrir apps.
final class TVBridge: NSObject, WKScriptMessageHandler, URLSessionWebSocketDelegate {
  weak var webView: WKWebView?
  private var sockets: [Int: URLSessionWebSocketTask] = [:]
  private lazy var session = URLSession(configuration: .ephemeral, delegate: self, delegateQueue: .main)

  private func emit(_ id: Int, _ type: String, _ data: String) {
    guard let json = try? JSONSerialization.data(withJSONObject: [data]),
      let literal = String(data: json, encoding: .utf8)
    else { return }
    webView?.evaluateJavaScript("window.__tv && window.__tv(\(id),'\(type)',\(literal)[0])", completionHandler: nil)
  }

  func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
    if message.name == "log" {
      if ProcessInfo.processInfo.environment["ARO_DEBUG"] != nil { print("[web]", message.body) }
      return
    }
    guard let body = message.body as? [String: Any], let op = body["op"] as? String,
      let id = (body["id"] as? NSNumber)?.intValue
    else { return }
    switch op {
    case "lang":
      if let lang = body["lang"] as? String { NSApp.mainMenu = buildMenu(lang) }
    case "open":
      guard let text = body["url"] as? String, let url = URL(string: text), isLocalHost(url.host) else {
        emit(id, "close", "1006")
        return
      }
      let task = session.webSocketTask(with: url)
      task.taskDescription = String(id)
      sockets[id] = task
      task.resume()
      receive(id, task)
    case "send":
      if let data = body["data"] as? String { sockets[id]?.send(.string(data)) { _ in } }
    case "close":
      sockets[id]?.cancel(with: .normalClosure, reason: nil)
    case "post":
      guard let text = body["url"] as? String, let url = URL(string: text), isLocalHost(url.host) else {
        emit(id, "done", "0")
        return
      }
      var request = URLRequest(url: url, timeoutInterval: 7)
      request.httpMethod = "POST"
      session.dataTask(with: request) { [weak self] _, response, _ in
        let ok = ((response as? HTTPURLResponse)?.statusCode ?? 0) / 100 == 2
        DispatchQueue.main.async { self?.emit(id, "done", ok ? "1" : "0") }
      }.resume()
    case "probe":
      guard let text = body["url"] as? String, let url = URL(string: text), isLocalHost(url.host) else {
        emit(id, "probe", "")
        return
      }
      var request = URLRequest(url: url, timeoutInterval: 2)
      request.httpMethod = "GET"
      session.dataTask(with: request) { [weak self] data, response, _ in
        let ok = ((response as? HTTPURLResponse)?.statusCode ?? 0) / 100 == 2
        let text = ok ? (String(data: data ?? Data(), encoding: .utf8) ?? "") : ""
        DispatchQueue.main.async { self?.emit(id, "probe", text) }
      }.resume()
    default:
      break
    }
  }

  private func receive(_ id: Int, _ task: URLSessionWebSocketTask) {
    task.receive { [weak self] result in
      DispatchQueue.main.async {
        guard let self = self, self.sockets[id] === task else { return }
        switch result {
        case .success(let message):
          if case .string(let text) = message { self.emit(id, "message", text) }
          self.receive(id, task)
        case .failure:
          self.finish(id, 1006)
        }
      }
    }
  }

  private func finish(_ id: Int, _ code: Int) {
    guard sockets.removeValue(forKey: id) != nil else { return }
    emit(id, "close", String(code))
  }

  private func id(of task: URLSessionTask) -> Int? { task.taskDescription.flatMap { Int($0) } }

  func urlSession(_ session: URLSession, webSocketTask: URLSessionWebSocketTask, didOpenWithProtocol protocol: String?) {
    if let id = id(of: webSocketTask) { emit(id, "open", "") }
  }

  func urlSession(
    _ session: URLSession, webSocketTask: URLSessionWebSocketTask,
    didCloseWith closeCode: URLSessionWebSocketTask.CloseCode, reason: Data?
  ) {
    if let id = id(of: webSocketTask) { finish(id, closeCode.rawValue == 0 ? 1005 : closeCode.rawValue) }
  }

  func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
    if let error = error, ProcessInfo.processInfo.environment["ARO_DEBUG"] != nil { print("[rede]", (error as NSError).code, error.localizedDescription) }
    if let id = id(of: task) { finish(id, 1006) }
  }

  func urlSession(
    _ session: URLSession, didReceive challenge: URLAuthenticationChallenge,
    completionHandler: @escaping (URLSession.AuthChallengeDisposition, URLCredential?) -> Void
  ) {
    let space = challenge.protectionSpace
    if ProcessInfo.processInfo.environment["ARO_DEBUG"] != nil { print("[rede] desafio", space.authenticationMethod, space.host) }
    if space.authenticationMethod == NSURLAuthenticationMethodServerTrust, isLocalHost(space.host),
      let trust = space.serverTrust
    {
      completionHandler(.useCredential, URLCredential(trust: trust))
    } else {
      completionHandler(.performDefaultHandling, nil)
    }
  }
}

final class AppDelegate: NSObject, NSApplicationDelegate {
  var window: NSWindow!
  var webView: WKWebView!
  let bridge = TVBridge()

  func applicationDidFinishLaunching(_ notification: Notification) {
    let webRoot = Bundle.main.resourceURL!.appendingPathComponent("web")
    let config = WKWebViewConfiguration()
    config.setURLSchemeHandler(SchemeHandler(root: webRoot), forURLScheme: "aro")
    config.userContentController.add(bridge, name: "tv")
    config.userContentController.add(bridge, name: "log")
    config.mediaTypesRequiringUserActionForPlayback = []
    let debug = """
      window.addEventListener('error', function (e) { window.webkit.messageHandlers.log.postMessage('erro: ' + e.message + ' @' + e.filename + ':' + e.lineno); });
      window.addEventListener('unhandledrejection', function (e) { window.webkit.messageHandlers.log.postMessage('promessa: ' + (e.reason && e.reason.message || e.reason)); });
      (function () { var l = console.log; console.log = function () { try { window.webkit.messageHandlers.log.postMessage(Array.prototype.join.call(arguments, ' ')); } catch (e) {} l.apply(console, arguments); }; })();
      """
    config.userContentController.addUserScript(WKUserScript(source: debug, injectionTime: .atDocumentStart, forMainFrameOnly: true))

    let size = NSSize(width: 380, height: 800)
    webView = WKWebView(frame: NSRect(origin: .zero, size: size), configuration: config)
    webView.setValue(false, forKey: "drawsBackground")
    bridge.webView = webView

    window = NSWindow(
      contentRect: NSRect(origin: .zero, size: size),
      styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView],
      backing: .buffered, defer: false)
    window.title = "Controle"
    window.titleVisibility = .hidden
    window.titlebarAppearsTransparent = true
    window.isMovableByWindowBackground = true
    window.appearance = NSAppearance(named: .darkAqua)
    window.backgroundColor = NSColor(red: 0.043, green: 0.043, blue: 0.051, alpha: 1)
    window.contentAspectRatio = size
    window.contentMinSize = NSSize(width: 290, height: 610)
    window.contentView = webView
    window.setFrameAutosaveName("AroMain")
    if window.frame.origin == .zero { window.center() }
    window.makeKeyAndOrderFront(nil)
    NSApp.activate(ignoringOtherApps: true)

    webView.load(URLRequest(url: URL(string: "aro://app/index.html")!))

    // Para conferência: com ARO_SNAPSHOT=caminho, salva uma imagem da janela e sai.
    if let path = ProcessInfo.processInfo.environment["ARO_SNAPSHOT"] {
      let wait = Double(ProcessInfo.processInfo.environment["ARO_SNAPSHOT_WAIT"] ?? "") ?? 5
      if let js = ProcessInfo.processInfo.environment["ARO_EVAL"] {
        DispatchQueue.main.asyncAfter(deadline: .now() + wait - 1.5) {
          self.webView.evaluateJavaScript(js) { value, error in print("[eval]", value ?? "nil", error?.localizedDescription ?? "") }
        }
      }
      DispatchQueue.main.asyncAfter(deadline: .now() + wait) {
        self.webView.takeSnapshot(with: nil) { image, _ in
          if let tiff = image?.tiffRepresentation, let rep = NSBitmapImageRep(data: tiff),
            let png = rep.representation(using: .png, properties: [:])
          {
            try? png.write(to: URL(fileURLWithPath: path))
          }
          NSApp.terminate(nil)
        }
      }
    }
  }

  func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
}

/// Textos dos menus. Antes de a tela dizer o idioma escolhido, vale o primeiro do Mac que o app fala.
let menuTexts: [String: [String]] = [
  "en": ["Hide Controle", "Quit Controle", "Edit", "Undo", "Cut", "Copy", "Paste", "Select All", "Window", "Minimize", "Close"],
  "pt": ["Ocultar Controle", "Encerrar Controle", "Editar", "Desfazer", "Recortar", "Copiar", "Colar", "Selecionar Tudo", "Janela", "Minimizar", "Fechar"],
  "es": ["Ocultar Controle", "Salir de Controle", "Edición", "Deshacer", "Cortar", "Copiar", "Pegar", "Seleccionar todo", "Ventana", "Minimizar", "Cerrar"],
  "zh": ["隐藏 Controle", "退出 Controle", "编辑", "撤销", "剪切", "拷贝", "粘贴", "全选", "窗口", "最小化", "关闭"],
]
func systemLang() -> String {
  Locale.preferredLanguages.map { String($0.prefix(2)) }.first { menuTexts[$0] != nil } ?? "en"
}

func buildMenu(_ lang: String) -> NSMenu {
  let t = menuTexts[lang] ?? menuTexts["en"]!
  let main = NSMenu()
  let appItem = NSMenuItem()
  let appMenu = NSMenu()
  appMenu.addItem(withTitle: t[0], action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
  appMenu.addItem(.separator())
  appMenu.addItem(withTitle: t[1], action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
  appItem.submenu = appMenu
  main.addItem(appItem)

  let editItem = NSMenuItem()
  let edit = NSMenu(title: t[2])
  edit.addItem(withTitle: t[3], action: Selector(("undo:")), keyEquivalent: "z")
  edit.addItem(withTitle: t[4], action: #selector(NSText.cut(_:)), keyEquivalent: "x")
  edit.addItem(withTitle: t[5], action: #selector(NSText.copy(_:)), keyEquivalent: "c")
  edit.addItem(withTitle: t[6], action: #selector(NSText.paste(_:)), keyEquivalent: "v")
  edit.addItem(withTitle: t[7], action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
  editItem.submenu = edit
  main.addItem(editItem)

  let windowItem = NSMenuItem()
  let windowMenu = NSMenu(title: t[8])
  windowMenu.addItem(withTitle: t[9], action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
  windowMenu.addItem(withTitle: t[10], action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
  windowItem.submenu = windowMenu
  main.addItem(windowItem)
  return main
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.mainMenu = buildMenu(systemLang())
app.run()
