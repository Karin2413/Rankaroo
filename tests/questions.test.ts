import { describe, expect, it } from 'vitest';
import { CHARACTERS, freeAvatar, isValidAvatar } from '../shared/avatars.ts';
import { DEFAULT_SETTINGS, LIMITS, type Settings } from '../shared/protocol.ts';
import { finishQuestion, questionKey } from '../shared/questionText.ts';
import { setup } from './helpers.ts';

const err = (fn: () => unknown) => {
  try {
    fn();
  } catch (e: any) {
    return e.code ?? e.message;
  }
  return 'no error';
};

function lobby(size = 3, settings: Partial<Settings> = {}) {
  const t = setup();
  const r = t.room(size);
  t.act(r.host.playerId, { type: 'settings', settings: { ...DEFAULT_SETTINGS, ...settings } });
  const [host, guest, other] = r.ids as [string, string, string];
  const add = (id: string, texts: string[], anonymous = true) => t.act(id, { type: 'addQuestions', texts, anonymous });
  const view = (id: string) => t.engine.view(id)!;
  return { ...t, ...r, host, guest, other, add, view };
}

/** Play every round of a started game and return the questions that came up. */
function playAll(g: ReturnType<typeof lobby>) {
  const seen: { text: string; custom: boolean; from: string | null }[] = [];
  for (;;) {
    const v = g.view(g.host);
    if (v.phase === 'FINAL_RESULTS') return seen;
    const round = v.round!;
    seen.push({ text: round.question!.text, custom: round.question!.custom, from: round.question!.from });
    for (const id of g.ids) g.act(id, { type: 'submit', roundId: round.id, ranking: g.view(id).round!.targets });
    g.advance(0);
    g.act(g.host, { type: 'next', roundId: round.id });
  }
}

describe('question text', () => {
  it('adds a question mark, keeps ! and ?, and squeezes spaces and control characters', () => {
    expect(finishQuestion('  Who   would win  ')).toBe('Who would win?');
    expect(finishQuestion('Who would win.')).toBe('Who would win?');
    expect(finishQuestion('Who would win!')).toBe('Who would win!');
    expect(finishQuestion('who sings loudest')).toBe('Who sings loudest?');
    expect(finishQuestion('Who\u202E would\u0000 win?')).toBe('Who would win?');
  });

  it('compares questions on letters and digits only', () => {
    expect(questionKey('Who is the FUNNIEST?')).toBe(questionKey('who is the funniest'));
    expect(questionKey('Who’s café-ready?')).toBe(questionKey('Whos cafe ready'));
  });
});

describe('adding questions', () => {
  it('approves the host’s questions at once and reports duplicates', () => {
    const g = lobby();
    const r = g.add(g.host, ['Who is most likely to forget our anniversary', 'who is most likely to FORGET our anniversary?', 'Who would make the best team captain?']);
    expect(r.result).toEqual({ added: 2, duplicates: 1 });
    expect(g.view(g.host).questions.map((q) => [q.text, q.status])).toEqual([
      ['Who is most likely to forget our anniversary?', 'approved'],
      ['Who would make the best team captain?', 'approved'],
    ]);
    expect(err(() => g.add(g.host, ['Who would make the best team captain'] ))).toBe('DUPLICATE_QUESTION');
  });

  it('rejects questions that match one of Rankaroo’s own', () => {
    const g = lobby();
    expect(err(() => g.add(g.host, ['Who gives the best hugs']))).toBe('DUPLICATE_QUESTION');
  });

  it('rejects empty and too short questions, and treats markup as plain text', () => {
    const g = lobby();
    expect(err(() => g.add(g.host, ['   ']))).not.toBe('no error');
    expect(err(() => g.add(g.host, ['Who?']))).toBe('QUESTION_TOO_SHORT');
    expect(err(() => g.add(g.host, ['x'.repeat(141)]))).not.toBe('no error');
    g.add(g.host, ['<img src=x onerror=alert(1)> who wins']);
    // Stored exactly as typed; the screens only ever render it as text.
    expect(g.view(g.host).questions[0]!.text).toBe('<img src=x onerror=alert(1)> who wins?');
  });

  it('keeps to 15 per player and 60 per room', () => {
    const g = lobby(5, { playerQuestions: true });
    const many = (who: string, n: number) => Array.from({ length: n }, (_, i) => `Who would ${who} pick as number ${i} on the list?`);
    g.add(g.host, many('Ann', 15));
    expect(err(() => g.add(g.host, ['Who is the very last question for Ann?']))).toBe('TOO_MANY_OF_YOURS');
    for (const [i, id] of g.ids.slice(1, 4).entries()) g.add(id, many(`guest${i}`, 15));
    expect(g.view(g.host).questionCounts).toEqual({ approved: 15, pending: 45 });
    expect(err(() => g.add(g.ids[4]!, ['Who would win the sixty-first question?']))).toBe('TOO_MANY_QUESTIONS');
    expect(LIMITS.customQuestions).toBe(60);
  });

  it('only takes questions in the lobby', () => {
    const g = lobby();
    g.act(g.host, { type: 'start' });
    expect(err(() => g.add(g.host, ['Who would win a dance battle tonight?']))).toBe('WRONG_PHASE');
  });

  it('keeps every room’s questions to itself', () => {
    const g = lobby();
    const other = g.room(3, ['Xan', 'Yu', 'Zed']);
    g.add(g.host, ['Who would win a dance battle tonight?']);
    expect(g.view(other.ids[0]!).questions).toEqual([]);
    expect(g.view(other.ids[0]!).questionCounts).toEqual({ approved: 0, pending: 0 });
    const id = g.view(g.host).questions[0]!.id;
    expect(err(() => g.act(other.ids[0]!, { type: 'removeQuestion', questionId: id }))).toBe('BAD_REQUEST');
    // The same text is fine in another room.
    expect(err(() => g.act(other.ids[0]!, { type: 'addQuestions', texts: ['Who would win a dance battle tonight?'], anonymous: true }))).toBe('no error');
  });
});

describe('questions from players', () => {
  it('needs the host to turn it on', () => {
    const g = lobby();
    expect(err(() => g.add(g.guest, ['Who would organise our next weekend away?']))).toBe('QUESTIONS_CLOSED');
  });

  it('sends them to the host for review and shows others only the count', () => {
    const g = lobby(3, { playerQuestions: true });
    g.add(g.guest, ['Who would organise our next weekend away?'], false);
    g.add(g.other, ['Who was the funniest on our last holiday?'], true);
    const host = g.view(g.host);
    expect(host.questionCounts).toEqual({ approved: 0, pending: 2 });
    expect(host.questions.map((q) => [q.status, q.author, q.mine])).toEqual([['pending', 'Bo', false], ['pending', null, false]]);
    // A guest sees their own question and the counts, never anyone else's text.
    const guest = g.view(g.guest);
    expect(guest.questions.map((q) => q.text)).toEqual(['Who would organise our next weekend away?']);
    expect(JSON.stringify(guest)).not.toContain('funniest');
    expect(guest.questionCounts).toEqual({ approved: 0, pending: 2 });
  });

  it('never reveals who wrote an anonymous question, not even to the host', () => {
    const g = lobby(3, { playerQuestions: true, questionMode: 'own', rounds: 3 });
    g.add(g.guest, ['Who would survive a week without their phone?'], true);
    g.add(g.guest, ['Who would win a karaoke battle tonight?'], false);
    g.add(g.host, ['Who would be the best team captain here?'], true);
    g.act(g.host, { type: 'approveAll' });
    expect(JSON.stringify(g.view(g.host).questions.find((q) => q.text.includes('phone')))).not.toContain('Bo');
    g.act(g.host, { type: 'start' });
    const seen = playAll(g);
    expect(seen.find((q) => q.text.includes('phone'))!.from).toBeNull();
    expect(seen.find((q) => q.text.includes('karaoke'))!.from).toBe('Bo');
  });

  it('lets the host approve, edit and remove, and only the host approve', () => {
    const g = lobby(3, { playerQuestions: true });
    g.add(g.guest, ['Who would organise our next weekend away?', 'Who would make the best team captain?']);
    const [a, b] = g.view(g.host).questions as unknown as [{ id: string }, { id: string }];
    expect(err(() => g.act(g.guest, { type: 'approveQuestion', questionId: a.id }))).toBe('HOST_ONLY');
    expect(err(() => g.act(g.guest, { type: 'approveAll' }))).toBe('HOST_ONLY');
    g.act(g.host, { type: 'approveQuestion', questionId: a.id });
    g.act(g.host, { type: 'editQuestion', questionId: b.id, text: 'Who would make the best football captain', anonymous: false });
    const qs = g.view(g.host).questions;
    expect(qs.map((q) => [q.text, q.status, q.anonymous])).toEqual([
      ['Who would organise our next weekend away?', 'approved', true],
      // The host's edit keeps it waiting and can't change the author's choice to stay anonymous.
      ['Who would make the best football captain?', 'pending', true],
    ]);
    g.act(g.host, { type: 'removeQuestion', questionId: b.id });
    expect(g.view(g.guest).questions).toHaveLength(1);
  });

  it('lets authors edit and delete only their own, and sends an edited approved question back for review', () => {
    const g = lobby(3, { playerQuestions: true });
    g.add(g.guest, ['Who would organise our next weekend away?']);
    g.add(g.other, ['Who was the funniest on our last holiday?']);
    g.act(g.host, { type: 'approveAll' });
    const mine = g.view(g.guest).questions[0]!;
    const theirs = g.view(g.other).questions[0]!;
    expect(err(() => g.act(g.guest, { type: 'editQuestion', questionId: theirs.id, text: 'Who is the best cook here?', anonymous: true }))).toBe('HOST_ONLY');
    expect(err(() => g.act(g.guest, { type: 'removeQuestion', questionId: theirs.id }))).toBe('HOST_ONLY');
    g.act(g.guest, { type: 'editQuestion', questionId: mine.id, text: 'Who would organise our next big trip?', anonymous: false });
    expect(g.view(g.guest).questions[0]).toMatchObject({ text: 'Who would organise our next big trip?', status: 'pending', anonymous: false, author: 'Bo' });
    expect(err(() => g.act(g.guest, { type: 'editQuestion', questionId: mine.id, text: 'Who was the funniest on our last holiday', anonymous: false }))).toBe('DUPLICATE_QUESTION');
    g.act(g.guest, { type: 'removeQuestion', questionId: mine.id });
    expect(g.view(g.guest).questions).toEqual([]);
  });

  it('never uses questions that are still waiting for review', () => {
    const g = lobby(3, { playerQuestions: true, questionMode: 'own', rounds: 3 });
    g.add(g.guest, ['Who would organise our next weekend away?', 'Who would make the best team captain?', 'Who was the funniest on our last holiday?']);
    expect(err(() => g.act(g.host, { type: 'start' }))).toBe('NEED_OWN_QUESTIONS');
    g.act(g.host, { type: 'approveAll' });
    g.act(g.host, { type: 'start' });
    expect(playAll(g).every((q) => q.custom)).toBe(true);
  });

  it('keeps questions when their author leaves, and the new host takes over the review list', () => {
    const g = lobby(4, { playerQuestions: true });
    g.add(g.guest, ['Who would organise our next weekend away?']);
    g.act(g.guest, { type: 'leave' });
    expect(g.view(g.host).questionCounts.pending).toBe(1);
    g.act(g.host, { type: 'leave' });
    const newHost = g.ids.find((id) => g.engine.view(id)?.players.find((p) => p.id === id)?.isHost)!;
    expect(g.view(newHost).questions).toHaveLength(1);
    expect(err(() => g.act(newHost, { type: 'approveAll' }))).toBe('no error');
  });

  it('can remove a player’s questions along with the player', () => {
    const g = lobby(4, { playerQuestions: true });
    g.add(g.guest, ['Who would organise our next weekend away?']);
    g.add(g.other, ['Who was the funniest on our last holiday?']);
    g.act(g.host, { type: 'removePlayer', playerId: g.guest, removeQuestions: true });
    g.act(g.host, { type: 'removePlayer', playerId: g.other, removeQuestions: false });
    expect(g.view(g.host).questions.map((q) => q.text)).toEqual(['Who was the funniest on our last holiday?']);
  });
});

describe('question mix', () => {
  const own = ['Who would organise our next weekend away?', 'Who would make the best team captain?', 'Who was the funniest on our last holiday?',
    'Who is most likely to forget our anniversary?', 'Who would win our next board game night?', 'Who would plan the best surprise party?',
    'Who would cry first at a wedding?', 'Who would get lost on the way to our house?', 'Who would be the best karaoke partner?', 'Who would eat the last slice?'];

  it('never uses the group’s questions in standard mode', () => {
    const g = lobby(3, { questionMode: 'standard', rounds: 5 });
    g.add(g.host, own);
    g.act(g.host, { type: 'start' });
    expect(playAll(g).some((q) => q.custom)).toBe(false);
  });

  it('uses only the group’s questions in own-only mode', () => {
    const g = lobby(3, { questionMode: 'own', rounds: 5 });
    g.add(g.host, own.slice(0, 4));
    expect(err(() => g.act(g.host, { type: 'start' }))).toBe('NEED_OWN_QUESTIONS');
    g.add(g.host, own.slice(4, 5));
    g.act(g.host, { type: 'start' });
    const seen = playAll(g);
    expect(seen.every((q) => q.custom)).toBe(true);
    expect(new Set(seen.map((q) => q.text)).size).toBe(5);
  });

  for (const [share, expected] of [[25, 3], [50, 5], [75, 8]] as const) {
    it(`gives about ${share}% of rounds to the group’s questions in a mix`, () => {
      const g = lobby(3, { questionMode: 'mix', ownShare: share, rounds: 10 });
      g.add(g.host, own);
      g.act(g.host, { type: 'start' });
      const seen = playAll(g);
      expect(seen.filter((q) => q.custom)).toHaveLength(expected);
      expect(new Set(seen.map((q) => q.text)).size).toBe(10);
    });
  }

  it('mixes the group’s questions into the choices when players pick', () => {
    const g = lobby(3, { questionMode: 'mix', ownShare: 75, rounds: 5, pickQuestions: true });
    g.add(g.host, own);
    g.act(g.host, { type: 'start' });
    const round = g.view(g.host).round!;
    const picker = round.pickerId!;
    const others = g.ids.filter((id) => id !== picker);
    expect(g.view(picker).round!.candidates!.length).toBe(3);
    for (const id of others) expect(g.view(id).round!.candidates).toBeNull();
  });
});

describe('avatars', () => {
  it('has 44 characters with valid ids, plus the original builder', () => {
    expect(CHARACTERS).toHaveLength(44);
    expect(new Set(CHARACTERS.map((c) => c[0])).size).toBe(44);
    expect(CHARACTERS.every((c) => isValidAvatar(`c-${c[0]}`))).toBe(true);
    expect(isValidAvatar('5-7-5-2')).toBe(true);
    expect(isValidAvatar('6-0-0-0')).toBe(false);
    expect(isValidAvatar('c-unknown')).toBe(false);
  });

  it('gives someone joining with a taken look a free one from the same category', () => {
    const t = setup();
    const host = t.engine.create('Ann', 'c-fox');
    const code = t.engine.view(host.playerId)!.code;
    const bo = t.engine.join(code, 'Bo', 'c-fox');
    expect(bo.avatar).toMatch(/^c-/);
    expect(bo.avatar).not.toBe('c-fox');
    expect(t.engine.view(bo.playerId)!.players.find((p) => p.id === bo.playerId)!.avatar).toBe(bo.avatar);
    const cy = t.engine.join(code, 'Cy', 'c-panda');
    expect(cy.avatar).toBeUndefined();
    expect(freeAvatar('2-2-2-2', new Set(['2-2-2-2']), (n) => n - 1)).toMatch(/^\d-\d-\d-\d$/);
  });

  it('lets players change their look in the lobby, but not to a taken one or during a game', () => {
    const t = setup();
    const r = t.room(3);
    const taken = t.engine.view(r.ids[1]!)!.players.find((p) => p.id === r.ids[1])!.avatar;
    t.act(r.ids[0]!, { type: 'avatar', avatar: 'c-koala' });
    expect(t.engine.view(r.ids[2]!)!.players[0]!.avatar).toBe('c-koala');
    expect(err(() => t.act(r.ids[0]!, { type: 'avatar', avatar: taken }))).toBe('AVATAR_TAKEN');
    expect(err(() => t.act(r.ids[0]!, { type: 'avatar', avatar: 'c-nope' }))).not.toBe('no error');
    t.act(r.host.playerId, { type: 'start' });
    expect(err(() => t.act(r.ids[0]!, { type: 'avatar', avatar: 'c-owl' }))).toBe('WRONG_PHASE');
  });

  it('keeps everyone in a room looking different', () => {
    const t = setup();
    const r = t.room(8);
    const looks = t.engine.view(r.ids[0]!)!.players.map((p) => p.avatar);
    expect(new Set(looks).size).toBe(8);
  });
});
