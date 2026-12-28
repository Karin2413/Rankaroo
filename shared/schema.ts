import { z } from 'zod';
import { isValidAvatar } from './avatars.ts';
import { CATEGORY_IDS, LEVELS, LIMITS, OWN_SHARES, QUESTION_MODES, type ActionInput, type Settings } from './protocol.ts';
import { finishQuestion, QUESTION_MAX } from './questionText.ts';

/** Validation for everything a client sends. Server only: phones never download this. */
const oneOf = <T extends number>(values: readonly T[]) =>
  z.number().refine((v): v is T => (values as readonly number[]).includes(v));
// Control characters and direction overrides could be used to spoof or break other players' screens.
const cleanText = (max: number) =>
  z
    .string()
    .max(max * 4)
    .transform((s) => s.normalize('NFC').replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, '').replace(/\s+/g, ' ').trim())
    .pipe(z.string().min(1).max(max));

export const settingsSchema = z.strictObject({
  rounds: oneOf(LIMITS.rounds),
  seconds: oneOf(LIMITS.seconds),
  maxPlayers: z.number().int().min(LIMITS.minPlayers).max(LIMITS.maxPlayers),
  level: z.enum(LEVELS),
  categories: z.array(z.enum(CATEGORY_IDS)).max(CATEGORY_IDS.length).transform((c) => [...new Set(c)]),
  revealAnswers: z.boolean(),
  pickQuestions: z.boolean(),
  questionMode: z.enum(QUESTION_MODES),
  ownShare: oneOf(OWN_SHARES),
  playerQuestions: z.boolean(),
});

/** Plain text only: it is cleaned here and always shown as text, never as markup. Length is checked by the engine. */
const questionText = z.string().max(QUESTION_MAX * 4).transform(finishQuestion).pipe(z.string().min(1).max(QUESTION_MAX));


const code = z.string().max(20).transform((s) => s.toUpperCase().replace(/[^A-Z]/g, ''));
const token = z.string().min(20).max(100);
const id = z.string().min(1).max(40);
const avatar = z.string().max(24).refine(isValidAvatar);
const profile = { name: cleanText(LIMITS.nameLength), avatar };

const action = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('create'), ...profile }),
  z.strictObject({ type: z.literal('join'), code, ...profile }),
  z.strictObject({ type: z.literal('resume'), token }),
  z.strictObject({ type: z.literal('ready'), ready: z.boolean() }),
  z.strictObject({ type: z.literal('settings'), settings: settingsSchema }),
  z.strictObject({ type: z.literal('avatar'), avatar }),
  z.strictObject({ type: z.literal('addQuestions'), texts: z.array(questionText).min(1).max(LIMITS.questionBatch), anonymous: z.boolean() }),
  z.strictObject({ type: z.literal('editQuestion'), questionId: id, text: questionText, anonymous: z.boolean() }),
  z.strictObject({ type: z.literal('removeQuestion'), questionId: id }),
  z.strictObject({ type: z.literal('approveQuestion'), questionId: id }),
  z.strictObject({ type: z.literal('approveAll') }),
  z.strictObject({ type: z.literal('removePlayer'), playerId: id, removeQuestions: z.boolean() }),
  z.strictObject({ type: z.literal('start') }),
  z.strictObject({ type: z.literal('pick'), roundId: id, questionId: id }),
  z.strictObject({ type: z.literal('skip'), roundId: id }),
  z.strictObject({ type: z.literal('submit'), roundId: id, ranking: z.array(id).max(LIMITS.maxPlayers) }),
  z.strictObject({ type: z.literal('next'), roundId: id }),
  z.strictObject({ type: z.literal('endGame') }),
  z.strictObject({ type: z.literal('lobby') }),
  z.strictObject({ type: z.literal('leave') }),
]);
export type Action = z.infer<typeof action>;

export const clientMessage = z.union([
  z.strictObject({ ping: z.number() }),
  z.strictObject({ id: z.number().int(), action }),
]);


// The compiler checks that the schema and the hand-written types agree.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const settingsMatch: Same<z.infer<typeof settingsSchema>, Settings> = true;
void settingsMatch;
export const actionMatches = (a: Action): ActionInput => a;
