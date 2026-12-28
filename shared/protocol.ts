export const LIMITS = {
  minPlayers: 3,
  maxPlayers: 12,
  nameLength: 16,
  questionLength: 140,
  /** Custom questions per room, waiting ones included. */
  customQuestions: 60,
  questionsPerPlayer: 15,
  /** Lines in one "paste a list". */
  questionBatch: 20,
  rounds: [3, 5, 8, 10, 15] as const,
  seconds: [30, 45, 60, 90, 120] as const,
} as const;

export const LEVELS = ['family', 'friends', 'adults'] as const;
export type Level = (typeof LEVELS)[number];

export const CATEGORIES = [
  { id: 'funny', name: 'Funny' },
  { id: 'friendship', name: 'Friendship' },
  { id: 'personality', name: 'Personality' },
  { id: 'everyday', name: 'Everyday life' },
  { id: 'travel', name: 'Travel' },
  { id: 'hypothetical', name: 'What if' },
  { id: 'adventure', name: 'Adventure' },
  { id: 'work', name: 'Work' },
  { id: 'relationships', name: 'Relationships' },
  { id: 'mostlikely', name: 'Most likely to' },
  { id: 'unexpected', name: 'Unexpected' },
] as const;
export type CategoryId = (typeof CATEGORIES)[number]['id'];
export const CATEGORY_IDS = CATEGORIES.map((c) => c.id) as [CategoryId, ...CategoryId[]];

export const AVATAR = { shapes: 6, colors: 8, faces: 6, hats: 3 } as const;

export const QUESTION_MODES = ['standard', 'mix', 'own'] as const;
export type QuestionMode = (typeof QUESTION_MODES)[number];
/** In a mix: roughly what share of the rounds use the group's own questions, in percent. */
export const OWN_SHARES = [25, 50, 75] as const;
export type OwnShare = (typeof OWN_SHARES)[number];

export interface Settings {
  rounds: (typeof LIMITS.rounds)[number];
  seconds: (typeof LIMITS.seconds)[number];
  maxPlayers: number;
  level: Level;
  categories: CategoryId[];
  revealAnswers: boolean;
  pickQuestions: boolean;
  questionMode: QuestionMode;
  ownShare: OwnShare;
  /** Everyone may send in questions for the host to review. */
  playerQuestions: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  rounds: 5,
  seconds: 60,
  maxPlayers: 8,
  level: 'family',
  categories: [...CATEGORY_IDS],
  revealAnswers: false,
  pickQuestions: false,
  questionMode: 'mix',
  ownShare: 50,
  playerQuestions: false,
};

/** What a client can ask for. Checked on the server by shared/schema.ts. */
export type ActionInput =
  | { type: 'create'; name: string; avatar: string }
  | { type: 'join'; code: string; name: string; avatar: string }
  | { type: 'resume'; token: string }
  | { type: 'ready'; ready: boolean }
  | { type: 'settings'; settings: Settings }
  | { type: 'avatar'; avatar: string }
  | { type: 'addQuestions'; texts: string[]; anonymous: boolean }
  | { type: 'editQuestion'; questionId: string; text: string; anonymous: boolean }
  | { type: 'removeQuestion'; questionId: string }
  | { type: 'approveQuestion'; questionId: string }
  | { type: 'approveAll' }
  | { type: 'removePlayer'; playerId: string; removeQuestions: boolean }
  | { type: 'start' }
  | { type: 'pick'; roundId: string; questionId: string }
  | { type: 'skip'; roundId: string }
  | { type: 'submit'; roundId: string; ranking: string[] }
  | { type: 'next'; roundId: string }
  | { type: 'endGame' }
  | { type: 'lobby' }
  | { type: 'leave' };

export const ERRORS = {
  BAD_REQUEST: 'That didn’t work. Try again.',
  RATE_LIMITED: 'Too many tries. Wait a moment, then try again.',
  ROOM_NOT_FOUND: 'No room with that code. Check the letters with your host.',
  ROOM_FULL: 'This room is full. Ask the host to raise the player limit.',
  GAME_STARTED: 'This game has already started. You can join when the host returns to the lobby.',
  NAME_TAKEN: 'Someone in this room already has that name. Pick another.',
  SESSION_GONE: 'That room has closed.',
  NOT_IN_ROOM: 'You’re not in a room any more.',
  HOST_ONLY: 'Only the host can do that.',
  NOT_YOUR_PICK: 'It’s someone else’s turn to pick.',
  WRONG_PHASE: 'The game has already moved on.',
  NEED_PLAYERS: 'You need at least 3 players to start.',
  NEED_QUESTIONS: 'Not enough questions for this many rounds. Turn on more categories.',
  NEED_OWN_QUESTIONS: 'Not enough approved questions of your own for this many rounds. Add more, or pick fewer rounds.',
  TOO_MANY_QUESTIONS: 'This room has 60 questions, the most it can hold. Remove one first.',
  TOO_MANY_OF_YOURS: 'You’ve added 15 questions, the most for one player.',
  DUPLICATE_QUESTION: 'That question is already in this game.',
  QUESTION_TOO_SHORT: 'Questions need at least 10 characters.',
  QUESTIONS_CLOSED: 'The host hasn’t turned on questions from players.',
  AVATAR_TAKEN: 'Someone in this room already has that look. Pick another.',
  TOO_FEW_SEATS: 'There are already more players than that in the room.',
  BAD_RANKING: 'That ranking is incomplete. Try again.',
  ALREADY_SUBMITTED: 'Your ranking is already in.',
  TIME_UP: 'Time ran out before this ranking arrived.',
} as const;
export type ErrorCode = keyof typeof ERRORS;

export type Phase = 'LOBBY' | 'PICKING' | 'QUESTION' | 'ROUND_RESULTS' | 'FINAL_RESULTS';

export interface PlayerView {
  id: string;
  name: string;
  avatar: string;
  isHost: boolean;
  ready: boolean;
  connected: boolean;
  left: boolean;
}
export interface QuestionView {
  id: string;
  text: string;
  category: string;
  /** True for the group's own questions. */
  custom: boolean;
  /** The author's name, only for a custom question that isn't anonymous. */
  from: string | null;
}
/** One of the room's own questions, as one player may see it. */
export interface CustomQuestionView {
  id: string;
  text: string;
  status: 'approved' | 'pending';
  /** You wrote it. */
  mine: boolean;
  anonymous: boolean;
  /** Null when anonymous: nobody, the host included, learns who wrote it. */
  author: string | null;
}
export interface StandingView {
  playerId: string;
  points: number;
  place: number;
  previousPlace: number | null;
}
export interface ResultsView {
  /** False when fewer than two rankings came in, so nobody could be scored. */
  scored: boolean;
  submissions: number;
  group: { playerId: string; averagePlace: number | null; place: number | null }[];
  scores: { playerId: string; points: number; submitted: boolean }[];
  /** Your list next to the group's ranking; `hit` = this person is in the right spot, worth 100 points. */
  mine: { playerId: string; mine: number; group: number | null; hit: boolean }[];
  highlights: { kind: string; title: string; text: string }[];
  /** Everyone's full ranking; null unless the host turned this on. */
  answers: { playerId: string; ranking: string[] }[] | null;
}
export interface RoundView {
  id: string;
  number: number;
  total: number;
  question: QuestionView | null;
  startsAt: number;
  deadline: number;
  pickerId: string | null;
  /** Only sent to the player who is picking. */
  candidates: QuestionView[] | null;
  /** The people you rank, in an unbiased shuffled order. Empty if you're not part of this round. */
  targets: string[];
  myRanking: string[] | null;
  submitted: string[];
  results: ResultsView | null;
}
export interface FinalView {
  rows: { playerId: string; points: number; place: number; rounds: (number | null)[] }[];
  awards: { title: string; playerId: string; text: string }[];
}
export interface RoomView {
  code: string;
  me: string;
  phase: Phase;
  settings: Settings;
  players: PlayerView[];
  /** The host sees every one, to review them; everyone else sees only their own. */
  questions: CustomQuestionView[];
  /** Counts everyone may see, without the text. */
  questionCounts: { approved: number; pending: number };
  round: RoundView | null;
  standings: StandingView[];
  final: FinalView | null;
}

/** Extra news in a successful reply. */
export interface ActionResult {
  /** addQuestions: how many went in, and how many were already in this game. */
  added?: number;
  duplicates?: number;
  /** join: the look you got, when the one you chose was taken. */
  avatar?: string;
}

export type ServerMessage =
  | { type: 'pong'; ping: number; now: number }
  | { type: 'reply'; id: number; ok: true; token?: string; result?: ActionResult }
  | { type: 'reply'; id: number; ok: false; error: ErrorCode }
  | { type: 'state'; now: number; room: RoomView }
  | { type: 'closed'; reason: 'removed' | 'left' };
