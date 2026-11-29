// spreix-mcp: what an AI app on this Mac (Claude, Cursor, …) starts to read Spreix Local's meetings over MCP.
// It only passes messages: the AI app's stdin to Spreix Local's socket in the profile folder, and Spreix Local's answers to stdout.
// The MCP server itself is in the app (src/main/mcp). Spreix Local not open: it is opened in the background first, unless
// the person quit it themselves (#147).
import Foundation

setvbuf(stdout, nil, _IONBF, 0)
func fail(_ s: String) -> Never { FileHandle.standardError.write((s + "\n").data(using: .utf8)!); exit(1) }

let env = ProcessInfo.processInfo.environment
let profile = env["SPREIX_USER_DATA"] ?? (NSHomeDirectory() + "/Library/Application Support/Spreix Local")
let path = profile + "/mcp.sock"
/// Spreix Local leaves this in the profile when the person quits it, and removes it when they open it again (#147)
let quitMarker = profile + "/" + "quit-by-user"

func connectOnce() -> Int32? {
  let fd = socket(AF_UNIX, SOCK_STREAM, 0)
  if fd < 0 { return nil }
  var addr = sockaddr_un()
  addr.sun_family = sa_family_t(AF_UNIX)
  let bytes = Array(path.utf8)
  guard bytes.count < MemoryLayout.size(ofValue: addr.sun_path) else { fail("Spreix Local's folder path is too long for its connection.") }
  withUnsafeMutableBytes(of: &addr.sun_path) { buf in for (i, b) in bytes.enumerated() { buf[i] = b }; buf[bytes.count] = 0 }
  let ok = withUnsafePointer(to: &addr) { $0.withMemoryRebound(to: sockaddr.self, capacity: 1) { connect(fd, $0, socklen_t(MemoryLayout<sockaddr_un>.size)) } }
  if ok == 0 { return fd }
  close(fd); return nil
}

var fd = connectOnce()
if fd == nil && env["SPREIX_MCP_NO_LAUNCH"] == nil {
  // the person quit Spreix Local: an AI app doesn't bring it back until they open it themselves (#147)
  if FileManager.default.fileExists(atPath: quitMarker) { fail("Spreix Local is closed. Open Spreix Local to use your meetings.") }
  // -g: in the background, so starting a chat never pulls Spreix Local in front; --hidden: and Spreix Local opens no window (#54)
  // --started-by=ai-app: and it watches for no calls until the person opens it (#147)
  let open = Process()
  open.executableURL = URL(fileURLWithPath: "/usr/bin/open")
  open.arguments = ["-g", "-b", "com.spreix.local", "--args", "--hidden", "--started-by=ai-app"]
  try? open.run(); open.waitUntilExit()
  for _ in 0..<60 { if let f = connectOnce() { fd = f; break }; usleep(500_000) }
}
guard let sock = fd else { fail("Spreix Local isn't running, and it couldn't be opened. Open Spreix Local, then try again.") }

// Spreix Local's answers → stdout; when Spreix Local goes away, so does this
Thread.detachNewThread {
  var buf = [UInt8](repeating: 0, count: 65536)
  while true {
    let n = read(sock, &buf, buf.count)
    if n <= 0 { exit(0) }
    var off = 0
    while off < n { let w = buf.withUnsafeBufferPointer { write(1, $0.baseAddress! + off, n - off) }; if w <= 0 { exit(0) }; off += w }
  }
}
// the AI app's messages → Spreix Local; the app closing stdin ends the session
var buf = [UInt8](repeating: 0, count: 65536)
while true {
  let n = read(0, &buf, buf.count)
  if n <= 0 { shutdown(sock, SHUT_WR); usleep(200_000); exit(0) }
  var off = 0
  while off < n { let w = buf.withUnsafeBufferPointer { write(sock, $0.baseAddress! + off, n - off) }; if w <= 0 { exit(0) }; off += w }
}
