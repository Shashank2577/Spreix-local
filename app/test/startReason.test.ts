import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { AI_APP_ARG, startArgs, startReason } from '../src/main/startReason'

const env = {}

describe('why Spreix Local started (#147)', () => {
  it('is an AI app when its spreix-mcp says so', () => {
    expect(startReason({ argv: ['Spreix Local.exe', '--hidden', AI_APP_ARG], env })).toBe('ai-app')
    expect(startReason({ argv: ['Spreix Local'], env: { SPREIX_STARTED_BY: 'ai-app' } })).toBe('ai-app')
  })
  it('is an AI app when an older spreix-mcp started it with only --hidden (Linux can see the parent)', () => {
    expect(startReason({ argv: ['spreix', '--hidden'], env, parent: 'spreix-mcp' })).toBe('ai-app')
    expect(startReason({ argv: ['Spreix Local.exe', '--hidden'], env, parent: 'spreix-mcp.exe' })).toBe('ai-app')
  })
  it('is login for the login item (--hidden on Windows and Linux, the Mac says so itself)', () => {
    expect(startReason({ argv: ['Spreix Local.exe', '--hidden'], env })).toBe('login')
    expect(startReason({ argv: ['Spreix Local'], env, openedAtLogin: true })).toBe('login')
    expect(startReason({ argv: ['spreix', '--hidden'], env, parent: 'systemd' })).toBe('login')
  })
  it('is an update when the installer opens it again', () => {
    expect(startReason({ argv: ['Spreix Local.exe', '--updated'], env })).toBe('update')
  })
  it('is the person otherwise (a shortcut, the Start menu, a notification clicked after quitting)', () => {
    expect(startReason({ argv: ['Spreix Local.exe'], env })).toBe('user')
    expect(startReason({ argv: ['Spreix Local.exe', '--allow-file-access-from-files'], env })).toBe('user')
  })
  it('logs the switches it was given, never a path', () => {
    expect(startArgs(['C:\\Users\\sam\\AppData\\Local\\Programs\\spreix\\Spreix Local.exe', '--hidden', AI_APP_ARG, 'C:\\Users\\sam\\file.txt', '--x=/home/sam/a'])).toBe(`--hidden ${AI_APP_ARG} --x`)
    expect(startArgs(['Spreix Local'])).toBe('none')
  })
  it('is what both spreix-mcp helpers pass when they start Spreix Local', () => {
    for (const f of ['native/spreix-mcp-relay/src/main.rs', 'native/spreix-mcp/main.swift']) expect(readFileSync(join(__dirname, '..', f), 'utf8')).toContain(`"${AI_APP_ARG}"`)
  })
})
