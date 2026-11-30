import { describe, expect, it } from 'vitest'
import { acceptCleanup, cleanupPrompt, tidy } from '../src/main/dictation/clean'
import { insertText, pasteCommands } from '../src/main/dictation/insert'
import { acceleratorOf, shortcutKeys } from '../src/renderer/src/components/DictationSettings'

describe('the quick tidy', () => {
  it('takes out fillers and repeats, capitalises, and ends the sentence', () => {
    expect(tidy(' um so I think we we should uh ship it on friday')).toBe('So I think we should ship it on friday.')
  })
  it("drops whisper's sound tags and fixes a lone i", () => {
    expect(tidy('[BLANK_AUDIO] i think i\'m done (coughs)')).toBe("I think I'm done.")
  })
  it('keeps a question mark, and capitalises each sentence', () => {
    expect(tidy('can you send it? thanks')).toBe('Can you send it? Thanks.')
  })
  it('is empty for nothing but fillers', () => {
    expect(tidy('um uh hmm')).toBe('')
  })
})

describe('the model cleanup', () => {
  const raw = 'um so I think we should uh ship the dictation feature on friday and tell the team'
  it('asks for the words as written, with the terms to spell, between markers', () => {
    const p = cleanupPrompt(raw, ['Spreix', 'Kokoro'])
    expect(p).toContain('Spell these names and terms exactly like this: Spreix, Kokoro.')
    expect(p.endsWith(`<<<\n${raw}\n>>>`)).toBe(true)
  })
  it('takes a clean version of what was said, without a preface or quotes', () => {
    expect(acceptCleanup(raw, 'Here is the cleaned text:\n"I think we should ship the dictation feature on Friday and tell the team."'))
      .toBe('I think we should ship the dictation feature on Friday and tell the team.')
  })
  it('refuses an answer instead of a cleanup, or one far longer or shorter', () => {
    expect(acceptCleanup(raw, 'Sounds like a great plan! Shipping on Friday gives you the weekend to monitor feedback from customers and fix bugs.')).toBeNull()
    expect(acceptCleanup(raw, 'Ship it.')).toBeNull()
    expect(acceptCleanup(raw, '')).toBeNull()
  })
})

describe('typing into the app in front', () => {
  it('pastes with the right keystroke on each system', () => {
    expect(pasteCommands('darwin', {})[0][0]).toBe('osascript')
    expect(pasteCommands('win32', {})[0][0]).toBe('powershell.exe')
    expect(pasteCommands('linux', {})[0]).toEqual(['xdotool', ['key', '--clearmodifiers', 'ctrl+v']])
    expect(pasteCommands('linux', { XDG_SESSION_TYPE: 'wayland' })[0][0]).toBe('wtype')
  })
  it('puts the text on the clipboard, pastes, then gives the clipboard back', async () => {
    let clip = 'what I had copied'
    const ran: string[] = []
    const ok = await insertText('Hello there.', { clipboard: { readText: () => clip, writeText: (t) => { clip = t } }, platform: 'linux', env: {},
      run: async (cmd) => { ran.push(`${cmd}:${clip}`) }, wait: async () => {} })
    expect(ok).toBe(true)
    expect(ran).toEqual(['xdotool:Hello there.'])
    expect(clip).toBe('what I had copied')
  })
  it('leaves the text on the clipboard when nothing can paste', async () => {
    let clip = ''
    const ok = await insertText('Hi.', { clipboard: { readText: () => clip, writeText: (t) => { clip = t } }, platform: 'linux', env: {}, run: async () => { throw new Error('missing') }, wait: async () => {} })
    expect(ok).toBe(false)
    expect(clip).toBe('Hi.')
  })
})

describe('the shortcut', () => {
  it('reads a key press as an accelerator, and needs a modifier', () => {
    const press = (o: Partial<Parameters<typeof acceleratorOf>[0]>) => acceleratorOf({ key: '', code: '', ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...o })
    expect(press({ key: ' ', code: 'Space', ctrlKey: true, altKey: true })).toBe('Control+Alt+Space')
    expect(press({ key: 'd', code: 'KeyD', metaKey: true, shiftKey: true })).toBe('Command+Shift+D')
    expect(press({ key: 'd', code: 'KeyD' })).toBeNull()
    expect(press({ key: 'Control', code: 'ControlLeft', ctrlKey: true })).toBeNull()
  })
  it('shows the keys the way each system names them', () => {
    expect(shortcutKeys('Control+Alt+Space', false)).toEqual(['Ctrl', 'Alt', 'Space'])
    expect(shortcutKeys('Alt+Space', true)).toEqual(['⌥', 'Space'])
  })
})
