// The form of a counted word for its count (#353): plural(3, 'song') → "songs",
// plural(1, 'entry', 'entries') → "entry". Returns the word only; the caller writes the
// number, so a word can sit between them ("Remove 3 selected entries"). The plural form is
// given when it isn't the word plus "s" (entries, were, them).
// The rule is the browser's (Intl.PluralRules, English): "one" for 1, "other" otherwise,
// 0 included ("0 songs"). Never a hand-written `n === 1 ? … : …` in a message.
const englishPlural = new Intl.PluralRules('en');

export function plural(count: number, one: string, other: string = `${one}s`): string {
  return englishPlural.select(count) === 'one' ? one : other;
}
