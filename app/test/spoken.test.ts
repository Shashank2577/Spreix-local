import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { spokenOf, whisperLanguage } from '../src/shared/spoken'
import { loadSettings, spokenSetting, updateSettings } from '../src/main/settings'

describe('the spoken language setting', () => {
  it('is Hindi, English and more (Multi-language) unless English only was picked', () => {
    expect(spokenOf(undefined)).toBe('multi')
    expect(spokenOf('en')).toBe('en')
    expect(spokenOf('multi')).toBe('multi')
    expect(spokenOf('klingon')).toBe('multi')
    expect(spokenSetting({})).toBe('multi')
    expect(spokenSetting({ spoken: 'multi' })).toBe('multi')
  })
  it('Multi-language is the default, so only English only is written down', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'spreix-spoken-')), 'settings.json')
    updateSettings(file, { spoken: 'en' })
    expect(loadSettings(file).spoken).toBe('en')
    updateSettings(file, { spoken: undefined })
    expect(JSON.parse(readFileSync(file, 'utf8'))).not.toHaveProperty('spoken')
  })
  it('whisper is told English for English only, and left to detect for Multi-language', () => {
    expect(whisperLanguage('en')).toBe('en')
    expect(whisperLanguage('multi')).toBeUndefined()
  })
})
