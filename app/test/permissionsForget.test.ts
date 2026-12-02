import { describe, expect, it } from 'vitest'
import { createPermissions } from '../src/main/permissions'

const make = (o: { granted: () => boolean; forget?: (s: string) => Promise<void> }) => {
  const calls: string[] = []
  const opened: string[] = []
  const p = createPermissions({
    helper: async (a) => { calls.push(a[0]); return a[0] === 'permissions' ? { mic: o.granted() ? 'authorized' : 'denied', systemAudio: 1, calendar: 'unknown', accessibility: false } : null },
    notifications: () => 'unknown', askNotifications: async () => 'unknown', open: (u) => opened.push(u), ...(o.forget ? { forget: o.forget } : {}),
  })
  return { p, calls, opened }
}

describe("a version with no Apple certificate is a new app to the Mac: the earlier version's answer is stale", () => {
  it('forgets the stale answer and asks again; granted there, System Settings is not opened', async () => {
    let granted = false
    const forgot: string[] = []
    const { p, calls, opened } = make({ granted: () => granted, forget: async (s) => { forgot.push(s); granted = true } })
    await p.openSettings('mic')
    expect(forgot).toEqual(['Microphone'])
    expect(calls).toContain('mic-auth')
    expect(opened).toEqual([])
  })
  it('still refused after asking: System Settings opens', async () => {
    const forgot: string[] = []
    const { p, opened } = make({ granted: () => false, forget: async (s) => { forgot.push(s) } })
    await p.openSettings('systemAudio')
    expect(forgot).toEqual(['AudioCapture', 'ScreenCapture'])
    expect(opened).toHaveLength(1)
  })
  it('a signed build (no forget) and an already granted permission are left alone', async () => {
    const a = make({ granted: () => false })
    await a.p.openSettings('mic')
    expect(a.opened).toHaveLength(1)
    const forgot: string[] = []
    const b = make({ granted: () => true, forget: async (s) => { forgot.push(s) } })
    await b.p.openSettings('mic')
    expect(forgot).toEqual([])
  })
})
