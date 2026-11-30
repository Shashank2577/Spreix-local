#!/usr/bin/env node
/**
 * Evaluate JavaScript inside a running WebView / Electron renderer over the Chrome DevTools Protocol.
 *   Android:  adb forward tcp:9444 localabstract:webview_devtools_remote_<pid>
 *   Electron: electron . --remote-debugging-port=9444
 *   node scripts/dev/cdp.mjs 9444 'document.title'
 * The target list is parsed leniently (a WebView's page title can contain control characters that break JSON.parse).
 */
const [, , port, expression] = process.argv;
if (!port || !expression) { console.error("usage: cdp.mjs <port> '<expression>'"); process.exit(2); }

const list = await (await fetch(`http://localhost:${port}/json`)).text();
const ws = [...list.matchAll(/"webSocketDebuggerUrl":\s*"([^"]+)"/g)].map((m) => m[1])[0];
if (!ws) { console.error('no debuggable page found'); process.exit(1); }

const socket = new WebSocket(ws);
await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
let id = 0;
const pending = new Map();
socket.onmessage = (m) => { const d = JSON.parse(m.data); pending.get(d.id)?.(d); };
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); socket.send(JSON.stringify({ id: i, method, params })); });

const res = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
const out = res.result?.exceptionDetails ? { error: res.result.exceptionDetails.exception?.description ?? res.result.exceptionDetails.text } : res.result?.result?.value;
console.log(typeof out === 'string' ? out : JSON.stringify(out, null, 1));
socket.close();
process.exit(res.result?.exceptionDetails ? 1 : 0);
