// The characters that hide in a file's name, and the one rule that removes them (#700, #701, ADR-0069 §7, §8), for
// both names a file gets: the one it is sent to Telegram under (`uploadName`) and the one it is saved under on the
// computer (`diskName`). Pure.
//
// A name can hold characters no one sees: a right-to-left override makes `photo` + U+202E + `gpj.exe` read as
// `photoexe.jpg`, and a zero-width space or a line separator hides where a name really ends. Two of them are letters'
// business, though: the zero-width non-joiner (U+200C) is Persian's half-space, as in `نامه` + U+200C + `ها`, and the
// zero-width joiner (U+200D) builds an emoji such as man + U+200D + woman + U+200D + girl, or a conjunct of an Indic
// script. Between two characters beyond ASCII they stay; anywhere else they only hide.

/**
 * Format characters (Unicode's `Cf`) but the two joiners, and the line and paragraph separators: bidirectional controls,
 * zero-width spaces, word joiners, soft hyphens, byte order marks and tags, and U+2028 and U+2029, which could push the
 * end of a name onto a line of its own, out of sight.
 */
const HIDDEN = /(?![\u200C\u200D])\p{Cf}|[\p{Zl}\p{Zp}]/gu;

/**
 * A zero-width non-joiner or joiner without a character beyond ASCII on each side. A space or another joiner is no such
 * character, so a joiner next to one goes, and a run of joiners goes whole.
 */
const LOOSE_JOINER = /(?<![^\p{ASCII}\s\u200C\u200D])[\u200C\u200D]|[\u200C\u200D](?![^\p{ASCII}\s\u200C\u200D])/gu;

/**
 * `name` without the characters that hide in it: every format character, and the line and paragraph separators, but
 * for a zero-width non-joiner or joiner (U+200C, U+200D) between two characters beyond ASCII, which Persian, Arabic, the
 * Indic scripts and emoji are written with. A joiner is judged once the rest is gone, so one beside a removed character
 * stays only if it then sits between two such characters. Control characters, lone surrogates and noncharacters are
 * the caller's: `uploadName` removes them, `diskName` turns them into `_`. Applying it again changes nothing.
 */
export function withoutHiddenCharacters(name: string): string {
  return name.replace(HIDDEN, '').replace(LOOSE_JOINER, '');
}
