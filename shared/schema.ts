import { z } from 'zod';
import { AVATAR, CATEGORY_IDS, LEVELS, LIMITS, type ActionInput, type Settings } from './protocol.ts';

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
});


const code = z.string().max(20).transform((s) => s.toUpperCase().replace(/[^A-Z]/g, ''));
const token = z.string().min(20).max(100);
const id = z.string().min(1).max(40);
const avatar = z.string().regex(/^\d-\d-\d-\d$/).refine((a) => {
  const [s, c, f, h] = a.split('-').map(Number) as [number, number, number, number];
  return s < AVATAR.shapes && c < AVATAR.colors && f < AVATAR.faces && h < AVATAR.hats;
});
const profile = { name: cleanText(LIMITS.nameLength), avatar };

const action = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('create'), ...profile }),
  z.strictObject({ type: z.literal('join'), code, ...profile }),
  z.strictObject({ type: z.literal('resume'), token }),
  z.strictObject({ type: z.literal('ready'), ready: z.boolean() }),
  z.strictObject({ type: z.literal('settings'), settings: settingsSchema }),
  z.strictObject({ type: z.literal('addQuestion'), text: cleanText(LIMITS.questionLength) }),
  z.strictObject({ type: z.literal('removeQuestion'), questionId: id }),
  z.strictObject({ type: z.literal('removePlayer'), playerId: id }),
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
