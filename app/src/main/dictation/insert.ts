import { execFile } from 'node:child_process'

/**
 * Typing the text into the app in front: it goes on the clipboard, the system's paste keystroke is sent to that app,
 * and the person's own clipboard is put back a moment later. Pasting keeps accents, emoji and every keyboard layout
 * right, where typing key by key does not.
 *
 * Mac: System Events (Accessibility must be allowed for Spreix Local). Windows: SendKeys from PowerShell.
 * Linux: xdotool on X11, wtype or ydotool on Wayland. Where none works, the text stays on the clipboard and the person
 * is told to paste it.
 */

export type Clipboard = { readText(): string | Promise<string>; writeText(text: string): void | Promise<void> }
export type Run = (cmd: string, args: string[]) => Promise<void>

export const run: Run = (cmd, args) => new Promise((resolve, reject) => {
  execFile(cmd, args, { timeout: 5000, windowsHide: true }, (e) => (e ? reject(e) : resolve()))
})

/** the commands that press paste, tried in order; the first that runs is used */
export function pasteCommands(platform: string, env: NodeJS.ProcessEnv): Array<[string, string[]]> {
  if (platform === 'darwin') return [['osascript', ['-e', 'tell application "System Events" to keystroke "v" using command down']]]
  if (platform === 'win32') return [['powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', "$w = New-Object -ComObject WScript.Shell; $w.SendKeys('^v')"]]]
  const wayland = env.XDG_SESSION_TYPE === 'wayland' || !!env.WAYLAND_DISPLAY
  const x11: Array<[string, string[]]> = [['xdotool', ['key', '--clearmodifiers', 'ctrl+v']]]
  const way: Array<[string, string[]]> = [['wtype', ['-M', 'ctrl', 'v', '-m', 'ctrl']], ['ydotool', ['key', '29:1', '47:1', '47:0', '29:0']]]
  return wayland ? [...way, ...x11] : [...x11, ...way]
}

/** the app in front, by name, for the history (Linux and Mac; null where it can't be told) */
export async function frontApp(platform: string, exec: (cmd: string, args: string[]) => Promise<string>): Promise<string | null> {
  try {
    if (platform === 'linux') return (await exec('xdotool', ['getactivewindow', 'getwindowname'])).trim() || null
    if (platform === 'darwin') return (await exec('osascript', ['-e', 'tell application "System Events" to get name of first process whose frontmost is true'])).trim() || null
  } catch { /* not known */ }
  return null
}

export async function insertText(text: string, o: { clipboard: Clipboard; platform?: string; env?: NodeJS.ProcessEnv; run?: Run; restoreMs?: number; wait?: (ms: number) => Promise<void> }): Promise<boolean> {
  const platform = o.platform ?? process.platform
  const exec = o.run ?? run
  const wait = o.wait ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)))
  let before: string | null = null
  try { before = await o.clipboard.readText() } catch { /* nothing readable */ }
  await o.clipboard.writeText(text)
  // the shortcut's own keys may still be held: give them a moment to come up
  await wait(120)
  for (const [cmd, args] of pasteCommands(platform, o.env ?? process.env)) {
    try {
      await exec(cmd, args)
      // the app reads the clipboard as it pastes: only then is the person's own put back
      await wait(o.restoreMs ?? 400)
      if (before !== null && (await o.clipboard.readText()) === text) await o.clipboard.writeText(before)
      return true
    } catch { /* the next one */ }
  }
  return false
}
