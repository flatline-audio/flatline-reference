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
    private var stripWindow: NSWindow?
    private var stripEffectView: NSVisualEffectView?
    private var stripWebView: WKWebView?
    private var settingsWindow: NSWindow?
    private var settingsEffectView: NSVisualEffectView?
    private var settingsWebView: WKWebView?
    private var notchWindow: NSPanel?
    private var notchWebView: WKWebView?
    private var notchEnabled: Bool = false
    private var notchIdleMode: String = "ears"
    private var notchIdleWidth: CGFloat = 348
    private var notchExpWidth: CGFloat = 484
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
    private var savedStripFrame: NSRect? = nil
    private var stripMenuPanel: NSPanel?
    private var stripMenuWebView: WKWebView?
    private var stripMenuEventMonitor: Any?
    private var stripMenuGlobalMonitor: Any?
    private var statusItem: NSStatusItem?
    private var trayStatusMenuItem: NSMenuItem?
    private var trayBypassMenuItem: NSMenuItem?
    private var trayMainMenuItem: NSMenuItem?
    private var trayStripMenuItem: NSMenuItem?
    private var trayProfileMenuItem: NSMenuItem?
    private var trayPhaseMenuItem: NSMenuItem?
    private var isAllowingQuit: Bool = false

    func applicationDidFinishLaunching(_ notification: Notification) {
        if let v = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String {
            appVersion = v
        }
        setupDynamicDockIcon()
        setupMenuBar()
        setupStatusTrayItem()
        setupWindow()
        NotificationCenter.default.addObserver(
            self,
            selector: #selector(handleAppResignActive),
            name: NSApplication.didResignActiveNotification,
            object: nil
        )
        NotificationCenter.default.addObserver(
            self,
            selector: #selector(handleScreenChange),
            name: NSApplication.didChangeScreenParametersNotification,
            object: nil
        )
        startBackendAndLoad()
    }

    @objc private func handleScreenChange() {
        if notchEnabled {
            updateNotchFrame(expanded: false, idleMode: notchIdleMode)
        }
    }

    @objc private func handleAppResignActive() {
        closeCustomStripMenuPanel()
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
        showMainWindow()
        return true
    }

    func windowShouldClose(_ sender: NSWindow) -> Bool {
        if isAllowingQuit { return true }
        if sender === stripWindow {
            closeCustomStripMenuPanel()
            persistStripFrame(sender.frame)
            sender.orderOut(nil)
            isStripMode = false
            trayStripMenuItem?.state = .off
            return false
        }
        if sender === settingsWindow {
            sender.orderOut(nil)
            return false
        }
        // Hide Main Window independently (Strip Window & DSP keep running!)
        window.orderOut(nil)
        syncMainWindowState(false)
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

        let mainWinEntry = NSMenuItem(title: "Main Studio Window", action: #selector(toggleMainWindowFromNative), keyEquivalent: "1")
        mainWinEntry.keyEquivalentModifierMask = .command
        mainWinEntry.state = .on
        menu.addItem(mainWinEntry)
        trayMainMenuItem = mainWinEntry

        let stripEntry = NSMenuItem(title: "Toggle Strip Metering Module", action: #selector(toggleStripFromNative), keyEquivalent: "M")
        stripEntry.keyEquivalentModifierMask = [.command, .shift]
        stripEntry.state = .off
        menu.addItem(stripEntry)
        trayStripMenuItem = stripEntry

        menu.addItem(NSMenuItem.separator())

        let profItem = NSMenuItem(title: "Profile / Preset", action: nil, keyEquivalent: "")
        profItem.submenu = NSMenu(title: "Profile / Preset")
        menu.addItem(profItem)
        trayProfileMenuItem = profItem

        let phaseItem = NSMenuItem(title: "Phase Engine", action: nil, keyEquivalent: "")
        phaseItem.submenu = buildPhaseSubmenu(activePhase: "natural")
        menu.addItem(phaseItem)
        trayPhaseMenuItem = phaseItem

        menu.addItem(NSMenuItem.separator())
        menu.addItem(withTitle: "Settings…", action: #selector(openSettingsFromTray), keyEquivalent: ",")
        menu.addItem(NSMenuItem.separator())
        menu.addItem(withTitle: "Quit FlatLine Reference", action: #selector(quitAppFromTray), keyEquivalent: "q")

        item.menu = menu
        statusItem = item
    }

    private func buildPhaseSubmenu(activePhase: String) -> NSMenu {
        let sub = NSMenu(title: "Phase Engine")
        let modes: [(String, String)] = [
            ("natural", "Natural Analog (2× · 96 kHz)"),
            ("zero", "Zero Latency (Vicanek IIR)"),
            ("linear", "Linear Phase (2049-tap FIR)"),
        ]
        for (id, title) in modes {
            let mi = NSMenuItem(title: title, action: #selector(handleNativePopupClick(_:)), keyEquivalent: "")
            mi.target = self
            mi.state = (id == activePhase) ? .on : .off
            mi.representedObject = ["kind": "tray_phase", "id": id]
            sub.addItem(mi)
        }
        return sub
    }

    @objc private func showMainWindow() {
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        syncMainWindowState(true)
    }

    @objc private func toggleMainWindowFromNative() {
        if window.isVisible {
            window.orderOut(nil)
            syncMainWindowState(false)
        } else {
            showMainWindow()
        }
    }

    private func syncMainWindowState(_ visible: Bool) {
        trayMainMenuItem?.state = visible ? .on : .off
        let js = "window.__onMainWindowVisibility && window.__onMainWindowVisibility(\(visible ? "true" : "false"));"
        stripWebView?.evaluateJavaScript(js, completionHandler: nil)
        notchWebView?.evaluateJavaScript(js, completionHandler: nil)
    }

    @objc private func openSettingsFromTray() {
        openSettingsWindow(tab: "audio")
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
        let mainWinViewItem = NSMenuItem(title: "Toggle Main Studio Window", action: #selector(toggleMainWindowFromNative), keyEquivalent: "1")
        mainWinViewItem.keyEquivalentModifierMask = .command
        viewMenu.addItem(mainWinViewItem)
        let stripItem = NSMenuItem(title: "Toggle Strip Metering Module", action: #selector(toggleStripFromNative), keyEquivalent: "M")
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
                let solidBg = NSColor(red: 0.055, green: 0.063, blue: 0.082, alpha: 1.0)
                self.effectView.isHidden = !enabled
                self.window.backgroundColor = enabled ? .clear : solidBg
                self.stripEffectView?.isHidden = !enabled
                self.stripWindow?.backgroundColor = enabled ? .clear : solidBg
                self.settingsEffectView?.isHidden = !enabled
                self.settingsWindow?.backgroundColor = enabled ? .clear : solidBg

            case "setAppearance":
                let isLight = (body["isLight"] as? Bool) ?? false
                let appStyle = NSAppearance(named: isLight ? .aqua : .darkAqua)
                let mat: NSVisualEffectView.Material = isLight ? .underWindowBackground : .hudWindow
                self.window.appearance = appStyle
                self.effectView.material = mat
                self.stripWindow?.appearance = appStyle
                self.stripEffectView?.material = mat
                self.settingsWindow?.appearance = appStyle
                self.settingsEffectView?.material = mat

            case "startDrag":
                if let evt = NSApp.currentEvent {
                    if message.webView === self.stripWebView, let sw = self.stripWindow {
                        sw.performDrag(with: evt)
                    } else if message.webView === self.settingsWebView, let setW = self.settingsWindow {
                        setW.performDrag(with: evt)
                    } else {
                        self.window.performDrag(with: evt)
                    }
                }

            case "showMainWindow":
                self.showMainWindow()

            case "toggleMainWindow":
                self.toggleMainWindowFromNative()

            case "openSettings":
                let tab = (body["tab"] as? String) ?? "audio"
                self.openSettingsWindow(tab: tab)

            case "closeSettings":
                self.settingsWindow?.orderOut(nil)

            case "setNotchIsland":
                let enabled = (body["enabled"] as? Bool) ?? false
                let idle = (body["idleMode"] as? String) ?? self.notchIdleMode
                if let iw = body["idleWidth"] as? Double { self.notchIdleWidth = CGFloat(max(270, min(440, iw))) }
                if let ew = body["expWidth"] as? Double { self.notchExpWidth = CGFloat(max(380, min(620, ew))) }
                self.setNotchIsland(enabled: enabled, idleMode: idle)

            case "setNotchExpanded":
                let expanded = (body["expanded"] as? Bool) ?? false
                let idle = (body["idleMode"] as? String) ?? self.notchIdleMode
                if let iw = body["idleWidth"] as? Double { self.notchIdleWidth = CGFloat(max(270, min(440, iw))) }
                if let ew = body["expWidth"] as? Double { self.notchExpWidth = CGFloat(max(380, min(620, ew))) }
                self.notchIdleMode = idle
                self.updateNotchFrame(expanded: expanded, idleMode: idle)

            case "syncTray":
                let label = (body["label"] as? String) ?? "FlatLine Reference"
                let bypassed = (body["bypassed"] as? Bool) ?? false
                let stripOn = (body["stripMode"] as? Bool) ?? self.isStripMode
                let phase = (body["phaseMode"] as? String) ?? "natural"
                self.trayStatusMenuItem?.title = label
                self.trayBypassMenuItem?.title = bypassed ? "Calibration Bypassed" : "Calibration Active"
                self.trayBypassMenuItem?.state = bypassed ? .off : .on
                self.trayStripMenuItem?.state = stripOn ? .on : .off
                self.trayPhaseMenuItem?.submenu = self.buildPhaseSubmenu(activePhase: phase)
                if let profItems = body["profileItems"] as? [[String: Any]] {
                    self.trayProfileMenuItem?.submenu = self.buildNativeMenu(title: "Profile / Preset", kind: "profile", items: profItems)
                }

            case "setStripMode":
                let enabled = (body["enabled"] as? Bool) ?? false
                let onTop = (body["alwaysOnTop"] as? Bool) ?? self.stripAlwaysOnTop
                self.stripAlwaysOnTop = onTop
                self.setStripWindowVisible(enabled)

            case "setAlwaysOnTop":
                let onTop = (body["enabled"] as? Bool) ?? true
                self.stripAlwaysOnTop = onTop
                self.stripWindow?.level = onTop ? .floating : .normal

            case "setMinimizeToStrip":
                self.minimizeToStrip = (body["enabled"] as? Bool) ?? true

            case "updateStripLayout":
                guard self.isStripMode, let sw = self.stripWindow else { return }
                let idealH = CGFloat((body["idealHeight"] as? Double) ?? Double(sw.frame.height))
                let resizeWindow = (body["resizeWindow"] as? Bool) ?? false
                let animate = (body["animate"] as? Bool) ?? false
                if resizeWindow {
                    self.updateStripHeightOnly(idealH: idealH, animate: animate)
                }

            case "showCustomStripMenu":
                if let payload = body["payload"] as? [String: Any] {
                    self.showCustomStripMenuPanel(payload: payload)
                }

            case "closeCustomStripMenu":
                self.closeCustomStripMenuPanel()

            case "stripMenuSelect":
                let kind = (body["kind"] as? String) ?? ""
                let id = (body["id"] as? String) ?? ""
                let keepOpen = (body["keepOpen"] as? Bool) ?? true
                if !keepOpen {
                    self.closeCustomStripMenuPanel()
                }
                let safeKind = kind.replacingOccurrences(of: "'", with: "\\'")
                let safeId = id.replacingOccurrences(of: "'", with: "\\'")
                let js = "window.__onNativePopupSelect && window.__onNativePopupSelect('\(safeKind)', '\(safeId)');"
                if let swv = self.stripWebView, self.stripWindow?.isVisible == true {
                    swv.evaluateJavaScript(js, completionHandler: nil)
                } else {
                    self.webView.evaluateJavaScript(js, completionHandler: nil)
                }

            case "showNativePopupMenu":
                let kind = (body["kind"] as? String) ?? "modules"
                let items = (body["items"] as? [[String: Any]]) ?? []
                if kind == "profile" || kind == "strip_profile" {
                    self.showCustomProfileMenuPanel(kind: kind, items: items)
                } else {
                    self.showNativePopupMenu(kind: kind, items: items)
                }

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
        if let sw = settingsWindow, sw.isVisible {
            sw.orderOut(nil)
        } else {
            openSettingsWindow(tab: "audio")
        }
    }

    @objc private func performSmartUndo() {
        webView.evaluateJavaScript("window.__eqUndo && window.__eqUndo();", completionHandler: nil)
    }

    @objc private func performSmartRedo() {
        webView.evaluateJavaScript("window.__eqRedo && window.__eqRedo();", completionHandler: nil)
    }

    @objc private func toggleStripFromNative() {
        setStripWindowVisible(!isStripMode)
    }

    @objc private func handleYellowMinimize() {
        if minimizeToStrip {
            window.orderOut(nil)
            syncMainWindowState(false)
            setStripWindowVisible(true)
        } else {
            window.performMiniaturize(nil)
        }
    }

    private func findNotchedScreen() -> NSScreen? {
        if #available(macOS 12.0, *) {
            if let main = NSScreen.main, main.safeAreaInsets.top > 0 { return main }
            return NSScreen.screens.first(where: { $0.safeAreaInsets.top > 0 })
        }
        return nil
    }

    private func setNotchIsland(enabled: Bool, idleMode: String) {
        notchEnabled = enabled
        notchIdleMode = idleMode
        guard enabled, let screen = findNotchedScreen() else {
            notchWindow?.orderOut(nil)
            return
        }
        if notchWindow == nil {
            let notchH: CGFloat = max(32, screen.safeAreaInsets.top)
            // +24px accounts for left & right 12px concave Apple top-shoulder curves!
            let w: CGFloat = (idleMode == "stealth" ? 184 : notchIdleWidth) + 24
            let rect = NSRect(x: screen.frame.midX - w * 0.5, y: screen.frame.maxY - notchH, width: w, height: notchH)
            let panel = NSPanel(
                contentRect: rect,
                styleMask: [.borderless, .nonactivatingPanel],
                backing: .buffered,
                defer: false
            )
            panel.isOpaque = false
            panel.backgroundColor = .clear
            panel.hasShadow = false
            panel.level = NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.mainMenuWindow)) + 3)
            panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary, .ignoresCycle]

            let wv = makeConfiguredWebView(frame: NSRect(origin: .zero, size: rect.size))
            wv.wantsLayer = true
            wv.layer?.backgroundColor = NSColor.clear.cgColor
            panel.contentView = wv
            notchWindow = panel
            notchWebView = wv
            if let url = URL(string: "http://127.0.0.1:\(port)/?view=notch") {
                wv.load(URLRequest(url: url))
            }
        } else {
            updateNotchFrame(expanded: false, idleMode: idleMode)
        }
        notchWindow?.orderFrontRegardless()
    }

    private func updateNotchFrame(expanded: Bool, idleMode: String) {
        guard notchEnabled, let panel = notchWindow else { return }
        guard let screen = findNotchedScreen() else {
            panel.orderOut(nil)
            return
        }
        let notchH: CGFloat = max(32, screen.safeAreaInsets.top)
        let w: CGFloat = (expanded ? notchExpWidth : (idleMode == "stealth" ? 184 : notchIdleWidth)) + 24
        let h: CGFloat = expanded ? 176 : notchH
        let rect = NSRect(x: screen.frame.midX - w * 0.5, y: screen.frame.maxY - h, width: w, height: h)
        panel.setFrame(rect, display: true, animate: false)
        panel.orderFrontRegardless()
    }

    private func makeConfiguredWebView(frame: NSRect) -> WKWebView {
        let cfg = WKWebViewConfiguration()
        cfg.userContentController.add(self, name: "flatlineWindow")
        let bridgeScript = WKUserScript(
            source: "window.__FLATLINE_NATIVE_MACOS__ = true;",
            injectionTime: .atDocumentStart,
            forMainFrameOnly: true
        )
        cfg.userContentController.addUserScript(bridgeScript)
        cfg.preferences.setValue(true, forKey: "developerExtrasEnabled")
        let wv = WKWebView(frame: frame, configuration: cfg)
        wv.autoresizingMask = [.width, .height]
        wv.uiDelegate = self
        wv.navigationDelegate = self
        wv.setValue(false, forKey: "drawsBackground")
        return wv
    }

    private func ensureStripWindow() {
        if stripWindow != nil { return }
        let screenFrame = window.screen?.visibleFrame ?? NSScreen.main?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1440, height: 900)
        var targetRect: NSRect
        if var saved = loadPersistedStripFrame() {
            saved.size.width = min(screenFrame.width - 8, max(460, saved.size.width))
            saved.size.height = min(280, max(68, saved.size.height))
            saved.origin.x = max(screenFrame.origin.x + 4, min(screenFrame.maxX - saved.size.width - 4, saved.origin.x))
            saved.origin.y = max(screenFrame.origin.y + 4, min(screenFrame.maxY - saved.size.height - 4, saved.origin.y))
            targetRect = saved
        } else {
            let stripW: CGFloat = min(1040, screenFrame.width - 40)
            let stripH: CGFloat = 110
            let x = screenFrame.origin.x + (screenFrame.width - stripW) * 0.5
            let y = screenFrame.origin.y + 22
            targetRect = NSRect(x: x, y: y, width: stripW, height: stripH)
        }

        let sw = NSWindow(
            contentRect: targetRect,
            styleMask: [.titled, .closable, .resizable, .fullSizeContentView],
            backing: .buffered,
            defer: false
        )
        sw.title = "FlatLine Strip Metering"
        sw.titleVisibility = .hidden
        sw.titlebarAppearsTransparent = true
        sw.isOpaque = false
        sw.backgroundColor = .clear
        sw.minSize = NSSize(width: 460, height: 68)
        sw.maxSize = NSSize(width: screenFrame.width - 8, height: 280)
        sw.level = stripAlwaysOnTop ? .floating : .normal
        // Keep Strip Window strictly on ONE macOS Desktop Space (no .canJoinAllSpaces!)
        sw.collectionBehavior = []
        sw.appearance = window.appearance
        sw.delegate = self
        for bType: NSWindow.ButtonType in [.closeButton, .miniaturizeButton, .zoomButton] {
            sw.standardWindowButton(bType)?.alphaValue = 0
        }

        let root = NSView(frame: sw.contentView!.bounds)
        root.autoresizingMask = [.width, .height]
        let ev = NSVisualEffectView(frame: root.bounds)
        ev.autoresizingMask = [.width, .height]
        ev.material = effectView.material
        ev.blendingMode = .behindWindow
        ev.state = .active
        ev.isHidden = effectView.isHidden
        root.addSubview(ev)

        let wv = makeConfiguredWebView(frame: root.bounds)
        root.addSubview(wv)
        sw.contentView = root

        stripWindow = sw
        stripEffectView = ev
        stripWebView = wv

        if let url = URL(string: "http://127.0.0.1:\(port)/?view=strip") {
            wv.load(URLRequest(url: url))
        }
    }

    private func setStripWindowVisible(_ visible: Bool) {
        closeCustomStripMenuPanel()
        isStripMode = visible
        trayStripMenuItem?.state = visible ? .on : .off
        if visible {
            ensureStripWindow()
            stripWindow?.level = stripAlwaysOnTop ? .floating : .normal
            stripWindow?.orderFront(nil)
            NSApp.activate(ignoringOtherApps: true)
        } else {
            if let f = stripWindow?.frame { persistStripFrame(f) }
            stripWindow?.orderOut(nil)
        }
    }

    private func openSettingsWindow(tab: String = "audio") {
        if settingsWindow == nil {
            let rect = NSRect(x: 0, y: 0, width: 780, height: 580)
            let sw = NSWindow(
                contentRect: rect,
                styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView],
                backing: .buffered,
                defer: false
            )
            sw.title = "FlatLine Reference Settings"
            sw.titleVisibility = .hidden
            sw.titlebarAppearsTransparent = true
            sw.isOpaque = false
            sw.backgroundColor = .clear
            sw.minSize = NSSize(width: 640, height: 460)
            sw.maxSize = NSSize(width: 1040, height: 820)
            sw.appearance = window.appearance
            sw.center()
            sw.delegate = self

            let root = NSView(frame: sw.contentView!.bounds)
            root.autoresizingMask = [.width, .height]
            let ev = NSVisualEffectView(frame: root.bounds)
            ev.autoresizingMask = [.width, .height]
            ev.material = effectView.material
            ev.blendingMode = .behindWindow
            ev.state = .active
            ev.isHidden = effectView.isHidden
            root.addSubview(ev)

            let wv = makeConfiguredWebView(frame: root.bounds)
            root.addSubview(wv)
            sw.contentView = root

            settingsWindow = sw
            settingsEffectView = ev
            settingsWebView = wv

            if let url = URL(string: "http://127.0.0.1:\(port)/?view=settings&tab=\(tab)") {
                wv.load(URLRequest(url: url))
            }
        } else {
            let safeTab = tab.replacingOccurrences(of: "'", with: "")
            settingsWebView?.evaluateJavaScript("window.__switchSettingsTab && window.__switchSettingsTab('\(safeTab)');", completionHandler: nil)
        }
        settingsWindow?.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }

    private func persistStripFrame(_ frame: NSRect) {
        savedStripFrame = frame
        UserDefaults.standard.set(NSStringFromRect(frame), forKey: "FlatLineSavedStripFrame")
    }

    private func loadPersistedStripFrame() -> NSRect? {
        if let f = savedStripFrame { return f }
        if let str = UserDefaults.standard.string(forKey: "FlatLineSavedStripFrame") {
            let r = NSRectFromString(str)
            if r.width >= 400 && r.height >= 64 {
                savedStripFrame = r
                return r
            }
        }
        return nil
    }

    func windowDidMove(_ notification: Notification) {
        if let w = notification.object as? NSWindow, w === stripWindow {
            closeCustomStripMenuPanel()
            persistStripFrame(w.frame)
        }
    }

    func windowDidResize(_ notification: Notification) {
        if let w = notification.object as? NSWindow, w === stripWindow {
            closeCustomStripMenuPanel()
            persistStripFrame(w.frame)
        }
    }

    private func applyStripWindowFrame(_ enabled: Bool) {
        guard enabled != isStripMode else { return }
        closeCustomStripMenuPanel()
        if !enabled && isStripMode {
            persistStripFrame(window.frame)
        }
        isStripMode = enabled
        trayStripMenuItem?.state = enabled ? .on : .off
        if enabled {
            savedFullFrame = window.frame
            setTrafficLightsVisible(false, animated: true)
            window.level = stripAlwaysOnTop ? .floating : .normal
            let screenFrame = window.screen?.visibleFrame ?? NSScreen.main?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1440, height: 900)
            window.styleMask.insert(.resizable)
            window.minSize = NSSize(width: 460, height: 68)
            window.maxSize = NSSize(width: screenFrame.width - 8, height: 280)

            var targetRect: NSRect
            if var saved = loadPersistedStripFrame() {
                saved.size.width = min(screenFrame.width - 8, max(460, saved.size.width))
                saved.size.height = min(280, max(68, saved.size.height))
                saved.origin.x = max(screenFrame.origin.x + 8, min(screenFrame.maxX - saved.size.width - 8, saved.origin.x))
                saved.origin.y = max(screenFrame.origin.y + 8, min(screenFrame.maxY - saved.size.height - 8, saved.origin.y))
                targetRect = saved
            } else {
                let stripW: CGFloat = min(940, screenFrame.width - 40)
                let stripH: CGFloat = 68
                let x = screenFrame.origin.x + (screenFrame.width - stripW) * 0.5
                let y = screenFrame.origin.y + 18
                targetRect = NSRect(x: x, y: y, width: stripW, height: stripH)
            }
            window.setFrame(targetRect, display: true, animate: true)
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

    private func updateStripHeightOnly(idealH: CGFloat, animate: Bool) {
        guard let sw = stripWindow else { return }
        let screenFrame = sw.screen?.visibleFrame ?? NSScreen.main?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1440, height: 900)
        let stripH = min(280, max(68, idealH))
        let cur = sw.frame
        let topY = cur.origin.y + cur.height
        let newY = max(screenFrame.origin.y + 4, min(screenFrame.maxY - stripH - 4, topY - stripH))
        let next = NSRect(x: cur.origin.x, y: newY, width: cur.width, height: stripH)
        sw.setFrame(next, display: true, animate: animate)
        persistStripFrame(next)
    }

    private func closeCustomStripMenuPanel() {
        if let mon = stripMenuEventMonitor {
            NSEvent.removeMonitor(mon)
            stripMenuEventMonitor = nil
        }
        if let gmon = stripMenuGlobalMonitor {
            NSEvent.removeMonitor(gmon)
            stripMenuGlobalMonitor = nil
        }
        stripMenuPanel?.orderOut(nil)
    }

    private func showCustomStripMenuPanel(payload: [String: Any]) {
        if let p = stripMenuPanel, p.isVisible {
            closeCustomStripMenuPanel()
            return
        }

        let panelW: CGFloat = 468
        let panelH: CGFloat = 296
        let anchorWin = (stripWindow?.isVisible == true ? stripWindow! : window!)
        let screenFrame = anchorWin.screen?.visibleFrame ?? NSScreen.main?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1440, height: 900)
        let mouse = NSEvent.mouseLocation
        let px = min(screenFrame.maxX - panelW - 8, max(screenFrame.origin.x + 8, mouse.x - panelW + 34))
        let openAbove = (anchorWin.frame.maxY + 2 + panelH) <= (screenFrame.maxY - 4)
        let py: CGFloat = openAbove
            ? (anchorWin.frame.maxY + 2)
            : max(screenFrame.origin.y + 4, anchorWin.frame.minY - panelH - 2)
        let rect = NSRect(x: px, y: py, width: panelW, height: panelH)
        let alignItems = openAbove ? "flex-end" : "flex-start"

        if stripMenuPanel == nil {
            let panel = NSPanel(
                contentRect: rect,
                styleMask: [.borderless, .nonactivatingPanel],
                backing: .buffered,
                defer: false
            )
            panel.isOpaque = false
            panel.backgroundColor = .clear
            panel.hasShadow = false
            panel.level = .popUpMenu
            panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]

            let cfg = WKWebViewConfiguration()
            cfg.userContentController.add(self, name: "flatlineWindow")
            let wv = WKWebView(frame: NSRect(origin: .zero, size: rect.size), configuration: cfg)
            wv.autoresizingMask = [.width, .height]
            wv.setValue(false, forKey: "drawsBackground")
            panel.contentView = wv

            stripMenuPanel = panel
            stripMenuWebView = wv
        } else {
            stripMenuPanel?.setFrame(rect, display: true)
        }

        let jsonData = (try? JSONSerialization.data(withJSONObject: payload)) ?? Data("{}".utf8)
        let jsonStr = String(data: jsonData, encoding: .utf8) ?? "{}"

        let html = """
        <!doctype html><html><head><meta charset="utf-8"><style>
        *{box-sizing:border-box;user-select:none;-webkit-user-select:none;margin:0;padding:0}
        html,body{width:100%;height:100%;background:transparent;font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text',sans-serif;color:#f1f5f9;overflow:hidden}
        .wrap{display:flex;align-items:\(alignItems);gap:8px;padding:4px;width:100%;height:100%}
        .pane{background:rgba(15,17,23,0.96);border:1px solid rgba(255,255,255,0.11);border-radius:14px;padding:6px;box-shadow:0 14px 34px rgba(0,0,0,0.52);backdrop-filter:blur(20px);-webkit-backdrop-filter:blur(20px)}
        .left{width:196px;flex:0 0 196px;display:flex;flex-direction:column;gap:2px}
        .right{flex:1;max-height:286px;overflow-y:auto;display:flex;flex-direction:column;gap:2px}
        .right::-webkit-scrollbar{width:4px}.right::-webkit-scrollbar-thumb{background:rgba(255,255,255,0.16);border-radius:4px}
        .row{width:100%;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 11px;border-radius:9px;border:none;background:transparent;color:#e2e8f0;font-size:12.5px;font-weight:500;cursor:pointer;text-align:left;transition:background 0.1s ease}
        .row:hover{background:rgba(255,255,255,0.07)}
        .row.active{background:#2f7cf6;color:#ffffff;font-weight:600}
        .chk{color:#3b82f6;font-weight:800;font-size:13px;min-width:14px;text-align:right}
        .row.active .chk{color:#ffffff}
        .sep{height:1px;background:rgba(255,255,255,0.08);margin:4px 6px}
        .sublbl{font-size:10.5px;color:#94a3b8;font-weight:600;padding:4px 10px 2px;text-transform:uppercase;letter-spacing:0.05em}
        .trim-row{display:flex;align-items:center;gap:8px;padding:6px 10px}
        .trim-row input{flex:1;accent-color:#3b82f6}
        .trim-val{font-family:ui-monospace,Menlo,monospace;font-size:11.5px;min-width:44px;text-align:right;color:#f8fafc}
        </style></head><body>
        <div class="wrap">
          <div class="pane left" id="left"></div>
          <div class="pane right" id="right"></div>
        </div>
        <script>
        const DATA = \(jsonStr);
        let activeCat = (DATA.categories && DATA.categories[0]) ? DATA.categories[0].id : '';
        function post(obj){ window.webkit.messageHandlers.flatlineWindow.postMessage(obj); }
        function render(){
          const lEl = document.getElementById('left');
          const rEl = document.getElementById('right');
          lEl.innerHTML = '';
          (DATA.categories || []).forEach(c => {
            if (c.sep) { const d=document.createElement('div'); d.className='sep'; lEl.appendChild(d); return; }
            const b = document.createElement('button');
            b.className = 'row' + (c.id === activeCat ? ' active' : '');
            b.innerHTML = '<span>'+c.label+'</span><span style="opacity:0.75;font-size:10px">▸</span>';
            b.onmouseenter = () => { if (activeCat !== c.id) { activeCat = c.id; render(); } };
            b.onclick = () => { activeCat = c.id; render(); };
            lEl.appendChild(b);
          });
          rEl.innerHTML = '';
          const cat = (DATA.categories || []).find(c => c.id === activeCat);
          if (!cat) return;
          (cat.items || []).forEach(it => {
            if (it.sep) { const d=document.createElement('div'); d.className='sep'; rEl.appendChild(d); return; }
            if (it.header) { const d=document.createElement('div'); d.className='sublbl'; d.textContent=it.header; rEl.appendChild(d); return; }
            if (it.slider) {
              const w = document.createElement('div'); w.className = 'trim-row';
              if (it.label) {
                const lb = document.createElement('span'); lb.style.cssText='font-size:11px;color:#cbd5e1;min-width:68px;font-weight:500'; lb.textContent=it.label; w.appendChild(lb);
              }
              const inp = document.createElement('input'); inp.type='range'; inp.min=it.min; inp.max=it.max; inp.step=it.step; inp.value=it.value;
              const fmt = (v) => {
                const n = Number(v);
                if (it.unit === 'dB') return (n > 0 ? '+' : '') + n + ' dB';
                if (it.unit === 'x') return n.toFixed(2) + '×';
                return it.decimals ? n.toFixed(it.decimals) : String(n);
              };
              const val = document.createElement('span'); val.className='trim-val'; val.textContent=fmt(it.value);
              inp.oninput = () => {
                it.value = Number(inp.value);
                val.textContent = fmt(it.value);
                post({ action:'stripMenuSelect', kind: it.kind, id: String(it.value), keepOpen: true });
              };
              w.append(inp, val); rEl.appendChild(w); return;
            }
            const b = document.createElement('button');
            b.className = 'row';
            b.innerHTML = '<span>'+it.title+'</span><span class="chk">'+(it.checked ? '✓' : '')+'</span>';
            b.onclick = () => {
              if (it.radioGroup) {
                (cat.items || []).forEach(x => { if (x.radioGroup === it.radioGroup) x.checked = (x.id === it.id); });
              } else if (it.toggle) {
                it.checked = !it.checked;
              }
              post({ action:'stripMenuSelect', kind: it.kind || cat.kind, id: it.id, keepOpen: it.keepOpen !== false });
              render();
            };
            rEl.appendChild(b);
          });
        }
        document.addEventListener('keydown', e => { if (e.key === 'Escape') post({ action:'closeCustomStripMenu' }); });
        render();
        </script></body></html>
        """

        stripMenuWebView?.loadHTMLString(html, baseURL: nil)
        stripMenuPanel?.orderFront(nil)

        // Auto-close when clicking outside the menu panel (both in-app and desktop/other apps)
        stripMenuEventMonitor = NSEvent.addLocalMonitorForEvents(matching: [.leftMouseDown, .rightMouseDown]) { [weak self] evt in
            guard let self = self, let panel = self.stripMenuPanel, panel.isVisible else { return evt }
            if evt.window !== panel {
                self.closeCustomStripMenuPanel()
            }
            return evt
        }
        stripMenuGlobalMonitor = NSEvent.addGlobalMonitorForEvents(matching: [.leftMouseDown, .rightMouseDown]) { [weak self] _ in
            guard let self = self, let panel = self.stripMenuPanel, panel.isVisible else { return }
            DispatchQueue.main.async {
                self.closeCustomStripMenuPanel()
            }
        }
    }

    private func showCustomProfileMenuPanel(kind: String, items: [[String: Any]]) {
        if let p = stripMenuPanel, p.isVisible {
            closeCustomStripMenuPanel()
            return
        }

        let panelW: CGFloat = 304
        let panelH: CGFloat = 344
        let anchorWin = (stripWindow?.isVisible == true ? stripWindow! : window!)
        let screenFrame = anchorWin.screen?.visibleFrame ?? NSScreen.main?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1440, height: 900)
        let mouse = NSEvent.mouseLocation
        let px = min(screenFrame.maxX - panelW - 8, max(screenFrame.origin.x + 8, mouse.x - panelW * 0.5))
        let openAbove = (anchorWin.frame.maxY + 2 + panelH) <= (screenFrame.maxY - 4)
        let py: CGFloat = openAbove
            ? (anchorWin.frame.maxY + 2)
            : max(screenFrame.origin.y + 4, anchorWin.frame.minY - panelH - 2)
        let rect = NSRect(x: px, y: py, width: panelW, height: panelH)
        let alignItems = openAbove ? "flex-end" : "flex-start"

        if stripMenuPanel == nil {
            let panel = NSPanel(
                contentRect: rect,
                styleMask: [.borderless, .nonactivatingPanel],
                backing: .buffered,
                defer: false
            )
            panel.isOpaque = false
            panel.backgroundColor = .clear
            panel.hasShadow = false
            panel.level = .popUpMenu
            panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]

            let cfg = WKWebViewConfiguration()
            cfg.userContentController.add(self, name: "flatlineWindow")
            let wv = WKWebView(frame: NSRect(origin: .zero, size: rect.size), configuration: cfg)
            wv.autoresizingMask = [.width, .height]
            wv.setValue(false, forKey: "drawsBackground")
            panel.contentView = wv

            stripMenuPanel = panel
            stripMenuWebView = wv
        } else {
            stripMenuPanel?.setFrame(rect, display: true)
        }

        let jsonData = (try? JSONSerialization.data(withJSONObject: items)) ?? Data("[]".utf8)
        let jsonStr = String(data: jsonData, encoding: .utf8) ?? "[]"

        let html = """
        <!doctype html><html><head><meta charset="utf-8"><style>
        *{box-sizing:border-box;user-select:none;-webkit-user-select:none;margin:0;padding:0}
        html,body{width:100%;height:100%;background:transparent;font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text',sans-serif;color:#f1f5f9;overflow:hidden}
        .wrap{display:flex;align-items:\(alignItems);padding:4px;width:100%;height:100%}
        .pane{width:100%;max-height:334px;overflow-y:auto;background:rgba(15,17,23,0.96);border:1px solid rgba(255,255,255,0.11);border-radius:14px;padding:6px;box-shadow:0 16px 38px rgba(0,0,0,0.55);backdrop-filter:blur(20px);-webkit-backdrop-filter:blur(20px);display:flex;flex-direction:column;gap:2px}
        .pane::-webkit-scrollbar{width:4px}.pane::-webkit-scrollbar-thumb{background:rgba(255,255,255,0.16);border-radius:4px}
        .row{width:100%;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 10px;border-radius:9px;border:none;background:transparent;color:#e2e8f0;font-size:12.5px;font-weight:500;cursor:pointer;text-align:left;transition:background 0.1s ease}
        .row:hover{background:rgba(255,255,255,0.08)}
        .row.selected{background:#2f7cf6;color:#ffffff;font-weight:600}
        .sub{display:block;font-size:10.5px;color:#94a3b8;margin-top:1px;font-weight:400}
        .row.selected .sub{color:#dbeafe}
        .chk{color:#3b82f6;font-weight:800;font-size:13px;min-width:14px;text-align:right}
        .row.selected .chk{color:#ffffff}
        .sep{height:1px;background:rgba(255,255,255,0.08);margin:4px 6px}
        .hdr{font-size:10.5px;color:#94a3b8;font-weight:700;padding:5px 10px 2px;text-transform:uppercase;letter-spacing:0.05em}
        </style></head><body>
        <div class="wrap"><div class="pane" id="list"></div></div>
        <script>
        const ITEMS = \(jsonStr);
        const KIND = \(String(data: (try? JSONSerialization.data(withJSONObject: kind)) ?? Data("\"profile\"".utf8), encoding: .utf8) ?? "\"profile\"");
        function post(obj){ window.webkit.messageHandlers.flatlineWindow.postMessage(obj); }
        const list = document.getElementById('list');
        ITEMS.forEach(it => {
          if (it.separator) { const d=document.createElement('div'); d.className='sep'; list.appendChild(d); return; }
          if (it.disabled) { const d=document.createElement('div'); d.className='hdr'; d.textContent=it.title||''; list.appendChild(d); return; }
          const b = document.createElement('button');
          b.className = 'row' + (it.checked ? ' selected' : '');
          const sub = it.subtitle ? '<span class="sub">'+it.subtitle+'</span>' : '';
          b.innerHTML = '<span>'+it.title+sub+'</span><span class="chk">'+(it.checked ? '✓' : '')+'</span>';
          b.onclick = () => post({ action:'stripMenuSelect', kind: KIND, id: it.id || '', keepOpen: false });
          list.appendChild(b);
        });
        document.addEventListener('keydown', e => { if (e.key === 'Escape') post({ action:'closeCustomStripMenu' }); });
        </script></body></html>
        """

        stripMenuWebView?.loadHTMLString(html, baseURL: nil)
        stripMenuPanel?.orderFront(nil)

        stripMenuEventMonitor = NSEvent.addLocalMonitorForEvents(matching: [.leftMouseDown, .rightMouseDown]) { [weak self] evt in
            guard let self = self, let panel = self.stripMenuPanel, panel.isVisible else { return evt }
            if evt.window !== panel {
                self.closeCustomStripMenuPanel()
            }
            return evt
        }
        stripMenuGlobalMonitor = NSEvent.addGlobalMonitorForEvents(matching: [.leftMouseDown, .rightMouseDown]) { [weak self] _ in
            guard let self = self, let panel = self.stripMenuPanel, panel.isVisible else { return }
            DispatchQueue.main.async {
                self.closeCustomStripMenuPanel()
            }
        }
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
