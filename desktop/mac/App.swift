import AppKit
import UniformTypeIdentifiers
import WebKit

@main @MainActor
final class App: NSObject, NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate,
                 WKUIDelegate, WKScriptMessageHandlerWithReply {
    private let engine = Engine()
    private var window: NSWindow!
    private var web: WKWebView!
    private var selected: (id: String, folder: URL)?
    private var protectedSession: String?
    private var saving = false
    private var failed = false

    static func main() {
        let app = NSApplication.shared
        let delegate = App()
        app.setActivationPolicy(.regular)
        app.delegate = delegate
        withExtendedLifetime(delegate) { app.run() }
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        installMenu()
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "iwantmysnaps")
        web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = self
        web.uiDelegate = self

        let visible = NSScreen.main?.visibleFrame.size ?? NSSize(width: 960, height: 900)
        let size = NSSize(width: min(960, visible.width - 40), height: min(960, visible.height - 68))
        window = NSWindow(contentRect: NSRect(origin: .zero, size: size),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable],
                          backing: .buffered, defer: false)
        window.title = "iwantmysnaps"
        window.isReleasedWhenClosed = false
        window.contentMinSize = NSSize(width: 420, height: 410)
        window.delegate = self
        window.center()
        window.setFrameAutosaveName("Restore")
        let spinner = NSProgressIndicator()
        spinner.style = .spinning
        spinner.sizeToFit()
        spinner.frame.origin = NSPoint(x: (size.width - spinner.frame.width) / 2,
                                       y: (size.height - spinner.frame.height) / 2)
        spinner.autoresizingMask = [.minXMargin, .maxXMargin, .minYMargin, .maxYMargin]
        window.contentView?.addSubview(spinner)
        spinner.startAnimation(nil)
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        Task { [self] in
            do {
                let cookie = try await engine.start { [weak self] in
                    self?.fail("The local processor stopped. Reopen the app and select the original export again.")
                }
                await web.configuration.websiteDataStore.httpCookieStore.setCookie(cookie)
                web.load(URLRequest(url: engine.origin))
            } catch { fail(error.localizedDescription) }
        }
    }

    private func installMenu() {
        let bar = NSMenu()
        func submenu(_ name: String) -> NSMenu {
            let menu = NSMenu(title: name)
            bar.addItem(withTitle: name, action: nil, keyEquivalent: "").submenu = menu
            return menu
        }
        let app = submenu("iwantmysnaps")
        app.addItem(withTitle: "About iwantmysnaps", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        app.addItem(.separator())
        app.addItem(withTitle: "Hide iwantmysnaps", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        app.addItem(withTitle: "Quit iwantmysnaps", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        let edit = submenu("Edit")
        for (name, key) in [("Cut", "x"), ("Copy", "c"), ("Paste", "v"), ("Select All", "a")] {
            let selector = name == "Select All" ? "selectAll:" : name.lowercased() + ":"
            edit.addItem(withTitle: name, action: NSSelectorFromString(selector), keyEquivalent: key)
        }
        let win = submenu("Window")
        win.addItem(withTitle: "Minimize", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        win.addItem(withTitle: "Close", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        NSApp.windowsMenu = win
        NSApp.mainMenu = bar
    }

    private func fail(_ text: String) {
        guard !failed else { return }
        failed = true
        let alert = NSAlert()
        alert.messageText = "Couldn’t continue the export"
        alert.informativeText = text
        alert.addButton(withTitle: "Quit")
        alert.runModal()
        NSApp.terminate(nil)
    }

    func windowShouldClose(_ sender: NSWindow) -> Bool {
        NSApp.terminate(nil)
        return false
    }

    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        if failed { return .terminateNow }
        if saving || window?.attachedSheet != nil {
            NSSound.beep()
            return .terminateCancel
        }
        if protectedSession != nil {
            let alert = NSAlert()
            alert.messageText = "Quit this export?"
            alert.informativeText = "You’ll lose any results you haven’t saved. Your original export and saved files will stay on your computer."
            alert.addButton(withTitle: "Keep Open")
            alert.addButton(withTitle: "Quit")
            if alert.runModal() != .alertSecondButtonReturn { return .terminateCancel }
        }
        return .terminateNow
    }

    func applicationWillTerminate(_ notification: Notification) {
        web?.stopLoading()
        engine.stop()
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        window.contentView = web
        window.makeFirstResponder(web)
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if (error as NSError).code != NSURLErrorCancelled { fail("Reopen the app to reconnect to the local processor.") }
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        fail("The window stopped responding. Your saved files are still in the selected folder.")
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let url = action.request.url
        if url == engine.origin && action.targetFrame?.isMainFrame == true {
            decisionHandler(.allow)
            return
        }
        decisionHandler(.cancel)
        if let url, action.navigationType == .linkActivated,
           ["https://accounts.snapchat.com/", "https://accounts.snapchat.com",
            "https://github.com/ryauy"].contains(url.absoluteString) {
            NSWorkspace.shared.open(url)
        }
    }

    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        guard frame.isMainFrame else { completionHandler(nil); return }
        let panel = NSOpenPanel()
        panel.allowedContentTypes = [.zip, .json, .html]
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.message = "Select all ZIP parts from one Snapchat export together."
        panel.beginSheetModal(for: window) { response in
            completionHandler(response == .OK ? panel.urls : nil)
        }
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let alert = NSAlert()
        alert.messageText = message
        alert.addButton(withTitle: "Cancel")
        alert.addButton(withTitle: "Continue")
        alert.beginSheetModal(for: window) { completionHandler($0 == .alertSecondButtonReturn) }
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let alert = NSAlert()
        alert.messageText = message
        alert.beginSheetModal(for: window) { _ in completionHandler() }
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        let source = message.frameInfo.securityOrigin
        guard message.webView === web, message.frameInfo.isMainFrame, source.protocol == "http",
              source.host == engine.origin.host, source.port == engine.origin.port,
              let body = message.body as? [String: String], let action = body["action"],
              let id = body["sessionId"], UUID(uuidString: id) != nil else {
            replyHandler(nil, "Invalid session.")
            return
        }
        Task {
            do { replyHandler(try await handle(action, id: id) ?? NSNull(), nil) }
            catch { replyHandler(nil, error.localizedDescription) }
        }
    }

    private func handle(_ action: String, id: String) async throws -> Any? {
        switch action {
        case "protect":
            protectedSession = id
        case "release":
            if protectedSession == id { protectedSession = nil }
        case "chooseFolder":
            let panel = NSOpenPanel()
            panel.message = "Choose where to save your memories."
            panel.prompt = "Choose Folder"
            panel.canChooseFiles = false
            panel.canChooseDirectories = true
            panel.canCreateDirectories = true
            panel.directoryURL = selected?.folder ?? FileManager.default.urls(for: .picturesDirectory, in: .userDomainMask).first
            guard await panel.beginSheetModal(for: window) == .OK, let url = panel.url else { return nil }
            try engine.select(url, for: id)
            selected = (id, url)
            return FileManager.default.displayName(atPath: url.path)
        case "showFolder":
            guard let selected, selected.id == id,
                  NSWorkspace.shared.selectFile(nil, inFileViewerRootedAtPath: selected.folder.path) else {
                throw AppError.message("Could not open the selected folder.")
            }
        case "saveZip":
            guard !saving else { return nil }
            saving = true
            defer { saving = false }
            let panel = NSSavePanel()
            panel.nameFieldStringValue = "Snapchat Memories.zip"
            panel.allowedContentTypes = [.zip]
            panel.canCreateDirectories = true
            guard await panel.beginSheetModal(for: window) == .OK, let url = panel.url else { return nil }
            try await engine.saveZip(for: id, to: url)
            return url.lastPathComponent
        default:
            throw AppError.message("Unknown action.")
        }
        return nil
    }
}
