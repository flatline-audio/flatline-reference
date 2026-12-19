import AppKit
import Foundation
import WebKit

// Transparent top-edge mouse tracker so hovering the top edge reveals traffic lights + Liquid Glass bar
final class TopEdgeTrackingView: NSView {
    var onTopHoverChanged: ((Bool) -> Void)?
    private var trackingArea: NSTrackingArea?
    private var isHoveringTop = false

    override func updateTrackingAreas() {
        super.updateTrackingAreas()
        if let existing = trackingArea {
            removeTrackingArea(existing)
        }
        let area = NSTrackingArea(
            rect: bounds,
            options: [.mouseMoved, .mouseEnteredAndExited, .activeAlways, .inVisibleRect],
            owner: self,
            userInfo: nil
        )
        addTrackingArea(area)
        trackingArea = area
    }

    override func mouseMoved(with event: NSEvent) {
        let pt = convert(event.locationInWindow, from: nil)
        let distFromTop = bounds.height - pt.y
        let nowHover = distFromTop <= 52
        if nowHover != isHoveringTop {
            isHoveringTop = nowHover
            onTopHoverChanged?(nowHover)
        }
        super.mouseMoved(with: event)
    }

    override func mouseExited(with event: NSEvent) {
        if isHoveringTop {
            isHoveringTop = false
            onTopHoverChanged?(false)
        }
        super.mouseExited(with: event)
    }
}

final class FlatLineAppDelegate: NSObject, NSApplicationDelegate, NSWindowDelegate, WKUIDelegate, WKNavigationDelegate, WKDownloadDelegate, WKScriptMessageHandler {
    private var window: NSWindow!
    private var effectView: NSVisualEffectView!
    private var webView: WKWebView!
    private var serverProcess: Process?
    private var port: Int = 8765
    private var appVersion: String = "1.2.0"
    private var darkIcon: NSImage?
    private var lightIcon: NSImage?
    private var autoHideTopChrome: Bool = false
    private var isStripMode: Bool = false
    private var stripAlwaysOnTop: Bool = true
    private var minimizeToStrip: Bool = true
    private var savedFullFrame: NSRect = NSRect(x: 0, y: 0, width: 1380, height: 860)
    private var statusItem: NSStatusItem?
    private var trayStatusMenuItem: NSMenuItem?
    private var trayBypassMenuItem: NSMenuItem?
    private var isAllowingQuit: Bool = false

    func applicationDidFinishLaunching(_ notification: Notification) {
        if let v = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String {
            appVersion = v
        }
        setupDynamicDockIcon()
        setupMenuBar()
        setupStatusTrayItem()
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
        return false
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        if !flag {
            showMainWindow()
        }
        return true
    }

    func windowShouldClose(_ sender: NSWindow) -> Bool {
        if isAllowingQuit { return true }
        // Hide to macOS Menu Bar tray so system-wide DSP keeps running silently
        window.orderOut(nil)
        return false
    }

    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        isAllowingQuit = true
        return .terminateNow
    }

    private func makeTrayIcon() -> NSImage {
        let size = NSSize(width: 18, height: 18)
        let img = NSImage(size: size, flipped: false) { _ in
            NSColor.black.setStroke()
            // Subtle uncalibrated wave
            let wave = NSBezierPath()
            wave.lineWidth = 1.25
            wave.move(to: NSPoint(x: 1.5, y: 7.5))
            wave.curve(to: NSPoint(x: 9.0, y: 13.0), controlPoint1: NSPoint(x: 4.2, y: 7.5), controlPoint2: NSPoint(x: 5.8, y: 13.0))
            wave.curve(to: NSPoint(x: 16.5, y: 10.2), controlPoint1: NSPoint(x: 12.2, y: 13.0), controlPoint2: NSPoint(x: 13.4, y: 5.5))
            NSColor.black.withAlphaComponent(0.45).setStroke()
            wave.stroke()
            // Crisp flat reference line
            let line = NSBezierPath()
            line.lineWidth = 1.75
            line.lineCapStyle = .round
            line.move(to: NSPoint(x: 1.5, y: 9.0))
            line.line(to: NSPoint(x: 16.5, y: 9.0))
            NSColor.black.setStroke()
            line.stroke()
            // Center node
            let dot = NSBezierPath(ovalIn: NSRect(x: 7.1, y: 7.1, width: 3.8, height: 3.8))
            NSColor.black.setFill()
            dot.fill()
            return true
        }
        img.isTemplate = true
        return img
    }

    private func setupStatusTrayItem() {
        let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
        if let btn = item.button {
            btn.image = makeTrayIcon()
            btn.toolTip = "FlatLine Reference"
        }
        let menu = NSMenu()
        let statusEntry = NSMenuItem(title: "FlatLine Reference · Ready", action: nil, keyEquivalent: "")
        statusEntry.isEnabled = false
        menu.addItem(statusEntry)
        trayStatusMenuItem = statusEntry

        menu.addItem(NSMenuItem.separator())

        let bypassEntry = NSMenuItem(title: "Calibration Active", action: #selector(toggleBypassFromTray), keyEquivalent: "")
        bypassEntry.state = .on
        menu.addItem(bypassEntry)
        trayBypassMenuItem = bypassEntry

        menu.addItem(NSMenuItem.separator())
        menu.addItem(withTitle: "Open FlatLine Reference", action: #selector(showMainWindow), keyEquivalent: "")
        menu.addItem(withTitle: "Toggle Strip Window", action: #selector(toggleStripFromNative), keyEquivalent: "")
        menu.addItem(withTitle: "Settings…", action: #selector(openSettingsFromTray), keyEquivalent: ",")
        menu.addItem(NSMenuItem.separator())
        menu.addItem(withTitle: "Quit FlatLine Reference", action: #selector(quitAppFromTray), keyEquivalent: "q")

        item.menu = menu
        statusItem = item
    }

    @objc private func showMainWindow() {
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }

    @objc private func openSettingsFromTray() {
        showMainWindow()
        toggleSettings()
    }

    @objc private func toggleBypassFromTray() {
        webView.evaluateJavaScript("window.__toggleBypassFromNative && window.__toggleBypassFromNative();", completionHandler: nil)
    }

    @objc private func quitAppFromTray() {
        isAllowingQuit = true
        NSApp.terminate(nil)
    }

    func applicationWillTerminate(_ notification: Notification) {
        // Cleanly stop any active CoreAudio Process Tap so macOS coreaudiod never stays muted
        if let url = URL(string: "http://127.0.0.1:\(port)/api/audio/stop") {
            var req = URLRequest(url: url)
            req.httpMethod = "POST"
            req.timeoutInterval = 0.8
            let sem = DispatchSemaphore(value: 0)
            URLSession.shared.dataTask(with: req) { _, _, _ in sem.signal() }.resume()
            _ = sem.wait(timeout: .now() + 0.8)
        }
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

        let appMenuItem = NSMenuItem()
        mainMenu.addItem(appMenuItem)
        let appMenu = NSMenu()
        appMenu.addItem(withTitle: "About FlatLine Reference", action: #selector(showAbout), keyEquivalent: "")
        appMenu.addItem(NSMenuItem.separator())
        let settingsItem = NSMenuItem(title: "Settings…", action: #selector(toggleSettings), keyEquivalent: ",")
        settingsItem.keyEquivalentModifierMask = .command
        appMenu.addItem(settingsItem)
        appMenu.addItem(NSMenuItem.separator())
        appMenu.addItem(withTitle: "Hide FlatLine Reference", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        appMenu.addItem(NSMenuItem.separator())
        appMenu.addItem(withTitle: "Quit FlatLine Reference", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        appMenuItem.submenu = appMenu

        let editMenuItem = NSMenuItem()
        mainMenu.addItem(editMenuItem)
        let editMenu = NSMenu(title: "Edit")
        editMenu.addItem(withTitle: "Undo", action: #selector(performSmartUndo), keyEquivalent: "z")
        editMenu.addItem(withTitle: "Redo", action: #selector(performSmartRedo), keyEquivalent: "Z")
        editMenu.addItem(NSMenuItem.separator())
        editMenu.addItem(withTitle: "Cut", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        editMenu.addItem(withTitle: "Copy", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        editMenu.addItem(withTitle: "Paste", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        editMenu.addItem(withTitle: "Select All", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        editMenuItem.submenu = editMenu

        let viewMenuItem = NSMenuItem()
        mainMenu.addItem(viewMenuItem)
        let viewMenu = NSMenu(title: "View")
        let stripItem = NSMenuItem(title: "Toggle Strip Window", action: #selector(toggleStripFromNative), keyEquivalent: "M")
        stripItem.keyEquivalentModifierMask = [.command, .shift]
        viewMenu.addItem(stripItem)
        viewMenu.addItem(NSMenuItem.separator())
        viewMenu.addItem(withTitle: "Reload Interface", action: #selector(reloadWebView), keyEquivalent: "r")
        viewMenu.addItem(withTitle: "Toggle Full Screen", action: #selector(NSWindow.toggleFullScreen(_:)), keyEquivalent: "f")
        viewMenuItem.submenu = viewMenu

        let winMenuItem = NSMenuItem()
        mainMenu.addItem(winMenuItem)
        let winMenu = NSMenu(title: "Window")
        winMenu.addItem(withTitle: "Minimize", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        winMenu.addItem(withTitle: "Zoom", action: #selector(NSWindow.performZoom(_:)), keyEquivalent: "")
        winMenuItem.submenu = winMenu

        NSApp.mainMenu = mainMenu
    }

    private func setTrafficLightsVisible(_ visible: Bool, animated: Bool = true) {
        let alpha: CGFloat = visible ? 1.0 : 0.0
        let buttons: [NSWindow.ButtonType] = [.closeButton, .miniaturizeButton, .zoomButton]
        if animated {
            NSAnimationContext.runAnimationGroup { ctx in
                ctx.duration = 0.18
                for bType in buttons {
                    window.standardWindowButton(bType)?.animator().alphaValue = alpha
                }
            }
        } else {
            for bType in buttons {
                window.standardWindowButton(bType)?.alphaValue = alpha
            }
        }
    }

    private func setupWindow() {
        let frame = NSRect(x: 0, y: 0, width: 1380, height: 860)
        window = NSWindow(
            contentRect: frame,
            styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView],
            backing: .buffered,
            defer: false
        )
        window.title = "FlatLine Reference"
        window.titleVisibility = .hidden
        window.titlebarAppearsTransparent = true
        window.isOpaque = false
        window.backgroundColor = .clear
        window.isMovableByWindowBackground = false
        window.acceptsMouseMovedEvents = true
        window.minSize = NSSize(width: 780, height: 560)
        window.appearance = NSAppearance(named: .darkAqua)
        window.center()
        window.delegate = self
        window.setFrameAutosaveName("FlatLineReferenceMainWindow")
        savedFullFrame = window.frame

        // Hook yellow minimize button so it can optionally morph into Strip Window
        if let minBtn = window.standardWindowButton(.miniaturizeButton) {
            minBtn.target = self
            minBtn.action = #selector(handleYellowMinimize)
        }

        // Root tracking container + native macOS Liquid Glass vibrancy layer
        let rootView = TopEdgeTrackingView(frame: window.contentView!.bounds)
        rootView.autoresizingMask = [.width, .height]
        rootView.onTopHoverChanged = { [weak self] hovering in
            guard let self = self, self.autoHideTopChrome else { return }
            self.setTrafficLightsVisible(hovering, animated: true)
            let js = "window.__setTopChromeHover && window.__setTopChromeHover(\(hovering ? "true" : "false"));"
            self.webView.evaluateJavaScript(js, completionHandler: nil)
        }

        effectView = NSVisualEffectView(frame: rootView.bounds)
        effectView.autoresizingMask = [.width, .height]
        effectView.material = .hudWindow
        effectView.blendingMode = .behindWindow
        effectView.state = .active
        rootView.addSubview(effectView)

        let cfg = WKWebViewConfiguration()
        cfg.mediaTypesRequiringUserActionForPlayback = []
        cfg.preferences.setValue(true, forKey: "developerExtrasEnabled")
        cfg.userContentController.add(self, name: "flatlineWindow")

        // Inject native macOS flag before page scripts run so topbar aligns cleanly with traffic lights
        let nativeScript = WKUserScript(
            source: "window.__FLATLINE_NATIVE_MACOS__ = true;",
            injectionTime: .atDocumentStart,
            forMainFrameOnly: true
        )
        cfg.userContentController.addUserScript(nativeScript)

        webView = WKWebView(frame: rootView.bounds, configuration: cfg)
        webView.autoresizingMask = [.width, .height]
        webView.uiDelegate = self
        webView.navigationDelegate = self
        webView.setValue(false, forKey: "drawsBackground")

        // Clean minimal pre-load backdrop (no duplicate intro before web app's single intro)
        let splash = """
        <!doctype html><html><body style="margin:0;height:100vh;background:transparent;"></body></html>
        """
        webView.loadHTMLString(splash, baseURL: nil)

        rootView.addSubview(webView)
        window.contentView = rootView
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }

    // Bridge messages from Web UI (Liquid Glass, Auto-Hide Top Chrome, Appearance sync, Window Drag)
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.name == "flatlineWindow", let body = message.body as? [String: Any],
              let action = body["action"] as? String else { return }

        DispatchQueue.main.async {
            switch action {
            case "setAutoHideTop":
                let enabled = (body["enabled"] as? Bool) ?? false
                self.autoHideTopChrome = enabled
                self.setTrafficLightsVisible(!enabled, animated: true)

            case "setGlass":
                let enabled = (body["enabled"] as? Bool) ?? true
                self.effectView.isHidden = !enabled
                if !enabled {
                    self.window.backgroundColor = NSColor(red: 0.055, green: 0.063, blue: 0.082, alpha: 1.0)
                } else {
                    self.window.backgroundColor = .clear
                }

            case "setAppearance":
                let isLight = (body["isLight"] as? Bool) ?? false
                self.window.appearance = NSAppearance(named: isLight ? .aqua : .darkAqua)
                self.effectView.material = isLight ? .underWindowBackground : .hudWindow

            case "startDrag":
                if let evt = NSApp.currentEvent {
                    self.window.performDrag(with: evt)
                }

            case "syncTray":
                let label = (body["label"] as? String) ?? "FlatLine Reference"
                let bypassed = (body["bypassed"] as? Bool) ?? false
                self.trayStatusMenuItem?.title = label
                self.trayBypassMenuItem?.title = bypassed ? "Calibration Bypassed" : "Calibration Active"
                self.trayBypassMenuItem?.state = bypassed ? .off : .on

            case "setStripMode":
                let enabled = (body["enabled"] as? Bool) ?? false
                let onTop = (body["alwaysOnTop"] as? Bool) ?? self.stripAlwaysOnTop
                self.stripAlwaysOnTop = onTop
                self.applyStripWindowFrame(enabled)

            case "setAlwaysOnTop":
                let onTop = (body["enabled"] as? Bool) ?? true
                self.stripAlwaysOnTop = onTop
                if self.isStripMode {
                    self.window.level = onTop ? .floating : .normal
                }

            case "setMinimizeToStrip":
                self.minimizeToStrip = (body["enabled"] as? Bool) ?? true

            case "updateStripLayout":
                guard self.isStripMode else { return }
                let minW = CGFloat((body["minWidth"] as? Double) ?? 560.0)
                let idealW = CGFloat((body["idealWidth"] as? Double) ?? 760.0)
                let maxW = CGFloat((body["maxWidth"] as? Double) ?? 760.0)
                let idealH = CGFloat((body["idealHeight"] as? Double) ?? 68.0)
                let resizable = (body["resizable"] as? Bool) ?? true
                let animate = (body["animate"] as? Bool) ?? true
                self.updateStripWindowConstraints(minW: minW, idealW: idealW, maxW: maxW, idealH: idealH, resizable: resizable, animate: animate)

            case "showNativePopupMenu":
                let kind = (body["kind"] as? String) ?? "modules"
                let items = (body["items"] as? [[String: Any]]) ?? []
                self.showNativePopupMenu(kind: kind, items: items)

            default:
                break
            }
        }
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
        background:#0e1015;color:#fb7185;font-family:-apple-system,'SF Pro Text',sans-serif;padding:24px;">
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

    @objc private func toggleSettings() {
        webView.evaluateJavaScript("window.__toggleSettingsModal && window.__toggleSettingsModal('audio');", completionHandler: nil)
    }

    @objc private func performSmartUndo() {
        webView.evaluateJavaScript("window.__eqUndo && window.__eqUndo();", completionHandler: nil)
    }

    @objc private func performSmartRedo() {
        webView.evaluateJavaScript("window.__eqRedo && window.__eqRedo();", completionHandler: nil)
    }

    @objc private func toggleStripFromNative() {
        showMainWindow()
        webView.evaluateJavaScript("window.__toggleStripWindow && window.__toggleStripWindow();", completionHandler: nil)
    }

    @objc private func handleYellowMinimize() {
        if minimizeToStrip && !isStripMode {
            webView.evaluateJavaScript("window.__setStripWindow && window.__setStripWindow(true);", completionHandler: nil)
        } else {
            window.performMiniaturize(nil)
        }
    }

    private func applyStripWindowFrame(_ enabled: Bool) {
        guard enabled != isStripMode else { return }
        isStripMode = enabled
        if enabled {
            savedFullFrame = window.frame
            setTrafficLightsVisible(false, animated: true)
            window.level = stripAlwaysOnTop ? .floating : .normal
            let screenFrame = window.screen?.visibleFrame ?? NSScreen.main?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1440, height: 900)
            let stripW: CGFloat = min(760, screenFrame.width - 40)
            let stripH: CGFloat = 68
            // Lock compact Strip Window size so no empty gaps appear while short (ready to unlock when extensions are added)
            window.styleMask.remove(.resizable)
            window.minSize = NSSize(width: stripW, height: stripH)
            window.maxSize = NSSize(width: stripW, height: stripH)
            let x = screenFrame.origin.x + (screenFrame.width - stripW) * 0.5
            let y = screenFrame.origin.y + 18
            window.setFrame(NSRect(x: x, y: y, width: stripW, height: stripH), display: true, animate: true)
        } else {
            window.level = .normal
            window.styleMask.insert(.resizable)
            window.maxSize = NSSize(width: 10000, height: 10000)
            window.minSize = NSSize(width: 780, height: 560)
            let restore = savedFullFrame.width >= 780 && savedFullFrame.height >= 560
                ? savedFullFrame
                : NSRect(x: 0, y: 0, width: 1380, height: 860)
            window.setFrame(restore, display: true, animate: true)
            setTrafficLightsVisible(!autoHideTopChrome, animated: true)
        }
    }

    private func updateStripWindowConstraints(minW: CGFloat, idealW: CGFloat, maxW: CGFloat, idealH: CGFloat, resizable: Bool, animate: Bool) {
        let screenFrame = window.screen?.visibleFrame ?? NSScreen.main?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1440, height: 900)
        let capW = screenFrame.width - 24
        let stripH = min(220, max(68, idealH))
        let clampedIdeal = min(capW, max(380, idealW))
        let clampedMin = min(clampedIdeal, max(380, minW))
        let clampedMax = min(capW, max(clampedIdeal, maxW))

        if resizable {
            window.styleMask.insert(.resizable)
            window.minSize = NSSize(width: clampedMin, height: 68)
            window.maxSize = NSSize(width: clampedMax, height: 220)
        } else {
            window.styleMask.remove(.resizable)
            window.minSize = NSSize(width: clampedIdeal, height: stripH)
            window.maxSize = NSSize(width: clampedIdeal, height: stripH)
        }

        let cur = window.frame
        var newX = cur.origin.x
        if newX + clampedIdeal > screenFrame.maxX - 10 {
            newX = max(screenFrame.origin.x + 10, screenFrame.maxX - clampedIdeal - 10)
        }
        // Keep top edge anchored when resizing height downward
        let topY = cur.origin.y + cur.height
        var newY = topY - stripH
        newY = max(screenFrame.origin.y + 8, min(screenFrame.maxY - stripH - 8, newY))
        window.setFrame(NSRect(x: newX, y: newY, width: clampedIdeal, height: stripH), display: true, animate: animate)
    }

    private func buildNativeMenu(title: String, kind: String, items: [[String: Any]]) -> NSMenu {
        let menu = NSMenu(title: title)
        menu.autoenablesItems = false
        for raw in items {
            if (raw["separator"] as? Bool) == true {
                menu.addItem(NSMenuItem.separator())
                continue
            }
            let itemTitle = (raw["title"] as? String) ?? ""
            let subtitle = (raw["subtitle"] as? String) ?? ""
            let itemId = (raw["id"] as? String) ?? ""
            let checked = (raw["checked"] as? Bool) ?? false
            let disabled = (raw["disabled"] as? Bool) ?? false
            let subItems = raw["submenu"] as? [[String: Any]]
            let subKind = (raw["subKind"] as? String) ?? kind

            let hasSub = (subItems != nil && !(subItems!.isEmpty))
            let mi = NSMenuItem(title: itemTitle, action: (disabled || hasSub) ? nil : #selector(handleNativePopupClick(_:)), keyEquivalent: "")
            mi.target = (disabled || hasSub) ? nil : self
            mi.isEnabled = !disabled || hasSub
            mi.state = checked ? .on : .off
            mi.representedObject = ["kind": kind, "id": itemId]

            if !subtitle.isEmpty {
                let attr = NSMutableAttributedString(
                    string: itemTitle,
                    attributes: [
                        .font: NSFont.systemFont(ofSize: 12.5, weight: disabled ? .semibold : .medium),
                        .foregroundColor: disabled ? NSColor.secondaryLabelColor : NSColor.labelColor,
                    ]
                )
                attr.append(NSAttributedString(
                    string: "\n" + subtitle,
                    attributes: [
                        .font: NSFont.systemFont(ofSize: 10.5, weight: .regular),
                        .foregroundColor: NSColor.secondaryLabelColor,
                    ]
                ))
                mi.attributedTitle = attr
            }
            if let children = subItems, !children.isEmpty {
                mi.submenu = buildNativeMenu(title: itemTitle, kind: subKind, items: children)
            }
            menu.addItem(mi)
        }
        return menu
    }

    private func showNativePopupMenu(kind: String, items: [[String: Any]]) {
        let menu = buildNativeMenu(title: kind, kind: kind, items: items)
        menu.popUp(positioning: nil, at: NSEvent.mouseLocation, in: nil)
    }

    @objc private func handleNativePopupClick(_ sender: NSMenuItem) {
        guard let info = sender.representedObject as? [String: String],
              let kind = info["kind"], let id = info["id"] else { return }
        let safeKind = kind.replacingOccurrences(of: "'", with: "\\'")
        let safeId = id.replacingOccurrences(of: "'", with: "\\'")
        let js = "window.__onNativePopupSelect && window.__onNativePopupSelect('\(safeKind)', '\(safeId)');"
        webView.evaluateJavaScript(js, completionHandler: nil)
    }

    @objc private func showAbout() {
        let alert = NSAlert()
        alert.messageText = "FlatLine Reference v\(appVersion)"
        alert.informativeText = "Flatten any headphone, simulate any reference, and sculpt every frequency with uncompressed studio precision.\n\nby DHI"
        alert.addButton(withTitle: "OK")
        alert.runModal()
    }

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
