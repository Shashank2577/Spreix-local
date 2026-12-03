import { describe, expect, it } from 'vitest'
import { tidySaid } from '../src/shared/saidTidy'

describe('what the speech models added, taken off a line', () => {
  it('cleans the lines a real Mac recording showed', () => {
    expect(tidySaid('the')).toBe('')
    expect(tidySaid('the show.')).toBe('')
    expect(tidySaid('the onion the')).toBe('')
    expect(tidySaid('éfor this quarter is 40 lakhs.')).toBe('for this quarter is 40 lakhs.')
    expect(tidySaid('porqueWant to pump it up to 50 lakhs. Kya kar rahe ho tum?')).toBe('Want to pump it up to 50 lakhs. Kya kar rahe ho tum?')
    expect(tidySaid('the the 三Bahut banaati hoon main')).toBe('Bahut banaati hoon main')
    expect(tidySaid('theek hai. Right. the')).toBe('theek hai. Right.')
    expect(tidySaid('the baat yah?')).toBe('baat yah?')
    expect(tidySaid('the call ek minute.')).toBe('call ek minute.')
    expect(tidySaid('、Good morning. Main release status se start karti hoon.')).toBe('Good morning. Main release status se start karti hoon.')
  })
  it('leaves real speech and other languages alone', () => {
    for (const x of ['The API is ready by Friday.', 'theek hai, chalo', 'iPhone aur macOS par', 'We met the team', 'café ke baad', '我们用Zoom开会', 'मीटिंग कल है']) expect(tidySaid(x)).toBe(x)
  })
})
