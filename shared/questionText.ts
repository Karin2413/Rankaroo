/**
 * Rules for custom question text, shared so a phone can preview exactly what the server will store.
 * The server repeats every check: nothing here is trusted on its own.
 */
export const QUESTION_MIN = 10;
export const QUESTION_MAX = 140;

/** Strip control and direction-override characters, squeeze spaces. Same rule as for names. */
export function cleanQuestion(text: string) {
  return text.normalize('NFC').replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ').replace(/\s+/g, ' ').trim();
}

/** Clean it and end it with a question mark unless it already ends in ? or !. */
export function finishQuestion(text: string) {
  const c = cleanQuestion(text);
  // Starts with a capital, like the built-in questions: "who…" becomes "Who…".
  const t = c.charAt(0).toLocaleUpperCase('en') + c.slice(1);
  return !t || /[?!]$/.test(t) ? t : `${t.replace(/[.,;:]+$/, '')}?`;
}

/** What two questions are compared on: letters and digits only, any case, accents ignored. */
export function questionKey(text: string) {
  return text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
}

export type QuestionProblem = 'empty' | 'short' | 'long' | null;
export function questionProblem(text: string): QuestionProblem {
  const t = finishQuestion(text);
  if (!t) return 'empty';
  if (t.length < QUESTION_MIN) return 'short';
  if (t.length > QUESTION_MAX) return 'long';
  return null;
}
export const PROBLEM_TEXT: Record<Exclude<QuestionProblem, null>, string> = {
  empty: 'Type a question first.',
  short: `Questions need at least ${QUESTION_MIN} characters.`,
  long: `Questions can be at most ${QUESTION_MAX} characters.`,
};
