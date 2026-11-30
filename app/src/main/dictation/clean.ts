/**
 * Turning what was said into what to type. Two steps: a quick tidy that always runs (fillers out, first letter up, a
 * full stop at the end), and, when the notes model is there, a rewrite into clean written text that keeps the
 * person's words and meaning. The model's answer is checked: anything that isn't the text itself (a preface, a
 * question back, a reply to what was said) falls back to the quick tidy.
 */

/** sounds, not words; "like" and "you know" are left alone, as they are often meant */
const FILLERS = /(^|[\s,.;!?])(?:u+m+|u+h+|e+r+m*|a+h+|h+m+|mm+|uh-huh)(?=$|[\s,.;!?])/gi

export function tidy(raw: string): string {
  let t = raw.replace(/\[[^\]]*\]|\([^)]*\)/g, ' ') // whisper's [BLANK_AUDIO], (coughs)
  t = t.replace(FILLERS, '$1')
  t = t.replace(/\s+([,.;!?])/g, '$1').replace(/([,;])(?=[,;.!?])/g, '').replace(/^[\s,.;]+/, '').replace(/\s+/g, ' ').trim()
  // the same word twice in a row, from a restart ("we we should")
  t = t.replace(/\b(\w+)(\s+\1\b)+/gi, '$1')
  if (!t) return ''
  t = t[0].toLocaleUpperCase() + t.slice(1)
  t = t.replace(/(^|[.!?]\s+)([a-z])/g, (_m, a: string, b: string) => a + b.toUpperCase())
  // "i" on its own is "I" in English
  t = t.replace(/\bi\b/g, 'I').replace(/\bi'(m|ll|ve|d)\b/g, "I'$1")
  if (!/[.!?…:]$/.test(t)) t += '.'
  return t
}

/** The prompt for the model: the rules, the words to spell right, then the dictation between markers */
export function cleanupPrompt(raw: string, words: string[] = []): string {
  return [
    'You turn dictated speech into the written text the speaker meant to type.',
    'Rules:',
    '- Keep the speaker\'s words, meaning, language and point of view. Never answer, summarize or add anything.',
    '- Remove filler words (um, uh, you know when it is filler), false starts and repeated words.',
    '- When the speaker corrects themselves ("no, I mean …", "actually …"), keep only the correction.',
    '- Fix punctuation and capitalization. Use a bulleted list only if the speaker clearly lists items.',
    '- Write numbers, dates and times the usual written way.',
    ...(words.length ? [`- Spell these names and terms exactly like this: ${words.join(', ')}.`] : []),
    '- Reply with the cleaned text only: no quotes, no preface, no explanation.',
    '',
    'Dictation:',
    '<<<',
    raw,
    '>>>',
  ].join('\n')
}

const PREFACE = /^(?:here(?:'s| is) (?:the )?(?:cleaned|corrected|edited|revised)[^:\n]*:|cleaned text:|sure[,!.][^\n]*\n)\s*/i

/**
 * The model's answer, or null when it isn't a cleaned version of the dictation: empty, much longer or much shorter
 * than what was said, or mostly words that were never said (it answered instead of cleaning).
 */
export function acceptCleanup(raw: string, answer: string): string | null {
  let t = answer.trim().replace(PREFACE, '').replace(/^<<<\s*|\s*>>>$/g, '').trim()
  t = t.replace(/^"([\s\S]*)"$/, '$1').replace(/^“([\s\S]*)”$/, '$1').trim()
  if (!t) return null
  const words = (s: string) => s.toLowerCase().normalize('NFKC').match(/[\p{L}\p{N}']+/gu) ?? []
  const said = words(raw), wrote = words(t)
  if (!wrote.length) return null
  if (wrote.length > said.length * 1.3 + 6) return null
  if (said.length >= 8 && wrote.length < said.length * 0.35) return null
  const heard = new Set(said)
  const fresh = wrote.filter((w) => !heard.has(w) && !/^\d/.test(w)).length
  if (fresh > Math.max(3, wrote.length * 0.35)) return null
  return t
}
