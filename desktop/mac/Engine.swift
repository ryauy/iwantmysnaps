import CryptoKit
import Foundation
import Darwin

enum AppError: LocalizedError {
    case message(String)
    var errorDescription: String? {
        switch self { case .message(let text): return text }
    }
}

@MainActor
final class Engine {
    private let child = Process()
    private let lifetime = Pipe()
    private let token = UUID().uuidString + UUID().uuidString
    private let work = FileManager.default.temporaryDirectory
        .appendingPathComponent("iwantmysnaps-" + UUID().uuidString, isDirectory: true)
    private let session: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.httpCookieStorage = nil
        config.urlCache = nil
        config.connectionProxyDictionary = [:]
        return URLSession(configuration: config)
    }()
    private(set) var origin: URL!
    private var stopping = false

    // Don't assume port 3000 is free. A second process can claim the port
    // between bind and launch, so require proof from our own child as well.
    private func freePort() throws -> Int {
        let socket = Darwin.socket(AF_INET, SOCK_STREAM, 0)
        guard socket >= 0 else { throw POSIXError(.ENOTSOCK) }
        defer { close(socket) }
        var addr = sockaddr_in()
        addr.sin_len = UInt8(MemoryLayout<sockaddr_in>.size)
        addr.sin_family = sa_family_t(AF_INET)
        addr.sin_addr.s_addr = inet_addr("127.0.0.1")
        var len = socklen_t(addr.sin_len)
        let bound = withUnsafeMutablePointer(to: &addr) { p in
            p.withMemoryRebound(to: sockaddr.self, capacity: 1) {
                Darwin.bind(socket, $0, len) == 0 && getsockname(socket, $0, &len) == 0
            }
        }
        guard bound else { throw POSIXError(.EADDRNOTAVAIL) }
        return Int(UInt16(bigEndian: addr.sin_port))
    }

    func start(unexpectedExit: @escaping @MainActor () -> Void) async throws -> HTTPCookie {
        let port = try freePort()
        origin = URL(string: "http://127.0.0.1:\(port)/")!
        let bin = Bundle.main.bundleURL.appendingPathComponent("Contents/Helpers")
        let web = Bundle.main.resourceURL!.appendingPathComponent("web")
        let metadata = Bundle.main.resourceURL!.appendingPathComponent("exiftool/bin/exiftool")
        try FileManager.default.createDirectory(at: work, withIntermediateDirectories: false,
                                                 attributes: [.posixPermissions: 0o700])
        child.executableURL = bin.appendingPathComponent("node")
        child.arguments = ["--import", "./lifetime.mjs", "server.js"]
        child.currentDirectoryURL = web
        child.environment = [
            "PATH": "/usr/bin:/bin:/usr/sbin:/sbin", "LANG": "en_US.UTF-8",
            "HOME": work.path, "TMPDIR": work.path, "HOSTNAME": "127.0.0.1",
            "PORT": String(port), "NODE_ENV": "production", "NEXT_TELEMETRY_DISABLED": "1",
            "IWANT_DESKTOP_TOKEN": token, "IWANT_EXIFTOOL_PATH": metadata.path,
            "IWANT_STATS_DIR": FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)
                .first?.appendingPathComponent("iwantmysnaps", isDirectory: true).path ?? "",
            "FFMPEG_PATH": bin.appendingPathComponent("ffmpeg").path,
            "FFPROBE_PATH": bin.appendingPathComponent("ffprobe").path,
        ]
        child.standardInput = lifetime
        child.standardOutput = FileHandle.nullDevice
        child.standardError = FileHandle.nullDevice
        child.terminationHandler = { [weak self] _ in
            Task { @MainActor in
                if let self, !self.stopping { unexpectedExit() }
            }
        }
        try child.run()

        let proof = SHA256.hash(data: Data(token.utf8)).map { String(format: "%02x", $0) }.joined()
        let request = URLRequest(url: origin.appendingPathComponent("api/desktop"), timeoutInterval: 1)
        let deadline = ContinuousClock.now + .seconds(20)
        while child.isRunning && ContinuousClock.now < deadline {
            if let (data, _) = try? await session.data(for: request), data == Data(proof.utf8) {
                guard let cookie = HTTPCookie(properties: [
                    .name: "iwant", .value: token, .path: "/", .domain: "127.0.0.1",
                    .discard: "TRUE", .sameSitePolicy: "Strict", .init("HttpOnly"): "TRUE"
                ]) else { throw AppError.message("Could not open the private session.") }
                return cookie
            }
            try await Task.sleep(for: .milliseconds(85))
        }
        throw AppError.message("The local processor didn’t start. Reopen the app to try again.")
    }

    func select(_ url: URL, for id: String) throws {
        let fm = FileManager.default
        let destination = url.resolvingSymlinksInPath()
        let folder = work.appendingPathComponent("exportsnaps").appendingPathComponent(id)
        guard fm.fileExists(atPath: folder.appendingPathComponent("memories.json").path),
              fm.isWritableFile(atPath: destination.path),
              !destination.path.hasPrefix(work.resolvingSymlinksInPath().path) else {
            throw AppError.message("Choose a folder where you can save files.")
        }
        try Data(destination.path.utf8).write(to: folder.appendingPathComponent("destination"), options: .atomic)
    }

    func saveZip(for id: String, to url: URL) async throws {
        var request = URLRequest(url: URL(string: "api/download?sessionId=" + id, relativeTo: origin)!)
        request.setValue("iwant=" + token, forHTTPHeaderField: "Cookie")
        let (file, response) = try await session.download(for: request)
        defer { try? FileManager.default.removeItem(at: file) }
        guard (response as? HTTPURLResponse)?.statusCode == 200, response.mimeType == "application/zip" else {
            throw AppError.message("No ZIP is available. Keep the original export and try again.")
        }
        try await Task.detached(priority: .userInitiated) {
            // The destination might be an external disk. Finish the copy there
            // before replacing any ZIP the user explicitly chose to overwrite.
            let fm = FileManager.default
            let staging = try fm.url(for: .itemReplacementDirectory, in: .userDomainMask,
                                     appropriateFor: url, create: true)
            defer { try? fm.removeItem(at: staging) }
            let zip = staging.appendingPathComponent("memories.zip")
            try fm.moveItem(at: file, to: zip)
            if fm.fileExists(atPath: url.path) {
                _ = try fm.replaceItemAt(url, withItemAt: zip)
            } else {
                try fm.moveItem(at: zip, to: url)
            }
        }.value
    }

    func stop() {
        guard !stopping else { return }
        stopping = true
        session.invalidateAndCancel()
        if child.isRunning {
            let pid = child.processIdentifier
            if getpgid(pid) == pid { kill(-pid, SIGTERM) } else { child.terminate() }
            try? lifetime.fileHandleForWriting.close()
            for _ in 0..<40 where child.isRunning { usleep(20_000) }
            if child.isRunning { kill(pid, SIGKILL) }
        }
        try? FileManager.default.removeItem(at: work)
    }
}
