import AppKit
import ApplicationServices
import AudioToolbox
import Carbon
import CoreAudio
import Foundation
import WebKit

private weak var gFlatLineHotKeyDelegate: FlatLineAppDelegate?

// Transparent top-edge mouse tracker so hovering the top edge reveals traffic lights + Liquid Glass bar
final class TopEdgeTrackingView: NSView {
    var onTopHoverChanged: ((Bool) -> Void)?
    var trackingEnabled = false
    private var trackingArea: NSTrackingArea?
    private var isHoveringTop = false

    override func updateTrackingAreas() {
        super.updateTrackingAreas()
        if let existing = trackingArea { removeTrackingArea(existing); trackingArea = nil }
        guard trackingEnabled else {
            if isHoveringTop { isHoveringTop = false; onTopHoverChanged?(false) }
            return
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
        let nowHover = (bounds.height - convert(event.locationInWindow, from: nil).y) <= 52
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

// Always-active tracking container so Notch Hover-to-Show works even when Settings or another app has focus
final class NotchHoverContainerView: NSView {
    var onHoverChanged: ((Bool) -> Void)?
    private var trackingArea: NSTrackingArea?

    override func updateTrackingAreas() {
        super.updateTrackingAreas()
        if let ta = trackingArea { removeTrackingArea(ta) }
        let ta = NSTrackingArea(
            rect: .zero,
            options: [.mouseEnteredAndExited, .activeAlways, .inVisibleRect],
            owner: self,
            userInfo: nil
        )
        addTrackingArea(ta)
        trackingArea = ta
    }

    override func mouseEntered(with event: NSEvent) {
        onHoverChanged?(true)
        super.mouseEntered(with: event)
    }

    override func mouseExited(with event: NSEvent) {
        onHoverChanged?(false)
        super.mouseExited(with: event)
    }
}

final class FlatLineAppDelegate: NSObject, NSApplicationDelegate, NSWindowDelegate, WKUIDelegate, WKNavigationDelegate, WKDownloadDelegate, WKScriptMessageHandler {
    private var window: NSWindow!
    private var topTrackingView: TopEdgeTrackingView?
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

    private var notchEnabled = false
    private var notchIdleMode = "ears"
    private var notchTrigger = "hover"
    private var notchContentMode = "both"
    private var notchSpaceMode = "flatline_only"
    private var notchIdleWidth: CGFloat = 348
    private var notchExpWidth: CGFloat = 484
    private var notchExpHeight: CGFloat = 208
    private var notchExpandedState = false
    private var notchIsResizing = false
    private var notchHoverCollapseWork: DispatchWorkItem?
    private var notchStealthShrinkWork: DispatchWorkItem?
    private var notchVolPeeking = false
    private var notchVolPeekWork: DispatchWorkItem?
    private var notchReplaceVolOsd = false
    private var notchOutsideLocalMonitor: Any?
    private var notchOutsideGlobalMonitor: Any?
    private var cachedArtworkKey = ""
    private var cachedArtworkDataURI = ""
    private var currentVolDeviceID: AudioObjectID = kAudioObjectUnknown
    private var defaultDeviceListenerBlock: AudioObjectPropertyListenerBlock?
    private var deviceVolListenerBlock: AudioObjectPropertyListenerBlock?
    private var lastReportedVolPct: Int = -1
    private var lastReportedMuted: Bool = false
    private var preMuteVolume: Float32 = 0.5
    private var volKeyTap: CFMachPort?
    private var volKeyRunLoopSource: CFRunLoopSource?
    private var volOsdRetryTimer: Timer?
    private var volOsdRetryCount = 0
    private var serverProcess: Process?
    private var port = 8765
    private var appVersion = "1.3.19"
    private var stripExplicitlyClosed = false
    private var distributedNowPlaying: [String: Any]?
    private var spotifyDistObserver: NSObjectProtocol?
    private var musicDistObserver: NSObjectProtocol?
    private var itunesDistObserver: NSObjectProtocol?
    private var nowPlayingPollInFlight = false
    private var magneticSnapEnabled = true
    private var magneticGroupFollow = true
    private var isApplyingMagnet = false
    private var magneticDockEdge: String?
    private var magneticDockOffset: NSPoint = .zero
    private var lastMainOrigin: NSPoint = .zero
    private var spaceChangeObserver: NSObjectProtocol?
    private var lastTrayCloseTs: CFAbsoluteTime = 0
    private var trayPopoverPanel: NSPanel?
    private var trayPopoverWebView: WKWebView?
    private var trayPopoverLocalMon: Any?
    private var trayPopoverGlobalMon: Any?
    private var trayState: [String: Any] = [
        "bypassed": false, "label": "FlatLine Pro · Ready", "monoCheck": false,
        "abSlot": "A", "phaseMode": "natural", "dryWet": 100, "outputGainDb": 0.0,
        "ecoMode": false, "stripMode": false, "mainVisible": true, "profiles": [] as [[String: Any]],
    ]
    private var hotKeyRefs: [EventHotKeyRef?] = []
    private var hotKeyHandler: EventHandlerRef?
    private var nowPlayingTimer: Timer?
    private var lastOutputUID: String = ""
    private var darkIcon: NSImage?
    private var lightIcon: NSImage?
    private var autoHideTopChrome = false
    private var isStripMode = false
    private var stripAlwaysOnTop = true
    private var minimizeToStrip = true
    private var savedStripFrame: NSRect?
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
    private var isAllowingQuit = false

    private let defaultScreenRect = NSRect(x: 0, y: 0, width: 1440, height: 900)
    private let trafficButtons: [NSWindow.ButtonType] = [.closeButton, .miniaturizeButton, .zoomButton]

    private func visibleScreenFrame(for win: NSWindow?) -> NSRect {
        win?.screen?.visibleFrame ?? NSScreen.main?.visibleFrame ?? defaultScreenRect
    }

    private func makeMenuItem(
        _ title: String,
        action: Selector? = nil,
        key: String = "",
        mods: NSEvent.ModifierFlags? = nil,
        state: NSControl.StateValue? = nil,
        enabled: Bool = true,
        target: AnyObject? = nil,
        repObj: Any? = nil
    ) -> NSMenuItem {
        let mi = NSMenuItem(title: title, action: action, keyEquivalent: key)
        if let mods = mods { mi.keyEquivalentModifierMask = mods }
        if let state = state { mi.state = state }
        mi.isEnabled = enabled
        mi.target = target
        mi.representedObject = repObj
        return mi
    }

    private func makeConfiguredWebView(frame: NSRect) -> WKWebView {
        let cfg = WKWebViewConfiguration()
        cfg.mediaTypesRequiringUserActionForPlayback = []
        cfg.preferences.setValue(true, forKey: "developerExtrasEnabled")
        cfg.userContentController.add(self, name: "flatlineWindow")
        cfg.userContentController.addUserScript(WKUserScript(
            source: "window.__FLATLINE_NATIVE_MACOS__ = true;",
            injectionTime: .atDocumentStart,
            forMainFrameOnly: true
        ))
        let wv = WKWebView(frame: frame, configuration: cfg)
        wv.autoresizingMask = [.width, .height]
        wv.uiDelegate = self
        wv.navigationDelegate = self
        wv.setValue(false, forKey: "drawsBackground")
        if #available(macOS 12.0, *) { wv.underPageBackgroundColor = .clear }
        return wv
    }

    private func makeGlassWindow(
        frame: NSRect,
        title: String,
        styleMask: NSWindow.StyleMask,
        minSize: NSSize,
        maxSize: NSSize? = nil,
        appearance: NSAppearance? = nil,
        effectMaterial: NSVisualEffectView.Material = .hudWindow,
        effectHidden: Bool = false,
        rootView: NSView? = nil
    ) -> (NSWindow, NSVisualEffectView, WKWebView) {
        let win = NSWindow(contentRect: frame, styleMask: styleMask, backing: .buffered, defer: false)
        win.title = title
        win.titleVisibility = .hidden
        win.titlebarAppearsTransparent = true
        win.isOpaque = false
        win.backgroundColor = .clear
        win.minSize = minSize
        if let maxSize = maxSize { win.maxSize = maxSize }
        win.appearance = appearance
        win.delegate = self

        let root = rootView ?? NSView(frame: win.contentView!.bounds)
        root.autoresizingMask = [.width, .height]
        let ev = NSVisualEffectView(frame: root.bounds)
        ev.autoresizingMask = [.width, .height]
        ev.material = effectMaterial
        ev.blendingMode = .behindWindow
        ev.state = .active
        ev.isHidden = effectHidden
        root.addSubview(ev)

        let wv = makeConfiguredWebView(frame: root.bounds)
        root.addSubview(wv)
        win.contentView = root
        return (win, ev, wv)
    }

    private func dispatchPopupSelect(kind: String, id: String, preferStrip: Bool) {
        let esc: (String) -> String = {
            $0.replacingOccurrences(of: "\\", with: "\\\\")
                .replacingOccurrences(of: "'", with: "\\'")
        }
        let js = "window.__onNativePopupSelect && window.__onNativePopupSelect('\(esc(kind))', '\(esc(id))');"
        if preferStrip, let swv = stripWebView, stripWindow?.isVisible == true {
            swv.evaluateJavaScript(js, completionHandler: nil)
        } else {
            webView.evaluateJavaScript(js, completionHandler: nil)
        }
    }

    // MARK: - App Lifecycle

    func applicationDidFinishLaunching(_ notification: Notification) {
        // Single-instance launch guard: activate existing instance instead of colliding on CoreAudio/ports
        let selfPID = ProcessInfo.processInfo.processIdentifier
        let bid = Bundle.main.bundleIdentifier ?? "com.flatlinereference.studio"
        if let existing = NSRunningApplication.runningApplications(withBundleIdentifier: bid).first(where: { $0.processIdentifier != selfPID }) {
            existing.activate(options: [.activateAllWindows])
            NSApp.terminate(nil)
            return
        }
        if let v = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String { appVersion = v }
        setupDynamicDockIcon()
        setupMenuBar()
        setupStatusTrayItem()
        setupWindow()
        let nc = NotificationCenter.default
        nc.addObserver(self, selector: #selector(handleAppResignActive), name: NSApplication.didResignActiveNotification, object: nil)
        nc.addObserver(self, selector: #selector(handleAppBecomeActive), name: NSApplication.didBecomeActiveNotification, object: nil)
        nc.addObserver(self, selector: #selector(handleScreenChange), name: NSApplication.didChangeScreenParametersNotification, object: nil)
        NSWorkspace.shared.notificationCenter.addObserver(self, selector: #selector(handleSystemWake), name: NSWorkspace.didWakeNotification, object: nil)
        spaceChangeObserver = NSWorkspace.shared.notificationCenter.addObserver(
            forName: NSWorkspace.activeSpaceDidChangeNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            self?.handleActiveSpaceChanged()
        }
        let dnc = DistributedNotificationCenter.default()
        spotifyDistObserver = dnc.addObserver(forName: Notification.Name("com.spotify.client.PlaybackStateChanged"), object: nil, queue: .main) { [weak self] note in
            self?.handleDistributedMediaNotification(note)
        }
        musicDistObserver = dnc.addObserver(forName: Notification.Name("com.apple.Music.playerInfo"), object: nil, queue: .main) { [weak self] note in
            self?.handleDistributedMediaNotification(note)
        }
        itunesDistObserver = dnc.addObserver(forName: Notification.Name("com.apple.iTunes.playerInfo"), object: nil, queue: .main) { [weak self] note in
            self?.handleDistributedMediaNotification(note)
        }
        startSystemVolumeMonitor()
        setupGlobalHotkeys()
        startBackendAndLoad()
    }

    @objc private func handleScreenChange() {
        if notchEnabled { updateNotchFrame(expanded: notchExpandedState, idleMode: notchIdleMode, animated: false) }
    }

    private func handleActiveSpaceChanged() {
        guard notchEnabled else { return }
        if notchSpaceMode == "all_spaces" {
            applyNotchSpacePolicy()
            updateNotchFrame(expanded: notchExpandedState, idleMode: notchIdleMode, animated: false)
            return
        }
        let anyFlatLineOnSpace = (window?.isVisible == true && window.isOnActiveSpace)
            || (stripWindow?.isVisible == true && stripWindow?.isOnActiveSpace == true)
            || (settingsWindow?.isVisible == true && settingsWindow?.isOnActiveSpace == true)
        if anyFlatLineOnSpace {
            updateNotchFrame(expanded: notchExpandedState, idleMode: notchIdleMode, animated: false)
            notchWindow?.orderFrontRegardless()
            notchWebView?.evaluateJavaScript("window.__onWindowOcclusion?.(true)", completionHandler: nil)
        } else {
            if notchExpandedState { setNotchExpandedFromNative(false) }
            notchWindow?.orderOut(nil)
            notchWebView?.evaluateJavaScript("window.__onWindowOcclusion?.(false)", completionHandler: nil)
        }
    }

    @objc private func handleAppResignActive() {
        closeCustomStripMenuPanel()
        closeTrayPopover()
        enforceWindowZOrder()
    }

    @objc private func handleAppBecomeActive() {
        if notchEnabled && notchReplaceVolOsd { updateVolumeKeyTap(promptIfNeeded: false) }
        enforceWindowZOrder()
    }

    func windowDidBecomeKey(_ notification: Notification) {
        enforceWindowZOrder()
    }

    func windowDidChangeOcclusionState(_ notification: Notification) {
        guard let w = notification.object as? NSWindow else { return }
        if w === window {
            let vis = w.isVisible && w.occlusionState.contains(.visible)
            webView?.evaluateJavaScript("window.__onWindowOcclusion?.(\(vis ? "true" : "false"))", completionHandler: nil)
        } else if w === stripWindow {
            let vis = w.isVisible && w.occlusionState.contains(.visible)
            stripWebView?.evaluateJavaScript("window.__onWindowOcclusion?.(\(vis ? "true" : "false"))", completionHandler: nil)
        }
    }

    func windowDidMiniaturize(_ notification: Notification) {
        guard let w = notification.object as? NSWindow else { return }
        if w === window {
            webView?.evaluateJavaScript("window.__onWindowOcclusion?.(false)", completionHandler: nil)
        } else if w === stripWindow {
            stripWebView?.evaluateJavaScript("window.__onWindowOcclusion?.(false)", completionHandler: nil)
        }
    }

    func windowDidDeminiaturize(_ notification: Notification) {
        guard let w = notification.object as? NSWindow else { return }
        if w === window {
            let vis = w.isVisible && w.occlusionState.contains(.visible)
            webView?.evaluateJavaScript("window.__onWindowOcclusion?.(\(vis ? "true" : "false"))", completionHandler: nil)
        } else if w === stripWindow {
            let vis = w.isVisible && w.occlusionState.contains(.visible)
            stripWebView?.evaluateJavaScript("window.__onWindowOcclusion?.(\(vis ? "true" : "false"))", completionHandler: nil)
        }
    }

    @objc private func handleSystemWake() {
        if notchEnabled && notchReplaceVolOsd {
            stopVolumeKeyTap()
            updateVolumeKeyTap(promptIfNeeded: false)
        }
    }

    private func setupDynamicDockIcon() {
        if let p = Bundle.main.path(forResource: "AppIcon", ofType: "icns") { darkIcon = NSImage(contentsOfFile: p) }
        if let p = Bundle.main.path(forResource: "AppIconLight", ofType: "icns") { lightIcon = NSImage(contentsOfFile: p) }
        applySystemAppearanceIcon()
        DistributedNotificationCenter.default().addObserver(
            self,
            selector: #selector(handleSystemThemeChange),
            name: Notification.Name("AppleInterfaceThemeChangedNotification"),
            object: nil
        )
    }

    @objc private func handleSystemThemeChange() {
        DispatchQueue.main.async { self.applySystemAppearanceIcon() }
    }

    private func applySystemAppearanceIcon() {
        let isDark = UserDefaults.standard.string(forKey: "AppleInterfaceStyle") == "Dark"
        if let icon = isDark ? darkIcon : lightIcon { NSApp.applicationIconImage = icon }
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { false }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        showMainWindow()
        return true
    }

    func windowShouldClose(_ sender: NSWindow) -> Bool {
        if isAllowingQuit { return true }
        if sender === stripWindow {
            destroyStripWindow()
            return false
        }
        if sender === settingsWindow {
            destroySettingsWindow()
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

    func applicationWillTerminate(_ notification: Notification) {
        stopNowPlayingTimer()
        notchHoverCollapseWork?.cancel()
        notchStealthShrinkWork?.cancel()
        closeTrayPopover()
        teardownGlobalHotkeys()
        removeNotchOutsideClickMonitors()
        if let obs = spaceChangeObserver {
            NSWorkspace.shared.notificationCenter.removeObserver(obs)
            spaceChangeObserver = nil
        }
        NotificationCenter.default.removeObserver(self)
        NSWorkspace.shared.notificationCenter.removeObserver(self)
        let dnc = DistributedNotificationCenter.default()
        for obs in [spotifyDistObserver, musicDistObserver, itunesDistObserver].compactMap({ $0 }) {
            dnc.removeObserver(obs)
        }
        dnc.removeObserver(self)
        spotifyDistObserver = nil; musicDistObserver = nil; itunesDistObserver = nil
        stopVolumeKeyTap()
        stopSystemVolumeMonitor()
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
            while proc.isRunning && Date() < deadline { Thread.sleep(forTimeInterval: 0.05) }
            if proc.isRunning { kill(proc.processIdentifier, SIGKILL) }
        }
    }

    // MARK: - Tray Icon & Menus

    private func makeTrayIcon() -> NSImage {
        let img = NSImage(size: NSSize(width: 18, height: 18), flipped: false) { _ in
            let wave = NSBezierPath()
            wave.lineWidth = 1.25
            wave.move(to: NSPoint(x: 1.5, y: 7.5))
            wave.curve(to: NSPoint(x: 9.0, y: 13.0), controlPoint1: NSPoint(x: 4.2, y: 7.5), controlPoint2: NSPoint(x: 5.8, y: 13.0))
            wave.curve(to: NSPoint(x: 16.5, y: 10.2), controlPoint1: NSPoint(x: 12.2, y: 13.0), controlPoint2: NSPoint(x: 13.4, y: 5.5))
            NSColor.black.withAlphaComponent(0.45).setStroke()
            wave.stroke()

            let line = NSBezierPath()
            line.lineWidth = 1.75
            line.lineCapStyle = .round
            line.move(to: NSPoint(x: 1.5, y: 9.0))
            line.line(to: NSPoint(x: 16.5, y: 9.0))
            NSColor.black.setStroke()
            line.stroke()

            NSColor.black.setFill()
            NSBezierPath(ovalIn: NSRect(x: 7.1, y: 7.1, width: 3.8, height: 3.8)).fill()
            return true
        }
        img.isTemplate = true
        return img
    }

    private func setupStatusTrayItem() {
        let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
        item.button?.image = makeTrayIcon()
        item.button?.toolTip = "FlatLine Pro (Click for Quick Studio Panel)"
        item.button?.target = self
        item.button?.action = #selector(toggleTrayPopover)
        statusItem = item
    }

    @objc private func toggleTrayPopover() {
        if let p = trayPopoverPanel, p.isVisible { closeTrayPopover(); return }
        if (CFAbsoluteTimeGetCurrent() - lastTrayCloseTs) < 0.25 { return } // Ignore mouseDown-close -> mouseUp-reopen race
        openTrayPopover()
    }

    private func closeTrayPopover() {
        if trayPopoverPanel != nil { lastTrayCloseTs = CFAbsoluteTimeGetCurrent() }
        if let m = trayPopoverLocalMon { NSEvent.removeMonitor(m); trayPopoverLocalMon = nil }
        if let g = trayPopoverGlobalMon { NSEvent.removeMonitor(g); trayPopoverGlobalMon = nil }
        trayPopoverPanel?.orderOut(nil)
        trayPopoverWebView?.configuration.userContentController.removeScriptMessageHandler(forName: "flatlineWindow")
        trayPopoverWebView = nil
        trayPopoverPanel = nil
    }

    private func openTrayPopover() {
        guard let btn = statusItem?.button, let btnWin = btn.window else { return }
        trayState["mainVisible"] = window?.isVisible ?? false
        trayState["stripMode"] = isStripMode
        let w: CGFloat = 304, h: CGFloat = 382
        let screenRect = btnWin.convertToScreen(btn.convert(btn.bounds, to: nil))
        let sf = btnWin.screen?.visibleFrame ?? NSScreen.main?.visibleFrame ?? defaultScreenRect
        let x = max(sf.minX + 8, min(sf.maxX - w - 8, screenRect.midX - w * 0.5))
        let y = max(sf.minY + 8, screenRect.minY - h - 5)
        let panel = NSPanel(contentRect: NSRect(x: x, y: y, width: w, height: h), styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
        panel.isOpaque = false
        panel.backgroundColor = .clear
        panel.hasShadow = true
        panel.level = .popUpMenu
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]

        let cfg = WKWebViewConfiguration()
        cfg.userContentController.add(self, name: "flatlineWindow")
        let wv = WKWebView(frame: NSRect(x: 0, y: 0, width: w, height: h), configuration: cfg)
        wv.autoresizingMask = [.width, .height]
        wv.setValue(false, forKey: "drawsBackground")
        if #available(macOS 12.0, *) { wv.underPageBackgroundColor = .clear }
        panel.contentView = wv

        let stateJSON = jsonLiteral(trayState, fallback: "{}")
        let html = """
        <!doctype html><html><head><meta charset="utf-8"><style>
        *{box-sizing:border-box;margin:0;padding:0;user-select:none;-webkit-user-select:none;font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text','SF Pro Display',sans-serif}
        html,body{width:100%;height:100%;background:transparent;color:#f8fafc;overflow:hidden;-webkit-font-smoothing:antialiased}
        .card{width:100%;height:100%;border-radius:18px;padding:14px;display:flex;flex-direction:column;gap:11px;
          background:rgba(16,19,26,0.92);border:1px solid rgba(255,255,255,0.13);backdrop-filter:blur(22px);-webkit-backdrop-filter:blur(22px)}
        .top{display:flex;align-items:center;justify-content:space-between;gap:10px;min-width:0}
        .top>div{min-width:0;flex:1}
        .brand{font-size:14px;font-weight:700;letter-spacing:-0.015em;color:#f8fafc}
        .status{font-size:11px;font-weight:500;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%;font-variant-numeric:tabular-nums}
        .pill-on{font-size:11px;font-weight:700;padding:5px 12px;border-radius:999px;border:1px solid rgba(52,211,153,0.45);background:rgba(16,185,129,0.2);color:#6ee7b7;cursor:pointer;transition:all 0.14s ease}
        .pill-on.off{border-color:rgba(244,63,94,0.45);background:rgba(244,63,94,0.2);color:#fda4af}
        .sec-lbl{font-size:10px;font-weight:600;text-transform:uppercase;letter-spacing:0.06em;color:#64748b;margin-bottom:-6px}
        .grid3{display:grid;grid-template-columns:repeat(3,1fr);gap:7px}
        .btn{border:1px solid rgba(255,255,255,0.1);background:rgba(255,255,255,0.06);color:#cbd5e1;font-size:11px;font-weight:600;padding:7px 6px;border-radius:10px;cursor:pointer;text-align:center;font-variant-numeric:tabular-nums;transition:all 0.12s ease}
        .btn:hover{background:rgba(255,255,255,0.12);color:#fff}
        .btn.amber{background:rgba(251,191,36,0.22);border-color:rgba(251,191,36,0.48);color:#fde68a}
        .btn.blue{background:rgba(56,189,248,0.18);border-color:rgba(56,189,248,0.42);color:#bae6fd}
        .btn.green{background:rgba(16,185,129,0.18);border-color:rgba(16,185,129,0.42);color:#6ee7b7}
        .sep{height:1px;background:rgba(255,255,255,0.08)}
        .sliders{display:flex;flex-direction:column;gap:8px}
        .srow{display:flex;align-items:center;gap:10px;font-size:11px;color:#94a3b8}
        .srow span.lbl{width:34px;flex:0 0 34px;font-weight:600;color:#cbd5e1}
        .srow input{flex:1;accent-color:#38bdf8;height:4px;cursor:pointer}
        .srow span.val{width:46px;flex:0 0 46px;text-align:right;color:#f1f5f9;font-weight:600;font-variant-numeric:tabular-nums}
        .prof-sel{width:100%;appearance:none;-webkit-appearance:none;background:rgba(255,255,255,0.07);border:1px solid rgba(255,255,255,0.12);border-radius:9px;color:#f1f5f9;font-size:11px;font-weight:500;padding:6px 10px;outline:none;cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
        .prof-sel option{background:#12151d;color:#f1f5f9}
        .quick{display:grid;grid-template-columns:1fr 1fr;gap:7px}
        .btn-q{display:flex;align-items:center;justify-content:space-between;padding:7px 10px}
        .btn-q kbd{font-size:9.5px;font-weight:500;opacity:0.62;font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text',sans-serif}
        .foot{display:flex;align-items:center;justify-content:space-between;font-size:10px;color:#64748b;margin-top:auto;padding-top:2px;font-variant-numeric:tabular-nums}
        .qbtn{border:none;background:transparent;color:#fb7185;font-size:10.5px;font-weight:600;cursor:pointer;padding:3px 6px;border-radius:6px}
        .qbtn:hover{background:rgba(244,63,94,0.16)}
        </style></head><body><div class="card">
          <div class="top">
            <div><div class="brand">FlatLine Pro</div><div class="status" id="st"></div></div>
            <button class="pill-on" id="b-on">ON</button>
          </div>
          <div class="sec-lbl">Profile / Preset</div>
          <select id="s-prof" class="prof-sel"></select>
          <div class="sec-lbl">DSP Controls</div>
          <div class="grid3">
            <button class="btn" id="b-mono">Mono</button>
            <button class="btn" id="b-ab">A / B: A</button>
            <button class="btn blue" id="b-phase">Natural 2×</button>
          </div>
          <div class="sep"></div>
          <div class="sliders">
            <div class="srow"><span class="lbl">Mix</span><input id="s-mix" type="range" min="0" max="100" step="1"><span class="val" id="v-mix">100%</span></div>
            <div class="srow"><span class="lbl">Trim</span><input id="s-trim" type="range" min="-12" max="12" step="0.5"><span class="val" id="v-trim">0.0 dB</span></div>
          </div>
          <div class="sep"></div>
          <div class="sec-lbl">Windows &amp; Power</div>
          <div class="quick">
            <button class="btn btn-q" id="b-main"><span>Main EQ</span><kbd>⌘1</kbd></button>
            <button class="btn btn-q" id="b-strip"><span>Metering</span><kbd>⌘⇧M</kbd></button>
            <button class="btn btn-q" id="b-eco"><span>Eco Mode</span><kbd id="k-eco">Off</kbd></button>
            <button class="btn btn-q" id="b-set"><span>Settings</span><kbd>⌘,</kbd></button>
          </div>
          <div class="foot"><span>⌃⌥B Bypass · ⌃⌥M Mono · ⌃⌥A A/B</span><button class="qbtn" id="b-quit">Quit</button></div>
        </div>
        <script>
        let S = \(stateJSON);
        const post = (cmd, val=null) => window.webkit.messageHandlers.flatlineWindow.postMessage({ action: 'trayAction', cmd, val });
        const phMap = { natural: 'Natural 2×', zero: 'Zero Lat', linear: 'Linear FIR' };
        const phOrd = ['natural', 'zero', 'linear'];
        function render() {
          const on = !S.bypassed;
          const bo = document.getElementById('b-on');
          bo.textContent = on ? 'ON' : 'OFF'; bo.classList.toggle('off', !on);
          const st = document.getElementById('st');
          st.textContent = (on ? '● Active · ' : '○ Bypassed · ') + (S.label || 'Ready');
          st.style.color = on ? '#34d399' : '#fb7185';
          document.getElementById('b-mono').classList.toggle('amber', !!S.monoCheck);
          document.getElementById('b-ab').textContent = 'A / B: ' + (S.abSlot || 'A');
          document.getElementById('b-ab').classList.toggle('blue', S.abSlot === 'B');
          document.getElementById('b-phase').textContent = phMap[S.phaseMode] || 'Natural 2×';
          document.getElementById('b-eco').classList.toggle('green', !!S.ecoMode);
          document.getElementById('k-eco').textContent = S.ecoMode ? 'On' : 'Off';
          document.getElementById('b-strip').classList.toggle('blue', !!S.stripMode);
          document.getElementById('b-main').classList.toggle('blue', !!S.mainVisible);
          document.getElementById('s-mix').value = S.dryWet ?? 100;
          document.getElementById('v-mix').textContent = (S.dryWet ?? 100) + '%';
          document.getElementById('s-trim').value = S.outputGainDb ?? 0;
          document.getElementById('v-trim').textContent = (Number(S.outputGainDb ?? 0) > 0 ? '+' : '') + Number(S.outputGainDb ?? 0).toFixed(1) + ' dB';
          const ps = document.getElementById('s-prof');
          if (ps) {
            const list = (S.profiles || []).filter(p => !p.separator && !p.disabled && p.id);
            ps.innerHTML = list.length ? list.map(p => `<option value="${String(p.id).replace(/"/g,'&quot;')}"${p.checked ? ' selected' : ''}>${p.title}</option>`).join('') : `<option value="">${S.label || 'Active Profile'}</option>`;
          }
        }
        document.getElementById('s-prof').onchange = e => { if (e.target.value) post('selectProfile', e.target.value); };
        document.getElementById('b-on').onclick = () => { S.bypassed = !S.bypassed; render(); post('toggleBypass'); };
        document.getElementById('b-mono').onclick = () => { S.monoCheck = !S.monoCheck; render(); post('toggleMono'); };
        document.getElementById('b-ab').onclick = () => { S.abSlot = S.abSlot === 'B' ? 'A' : 'B'; render(); post('toggleAB'); };
        document.getElementById('b-phase').onclick = () => { S.phaseMode = phOrd[(phOrd.indexOf(S.phaseMode) + 1) % 3]; render(); post('setPhase', S.phaseMode); };
        document.getElementById('s-mix').oninput = e => { S.dryWet = Number(e.target.value); document.getElementById('v-mix').textContent = S.dryWet + '%'; post('setMix', S.dryWet); };
        document.getElementById('s-trim').oninput = e => { S.outputGainDb = Number(e.target.value); document.getElementById('v-trim').textContent = (S.outputGainDb > 0 ? '+' : '') + S.outputGainDb.toFixed(1) + ' dB'; post('setTrim', S.outputGainDb); };
        document.getElementById('b-main').onclick = () => { S.mainVisible = !S.mainVisible; render(); post('toggleMain'); };
        document.getElementById('b-strip').onclick = () => { S.stripMode = !S.stripMode; render(); post('toggleStrip'); };
        document.getElementById('b-eco').onclick = () => { S.ecoMode = !S.ecoMode; render(); post('toggleEco'); };
        document.getElementById('b-set').onclick = () => { post('openSettings'); };
        document.getElementById('b-quit').onclick = () => { post('quit'); };
        document.addEventListener('keydown', e => { if (e.key === 'Escape') post('close'); });
        window.__syncTrayPopover = (next) => { Object.assign(S, next || {}); render(); };
        render();
        </script></body></html>
        """
        wv.loadHTMLString(html, baseURL: nil)
        panel.orderFrontRegardless()
        trayPopoverPanel = panel
        trayPopoverWebView = wv

        trayPopoverLocalMon = NSEvent.addLocalMonitorForEvents(matching: [.leftMouseDown, .rightMouseDown]) { [weak self] evt in
            guard let self = self, let p = self.trayPopoverPanel, p.isVisible else { return evt }
            if evt.window !== p && evt.window !== btnWin { self.closeTrayPopover() }
            return evt
        }
        trayPopoverGlobalMon = NSEvent.addGlobalMonitorForEvents(matching: [.leftMouseDown, .rightMouseDown]) { [weak self] _ in
            guard let self = self, let p = self.trayPopoverPanel, p.isVisible else { return }
            let loc = NSEvent.mouseLocation
            if !p.frame.contains(loc) && !btnWin.frame.contains(loc) {
                DispatchQueue.main.async { self.closeTrayPopover() }
            }
        }
    }

    private func setupGlobalHotkeys() {
        gFlatLineHotKeyDelegate = self
        var spec = EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed))
        InstallEventHandler(GetApplicationEventTarget(), { _, event, _ in
            var hkID = EventHotKeyID()
            GetEventParameter(event, EventParamName(kEventParamDirectObject), EventParamType(typeEventHotKeyID), nil, MemoryLayout<EventHotKeyID>.size, nil, &hkID)
            DispatchQueue.main.async {
                guard let del = gFlatLineHotKeyDelegate else { return }
                switch hkID.id {
                case 1: del.webView?.evaluateJavaScript("window.__toggleBypassFromNative && window.__toggleBypassFromNative();", completionHandler: nil)
                case 2: del.webView?.evaluateJavaScript("window.__toggleMonoFromNative && window.__toggleMonoFromNative();", completionHandler: nil)
                case 3: del.webView?.evaluateJavaScript("window.__toggleABFromNative && window.__toggleABFromNative();", completionHandler: nil)
                default: break
                }
            }
            return noErr
        }, 1, &spec, nil, &hotKeyHandler)

        let sig: OSType = 0x464C5052 // 'FLPR'
        let mods = UInt32(controlKey | optionKey)
        for (id, code) in [(UInt32(1), UInt32(11)), (UInt32(2), UInt32(46)), (UInt32(3), UInt32(0))] { // B, M, A
            var ref: EventHotKeyRef?
            let hkID = EventHotKeyID(signature: sig, id: id)
            if RegisterEventHotKey(code, mods, hkID, GetApplicationEventTarget(), 0, &ref) == noErr {
                hotKeyRefs.append(ref)
            }
        }
    }

    private func teardownGlobalHotkeys() {
        for r in hotKeyRefs { if let r = r { UnregisterEventHotKey(r) } }
        hotKeyRefs.removeAll()
        if let h = hotKeyHandler { RemoveEventHandler(h); hotKeyHandler = nil }
    }

    private func buildPhaseSubmenu(activePhase: String) -> NSMenu {
        let sub = NSMenu(title: "Phase Engine")
        let modes = [
            ("natural", "Natural Analog (2× · 96 kHz)"),
            ("zero", "Zero Latency (Vicanek IIR)"),
            ("linear", "Linear Phase (2049-tap FIR)"),
        ]
        for (id, title) in modes {
            sub.addItem(makeMenuItem(
                title, action: #selector(handleNativePopupClick(_:)),
                state: id == activePhase ? .on : .off,
                target: self, repObj: ["kind": "tray_phase", "id": id]
            ))
        }
        return sub
    }

    private func setupMenuBar() {
        let mainMenu = NSMenu()
        let sections: [(String, [NSMenuItem])] = [
            ("", [
                makeMenuItem("About FlatLine Pro", action: #selector(showAbout)),
                .separator(),
                makeMenuItem("Settings…", action: #selector(toggleSettings), key: ",", mods: .command),
                .separator(),
                makeMenuItem("Hide FlatLine Pro", action: #selector(NSApplication.hide(_:)), key: "h"),
                .separator(),
                makeMenuItem("Quit FlatLine Pro", action: #selector(NSApplication.terminate(_:)), key: "q"),
            ]),
            ("Edit", [
                makeMenuItem("Undo", action: #selector(performSmartUndo), key: "z"),
                makeMenuItem("Redo", action: #selector(performSmartRedo), key: "Z"),
                .separator(),
                makeMenuItem("Cut", action: #selector(NSText.cut(_:)), key: "x"),
                makeMenuItem("Copy", action: #selector(NSText.copy(_:)), key: "c"),
                makeMenuItem("Paste", action: #selector(NSText.paste(_:)), key: "v"),
                makeMenuItem("Select All", action: #selector(NSText.selectAll(_:)), key: "a"),
            ]),
            ("View", [
                makeMenuItem("Toggle Main Studio Window", action: #selector(toggleMainWindowFromNative), key: "1", mods: .command),
                makeMenuItem("Toggle Metering Window", action: #selector(toggleStripFromNative), key: "M", mods: [.command, .shift]),
                .separator(),
                makeMenuItem("Reload Interface", action: #selector(reloadWebView), key: "r"),
                makeMenuItem("Toggle Full Screen", action: #selector(NSWindow.toggleFullScreen(_:)), key: "f"),
            ]),
            ("Window", [
                makeMenuItem("Minimize", action: #selector(NSWindow.performMiniaturize(_:)), key: "m"),
                makeMenuItem("Zoom", action: #selector(NSWindow.performZoom(_:))),
            ]),
            ("Help", [
                makeMenuItem("FlatLine Pro Manual (PDF)", action: #selector(openManualPDF)),
            ]),
        ]
        for (title, items) in sections {
            let root = NSMenuItem()
            let sub = NSMenu(title: title)
            items.forEach { sub.addItem($0) }
            root.submenu = sub
            mainMenu.addItem(root)
        }
        NSApp.mainMenu = mainMenu
    }

    // MARK: - Window Setup & Controls

    private func setTrafficLightsVisible(_ visible: Bool, animated: Bool = true) {
        let alpha: CGFloat = visible ? 1.0 : 0.0
        if animated {
            NSAnimationContext.runAnimationGroup { ctx in
                ctx.duration = 0.18
                for bt in trafficButtons { window.standardWindowButton(bt)?.animator().alphaValue = alpha }
            }
        } else {
            for bt in trafficButtons { window.standardWindowButton(bt)?.alphaValue = alpha }
        }
    }

    private func setupWindow() {
        let frame = NSRect(x: 0, y: 0, width: 1380, height: 860)
        let rootView = TopEdgeTrackingView(frame: frame)
        rootView.trackingEnabled = autoHideTopChrome
        rootView.onTopHoverChanged = { [weak self] hovering in
            guard let self = self, self.autoHideTopChrome else { return }
            self.setTrafficLightsVisible(hovering, animated: true)
            let js = "window.__setTopChromeHover && window.__setTopChromeHover(\(hovering ? "true" : "false"));"
            self.webView.evaluateJavaScript(js, completionHandler: nil)
        }
        topTrackingView = rootView
        let (win, ev, wv) = makeGlassWindow(
            frame: frame,
            title: "FlatLine Pro",
            styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView],
            minSize: NSSize(width: 780, height: 560),
            appearance: NSAppearance(named: .darkAqua),
            rootView: rootView
        )
        win.isMovableByWindowBackground = false
        win.acceptsMouseMovedEvents = true
        win.center()
        win.setFrameAutosaveName("FlatLineReferenceMainWindow")

        // Hook yellow minimize button so it can optionally morph into Strip Window
        if let minBtn = win.standardWindowButton(.miniaturizeButton) {
            minBtn.target = self
            minBtn.action = #selector(handleYellowMinimize)
        }
        wv.loadHTMLString("<!doctype html><html><body style=\"margin:0;height:100vh;background:transparent;\"></body></html>", baseURL: nil)

        window = win
        effectView = ev
        webView = wv
        lastMainOrigin = win.frame.origin
        enforceWindowZOrder()
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }

    @objc private func showMainWindow() {
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        enforceWindowZOrder()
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

    private func pushTrayState() {
        let js = "window.__syncTrayPopover && window.__syncTrayPopover(\(jsonLiteral(trayState, fallback: "{}")));"
        trayPopoverWebView?.evaluateJavaScript(js, completionHandler: nil)
    }

    private func syncMainWindowState(_ visible: Bool) {
        trayMainMenuItem?.state = visible ? .on : .off
        trayState["mainVisible"] = visible
        let js = "window.__onMainWindowVisibility && window.__onMainWindowVisibility(\(visible ? "true" : "false"));"
        webView?.evaluateJavaScript(js, completionHandler: nil)
        stripWebView?.evaluateJavaScript(js, completionHandler: nil)
        notchWebView?.evaluateJavaScript(js, completionHandler: nil)
        pushTrayState()
    }

    @objc private func openSettingsFromTray() { openSettingsWindow(tab: "audio") }
    @objc private func toggleBypassFromTray() {
        webView.evaluateJavaScript("window.__toggleBypassFromNative && window.__toggleBypassFromNative();", completionHandler: nil)
    }
    @objc private func quitAppFromTray() { isAllowingQuit = true; NSApp.terminate(nil) }
    @objc private func reloadWebView() { webView.reload() }
    private func syncStripWindowState(_ visible: Bool) {
        trayStripMenuItem?.state = visible ? .on : .off
        trayState["stripMode"] = visible
        let js = "window.__onStripWindowVisibility && window.__onStripWindowVisibility(\(visible ? "true" : "false"));"
        webView?.evaluateJavaScript(js, completionHandler: nil)
        notchWebView?.evaluateJavaScript(js, completionHandler: nil)
        pushTrayState()
    }

    private func destroyStripWindow() {
        closeCustomStripMenuPanel()
        if let f = stripWindow?.frame { persistStripFrame(f) }
        stripWindow?.orderOut(nil)
        stripWebView?.configuration.userContentController.removeScriptMessageHandler(forName: "flatlineWindow")
        stripWebView = nil
        stripEffectView = nil
        stripWindow = nil
        isStripMode = false
        stripExplicitlyClosed = true
        syncStripWindowState(false)
    }

    private func destroySettingsWindow() {
        settingsWindow?.orderOut(nil)
        settingsWebView?.configuration.userContentController.removeScriptMessageHandler(forName: "flatlineWindow")
        settingsWebView = nil
        settingsEffectView = nil
        settingsWindow = nil
    }

    @objc private func toggleSettings() {
        if let sw = settingsWindow, sw.isVisible { destroySettingsWindow() } else { openSettingsWindow(tab: "audio") }
    }
    @objc private func performSmartUndo() {
        webView.evaluateJavaScript("window.__eqUndo && window.__eqUndo();", completionHandler: nil)
    }
    @objc private func performSmartRedo() {
        webView.evaluateJavaScript("window.__eqRedo && window.__eqRedo();", completionHandler: nil)
    }
    @objc private func toggleStripFromNative() { setStripWindowVisible(!isStripMode) }

    @objc private func handleYellowMinimize() {
        if minimizeToStrip && !stripExplicitlyClosed {
            window.orderOut(nil)
            syncMainWindowState(false)
            if !isStripMode { setStripWindowVisible(true) }
        } else {
            // Use miniaturize(_:) directly — performMiniaturize(_:) clicks the button and recurses infinitely!
            window.miniaturize(nil)
        }
    }

    // MARK: - JS Bridge (all 19 flatlineWindow actions)

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.name == "flatlineWindow",
              let body = message.body as? [String: Any],
              let action = body["action"] as? String else { return }

        DispatchQueue.main.async {
            switch action {
            case "setAutoHideTop":
                let enabled = (body["enabled"] as? Bool) ?? false
                self.autoHideTopChrome = enabled
                self.topTrackingView?.trackingEnabled = enabled
                self.topTrackingView?.updateTrackingAreas()
                self.setTrafficLightsVisible(!enabled, animated: true)

            case "setGlass":
                let enabled = (body["enabled"] as? Bool) ?? true
                let bg: NSColor = enabled ? .clear : NSColor(red: 0.055, green: 0.063, blue: 0.082, alpha: 1.0)
                for (win, ev) in [(self.window, self.effectView), (self.stripWindow, self.stripEffectView), (self.settingsWindow, self.settingsEffectView)] {
                    ev?.isHidden = !enabled
                    win?.backgroundColor = bg
                }

            case "setAppearance":
                let isLight = (body["isLight"] as? Bool) ?? false
                let style = NSAppearance(named: isLight ? .aqua : .darkAqua)
                let mat: NSVisualEffectView.Material = isLight ? .underWindowBackground : .hudWindow
                for (win, ev) in [(self.window, self.effectView), (self.stripWindow, self.stripEffectView), (self.settingsWindow, self.settingsEffectView)] {
                    win?.appearance = style
                    ev?.material = mat
                }

            case "startDrag":
                guard let evt = NSApp.currentEvent else { return }
                let target = (message.webView === self.stripWebView ? self.stripWindow : nil)
                    ?? (message.webView === self.settingsWebView ? self.settingsWindow : nil)
                    ?? self.window!
                target.performDrag(with: evt)

            case "showMainWindow":
                self.showMainWindow()

            case "toggleMainWindow":
                self.toggleMainWindowFromNative()

            case "openSettings":
                self.openSettingsWindow(tab: (body["tab"] as? String) ?? "audio")

            case "closeSettings":
                self.destroySettingsWindow()

            case "openManual":
                self.openManualPDF()

            case "setNotchIsland":
                self.applyNotchWidths(body)
                self.setNotchIsland(
                    enabled: (body["enabled"] as? Bool) ?? false,
                    idleMode: (body["idleMode"] as? String) ?? self.notchIdleMode,
                    replaceVolOsd: body["replaceVolOsd"] as? Bool
                )

            case "setNotchExpanded":
                let idle = (body["idleMode"] as? String) ?? self.notchIdleMode
                let expanded = (body["expanded"] as? Bool) ?? false
                self.applyNotchWidths(body)
                self.notchIdleMode = idle
                self.notchHoverCollapseWork?.cancel()
                self.notchExpandedState = expanded
                if expanded {
                    self.notchVolPeeking = false
                    self.notchVolPeekWork?.cancel()
                    self.notchStealthShrinkWork?.cancel()
                    self.installNotchOutsideClickMonitors()
                    if self.notchContentMode != "metering" { self.startNowPlayingTimer() }
                    else { self.stopNowPlayingTimer() }
                } else {
                    self.removeNotchOutsideClickMonitors()
                    self.stopNowPlayingTimer()
                }
                self.updateNotchFrame(expanded: expanded, idleMode: idle, animated: true)

            case "resizeNotchLive":
                let resizing = (body["resizing"] as? Bool) ?? false
                self.notchIsResizing = resizing
                self.applyNotchWidths(body)
                if self.notchExpandedState {
                    self.updateNotchFrame(expanded: true, idleMode: self.notchIdleMode, animated: false)
                }

            case "mediaControl":
                self.sendMediaControl((body["cmd"] as? String) ?? "playpause")

            case "requestAutomationPermission":
                self.requestAutomationPermission(bundleId: body["bundleId"] as? String)

            case "setMagneticWindows":
                if let en = body["enabled"] as? Bool {
                    self.magneticSnapEnabled = en
                    if !en { self.magneticDockEdge = nil }
                }
                if let gf = body["groupFollow"] as? Bool { self.magneticGroupFollow = gf }
                self.enforceWindowZOrder()

            case "getRunningApps":
                let selfPID = ProcessInfo.processInfo.processIdentifier
                let apps = NSWorkspace.shared.runningApplications
                    .filter { $0.activationPolicy == .regular && $0.processIdentifier != selfPID && $0.localizedName != nil }
                    .sorted { ($0.localizedName ?? "").lowercased() < ($1.localizedName ?? "").lowercased() }
                    .map { ["pid": Int($0.processIdentifier), "name": $0.localizedName ?? "", "bundleId": $0.bundleIdentifier ?? ""] as [String: Any] }
                let json = self.jsonLiteral(apps, fallback: "[]")
                let js = "window.__onRunningApps && window.__onRunningApps(\(json));"
                self.settingsWebView?.evaluateJavaScript(js, completionHandler: nil)
                self.webView?.evaluateJavaScript(js, completionHandler: nil)

            case "trayAction":
                let cmd = (body["cmd"] as? String) ?? ""
                let val = body["val"]
                switch cmd {
                case "close": self.closeTrayPopover()
                case "toggleMain": self.toggleMainWindowFromNative()
                case "toggleStrip": self.toggleStripFromNative()
                case "openSettings": self.openSettingsWindow(tab: "audio"); self.closeTrayPopover()
                case "quit": self.isAllowingQuit = true; NSApp.terminate(nil)
                default:
                    let valJSON = (val != nil && !(val is NSNull)) ? self.jsonLiteral([val!], fallback: "[null]") : "[null]"
                    let escCmd = cmd.replacingOccurrences(of: "'", with: "")
                    self.webView?.evaluateJavaScript("window.__onTrayAction && window.__onTrayAction('\(escCmd)', (\(valJSON))[0]);", completionHandler: nil)
                }

            case "toggleStripMode":
                self.toggleStripFromNative()

            case "adjustSystemVolume":
                if let d = body["delta"] as? Double { self.adjustSystemVolume(delta: Float32(d)) }

            case "toggleSystemMute":
                self.toggleSystemMute()

            case "syncTray":
                let bypassed = (body["bypassed"] as? Bool) ?? false
                self.trayState["bypassed"] = bypassed
                self.trayState["label"] = (body["label"] as? String) ?? "FlatLine Pro"
                self.trayState["monoCheck"] = (body["monoCheck"] as? Bool) ?? self.trayState["monoCheck"]
                self.trayState["abSlot"] = (body["abSlot"] as? String) ?? self.trayState["abSlot"]
                self.trayState["phaseMode"] = (body["phaseMode"] as? String) ?? "natural"
                self.trayState["dryWet"] = (body["dryWet"] as? Double) ?? self.trayState["dryWet"]
                self.trayState["outputGainDb"] = (body["outputGainDb"] as? Double) ?? self.trayState["outputGainDb"]
                self.trayState["ecoMode"] = (body["ecoMode"] as? Bool) ?? self.trayState["ecoMode"]
                if let profItems = body["profileItems"] as? [[String: Any]] {
                    self.trayState["profiles"] = profItems
                }
                self.trayState["stripMode"] = self.isStripMode
                self.trayState["mainVisible"] = self.window?.isVisible ?? false
                self.pushTrayState()

            case "setStripMode":
                self.stripAlwaysOnTop = (body["alwaysOnTop"] as? Bool) ?? self.stripAlwaysOnTop
                self.setStripWindowVisible((body["enabled"] as? Bool) ?? false)

            case "setAlwaysOnTop":
                let onTop = (body["enabled"] as? Bool) ?? true
                self.stripAlwaysOnTop = onTop
                self.enforceWindowZOrder()

            case "setMinimizeToStrip":
                self.minimizeToStrip = (body["enabled"] as? Bool) ?? true

            case "updateStripLayout":
                guard self.isStripMode, let sw = self.stripWindow, (body["resizeWindow"] as? Bool) == true else { return }
                let idealH = CGFloat((body["idealHeight"] as? Double) ?? Double(sw.frame.height))
                let idealW: CGFloat? = ((body["resizeWidth"] as? Bool) == true) ? (body["idealWidth"] as? Double).map { CGFloat($0) } : nil
                self.updateStripFrame(idealW: idealW, idealH: idealH, animate: (body["animate"] as? Bool) ?? false)

            case "minimizeStripWindow":
                self.setStripWindowVisible(false)

            case "showCustomStripMenu":
                if let payload = body["payload"] as? [String: Any] { self.showCustomStripMenuPanel(payload: payload) }

            case "closeCustomStripMenu":
                self.closeCustomStripMenuPanel()

            case "stripMenuSelect":
                if (body["keepOpen"] as? Bool) == false { self.closeCustomStripMenuPanel() }
                self.dispatchPopupSelect(
                    kind: (body["kind"] as? String) ?? "",
                    id: (body["id"] as? String) ?? "",
                    preferStrip: true
                )

            case "showNativePopupMenu":
                let kind = (body["kind"] as? String) ?? "modules"
                let items = (body["items"] as? [[String: Any]]) ?? []
                if kind == "profile" || kind == "strip_profile" {
                    self.showCustomProfileMenuPanel(kind: kind, items: items)
                } else {
                    self.buildNativeMenu(title: kind, kind: kind, items: items)
                        .popUp(positioning: nil, at: NSEvent.mouseLocation, in: nil)
                }

            default:
                break
            }
        }
    }

    // MARK: - Backend Launch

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
        let useDir = FileManager.default.fileExists(atPath: (backendDir as NSString).appendingPathComponent("server.py")) ? backendDir : resourceDir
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
        pipe.fileHandleForReading.readabilityHandler = { _ = $0.availableData }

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
                    DispatchQueue.main.async { self.webView.load(URLRequest(url: appURL)) }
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
          <h3 style="color:#f1f5f9;">FlatLine Pro Startup Error</h3><p>\(msg)</p>
        </div></body></html>
        """
        webView.loadHTMLString(html, baseURL: nil)
    }

    // MARK: - Notch Island

    private func applyNotchWidths(_ body: [String: Any]) {
        if let iw = body["idleWidth"] as? Double { notchIdleWidth = CGFloat(max(270, min(440, iw))) }
        if let ew = body["expWidth"] as? Double { notchExpWidth = CGFloat(max(360, min(680, ew))) }
        if let eh = body["expHeight"] as? Double { notchExpHeight = CGFloat(max(136, min(340, eh))) }
        if let t = body["trigger"] as? String { notchTrigger = t }
        if let cm = body["contentMode"] as? String {
            notchContentMode = cm
            if cm == "metering" { stopNowPlayingTimer() }
            else if notchEnabled && notchExpandedState && nowPlayingTimer == nil { startNowPlayingTimer() }
        }
        if let sm = body["spaceMode"] as? String, (sm == "flatline_only" || sm == "all_spaces") {
            notchSpaceMode = sm
            applyNotchSpacePolicy()
        }
    }

    private func applyNotchSpacePolicy() {
        guard let panel = notchWindow else { return }
        if notchSpaceMode == "all_spaces" {
            panel.level = .screenSaver
            panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary, .ignoresCycle]
        } else {
            panel.level = NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.mainMenuWindow)) + 3)
            panel.collectionBehavior = [.fullScreenAuxiliary, .ignoresCycle]
        }
    }

    private func effectiveExpandedHeight() -> CGFloat {
        switch notchContentMode {
        case "now_playing": return max(122, min(192, notchExpHeight))
        case "metering": return max(146, min(320, notchExpHeight))
        default: return max(186, min(340, notchExpHeight))
        }
    }

    private func findNotchedScreen() -> NSScreen? {
        if #available(macOS 12.0, *) {
            if let main = NSScreen.main, main.safeAreaInsets.top > 0 { return main }
            return NSScreen.screens.first { $0.safeAreaInsets.top > 0 }
        }
        return nil
    }

    private func hardwareNotchWidth(on screen: NSScreen) -> CGFloat {
        if #available(macOS 12.0, *),
           let left = screen.auxiliaryTopLeftArea,
           let right = screen.auxiliaryTopRightArea {
            return max(160, min(240, right.minX - left.maxX))
        }
        return 184
    }

    private func notchRect(on screen: NSScreen, expanded: Bool, idleMode: String, volPeeking: Bool) -> NSRect {
        let notchH = max(32, screen.safeAreaInsets.top)
        let camW = hardwareNotchWidth(on: screen)
        // +24px accounts for left & right 12px concave Apple top-shoulder curves
        if expanded {
            let w = notchExpWidth + 24
            let h = effectiveExpandedHeight()
            return NSRect(x: screen.frame.midX - w * 0.5, y: screen.frame.maxY - h, width: w, height: h)
        }
        if idleMode == "stealth" {
            let rightExt: CGFloat = volPeeking ? 128 : 0
            let w = camW + rightExt + 24
            // Keep left edge anchored flush against the physical camera cutout; only right side peeks
            return NSRect(x: screen.frame.midX - (camW * 0.5 + 12), y: screen.frame.maxY - notchH, width: w, height: notchH)
        }
        // Ambient Ears keeps a fixed symmetric panel width during volume peeks so CSS animates with zero frame jitter
        let half = max(92, (notchIdleWidth - camW) * 0.5)
        let w = camW + half * 2 + 24
        return NSRect(x: screen.frame.midX - w * 0.5, y: screen.frame.maxY - notchH, width: w, height: notchH)
    }

    private func setNotchIsland(enabled: Bool, idleMode: String, replaceVolOsd: Bool? = nil) {
        let prevReplace = notchReplaceVolOsd
        notchEnabled = enabled
        notchIdleMode = idleMode
        if let r = replaceVolOsd { notchReplaceVolOsd = r }
        updateVolumeKeyTap(promptIfNeeded: (replaceVolOsd == true) && !prevReplace)
        guard enabled, let screen = findNotchedScreen() else {
            notchHoverCollapseWork?.cancel()
            notchStealthShrinkWork?.cancel()
            removeNotchOutsideClickMonitors()
            stopNowPlayingTimer()
            notchWindow?.orderOut(nil)
            return
        }
        if notchWindow == nil {
            let rect = notchRect(on: screen, expanded: false, idleMode: idleMode, volPeeking: false)
            let panel = NSPanel(contentRect: rect, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
            panel.isOpaque = false
            panel.backgroundColor = .clear
            panel.hasShadow = false
            panel.acceptsMouseMovedEvents = true
            let container = NotchHoverContainerView(frame: NSRect(origin: .zero, size: rect.size))
            container.wantsLayer = true
            container.layer?.backgroundColor = NSColor.clear.cgColor
            container.onHoverChanged = { [weak self] entering in
                guard let self = self, self.notchEnabled, self.notchTrigger == "hover" else { return }
                if entering {
                    self.notchHoverCollapseWork?.cancel()
                    if !self.notchExpandedState {
                        self.setNotchExpandedFromNative(true)
                    }
                } else {
                    self.notchHoverCollapseWork?.cancel()
                    guard self.notchExpandedState && !self.notchIsResizing else { return }
                    let work = DispatchWorkItem { [weak self] in
                        guard let self = self, self.notchEnabled, self.notchTrigger == "hover",
                              self.notchExpandedState, !self.notchIsResizing, let p = self.notchWindow else { return }
                        if !p.frame.contains(NSEvent.mouseLocation) {
                            self.setNotchExpandedFromNative(false)
                        }
                    }
                    self.notchHoverCollapseWork = work
                    DispatchQueue.main.asyncAfter(deadline: .now() + 0.24, execute: work)
                }
            }
            let wv = makeConfiguredWebView(frame: container.bounds)
            wv.autoresizingMask = [.width, .height]
            wv.wantsLayer = true
            wv.layer?.backgroundColor = NSColor.clear.cgColor
            container.addSubview(wv)
            panel.contentView = container
            notchWindow = panel
            notchWebView = wv
            applyNotchSpacePolicy()
            if let url = URL(string: "http://127.0.0.1:\(port)/?view=notch") { wv.load(URLRequest(url: url)) }
        } else {
            applyNotchSpacePolicy()
            updateNotchFrame(expanded: notchExpandedState, idleMode: idleMode, animated: !notchIsResizing)
        }
        if notchSpaceMode == "flatline_only" {
            handleActiveSpaceChanged()
        } else {
            notchWindow?.orderFrontRegardless()
        }
    }

    private func setNotchExpandedFromNative(_ expanded: Bool) {
        guard notchEnabled else { return }
        notchHoverCollapseWork?.cancel()
        notchExpandedState = expanded
        if expanded {
            notchVolPeeking = false
            notchVolPeekWork?.cancel()
            notchStealthShrinkWork?.cancel()
            installNotchOutsideClickMonitors()
            if notchContentMode != "metering" { startNowPlayingTimer() }
            else { stopNowPlayingTimer() }
        } else {
            removeNotchOutsideClickMonitors()
            stopNowPlayingTimer()
        }
        updateNotchFrame(expanded: expanded, idleMode: notchIdleMode, animated: true)
        notchWebView?.evaluateJavaScript(
            "window.__onNotchExpandedFromNative ? window.__onNotchExpandedFromNative(\(expanded ? "true" : "false")) : (\(expanded ? "false" : "true") && window.__onNotchCollapsedFromNative && window.__onNotchCollapsedFromNative());",
            completionHandler: nil
        )
    }

    private func updateNotchFrame(expanded: Bool, idleMode: String, animated: Bool = true) {
        guard notchEnabled, let panel = notchWindow else { return }
        guard let screen = findNotchedScreen() else { panel.orderOut(nil); return }
        if notchSpaceMode == "flatline_only" {
            let anyFlatLineOnSpace = (window?.isVisible == true && window.isOnActiveSpace)
                || (stripWindow?.isVisible == true && stripWindow?.isOnActiveSpace == true)
                || (settingsWindow?.isVisible == true && settingsWindow?.isOnActiveSpace == true)
            if !anyFlatLineOnSpace { panel.orderOut(nil); return }
        }
        let targetRect = notchRect(on: screen, expanded: expanded, idleMode: idleMode, volPeeking: notchVolPeeking)
        if animated {
            NSAnimationContext.runAnimationGroup { ctx in
                ctx.duration = 0.24
                ctx.timingFunction = CAMediaTimingFunction(controlPoints: 0.22, 1.0, 0.36, 1.0)
                ctx.allowsImplicitAnimation = true
                panel.animator().setFrame(targetRect, display: true)
            }
        } else {
            panel.setFrame(targetRect, display: true, animate: false)
        }
        panel.orderFrontRegardless()
    }

    private func installNotchOutsideClickMonitors() {
        removeNotchOutsideClickMonitors()
        notchOutsideLocalMonitor = NSEvent.addLocalMonitorForEvents(matching: [.leftMouseDown, .rightMouseDown]) { [weak self] evt in
            guard let self = self, self.notchExpandedState, !self.notchIsResizing, let panel = self.notchWindow else { return evt }
            if evt.window !== panel { self.collapseNotchFromOutsideClick() }
            return evt
        }
        notchOutsideGlobalMonitor = NSEvent.addGlobalMonitorForEvents(matching: [.leftMouseDown, .rightMouseDown]) { [weak self] _ in
            guard let self = self, self.notchExpandedState, !self.notchIsResizing, let panel = self.notchWindow else { return }
            if !panel.frame.contains(NSEvent.mouseLocation) {
                DispatchQueue.main.async { self.collapseNotchFromOutsideClick() }
            }
        }
    }

    private func removeNotchOutsideClickMonitors() {
        if let m = notchOutsideLocalMonitor { NSEvent.removeMonitor(m); notchOutsideLocalMonitor = nil }
        if let m = notchOutsideGlobalMonitor { NSEvent.removeMonitor(m); notchOutsideGlobalMonitor = nil }
    }

    private func collapseNotchFromOutsideClick() {
        guard notchExpandedState && !notchIsResizing else { return }
        setNotchExpandedFromNative(false)
    }

    // MARK: - Notch Now Playing (Apple Music, Spotify & Browsers, Zero Idle CPU)

    private func startNowPlayingTimer() {
        guard notchContentMode != "metering" else { stopNowPlayingTimer(); return }
        stopNowPlayingTimer()
        pollNowPlaying()
        nowPlayingTimer = Timer.scheduledTimer(withTimeInterval: 2.0, repeats: true) { [weak self] _ in
            self?.pollNowPlaying()
        }
    }

    private func stopNowPlayingTimer() {
        nowPlayingTimer?.invalidate()
        nowPlayingTimer = nil
    }

    private func runningMediaApp() -> String? {
        let running = Set(NSWorkspace.shared.runningApplications.compactMap { $0.bundleIdentifier })
        if running.contains("com.spotify.client") { return "Spotify" }
        if running.contains("com.apple.Music") { return "Music" }
        return nil
    }

    private func resizedArtworkDataURI(from image: NSImage) -> String {
        let target = NSSize(width: 96, height: 96)
        guard let rep = NSBitmapImageRep(
            bitmapDataPlanes: nil, pixelsWide: Int(target.width), pixelsHigh: Int(target.height),
            bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
            colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0
        ) else { return "" }
        NSGraphicsContext.saveGraphicsState()
        NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
        NSGraphicsContext.current?.imageInterpolation = .high
        let src = image.size
        if src.width > 0 && src.height > 0 {
            let scale = max(target.width / src.width, target.height / src.height)
            let drawW = src.width * scale
            let drawH = src.height * scale
            image.draw(in: NSRect(x: (target.width - drawW) * 0.5, y: (target.height - drawH) * 0.5, width: drawW, height: drawH),
                       from: NSRect(origin: .zero, size: src), operation: .copy, fraction: 1.0)
        }
        NSGraphicsContext.restoreGraphicsState()
        guard let jpeg = rep.representation(using: .jpeg, properties: [.compressionFactor: 0.78]) else { return "" }
        return "data:image/jpeg;base64,\(jpeg.base64EncodedString())"
    }

    private func resolveArtworkDataURI(app: String, title: String, artist: String, artHint: String) -> String {
        let key = "\(app)|\(title)|\(artist)|\(artHint)"
        if key == cachedArtworkKey { return cachedArtworkDataURI }
        var uri = ""
        if artHint.hasPrefix("http"), let url = URL(string: artHint) {
            let sem = DispatchSemaphore(value: 0)
            var fetched: Data?
            var req = URLRequest(url: url, cachePolicy: .returnCacheDataElseLoad, timeoutInterval: 2.5)
            req.httpMethod = "GET"
            URLSession.shared.dataTask(with: req) { data, _, _ in
                fetched = data
                sem.signal()
            }.resume()
            _ = sem.wait(timeout: .now() + 2.6)
            if let data = fetched, let img = NSImage(data: data) {
                uri = resizedArtworkDataURI(from: img)
            }
        } else if artHint == "music_art" {
            // Run Apple Music artwork extraction completely off the main thread via timeout-guarded osascript
            let tmpArtPath = (NSTemporaryDirectory() as NSString).appendingPathComponent("flatline_art_\(UUID().uuidString).dat")
            defer { try? FileManager.default.removeItem(atPath: tmpArtPath) }
            let script = """
            with timeout of 2 seconds
              tell application id "com.apple.Music"
                if (count of artworks of current track) > 0 then
                  set d to raw data of artwork 1 of current track
                  set f to open for access (POSIX file "\(tmpArtPath)") with write permission
                  set eof of f to 0
                  write d to f
                  close access f
                  return "OK"
                end if
              end tell
            end timeout
            return ""
            """
            let res = runOsaScript(script, timeoutSec: 2.2)
            if res.exitCode == 0,
               res.out.trimmingCharacters(in: .whitespacesAndNewlines) == "OK",
               let data = try? Data(contentsOf: URL(fileURLWithPath: tmpArtPath)),
               let img = NSImage(data: data) {
                uri = resizedArtworkDataURI(from: img)
            }
        }
        cachedArtworkKey = key
        cachedArtworkDataURI = uri
        return uri
    }

    private func handleDistributedMediaNotification(_ note: Notification) {
        let info = note.userInfo ?? [:]
        let isSpotify = note.name.rawValue.contains("spotify")
        let appName = isSpotify ? "Spotify" : "Apple Music"
        let pState = (info["Player State"] as? String ?? "").lowercased()
        let title = (info["Name"] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        let artist = (info["Artist"] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        if pState == "stopped" || title.isEmpty {
            if (distributedNowPlaying?["app"] as? String) == appName { distributedNowPlaying = nil }
            return
        }
        let rawDur = (info["Duration"] as? NSNumber)?.doubleValue ?? (info["Total Time"] as? NSNumber)?.doubleValue ?? 0
        let durSec = max(1.0, rawDur > 1000 ? rawDur / 1000.0 : rawDur)
        let posSec = max(0.0, (info["Playback Position"] as? NSNumber)?.doubleValue ?? 0.0)
        let snap: [String: Any] = [
            "app": appName, "source": appName, "playing": pState == "playing",
            "title": title, "artist": artist, "pos": posSec, "dur": durSec,
            "art": (cachedArtworkKey.hasPrefix("\(appName)|\(title)|\(artist)|") ? cachedArtworkDataURI : ""),
            "blocked": false,
        ]
        distributedNowPlaying = snap
        if notchEnabled && notchExpandedState && notchContentMode != "metering" {
            let json = jsonLiteral(snap, fallback: "null")
            notchWebView?.evaluateJavaScript("window.__onNowPlayingUpdate && window.__onNowPlayingUpdate(\(json));", completionHandler: nil)
            pollNowPlaying()
        }
    }

    private func runOsaScript(_ script: String, timeoutSec: Double = 1.8) -> (out: String, err: String, exitCode: Int32) {
        let proc = Process()
        proc.executableURL = URL(fileURLWithPath: "/usr/bin/osascript")
        proc.arguments = ["-e", script]
        let outPipe = Pipe()
        let errPipe = Pipe()
        proc.standardOutput = outPipe
        proc.standardError = errPipe
        do { try proc.run() }
        catch { return ("", error.localizedDescription, -1) }
        let killWork = DispatchWorkItem { if proc.isRunning { proc.terminate() } }
        DispatchQueue.global(qos: .utility).asyncAfter(deadline: .now() + timeoutSec, execute: killWork)
        proc.waitUntilExit()
        killWork.cancel()
        let out = String(data: outPipe.fileHandleForReading.readDataToEndOfFile(), encoding: .utf8)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let err = String(data: errPipe.fileHandleForReading.readDataToEndOfFile(), encoding: .utf8)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        return (out, err, proc.terminationStatus)
    }

    private func detectBrowserMediaSource(url: String, title: String, browser: String) -> (String, Bool) {
        let u = url.lowercased()
        let t = title.lowercased()
        let rules: [(String, String)] = [
            ("music.youtube.com", "YouTube Music"),
            ("youtube.com", "YouTube"),
            ("youtu.be", "YouTube"),
            ("open.spotify.com", "Spotify Web"),
            ("music.apple.com", "Apple Music Web"),
            ("soundcloud.com", "SoundCloud"),
            ("tidal.com", "Tidal"),
            ("bandcamp.com", "Bandcamp"),
            ("twitch.tv", "Twitch"),
            ("vimeo.com", "Vimeo"),
            ("netflix.com", "Netflix"),
        ]
        for (needle, label) in rules {
            if u.contains(needle) {
                return ("\(label) · \(browser)", true)
            }
        }
        if t.contains("youtube") { return ("YouTube · \(browser)", true) }
        if t.contains("spotify") { return ("Spotify Web · \(browser)", true) }
        if t.contains("soundcloud") { return ("SoundCloud · \(browser)", true) }
        return (browser, false)
    }

    private func browserScript(bundleId: String, label: String, isSafari: Bool) -> String {
        let titleProp = isSafari ? "name" : "title"
        let activeTabCheck = isSafari
            ? "set at to current tab of front window"
            : "set at to active tab of front window"
        return """
        with timeout of 1 seconds
          tell application id "\(bundleId)"
            if (count of windows) > 0 then
              set fallbackTitle to ""
              set fallbackURL to ""
              try
                \(activeTabCheck)
                set au to URL of at
                set aTitle to \(titleProp) of at
                if au contains "youtube.com" or au contains "music.youtube" or au contains "open.spotify" or au contains "music.apple" or au contains "soundcloud.com" or au contains "tidal.com" or au contains "bandcamp.com" or au contains "twitch.tv" or au contains "vimeo.com" or au contains "netflix.com" then
                  return "\(label)||true||" & aTitle & "||" & au & "||0||1||"
                end if
              end try
              repeat with w in windows
                repeat with tb in tabs of w
                  try
                    set tu to URL of tb
                    set tt to \(titleProp) of tb
                    if fallbackTitle is "" then
                      set fallbackTitle to tt
                      set fallbackURL to tu
                    end if
                    if tu contains "youtube.com" or tu contains "music.youtube" or tu contains "open.spotify" or tu contains "music.apple" or tu contains "soundcloud.com" or tu contains "tidal.com" or tu contains "bandcamp.com" or tu contains "twitch.tv" or tu contains "vimeo.com" or tu contains "netflix.com" then
                      return "\(label)||true||" & tt & "||" & tu & "||0||1||"
                    end if
                  end try
                end repeat
              end repeat
              if fallbackTitle is not "" then
                return "\(label)||true||" & fallbackTitle & "||" & fallbackURL & "||0||1||"
              end if
            end if
          end tell
        end timeout
        return ""
        """
    }

    private func requestAutomationPermission(bundleId: String?) {
        let preferred = ["com.spotify.client", "com.apple.Music", "com.google.Chrome", "company.thebrowser.Browser", "com.apple.Safari", "com.brave.Browser", "com.microsoft.edgemac", "com.vivaldi.Vivaldi"]
        let running = Set(NSWorkspace.shared.runningApplications.compactMap { $0.bundleIdentifier })
        let targetBid = (bundleId?.isEmpty == false ? bundleId! : nil)
            ?? preferred.first(where: { running.contains($0) })
            ?? "com.spotify.client"
        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            var desc = AEAddressDesc()
            var status: OSStatus = OSStatus(errAEEventNotPermitted)
            if let data = targetBid.data(using: .utf8) {
                let createErr = data.withUnsafeBytes { rawBuf -> OSErr in
                    guard let ptr = rawBuf.baseAddress else { return OSErr(paramErr) }
                    return AECreateDesc(DescType(typeApplicationBundleID), ptr, rawBuf.count, &desc)
                }
                if createErr == noErr {
                    status = AEDeterminePermissionToAutomateTarget(&desc, AEEventClass(typeWildCard), AEEventID(typeWildCard), true)
                    AEDisposeDesc(&desc)
                }
            }
            DispatchQueue.main.async {
                if status == OSStatus(errAEEventNotPermitted) || status == OSStatus(procNotFound) {
                    if let url = URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_Automation") {
                        NSWorkspace.shared.open(url)
                    }
                }
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) { self?.pollNowPlaying() }
            }
        }
    }

    private func pollNowPlaying() {
        guard notchEnabled && notchExpandedState && notchContentMode != "metering" else {
            stopNowPlayingTimer()
            return
        }
        guard !nowPlayingPollInFlight else { return }
        nowPlayingPollInFlight = true
        DispatchQueue.global(qos: .utility).async { [weak self] in
            guard let self = self else { return }
            defer { DispatchQueue.main.async { self.nowPlayingPollInFlight = false } }
            let running = Set(NSWorkspace.shared.runningApplications.compactMap { $0.bundleIdentifier })
            let candidates: [(String, String, String, Bool)] = [
                ("com.spotify.client", "Spotify", """
                with timeout of 1 seconds
                  tell application id "com.spotify.client"
                    if player state is playing or player state is paused then
                      set isPlaying to (player state is playing)
                      set artUrl to ""
                      try
                        set artUrl to artwork url of current track
                      end try
                      return "Spotify||" & isPlaying & "||" & name of current track & "||" & artist of current track & "||" & (player position) & "||" & ((duration of current track) / 1000) & "||" & artUrl
                    end if
                  end tell
                end timeout
                return ""
                """, false),
                ("com.apple.Music", "Apple Music", """
                with timeout of 1 seconds
                  tell application id "com.apple.Music"
                    if player state is playing or player state is paused then
                      set isPlaying to (player state is playing)
                      return "Apple Music||" & isPlaying & "||" & name of current track & "||" & artist of current track & "||" & (player position) & "||" & (duration of current track) & "||music_art"
                    end if
                  end tell
                end timeout
                return ""
                """, false),
                ("com.google.Chrome", "Chrome", self.browserScript(bundleId: "com.google.Chrome", label: "Chrome", isSafari: false), true),
                ("company.thebrowser.Browser", "Arc", self.browserScript(bundleId: "company.thebrowser.Browser", label: "Arc", isSafari: false), true),
                ("com.apple.Safari", "Safari", self.browserScript(bundleId: "com.apple.Safari", label: "Safari", isSafari: true), true),
                ("com.brave.Browser", "Brave", self.browserScript(bundleId: "com.brave.Browser", label: "Brave", isSafari: false), true),
                ("com.microsoft.edgemac", "Microsoft Edge", self.browserScript(bundleId: "com.microsoft.edgemac", label: "Edge", isSafari: false), true),
                ("com.vivaldi.Vivaldi", "Vivaldi", self.browserScript(bundleId: "com.vivaldi.Vivaldi", label: "Vivaldi", isSafari: false), true),
            ]
            var raw = ""
            var isBrowser = false
            var blockedApp = ""
            var blockedBundleId = ""
            for (bid, appLabel, scriptText, browserFlag) in candidates where running.contains(bid) {
                let res = self.runOsaScript(scriptText, timeoutSec: 1.8)
                let errLower = res.err.lowercased()
                if (errLower.contains("-1743") || errLower.contains("not authorized")) && blockedApp.isEmpty {
                    blockedApp = appLabel
                    blockedBundleId = bid
                }
                if res.exitCode == 0 && !res.out.isEmpty { raw = res.out; isBrowser = browserFlag; break }
            }
            let parts = raw.components(separatedBy: "||")
            let numParse: (String) -> Double? = { s in
                Double(s.trimmingCharacters(in: .whitespacesAndNewlines).replacingOccurrences(of: ",", with: "."))
            }
            let posVal: Double = (parts.count > 4 ? numParse(parts[4]) : nil) ?? 0.0
            let durVal: Double = max(1.0, (parts.count > 5 ? numParse(parts[5]) : nil) ?? 1.0)
            let artHint = parts.count > 6 ? parts[6].trimmingCharacters(in: .whitespacesAndNewlines) : ""
            var payload: [String: Any]
            if parts.count >= 6 && !parts[2].isEmpty {
                let appName = parts[0]
                let title = parts[2]
                var artist = parts[3]
                var sourceLabel = appName
                if isBrowser {
                    let det = self.detectBrowserMediaSource(url: parts[3], title: title, browser: appName)
                    sourceLabel = det.0
                    artist = det.1 ? "Browser Media" : "Browser Audio"
                }
                let artURI = isBrowser ? "" : self.resolveArtworkDataURI(app: appName, title: title, artist: artist, artHint: artHint)
                payload = [
                    "app": appName, "source": sourceLabel, "playing": parts[1] == "true",
                    "title": title, "artist": artist, "pos": posVal, "dur": durVal, "art": artURI, "blocked": false,
                ]
            } else if let dist = self.distributedNowPlaying,
                      let distApp = dist["app"] as? String,
                      (distApp == "Spotify" && running.contains("com.spotify.client")) ||
                      (distApp == "Apple Music" && running.contains("com.apple.Music")) {
                payload = dist
            } else if !blockedApp.isEmpty {
                payload = [
                    "app": blockedApp, "source": blockedApp, "playing": false,
                    "title": "Automation Permission Needed",
                    "artist": "Allow FlatLine Pro to read \(blockedApp) in macOS Automation",
                    "pos": 0.0, "dur": 1.0, "art": "", "blocked": true,
                    "blockedApp": blockedApp, "blockedBundleId": blockedBundleId,
                ]
            } else {
                payload = [
                    "app": "System Media", "source": "System Media", "playing": false,
                    "title": "Nothing Playing", "artist": "Play music in Apple Music, Spotify, or a browser",
                    "pos": 0.0, "dur": 1.0, "art": "", "blocked": false,
                ]
            }
            DispatchQueue.main.async {
                let json = self.jsonLiteral(payload, fallback: "null")
                self.notchWebView?.evaluateJavaScript("window.__onNowPlayingUpdate && window.__onNowPlayingUpdate(\(json));", completionHandler: nil)
            }
        }
    }

    private func postSystemMediaKey(_ keyCode: Int32) {
        let doKey: (Bool) -> Void = { down in
            let flags = NSEvent.ModifierFlags(rawValue: down ? 0xA00 : 0xB00)
            let data1 = Int((keyCode << 16) | (down ? 0x0A00 : 0x0B00))
            if let ev = NSEvent.otherEvent(with: .systemDefined, location: .zero, modifierFlags: flags, timestamp: 0, windowNumber: 0, context: nil, subtype: 8, data1: data1, data2: -1) {
                ev.cgEvent?.post(tap: .cghidEventTap)
            }
        }
        doKey(true); doKey(false)
    }

    private func sendMediaControl(_ cmd: String) {
        if let appName = runningMediaApp() {
            let bid = appName == "Spotify" ? "com.spotify.client" : "com.apple.Music"
            let action = cmd == "next" ? "next track" : (cmd == "prev" ? "previous track" : "playpause")
            DispatchQueue.global(qos: .userInitiated).async { [weak self] in
                _ = self?.runOsaScript("with timeout of 2 seconds\ntell application id \"\(bid)\" to \(action)\nend timeout", timeoutSec: 2.2)
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.18) { self?.pollNowPlaying() }
            }
        } else {
            let key: Int32 = cmd == "next" ? 17 : (cmd == "prev" ? 18 : 16) // NEXT, PREVIOUS, PLAY
            postSystemMediaKey(key)
        }
    }

    private func getAudioDeviceString(_ dev: AudioObjectID, selector: AudioObjectPropertySelector) -> String? {
        var addr = AudioObjectPropertyAddress(mSelector: selector, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
        var cfStr: Unmanaged<CFString>?
        var size = UInt32(MemoryLayout<Unmanaged<CFString>?>.size)
        guard AudioObjectGetPropertyData(dev, &addr, 0, nil, &size, &cfStr) == noErr,
              let str = cfStr?.takeRetainedValue() else { return nil }
        return str as String
    }

    private func notifyOutputDeviceChanged(_ dev: AudioObjectID, isSwitch: Bool) {
        guard let uid = getAudioDeviceString(dev, selector: kAudioDevicePropertyDeviceUID) else { return }
        let name = getAudioDeviceString(dev, selector: kAudioObjectPropertyName) ?? uid
        let changed = !lastOutputUID.isEmpty && lastOutputUID != uid
        lastOutputUID = uid
        let esc: (String) -> String = { $0.replacingOccurrences(of: "\\", with: "\\\\").replacingOccurrences(of: "'", with: "\\'") }
        let js = "window.__onDefaultOutputChanged && window.__onDefaultOutputChanged('\(esc(uid))', '\(esc(name))', \(isSwitch && changed ? "true" : "false"));"
        webView?.evaluateJavaScript(js, completionHandler: nil)
        notchWebView?.evaluateJavaScript(js, completionHandler: nil)
    }

    // MARK: - CoreAudio System Volume Monitor & Optional OSD Replacement

    private func defaultOutputDeviceID() -> AudioObjectID {
        var devID: AudioObjectID = kAudioObjectUnknown
        var size = UInt32(MemoryLayout<AudioObjectID>.size)
        var addr = AudioObjectPropertyAddress(
            mSelector: kAudioHardwarePropertyDefaultOutputDevice,
            mScope: kAudioObjectPropertyScopeGlobal,
            mElement: kAudioObjectPropertyElementMain
        )
        let status = AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &addr, 0, nil, &size, &devID)
        return status == noErr ? devID : kAudioObjectUnknown
    }

    private func readFloatProperty(_ dev: AudioObjectID, selector: AudioObjectPropertySelector, element: AudioObjectPropertyElement) -> Float32? {
        var addr = AudioObjectPropertyAddress(mSelector: selector, mScope: kAudioDevicePropertyScopeOutput, mElement: element)
        guard AudioObjectHasProperty(dev, &addr) else { return nil }
        var val: Float32 = 0
        var size = UInt32(MemoryLayout<Float32>.size)
        return AudioObjectGetPropertyData(dev, &addr, 0, nil, &size, &val) == noErr ? val : nil
    }

    private func writeFloatProperty(_ dev: AudioObjectID, selector: AudioObjectPropertySelector, element: AudioObjectPropertyElement, value: Float32) -> Bool {
        var addr = AudioObjectPropertyAddress(mSelector: selector, mScope: kAudioDevicePropertyScopeOutput, mElement: element)
        var settable: DarwinBoolean = false
        guard AudioObjectHasProperty(dev, &addr),
              AudioObjectIsPropertySettable(dev, &addr, &settable) == noErr,
              settable.boolValue else { return false }
        var v = max(0.0, min(1.0, value))
        return AudioObjectSetPropertyData(dev, &addr, 0, nil, UInt32(MemoryLayout<Float32>.size), &v) == noErr
    }

    private func readUInt32Property(_ dev: AudioObjectID, selector: AudioObjectPropertySelector, element: AudioObjectPropertyElement) -> UInt32? {
        var addr = AudioObjectPropertyAddress(mSelector: selector, mScope: kAudioDevicePropertyScopeOutput, mElement: element)
        guard AudioObjectHasProperty(dev, &addr) else { return nil }
        var val: UInt32 = 0
        var size = UInt32(MemoryLayout<UInt32>.size)
        return AudioObjectGetPropertyData(dev, &addr, 0, nil, &size, &val) == noErr ? val : nil
    }

    private func writeUInt32Property(_ dev: AudioObjectID, selector: AudioObjectPropertySelector, element: AudioObjectPropertyElement, value: UInt32) -> Bool {
        var addr = AudioObjectPropertyAddress(mSelector: selector, mScope: kAudioDevicePropertyScopeOutput, mElement: element)
        var settable: DarwinBoolean = false
        guard AudioObjectHasProperty(dev, &addr),
              AudioObjectIsPropertySettable(dev, &addr, &settable) == noErr,
              settable.boolValue else { return false }
        var v = value
        return AudioObjectSetPropertyData(dev, &addr, 0, nil, UInt32(MemoryLayout<UInt32>.size), &v) == noErr
    }

    private func readCurrentSystemVolume() -> (scalar: Float32, muted: Bool) {
        let dev = defaultOutputDeviceID()
        guard dev != kAudioObjectUnknown else { return (0.64, false) }
        let vol = readFloatProperty(dev, selector: kAudioHardwareServiceDeviceProperty_VirtualMainVolume, element: kAudioObjectPropertyElementMain)
            ?? readFloatProperty(dev, selector: kAudioDevicePropertyVolumeScalar, element: 0)
            ?? readFloatProperty(dev, selector: kAudioDevicePropertyVolumeScalar, element: 1)
            ?? 0.64
        let muteRaw = readUInt32Property(dev, selector: kAudioDevicePropertyMute, element: 0)
            ?? readUInt32Property(dev, selector: kAudioDevicePropertyMute, element: 1)
            ?? 0
        return (max(0, min(1, vol)), muteRaw != 0)
    }

    private func canControlSystemVolume() -> Bool {
        let dev = defaultOutputDeviceID()
        guard dev != kAudioObjectUnknown else { return false }
        let checks: [(AudioObjectPropertySelector, AudioObjectPropertyElement)] = [
            (kAudioHardwareServiceDeviceProperty_VirtualMainVolume, kAudioObjectPropertyElementMain),
            (kAudioDevicePropertyVolumeScalar, 0),
            (kAudioDevicePropertyVolumeScalar, 1),
            (kAudioDevicePropertyVolumeScalar, 2),
            (kAudioDevicePropertyMute, 0),
            (kAudioDevicePropertyMute, 1),
            (kAudioDevicePropertyMute, 2),
        ]
        for (sel, el) in checks {
            var addr = AudioObjectPropertyAddress(mSelector: sel, mScope: kAudioDevicePropertyScopeOutput, mElement: el)
            var settable: DarwinBoolean = false
            if AudioObjectHasProperty(dev, &addr),
               AudioObjectIsPropertySettable(dev, &addr, &settable) == noErr,
               settable.boolValue {
                return true
            }
        }
        return false
    }

    private func notifyVolOsdStatus() {
        let active = (volKeyTap != nil) && (volKeyTap.map { CGEvent.tapIsEnabled(tap: $0) } ?? false)
        let trusted = AXIsProcessTrusted()
        let js = "window.__onVolOsdStatus && window.__onVolOsdStatus(\(active ? "true" : "false"), \(trusted ? "true" : "false"));"
        settingsWebView?.evaluateJavaScript(js, completionHandler: nil)
        webView?.evaluateJavaScript(js, completionHandler: nil)
    }

    private func setSystemVolumeScalar(_ scalar: Float32, unmuteIfPositive: Bool = true) {
        let dev = defaultOutputDeviceID()
        guard dev != kAudioObjectUnknown else { return }
        let clamped = max(0, min(1, scalar))
        if clamped > 0.001 { preMuteVolume = clamped }
        if !writeFloatProperty(dev, selector: kAudioHardwareServiceDeviceProperty_VirtualMainVolume, element: kAudioObjectPropertyElementMain, value: clamped) {
            let set1 = writeFloatProperty(dev, selector: kAudioDevicePropertyVolumeScalar, element: 1, value: clamped)
            let set2 = writeFloatProperty(dev, selector: kAudioDevicePropertyVolumeScalar, element: 2, value: clamped)
            if !set1 && !set2 { _ = writeFloatProperty(dev, selector: kAudioDevicePropertyVolumeScalar, element: 0, value: clamped) }
        }
        var muted = (readUInt32Property(dev, selector: kAudioDevicePropertyMute, element: 0) ?? readUInt32Property(dev, selector: kAudioDevicePropertyMute, element: 1) ?? 0) != 0
        if unmuteIfPositive && clamped > 0.001 && muted {
            if writeUInt32Property(dev, selector: kAudioDevicePropertyMute, element: 0, value: 0) {
                muted = false
            } else {
                _ = writeUInt32Property(dev, selector: kAudioDevicePropertyMute, element: 1, value: 0)
                _ = writeUInt32Property(dev, selector: kAudioDevicePropertyMute, element: 2, value: 0)
                muted = false
            }
        }
        pushVolumeToNotch(pct: Int(round(clamped * 100)), muted: muted || clamped <= 0.001, isUserChange: true, forcePeek: true)
    }

    private func adjustSystemVolume(delta: Float32) {
        let cur = readCurrentSystemVolume()
        let base = cur.muted && delta > 0 ? 0 : cur.scalar
        setSystemVolumeScalar(base + delta, unmuteIfPositive: true)
    }

    private func toggleSystemMute() {
        let dev = defaultOutputDeviceID()
        guard dev != kAudioObjectUnknown else { return }
        let cur = readCurrentSystemVolume()
        let nextMute: UInt32 = cur.muted ? 0 : 1
        var handled = writeUInt32Property(dev, selector: kAudioDevicePropertyMute, element: 0, value: nextMute)
        if !handled {
            let m1 = writeUInt32Property(dev, selector: kAudioDevicePropertyMute, element: 1, value: nextMute)
            let m2 = writeUInt32Property(dev, selector: kAudioDevicePropertyMute, element: 2, value: nextMute)
            handled = m1 || m2
        }
        if handled {
            pushVolumeToNotch(pct: Int(round(cur.scalar * 100)), muted: nextMute == 1, isUserChange: true, forcePeek: true)
        } else {
            if cur.scalar > 0.001 {
                preMuteVolume = cur.scalar
                setSystemVolumeScalar(0, unmuteIfPositive: false)
            } else {
                setSystemVolumeScalar(max(0.12, preMuteVolume), unmuteIfPositive: true)
            }
        }
    }

    private func pushVolumeToNotch(pct: Int, muted: Bool, isUserChange: Bool, forcePeek: Bool = false) {
        let clampedPct = max(0, min(100, pct))
        if isUserChange && !forcePeek && clampedPct == lastReportedVolPct && muted == lastReportedMuted { return }
        lastReportedVolPct = clampedPct
        lastReportedMuted = muted
        let js = "window.__onSystemVolumeChange && window.__onSystemVolumeChange(\(clampedPct), \(muted ? "true" : "false"), \(isUserChange ? "true" : "false"));"
        notchWebView?.evaluateJavaScript(js, completionHandler: nil)
        if isUserChange && notchEnabled && !notchExpandedState && notchIdleMode == "stealth" {
            notchStealthShrinkWork?.cancel()
            if !notchVolPeeking {
                notchVolPeeking = true
                updateNotchFrame(expanded: false, idleMode: "stealth", animated: false)
            }
            notchVolPeekWork?.cancel()
            let work = DispatchWorkItem { [weak self] in
                guard let self = self else { return }
                self.notchVolPeeking = false
                let shrink = DispatchWorkItem { [weak self] in
                    guard let self = self, !self.notchVolPeeking, !self.notchExpandedState, self.notchIdleMode == "stealth" else { return }
                    self.updateNotchFrame(expanded: false, idleMode: "stealth", animated: false)
                }
                self.notchStealthShrinkWork = shrink
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.26, execute: shrink)
            }
            notchVolPeekWork = work
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.6, execute: work)
        }
    }

    private func detachDeviceVolumeListeners() {
        guard currentVolDeviceID != kAudioObjectUnknown, let blk = deviceVolListenerBlock else { return }
        let targets: [(AudioObjectPropertySelector, AudioObjectPropertyElement)] = [
            (kAudioHardwareServiceDeviceProperty_VirtualMainVolume, kAudioObjectPropertyElementMain),
            (kAudioDevicePropertyVolumeScalar, 0),
            (kAudioDevicePropertyVolumeScalar, 1),
            (kAudioDevicePropertyMute, 0),
            (kAudioDevicePropertyMute, 1),
        ]
        for (sel, el) in targets {
            var addr = AudioObjectPropertyAddress(mSelector: sel, mScope: kAudioDevicePropertyScopeOutput, mElement: el)
            AudioObjectRemovePropertyListenerBlock(currentVolDeviceID, &addr, DispatchQueue.main, blk)
        }
        currentVolDeviceID = kAudioObjectUnknown
    }

    private func attachDeviceVolumeListeners(to dev: AudioObjectID) {
        detachDeviceVolumeListeners()
        guard dev != kAudioObjectUnknown else { return }
        let blk: AudioObjectPropertyListenerBlock = { [weak self] _, _ in
            guard let self = self else { return }
            let cur = self.readCurrentSystemVolume()
            self.pushVolumeToNotch(pct: Int(round(cur.scalar * 100)), muted: cur.muted, isUserChange: true)
        }
        deviceVolListenerBlock = blk
        let targets: [(AudioObjectPropertySelector, AudioObjectPropertyElement)] = [
            (kAudioHardwareServiceDeviceProperty_VirtualMainVolume, kAudioObjectPropertyElementMain),
            (kAudioDevicePropertyVolumeScalar, 0),
            (kAudioDevicePropertyVolumeScalar, 1),
            (kAudioDevicePropertyMute, 0),
            (kAudioDevicePropertyMute, 1),
        ]
        for (sel, el) in targets {
            var addr = AudioObjectPropertyAddress(mSelector: sel, mScope: kAudioDevicePropertyScopeOutput, mElement: el)
            if AudioObjectHasProperty(dev, &addr) {
                AudioObjectAddPropertyListenerBlock(dev, &addr, DispatchQueue.main, blk)
            }
        }
        currentVolDeviceID = dev
        notifyOutputDeviceChanged(dev, isSwitch: true)
        let cur = readCurrentSystemVolume()
        pushVolumeToNotch(pct: Int(round(cur.scalar * 100)), muted: cur.muted, isUserChange: false)
    }

    private func startSystemVolumeMonitor() {
        let defBlk: AudioObjectPropertyListenerBlock = { [weak self] _, _ in
            guard let self = self else { return }
            self.attachDeviceVolumeListeners(to: self.defaultOutputDeviceID())
        }
        defaultDeviceListenerBlock = defBlk
        var addr = AudioObjectPropertyAddress(
            mSelector: kAudioHardwarePropertyDefaultOutputDevice,
            mScope: kAudioObjectPropertyScopeGlobal,
            mElement: kAudioObjectPropertyElementMain
        )
        AudioObjectAddPropertyListenerBlock(AudioObjectID(kAudioObjectSystemObject), &addr, DispatchQueue.main, defBlk)
        attachDeviceVolumeListeners(to: defaultOutputDeviceID())
    }

    private func stopSystemVolumeMonitor() {
        notchVolPeekWork?.cancel()
        detachDeviceVolumeListeners()
        if let blk = defaultDeviceListenerBlock {
            var addr = AudioObjectPropertyAddress(
                mSelector: kAudioHardwarePropertyDefaultOutputDevice,
                mScope: kAudioObjectPropertyScopeGlobal,
                mElement: kAudioObjectPropertyElementMain
            )
            AudioObjectRemovePropertyListenerBlock(AudioObjectID(kAudioObjectSystemObject), &addr, DispatchQueue.main, blk)
            defaultDeviceListenerBlock = nil
        }
    }

    private func stopVolumeKeyTap() {
        volOsdRetryTimer?.invalidate()
        volOsdRetryTimer = nil
        volOsdRetryCount = 0
        if let src = volKeyRunLoopSource {
            CFRunLoopRemoveSource(CFRunLoopGetMain(), src, .commonModes)
            volKeyRunLoopSource = nil
        }
        if let tap = volKeyTap {
            CGEvent.tapEnable(tap: tap, enable: false)
            CFMachPortInvalidate(tap)
            volKeyTap = nil
        }
        notifyVolOsdStatus()
    }

    private func updateVolumeKeyTap(promptIfNeeded: Bool) {
        guard notchEnabled && notchReplaceVolOsd else {
            stopVolumeKeyTap()
            return
        }
        if let existing = volKeyTap {
            if CGEvent.tapIsEnabled(tap: existing) {
                notifyVolOsdStatus()
                return
            }
            CGEvent.tapEnable(tap: existing, enable: true)
            if CGEvent.tapIsEnabled(tap: existing) {
                notifyVolOsdStatus()
                return
            }
            stopVolumeKeyTap()
        }
        let trusted: Bool
        if promptIfNeeded {
            let opts = [kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String: true] as CFDictionary
            trusted = AXIsProcessTrustedWithOptions(opts)
        } else {
            trusted = AXIsProcessTrusted()
        }
        guard trusted else {
            notifyVolOsdStatus()
            if promptIfNeeded && volOsdRetryTimer == nil {
                volOsdRetryCount = 0
                volOsdRetryTimer = Timer.scheduledTimer(withTimeInterval: 1.5, repeats: true) { [weak self] t in
                    guard let self = self else { t.invalidate(); return }
                    self.volOsdRetryCount += 1
                    if !self.notchEnabled || !self.notchReplaceVolOsd { t.invalidate(); self.volOsdRetryTimer = nil; return }
                    if AXIsProcessTrusted() {
                        t.invalidate()
                        self.volOsdRetryTimer = nil
                        self.updateVolumeKeyTap(promptIfNeeded: false)
                    } else if self.volOsdRetryCount >= 10 {
                        t.invalidate()
                        self.volOsdRetryTimer = nil
                        self.notifyVolOsdStatus()
                    }
                }
            }
            return
        }
        volOsdRetryTimer?.invalidate()
        volOsdRetryTimer = nil
        let mask = CGEventMask(1 << 14) // NX_SYSDEFINED
        let callback: CGEventTapCallBack = { _, type, event, refcon in
            guard let refcon = refcon else { return Unmanaged.passUnretained(event) }
            let me = Unmanaged<FlatLineAppDelegate>.fromOpaque(refcon).takeUnretainedValue()
            if type == .tapDisabledByTimeout || type == .tapDisabledByUserInput {
                if let tap = me.volKeyTap { CGEvent.tapEnable(tap: tap, enable: true) }
                return Unmanaged.passUnretained(event)
            }
            guard let nsEvt = NSEvent(cgEvent: event), nsEvt.type == .systemDefined, nsEvt.subtype.rawValue == 8 else {
                return Unmanaged.passUnretained(event)
            }
            let data1 = nsEvt.data1
            let keyCode = (data1 & 0xFFFF0000) >> 16
            let keyState = (data1 & 0x0000FF00) >> 8
            guard keyCode == 0 || keyCode == 1 || keyCode == 7 else {
                return Unmanaged.passUnretained(event)
            }
            guard me.canControlSystemVolume() else {
                return Unmanaged.passUnretained(event)
            }
            if keyState == 0x0A {
                let fine = nsEvt.modifierFlags.contains([.shift, .option])
                let step: Float32 = fine ? (1.0 / 64.0) : (1.0 / 16.0)
                DispatchQueue.main.async {
                    if keyCode == 0 { me.adjustSystemVolume(delta: step) }
                    else if keyCode == 1 { me.adjustSystemVolume(delta: -step) }
                    else { me.toggleSystemMute() }
                }
                return nil
            }
            return keyState == 0x0B ? nil : Unmanaged.passUnretained(event)
        }
        guard let tap = CGEvent.tapCreate(
            tap: .cgSessionEventTap,
            place: .headInsertEventTap,
            options: .defaultTap,
            eventsOfInterest: mask,
            callback: callback,
            userInfo: Unmanaged.passUnretained(self).toOpaque()
        ) else {
            notifyVolOsdStatus()
            return
        }
        let src = CFMachPortCreateRunLoopSource(kCFAllocatorDefault, tap, 0)
        volKeyTap = tap
        volKeyRunLoopSource = src
        CFRunLoopAddSource(CFRunLoopGetMain(), src, .commonModes)
        CGEvent.tapEnable(tap: tap, enable: true)
        notifyVolOsdStatus()
    }

    // MARK: - Strip & Settings Windows

    private func ensureStripWindow() {
        if stripWindow != nil { return }
        let sf = visibleScreenFrame(for: window)
        let targetRect: NSRect
        if var s = loadPersistedStripFrame() {
            s.size = NSSize(width: min(sf.width - 8, max(460, s.width)), height: min(min(720, sf.height - 80), max(68, s.height)))
            s.origin = NSPoint(
                x: max(sf.minX + 4, min(sf.maxX - s.width - 4, s.minX)),
                y: max(sf.minY + 4, min(sf.maxY - s.height - 4, s.minY))
            )
            targetRect = s
        } else {
            let w = min(760, sf.width - 40)
            targetRect = NSRect(x: sf.minX + (sf.width - w) * 0.5, y: sf.minY + 24, width: w, height: 80)
        }
        let (sw, ev, wv) = makeGlassWindow(
            frame: targetRect,
            title: "FlatLine Pro — Metering Window",
            styleMask: [.titled, .closable, .resizable, .fullSizeContentView],
            minSize: NSSize(width: 460, height: 68),
            maxSize: NSSize(width: sf.width - 8, height: min(720, sf.height - 80)),
            appearance: window.appearance,
            effectMaterial: effectView.material,
            effectHidden: effectView.isHidden
        )
        sw.level = stripAlwaysOnTop ? .floating : .normal
        sw.collectionBehavior = [] // Keep Strip Window strictly on ONE macOS Desktop Space
        trafficButtons.forEach { sw.standardWindowButton($0)?.alphaValue = 0 }
        stripWindow = sw
        stripEffectView = ev
        stripWebView = wv
        if let url = URL(string: "http://127.0.0.1:\(port)/?view=strip") { wv.load(URLRequest(url: url)) }
    }

    private func enforceWindowZOrder() {
        guard let mainWin = window else { return }
        if NSApp.isActive {
            let base: NSWindow.Level = stripAlwaysOnTop ? .floating : .normal
            stripWindow?.level = base
            mainWin.level = NSWindow.Level(rawValue: base.rawValue + 1)
            settingsWindow?.level = NSWindow.Level(rawValue: base.rawValue + 2)
        } else {
            mainWin.level = .normal
            settingsWindow?.level = .normal
            stripWindow?.level = stripAlwaysOnTop ? .floating : .normal
        }
    }

    private func setStripWindowVisible(_ visible: Bool) {
        if visible {
            closeCustomStripMenuPanel()
            stripExplicitlyClosed = false
            isStripMode = true
            ensureStripWindow()
            enforceWindowZOrder()
            stripWindow?.orderFront(nil)
            syncStripWindowState(true)
            NSApp.activate(ignoringOtherApps: true)
            enforceWindowZOrder()
        } else {
            destroyStripWindow()
            enforceWindowZOrder()
        }
    }

    private func openSettingsWindow(tab: String = "audio") {
        if settingsWindow == nil {
            let (sw, ev, wv) = makeGlassWindow(
                frame: NSRect(x: 0, y: 0, width: 780, height: 580),
                title: "FlatLine Pro Settings",
                styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView],
                minSize: NSSize(width: 640, height: 460),
                maxSize: NSSize(width: 1040, height: 820),
                appearance: window.appearance,
                effectMaterial: effectView.material,
                effectHidden: effectView.isHidden
            )
            sw.center()
            settingsWindow = sw
            settingsEffectView = ev
            settingsWebView = wv
            if let url = URL(string: "http://127.0.0.1:\(port)/?view=settings&tab=\(tab)") { wv.load(URLRequest(url: url)) }
        } else {
            let safeTab = tab.replacingOccurrences(of: "'", with: "")
            settingsWebView?.evaluateJavaScript("window.__switchSettingsTab && window.__switchSettingsTab('\(safeTab)');", completionHandler: nil)
        }
        enforceWindowZOrder()
        settingsWindow?.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }

    private func persistStripFrame(_ frame: NSRect) {
        savedStripFrame = frame
        UserDefaults.standard.set(NSStringFromRect(frame), forKey: "FlatLineSavedStripFrame")
    }

    private func loadPersistedStripFrame() -> NSRect? {
        if let f = savedStripFrame { return f }
        guard let str = UserDefaults.standard.string(forKey: "FlatLineSavedStripFrame") else { return nil }
        let r = NSRectFromString(str)
        guard r.width >= 400 && r.height >= 64 else { return nil }
        savedStripFrame = r
        return r
    }

    private func snapFrame(_ frame: NSRect, against mainFrame: NSRect?, screenFrame sf: NSRect) -> (origin: NSPoint, dockEdge: String?) {
        let snapDist: CGFloat = 15
        let gap: CGFloat = 6
        var f = frame
        var dock: String?

        if let mf = mainFrame {
            let xNear = f.maxX >= mf.minX - 40 && f.minX <= mf.maxX + 40
            let yNear = f.maxY >= mf.minY - 40 && f.minY <= mf.maxY + 40

            // 4-edge magnetic docking (above, below, left, right)
            if xNear {
                if abs(f.minY - (mf.maxY + gap)) <= snapDist { f.origin.y = mf.maxY + gap; dock = "top" }
                else if abs(f.maxY - (mf.minY - gap)) <= snapDist { f.origin.y = mf.minY - gap - f.height; dock = "bottom" }
            }
            if yNear {
                if abs(f.maxX - (mf.minX - gap)) <= snapDist { f.origin.x = mf.minX - gap - f.width; dock = "left" }
                else if abs(f.minX - (mf.maxX + gap)) <= snapDist { f.origin.x = mf.maxX + gap; dock = "right" }
            }

            // Flush edge & center alignment within snap threshold
            if xNear {
                if abs(f.minX - mf.minX) <= snapDist { f.origin.x = mf.minX }
                else if abs(f.maxX - mf.maxX) <= snapDist { f.origin.x = mf.maxX - f.width }
                else if abs(f.midX - mf.midX) <= snapDist { f.origin.x = mf.midX - f.width * 0.5 }
            }
            if yNear {
                if abs(f.minY - mf.minY) <= snapDist { f.origin.y = mf.minY }
                else if abs(f.maxY - mf.maxY) <= snapDist { f.origin.y = mf.maxY - f.height }
            }
        }

        // Screen edge magnetism
        let screenSnap: CGFloat = 14
        if abs(f.minX - (sf.minX + 4)) <= screenSnap { f.origin.x = sf.minX + 4 }
        else if abs(f.maxX - (sf.maxX - 4)) <= screenSnap { f.origin.x = sf.maxX - f.width - 4 }
        if abs(f.minY - (sf.minY + 4)) <= screenSnap { f.origin.y = sf.minY + 4 }
        else if abs(f.maxY - (sf.maxY - 4)) <= screenSnap { f.origin.y = sf.maxY - f.height - 4 }

        return (f.origin, dock)
    }

    func windowDidMove(_ notification: Notification) {
        guard !isApplyingMagnet, let moved = notification.object as? NSWindow else { return }
        let sf = visibleScreenFrame(for: moved)
        if moved === stripWindow {
            closeCustomStripMenuPanel()
            if magneticSnapEnabled {
                let mf: NSRect? = (window?.isVisible == true) ? window.frame : nil
                let snapped = snapFrame(moved.frame, against: mf, screenFrame: sf)
                magneticDockEdge = snapped.dockEdge
                if let mf = mf, snapped.dockEdge != nil {
                    magneticDockOffset = NSPoint(x: snapped.origin.x - mf.minX, y: snapped.origin.y - mf.minY)
                }
                if abs(snapped.origin.x - moved.frame.minX) >= 0.5 || abs(snapped.origin.y - moved.frame.minY) >= 0.5 {
                    isApplyingMagnet = true
                    moved.setFrameOrigin(snapped.origin)
                    isApplyingMagnet = false
                }
            }
            persistStripFrame(moved.frame)
        } else if moved === window {
            let cur = moved.frame.origin
            lastMainOrigin = cur
            if magneticSnapEnabled && magneticGroupFollow && magneticDockEdge != nil,
               let sw = stripWindow, sw.isVisible {
                var target = NSPoint(x: cur.x + magneticDockOffset.x, y: cur.y + magneticDockOffset.y)
                target.x = max(sf.minX + 4, min(sf.maxX - sw.frame.width - 4, target.x))
                target.y = max(sf.minY + 4, min(sf.maxY - sw.frame.height - 4, target.y))
                isApplyingMagnet = true
                sw.setFrameOrigin(target)
                isApplyingMagnet = false
                persistStripFrame(sw.frame)
            }
        } else if moved === settingsWindow && magneticSnapEnabled {
            let mf: NSRect? = (window?.isVisible == true) ? window.frame : nil
            let snapped = snapFrame(moved.frame, against: mf, screenFrame: sf)
            if abs(snapped.origin.x - moved.frame.minX) >= 0.5 || abs(snapped.origin.y - moved.frame.minY) >= 0.5 {
                isApplyingMagnet = true
                moved.setFrameOrigin(snapped.origin)
                isApplyingMagnet = false
            }
        }
    }

    func windowDidResize(_ notification: Notification) { handleStripFrameChange(notification) }

    private func handleStripFrameChange(_ notification: Notification) {
        if let w = notification.object as? NSWindow, w === stripWindow {
            closeCustomStripMenuPanel()
            persistStripFrame(w.frame)
        }
    }

    private func updateStripFrame(idealW: CGFloat?, idealH: CGFloat, animate: Bool) {
        guard let sw = stripWindow else { return }
        let sf = visibleScreenFrame(for: sw)
        let cur = sw.frame
        let h = min(min(720, sf.height - 80), max(68, idealH))
        let w = idealW.map { min(sf.width - 8, max(460, $0)) } ?? cur.width
        let x = idealW != nil ? max(sf.minX + 4, min(sf.maxX - w - 4, cur.midX - w * 0.5)) : cur.minX
        let y = max(sf.minY + 4, min(sf.maxY - h - 4, cur.maxY - h))
        let next = NSRect(x: x, y: y, width: w, height: h)
        sw.setFrame(next, display: true, animate: animate)
        persistStripFrame(next)
    }

    // MARK: - Floating Menu Panels (Strip + Profile)

    private func closeCustomStripMenuPanel() {
        if let mon = stripMenuEventMonitor { NSEvent.removeMonitor(mon); stripMenuEventMonitor = nil }
        if let gmon = stripMenuGlobalMonitor { NSEvent.removeMonitor(gmon); stripMenuGlobalMonitor = nil }
        stripMenuPanel?.orderOut(nil)
        stripMenuWebView?.configuration.userContentController.removeScriptMessageHandler(forName: "flatlineWindow")
        stripMenuWebView = nil
        stripMenuPanel = nil
    }

    private func floatingMenuCSS(alignItems: String, maxH: Int, isDual: Bool) -> String {
        let paneLayout = isDual ? "" : "width:100%;max-height:\(maxH)px;overflow-y:auto;display:flex;flex-direction:column;gap:2px;"
        let activeCls = isDual ? "active" : "selected"
        return """
        *{box-sizing:border-box;user-select:none;-webkit-user-select:none;margin:0;padding:0}
        html,body{width:100%;height:100%;background:transparent;font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text',sans-serif;color:#f1f5f9;overflow:hidden}
        .wrap{display:flex;align-items:\(alignItems);gap:8px;padding:4px;width:100%;height:100%}
        .pane{background:rgba(15,17,23,0.96);border:1px solid rgba(255,255,255,0.11);border-radius:14px;padding:6px;box-shadow:0 16px 38px rgba(0,0,0,0.55);backdrop-filter:blur(20px);-webkit-backdrop-filter:blur(20px);\(paneLayout)}
        .left{width:196px;flex:0 0 196px;max-height:\(maxH)px;overflow-y:auto;display:flex;flex-direction:column;gap:2px}
        .right{flex:1;max-height:\(maxH)px;overflow-y:auto;display:flex;flex-direction:column;gap:2px}
        .pane::-webkit-scrollbar,.left::-webkit-scrollbar,.right::-webkit-scrollbar{width:4px}
        .pane::-webkit-scrollbar-thumb,.left::-webkit-scrollbar-thumb,.right::-webkit-scrollbar-thumb{background:rgba(255,255,255,0.16);border-radius:4px}
        .row{width:100%;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 10px;border-radius:9px;border:none;background:transparent;color:#e2e8f0;font-size:12.5px;font-weight:500;cursor:pointer;text-align:left;transition:background 0.1s ease}
        .row:hover{background:rgba(255,255,255,0.08)}
        .row.\(activeCls){background:#2f7cf6;color:#fff;font-weight:600}
        .sub{display:block;font-size:10.5px;color:#94a3b8;margin-top:1px;font-weight:400}
        .row.\(activeCls) .sub{color:#dbeafe}
        .chk{color:#3b82f6;font-weight:800;font-size:13px;min-width:14px;text-align:right}
        .row.\(activeCls) .chk{color:#fff}
        .sep{height:1px;background:rgba(255,255,255,0.08);margin:4px 6px}
        .hdr,.sublbl{font-size:10.5px;color:#94a3b8;font-weight:700;padding:5px 10px 2px;text-transform:uppercase;letter-spacing:0.05em}
        .trim-row{display:flex;align-items:center;gap:8px;padding:6px 10px}
        .trim-row input{flex:1;accent-color:#3b82f6}
        .trim-val{font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text',sans-serif;font-variant-numeric:tabular-nums;font-size:11.5px;min-width:44px;text-align:right;color:#f8fafc}
        """
    }

    private func sanitizeForJSON(_ value: Any) -> Any {
        if value is NSNull || value is String || value is Bool { return value }
        if let d = value as? Double { return d.isFinite ? d : 0.0 }
        if let f = value as? Float { return f.isFinite ? Double(f) : 0.0 }
        if let n = value as? NSNumber {
            let dv = n.doubleValue
            return dv.isFinite ? n : 0.0
        }
        if let arr = value as? [Any] { return arr.map { sanitizeForJSON($0) } }
        if let dict = value as? [String: Any] { return dict.mapValues { sanitizeForJSON($0) } }
        return String(describing: value)
    }

    private func jsonLiteral(_ obj: Any, fallback: String) -> String {
        let safe = sanitizeForJSON(obj)
        guard JSONSerialization.isValidJSONObject(safe),
              let data = try? JSONSerialization.data(withJSONObject: safe),
              let str = String(data: data, encoding: .utf8) else { return fallback }
        return str
    }

    private func presentFloatingMenuPanel(size: NSSize, xOffset: CGFloat, maxH: Int, isDual: Bool, buildHTML: (String) -> String) {
        if let p = stripMenuPanel, p.isVisible { closeCustomStripMenuPanel(); return }
        let anchor = (stripWindow?.isVisible == true ? stripWindow! : window!)
        let sf = visibleScreenFrame(for: anchor)
        let mouse = NSEvent.mouseLocation
        let px = min(sf.maxX - size.width - 8, max(sf.minX + 8, mouse.x - xOffset))
        let openAbove = (anchor.frame.maxY + 2 + size.height) <= (sf.maxY - 4)
        let py = openAbove ? (anchor.frame.maxY + 2) : max(sf.minY + 4, anchor.frame.minY - size.height - 2)
        let rect = NSRect(origin: NSPoint(x: px, y: py), size: size)

        if stripMenuPanel == nil {
            let panel = NSPanel(contentRect: rect, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
            panel.isOpaque = false
            panel.backgroundColor = .clear
            panel.hasShadow = false
            panel.level = .popUpMenu
            panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
            let cfg = WKWebViewConfiguration()
            cfg.userContentController.add(self, name: "flatlineWindow")
            let wv = WKWebView(frame: NSRect(origin: .zero, size: size), configuration: cfg)
            wv.autoresizingMask = [.width, .height]
            wv.setValue(false, forKey: "drawsBackground")
            panel.contentView = wv
            stripMenuPanel = panel
            stripMenuWebView = wv
        } else {
            stripMenuPanel?.setFrame(rect, display: true)
        }

        let css = floatingMenuCSS(alignItems: openAbove ? "flex-end" : "flex-start", maxH: maxH, isDual: isDual)
        stripMenuWebView?.loadHTMLString(buildHTML(css), baseURL: nil)
        stripMenuPanel?.orderFront(nil)

        stripMenuEventMonitor = NSEvent.addLocalMonitorForEvents(matching: [.leftMouseDown, .rightMouseDown]) { [weak self] evt in
            guard let self = self, let panel = self.stripMenuPanel, panel.isVisible else { return evt }
            if evt.window !== panel { self.closeCustomStripMenuPanel() }
            return evt
        }
        stripMenuGlobalMonitor = NSEvent.addGlobalMonitorForEvents(matching: [.leftMouseDown, .rightMouseDown]) { [weak self] _ in
            guard let self = self, let panel = self.stripMenuPanel, panel.isVisible else { return }
            DispatchQueue.main.async { self.closeCustomStripMenuPanel() }
        }
    }

    private func showCustomStripMenuPanel(payload: [String: Any]) {
        let jsonStr = jsonLiteral(payload, fallback: "{}")
        let catCount = (payload["categories"] as? [[String: Any]])?.filter { ($0["sep"] as? Bool) != true }.count ?? 8
        let sepCount = (payload["categories"] as? [[String: Any]])?.filter { ($0["sep"] as? Bool) == true }.count ?? 1
        let estH = CGFloat(min(440, max(356, catCount * 35 + sepCount * 10 + 36)))
        let anchor = (stripWindow?.isVisible == true ? stripWindow! : window!)
        let clampedH = min(estH, visibleScreenFrame(for: anchor).height - 24)
        presentFloatingMenuPanel(size: NSSize(width: 472, height: clampedH), xOffset: 438, maxH: Int(clampedH) - 10, isDual: true) { css in
            """
            <!doctype html><html><head><meta charset="utf-8"><style>\(css)</style></head><body>
            <div class="wrap"><div class="pane left" id="left"></div><div class="pane right" id="right"></div></div>
            <script>
            const DATA = \(jsonStr);
            let activeCat = (DATA.categories && DATA.categories[0]) ? DATA.categories[0].id : '';
            const post = o => window.webkit.messageHandlers.flatlineWindow.postMessage(o);
            function el(tag, cls, txt) { const d = document.createElement(tag); if (cls) d.className = cls; if (txt != null) d.textContent = txt; return d; }
            function render() {
              const lEl = document.getElementById('left'), rEl = document.getElementById('right');
              lEl.innerHTML = ''; rEl.innerHTML = '';
              (DATA.categories || []).forEach(c => {
                if (c.sep) { lEl.appendChild(el('div', 'sep')); return; }
                const b = el('button', 'row' + (c.id === activeCat ? ' active' : ''));
                b.innerHTML = '<span>' + c.label + '</span><span style="opacity:0.75;font-size:10px">▸</span>';
                b.onmouseenter = () => { if (activeCat !== c.id) { activeCat = c.id; render(); } };
                b.onclick = () => { activeCat = c.id; render(); };
                lEl.appendChild(b);
              });
              const cat = (DATA.categories || []).find(c => c.id === activeCat);
              if (!cat) return;
              (cat.items || []).forEach(it => {
                if (it.sep) { rEl.appendChild(el('div', 'sep')); return; }
                if (it.header) { rEl.appendChild(el('div', 'sublbl', it.header)); return; }
                if (it.slider) {
                  const w = el('div', 'trim-row');
                  if (it.label) { const lb = el('span', '', it.label); lb.style.cssText = 'font-size:11px;color:#cbd5e1;min-width:68px;font-weight:500'; w.appendChild(lb); }
                  const inp = el('input'); inp.type = 'range'; inp.min = it.min; inp.max = it.max; inp.step = it.step; inp.value = it.value;
                  const fmt = v => { const n = Number(v); return it.unit === 'dB' ? (n > 0 ? '+' : '') + n + ' dB' : it.unit === 'x' ? n.toFixed(2) + '×' : it.decimals ? n.toFixed(it.decimals) : String(n); };
                  const val = el('span', 'trim-val', fmt(it.value));
                  inp.oninput = () => { it.value = Number(inp.value); val.textContent = fmt(it.value); post({ action: 'stripMenuSelect', kind: it.kind, id: String(it.value), keepOpen: true }); };
                  w.append(inp, val); rEl.appendChild(w); return;
                }
                const b = el('button', 'row');
                b.innerHTML = '<span>' + it.title + '</span><span class="chk">' + (it.checked ? '✓' : '') + '</span>';
                b.onclick = () => {
                  if (it.radioGroup) (cat.items || []).forEach(x => { if (x.radioGroup === it.radioGroup) x.checked = (x.id === it.id); });
                  else if (it.toggle) it.checked = !it.checked;
                  post({ action: 'stripMenuSelect', kind: it.kind || cat.kind, id: it.id, keepOpen: it.keepOpen !== false });
                  render();
                };
                rEl.appendChild(b);
              });
            }
            document.addEventListener('keydown', e => { if (e.key === 'Escape') post({ action: 'closeCustomStripMenu' }); });
            render();
            </script></body></html>
            """
        }
    }

    private func showCustomProfileMenuPanel(kind: String, items: [[String: Any]]) {
        let itemsJSON = jsonLiteral(items, fallback: "[]")
        let kindJSON = jsonLiteral([kind], fallback: "[\"profile\"]")
        presentFloatingMenuPanel(size: NSSize(width: 304, height: 344), xOffset: 152, maxH: 334, isDual: false) { css in
            """
            <!doctype html><html><head><meta charset="utf-8"><style>\(css)</style></head><body>
            <div class="wrap"><div class="pane" id="list"></div></div>
            <script>
            const ITEMS = \(itemsJSON), KIND = \(kindJSON)[0];
            const post = o => window.webkit.messageHandlers.flatlineWindow.postMessage(o);
            const list = document.getElementById('list');
            ITEMS.forEach(it => {
              const d = document.createElement(it.separator || it.disabled ? 'div' : 'button');
              if (it.separator) { d.className = 'sep'; list.appendChild(d); return; }
              if (it.disabled) { d.className = 'hdr'; d.textContent = it.title || ''; list.appendChild(d); return; }
              d.className = 'row' + (it.checked ? ' selected' : '');
              const sub = it.subtitle ? '<span class="sub">' + it.subtitle + '</span>' : '';
              d.innerHTML = '<span>' + it.title + sub + '</span><span class="chk">' + (it.checked ? '✓' : '') + '</span>';
              d.onclick = () => post({ action: 'stripMenuSelect', kind: KIND, id: it.id || '', keepOpen: false });
              list.appendChild(d);
            });
            document.addEventListener('keydown', e => { if (e.key === 'Escape') post({ action: 'closeCustomStripMenu' }); });
            </script></body></html>
            """
        }
    }

    // MARK: - Native NSMenu Popups

    private func buildNativeMenu(title: String, kind: String, items: [[String: Any]]) -> NSMenu {
        let menu = NSMenu(title: title)
        menu.autoenablesItems = false
        for raw in items {
            if (raw["separator"] as? Bool) == true { menu.addItem(.separator()); continue }
            let itemTitle = (raw["title"] as? String) ?? ""
            let subtitle = (raw["subtitle"] as? String) ?? ""
            let disabled = (raw["disabled"] as? Bool) ?? false
            let subItems = raw["submenu"] as? [[String: Any]]
            let hasSub = !(subItems ?? []).isEmpty
            let mi = makeMenuItem(
                itemTitle,
                action: (disabled || hasSub) ? nil : #selector(handleNativePopupClick(_:)),
                state: (raw["checked"] as? Bool) == true ? .on : .off,
                enabled: !disabled || hasSub,
                target: (disabled || hasSub) ? nil : self,
                repObj: ["kind": kind, "id": (raw["id"] as? String) ?? ""]
            )
            if !subtitle.isEmpty {
                let attr = NSMutableAttributedString(string: itemTitle, attributes: [
                    .font: NSFont.systemFont(ofSize: 12.5, weight: disabled ? .semibold : .medium),
                    .foregroundColor: disabled ? NSColor.secondaryLabelColor : NSColor.labelColor,
                ])
                attr.append(NSAttributedString(string: "\n" + subtitle, attributes: [
                    .font: NSFont.systemFont(ofSize: 10.5, weight: .regular),
                    .foregroundColor: NSColor.secondaryLabelColor,
                ]))
                mi.attributedTitle = attr
            }
            if let children = subItems, !children.isEmpty {
                mi.submenu = buildNativeMenu(title: itemTitle, kind: (raw["subKind"] as? String) ?? kind, items: children)
            }
            menu.addItem(mi)
        }
        return menu
    }

    @objc private func handleNativePopupClick(_ sender: NSMenuItem) {
        guard let info = sender.representedObject as? [String: String],
              let kind = info["kind"], let id = info["id"] else { return }
        dispatchPopupSelect(kind: kind, id: id, preferStrip: false)
    }

    @objc private func openManualPDF() {
        let fm = FileManager.default
        if let resPath = Bundle.main.path(forResource: "DSP_Industrial_Manual", ofType: "pdf"),
           fm.fileExists(atPath: resPath) {
            NSWorkspace.shared.open(URL(fileURLWithPath: resPath))
            return
        }
        if let rp = Bundle.main.resourcePath {
            let backendPDF = (rp as NSString).appendingPathComponent("backend/DSP_Industrial_Manual.pdf")
            if fm.fileExists(atPath: backendPDF) {
                NSWorkspace.shared.open(URL(fileURLWithPath: backendPDF))
                return
            }
        }
        if let url = URL(string: "https://flatline-audio.github.io/DSP_Industrial_Manual.pdf") {
            NSWorkspace.shared.open(url)
        }
    }

    @objc private func showAbout() {
        let alert = NSAlert()
        alert.messageText = "FlatLine Pro v\(appVersion)"
        alert.informativeText = "Flatten any headphone, simulate any reference, and sculpt every frequency with uncompressed studio precision.\n\nby DHI"
        alert.addButton(withTitle: "OK")
        alert.runModal()
    }

    // MARK: - WKUIDelegate / WKNavigationDelegate / WKDownloadDelegate

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        if webView === self.webView {
            webView.evaluateJavaScript("window.__onStripWindowVisibility && window.__onStripWindowVisibility(\(isStripMode ? "true" : "false"));", completionHandler: nil)
            notifyOutputDeviceChanged(defaultOutputDeviceID(), isSwitch: false)
        } else if webView === notchWebView {
            let cur = readCurrentSystemVolume()
            let pct = Int(round(cur.scalar * 100))
            lastReportedVolPct = pct
            lastReportedMuted = cur.muted
            webView.evaluateJavaScript("window.__onSystemVolumeChange && window.__onSystemVolumeChange(\(pct), \(cur.muted ? "true" : "false"), false);", completionHandler: nil)
            webView.evaluateJavaScript("window.__onMainWindowVisibility && window.__onMainWindowVisibility(\(window.isVisible ? "true" : "false"));", completionHandler: nil)
            webView.evaluateJavaScript("window.__onStripWindowVisibility && window.__onStripWindowVisibility(\(isStripMode ? "true" : "false"));", completionHandler: nil)
        }
    }

    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.canChooseFiles = true
        panel.canChooseDirectories = false
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.beginSheetModal(for: window) { completionHandler($0 == .OK ? panel.urls : nil) }
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, preferences: WKWebpagePreferences, decisionHandler: @escaping (WKNavigationActionPolicy, WKWebpagePreferences) -> Void) {
        decisionHandler(navigationAction.shouldPerformDownload ? .download : .allow, preferences)
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        let downloads = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask).first!
        var dest = downloads.appendingPathComponent(suggestedFilename)
        if FileManager.default.fileExists(atPath: dest.path) {
            dest = downloads.appendingPathComponent("\(Int(Date().timeIntervalSince1970))_\(suggestedFilename)")
        }
        completionHandler(dest)
    }
}

let app = NSApplication.shared
app.setActivationPolicy(.regular)
let delegate = FlatLineAppDelegate()
app.delegate = delegate
app.run()
