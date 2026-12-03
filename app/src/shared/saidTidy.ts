/**
 * What the speech models add on their own, taken off a line when it is shown or used, so meetings recorded before a
 * fix read clean too: lines of only "the" (and "the show", "the onion the"), a "the" stuck at the start or end of a
 * line, a stray letter of another alphabet or a foreign word glued in front of a word ("三Bahut", "porqueWant", "éfor"),
 * and "the the".
 */
const THE_JUNK = new Set(['the', 'show', 'onion'])
const tokens = (s: string): string[] => s.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? []

/** a line made only of "the" and the odd word whisper pairs with it on noise */
export function isTheJunk(text: string): boolean {
  const t = tokens(text)
  return t.length > 0 && t.length <= 4 && t.includes('the') && t.every((w) => THE_JUNK.has(w))
}

/** most of the line's letters are Latin or Devanagari: a lone letter of another alphabet in it is a stray */
const romanLine = (s: string) => {
  const letters = s.match(/\p{L}/gu)?.length ?? 0
  return letters > 0 && (s.match(/[\p{Script=Latin}\p{Script=Devanagari}]/gu)?.length ?? 0) >= letters * 0.8
}

export function tidySaid(text: string): string {
  if (isTheJunk(text)) return ''
  // the rest is for lines in Roman letters (English, Hinglish): Chinese or Japanese lines stay as they are
  if (!romanLine(text)) return text
  return text
    // one letter of another alphabet stuck to the front of a Latin word
    .replace(/(?<!\p{L})[^\p{Script=Latin}\p{Script=Devanagari}\P{L}](?=\p{Script=Latin})/gu, '')
    // a word of another language glued in front of the real one: three or more small letters, then a capital
    .replace(/(?<!\p{L})\p{Ll}{3,}(?=\p{Lu}\p{Ll})/gu, '')
    // one accented letter stuck to the front of an English word
    .replace(/(?<!\p{L})[À-ɏ](?=[a-z]{2,}(?!\p{L}))/gu, '')
    // Chinese and Japanese punctuation in a Roman line ("、Good morning"): gone at the start, a comma inside
    .replace(/^[\s\u3000-\u303F\uFF01-\uFF0F\uFF1A-\uFF20]+/u, '').replace(/\s*[、，]\s*/gu, ', ')
    .replace(/(?<!\p{L})(the)(?:\s+the)+(?!\p{L})/giu, '$1')
    // a lowercase "the " the line starts with (the models capitalise a real one), and a "the" left after a sentence's end
    .replace(/^the\s+(?=\p{L})/u, '')
    .replace(/(?<=[.?!,])\s+the\s*$/iu, '')
    .replace(/ {2,}/g, ' ').trim()
}
