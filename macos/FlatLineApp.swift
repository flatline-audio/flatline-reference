import AppKit
import Foundation
import WebKit

final class FlatLineAppDelegate: NSObject, NSApplicationDelegate, WKUIDelegate, WKNavigationDelegate, WKDownloadDelegate {
    private var window: NSWindow!
    private var webView: WKWebView!
    private var serverProcess: Process?
    private var port: Int = 8765
    private var appVersion: String = "1.0.1"
    private var darkIcon: NSImage?
    private var lightIcon: NSImage?

    func applicationDidFinishLaunching(_ notification: Notification) {
        if let v = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String {
            appVersion = v
        }
        setupDynamicDockIcon()
        setupMenuBar()
        setupWindow()
        startBackendAndLoad()
    }

    private func setupDynamicDockIcon() {
        if let darkPath = Bundle.main.path(forResource: "AppIcon", ofType: "icns") {
            darkIcon = NSImage(contentsOfFile: darkPath)
        }
        if let lightPath = Bundle.main.path(forResource: "AppIconLight", ofType: "icns") {
            lightIcon = NSImage(contentsOfFile: lightPath)
        }
        applySystemAppearanceIcon()
        DistributedNotificationCenter.default().addObserver(
            self,
            selector: #selector(handleSystemThemeChange),
            name: Notification.Name("AppleInterfaceThemeChangedNotification"),
            object: nil
        )
    }

    @objc private func handleSystemThemeChange() {
        DispatchQueue.main.async {
            self.applySystemAppearanceIcon()
        }
    }

    private func applySystemAppearanceIcon() {
        let isDark = UserDefaults.standard.string(forKey: "AppleInterfaceStyle") == "Dark"
        if isDark, let icon = darkIcon {
            NSApp.applicationIconImage = icon
        } else if !isDark, let icon = lightIcon {
            NSApp.applicationIconImage = icon
        }
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        return true
    }

    func applicationWillTerminate(_ notification: Notification) {
        if let proc = serverProcess, proc.isRunning {
            proc.terminate()
            let deadline = Date().addingTimeInterval(1.5)
            while proc.isRunning && Date() < deadline {
                Thread.sleep(forTimeInterval: 0.05)
            }
            if proc.isRunning {
                kill(proc.processIdentifier, SIGKILL)
            }
        }
    }

    private func setupMenuBar() {
        let mainMenu = NSMenu()

        // App Menu
        let appMenuItem = NSMenuItem()
        mainMenu.addItem(appMenuItem)
        let appMenu = NSMenu()
        appMenu.addItem(withTitle: "About FlatLine Reference", action: #selector(showAbout), keyEquivalent: "")
        appMenu.addItem(NSMenuItem.separator())
        appMenu.addItem(withTitle: "Hide FlatLine Reference", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        appMenu.addItem(NSMenuItem.separator())
        appMenu.addItem(withTitle: "Quit FlatLine Reference", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        appMenuItem.submenu = appMenu

        // Edit Menu (enables Cmd+C, Cmd+V, Cmd+X, Cmd+A in inputs)
        let editMenuItem = NSMenuItem()
        mainMenu.addItem(editMenuItem)
        let editMenu = NSMenu(title: "Edit")
        editMenu.addItem(withTitle: "Undo", action: Selector(("undo:")), keyEquivalent: "z")
        editMenu.addItem(withTitle: "Redo", action: Selector(("redo:")), keyEquivalent: "Z")
        editMenu.addItem(NSMenuItem.separator())
        editMenu.addItem(withTitle: "Cut", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        editMenu.addItem(withTitle: "Copy", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        editMenu.addItem(withTitle: "Paste", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        editMenu.addItem(withTitle: "Select All", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        editMenuItem.submenu = editMenu

        // View Menu
        let viewMenuItem = NSMenuItem()
        mainMenu.addItem(viewMenuItem)
        let viewMenu = NSMenu(title: "View")
        viewMenu.addItem(withTitle: "Reload Interface", action: #selector(reloadWebView), keyEquivalent: "r")
        viewMenu.addItem(withTitle: "Toggle Full Screen", action: #selector(NSWindow.toggleFullScreen(_:)), keyEquivalent: "f")
        viewMenuItem.submenu = viewMenu

        // Window Menu
        let winMenuItem = NSMenuItem()
        mainMenu.addItem(winMenuItem)
        let winMenu = NSMenu(title: "Window")
        winMenu.addItem(withTitle: "Minimize", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        winMenu.addItem(withTitle: "Zoom", action: #selector(NSWindow.performZoom(_:)), keyEquivalent: "")
        winMenuItem.submenu = winMenu

        NSApp.mainMenu = mainMenu
    }

    private func setupWindow() {
        let frame = NSRect(x: 0, y: 0, width: 1380, height: 860)
        window = NSWindow(
            contentRect: frame,
            styleMask: [.titled, .closable, .miniaturizable, .resizable],
            backing: .buffered,
            defer: false
        )
        window.title = "FlatLine Reference"
        window.minSize = NSSize(width: 960, height: 620)
        window.backgroundColor = NSColor(red: 0.055, green: 0.063, blue: 0.082, alpha: 1.0)
        window.appearance = NSAppearance(named: .darkAqua)
        window.center()
        window.setFrameAutosaveName("FlatLineReferenceMainWindow")

        let cfg = WKWebViewConfiguration()
        cfg.mediaTypesRequiringUserActionForPlayback = []
        cfg.preferences.setValue(true, forKey: "developerExtrasEnabled")

        webView = WKWebView(frame: window.contentView!.bounds, configuration: cfg)
        webView.autoresizingMask = [.width, .height]
        webView.uiDelegate = self
        webView.navigationDelegate = self
        webView.setValue(false, forKey: "drawsBackground")

        // Instant dark splash screen while local Python backend boots (~0.4s)
        let splash = """
        <!doctype html><html><body style="margin:0;height:100vh;display:grid;place-items:center;
        background:#0e1015;color:#94a3b8;font-family:-apple-system,'Helvetica Neue',sans-serif;font-size:13px;">
        <div style="text-align:center;">
          <div style="color:#f1f5f9;font-size:16px;font-weight:700;margin-bottom:6px;">FlatLine Reference</div>
          <div>Starting Calibration &amp; CoreAudio DSP Engine…</div>
        </div></body></html>
        """
        webView.loadHTMLString(splash, baseURL: nil)

        window.contentView?.addSubview(webView)
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }

    private func findAvailablePort(preferred: Int = 8765) -> Int {
        for p in [preferred] + Array(18765...18790) {
            let sock = socket(AF_INET, SOCK_STREAM, 0)
            if sock < 0 { continue }
            var reuse: Int32 = 1
            setsockopt(sock, SOL_SOCKET, SO_REUSEADDR, &reuse, socklen_t(MemoryLayout<Int32>.size))
            var addr = sockaddr_in()
            addr.sin_len = UInt8(MemoryLayout<sockaddr_in>.size)
            addr.sin_family = sa_family_t(AF_INET)
            addr.sin_port = in_port_t(p).bigEndian
            addr.sin_addr = in_addr(s_addr: inet_addr("127.0.0.1"))
            let ok = withUnsafePointer(to: &addr) {
                $0.withMemoryRebound(to: sockaddr.self, capacity: 1) {
                    Darwin.bind(sock, $0, socklen_t(MemoryLayout<sockaddr_in>.size))
                }
            }
            close(sock)
            if ok == 0 { return p }
        }
        return preferred
    }

    private func startBackendAndLoad() {
        let resourceDir = Bundle.main.resourcePath ?? FileManager.default.currentDirectoryPath
        let backendDir = (resourceDir as NSString).appendingPathComponent("backend")
        let useDir = FileManager.default.fileExists(atPath: (backendDir as NSString).appendingPathComponent("server.py"))
            ? backendDir
            : resourceDir

        let venvPy = (useDir as NSString).appendingPathComponent(".venv/bin/python")
        let pythonPath = FileManager.default.fileExists(atPath: venvPy) ? venvPy : "/opt/homebrew/bin/python3"

        let macOSDir = (Bundle.main.executablePath as NSString?)?.deletingLastPathComponent ?? useDir
        let tapBin = (macOSDir as NSString).appendingPathComponent("FlatLineTap")

        port = findAvailablePort(preferred: 8765)

        let proc = Process()
        proc.executableURL = URL(fileURLWithPath: pythonPath)
        proc.arguments = ["-m", "uvicorn", "server:app", "--host", "127.0.0.1", "--port", "\(port)"]
        proc.currentDirectoryURL = URL(fileURLWithPath: useDir)

        var env = ProcessInfo.processInfo.environment
        env["FLATLINE_TAP_BIN"] = tapBin
        env["FLATLINE_APP_VERSION"] = appVersion
        env["PYTHONUNBUFFERED"] = "1"
        proc.environment = env

        let pipe = Pipe()
        proc.standardOutput = pipe
        proc.standardError = pipe
        pipe.fileHandleForReading.readabilityHandler = { handle in
            _ = handle.availableData
        }

        do {
            try proc.run()
            serverProcess = proc
        } catch {
            showStartupError("Failed to launch DSP backend: \(error.localizedDescription)")
            return
        }

        // Poll /api/health until ready, then navigate WebView
        let healthURL = URL(string: "http://127.0.0.1:\(port)/api/health")!
        let appURL = URL(string: "http://127.0.0.1:\(port)/")!

        DispatchQueue.global(qos: .userInitiated).async {
            for _ in 0..<120 {
                if let data = try? Data(contentsOf: healthURL), !data.isEmpty {
                    DispatchQueue.main.async {
                        self.webView.load(URLRequest(url: appURL))
                    }
                    return
                }
                Thread.sleep(forTimeInterval: 0.08)
            }
            DispatchQueue.main.async {
                self.showStartupError("Backend server timed out starting on port \(self.port).")
            }
        }
    }

    private func showStartupError(_ msg: String) {
        let html = """
        <!doctype html><html><body style="margin:0;height:100vh;display:grid;place-items:center;
        background:#0e1015;color:#fb7185;font-family:-apple-system,'Helvetica Neue',sans-serif;padding:24px;">
        <div style="max-width:460px;text-align:center;">
          <h3 style="color:#f1f5f9;">FlatLine Reference Startup Error</h3>
          <p>\(msg)</p>
        </div></body></html>
        """
        webView.loadHTMLString(html, baseURL: nil)
    }

    @objc private func reloadWebView() {
        webView.reload()
    }

    @objc private func showAbout() {
        let alert = NSAlert()
        alert.messageText = "FlatLine Reference v\(appVersion)"
        alert.informativeText = "Headphone Calibration, Reference Simulation & Unlimited Pro-Q Parametric EQ Studio.\n\nPowered by 8,850+ AutoEq profiles and 64-bit native macOS CoreAudio Process Tap DSP."
        alert.addButton(withTitle: "OK")
        alert.runModal()
    }

    // Native File Open Dialog for loading FLAC / WAV / MP3 tracks inside WKWebView
    func webView(
        _ webView: WKWebView,
        runOpenPanelWith parameters: WKOpenPanelParameters,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping ([URL]?) -> Void
    ) {
        let panel = NSOpenPanel()
        panel.canChooseFiles = true
        panel.canChooseDirectories = false
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.beginSheetModal(for: window) { response in
            completionHandler(response == .OK ? panel.urls : nil)
        }
    }

    // Support EqualizerAPO .txt blob downloads cleanly into ~/Downloads
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, preferences: WKWebpagePreferences, decisionHandler: @escaping (WKNavigationActionPolicy, WKWebpagePreferences) -> Void) {
        if navigationAction.shouldPerformDownload {
            decisionHandler(.download, preferences)
        } else {
            decisionHandler(.allow, preferences)
        }
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        let downloads = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask).first!
        var dest = downloads.appendingPathComponent(suggestedFilename)
        if FileManager.default.fileExists(atPath: dest.path) {
            let stamp = Int(Date().timeIntervalSince1970)
            dest = downloads.appendingPathComponent("\(stamp)_\(suggestedFilename)")
        }
        completionHandler(dest)
    }
}

let app = NSApplication.shared
app.setActivationPolicy(.regular)
let delegate = FlatLineAppDelegate()
app.delegate = delegate
app.run()
