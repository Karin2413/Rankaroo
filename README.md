# Rankaroo

A party game for 3 to 12 people on their own phones. Every round asks something like *“Who would survive longest on a deserted island?”*. Everyone ranks the whole group, themselves included. The game works out the group's ranking from everyone's average position, and you score 100 points for every person you put in exactly the right spot.

- **Real multiplayer**: one server owns the game. Phones only send actions and show what the server says.
- **No accounts**: join with a 5-letter code, a link or a QR code. A refresh or a lost connection puts you straight back in your seat.
- **Fair scoring**: see [docs/SCORING.md](docs/SCORING.md).

## Run it

You need **Node.js 24 or newer**. Node runs the TypeScript server directly, with no build step.

```powershell
npm install
```

```powershell
npm run build
```

```powershell
npm start
```

The server prints two addresses:

- `http://localhost:3000` is for this computer.
- `http://192.168.x.x:3000` is for phones **on the same wifi**. This is the normal way to play when you're all in the same room: one person hosts from their phone, and everyone else scans the QR code in the lobby.

If phones can't connect, allow Node through the Windows firewall for private networks.

### While developing

```powershell
npm run dev
```

This starts the game server on port 3000 and Vite with hot reload on http://localhost:5173. Phones on the wifi can use the 5173 address too.

### Tests

```powershell
npm run check
```

This runs the type check and 66 unit and server tests:

- scoring, with worked examples and property tests over random games;
- the game rules engine;
- real WebSocket sessions.

```powershell
npm run test:e2e
```

This builds the client and plays full games across several separate phone-sized browser sessions with Playwright. It also runs an axe accessibility scan on every screen at 320px wide and a keyboard-only round. It uses Microsoft Edge by default; set `PW_CHANNEL=chrome` for Chrome.

## Put it online

The app is one Node process plus a SQLite file. Any host that runs a long-lived Node 24 process with a persistent disk works, such as a small VPS, Fly.io, Railway or Render. Serverless platforms don't, because the game holds WebSocket connections open.

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `3000` | Port to listen on |
| `HOST` | all interfaces | Address to bind to |
| `DATA_DIR` | `./data` | Where `game.sqlite` lives. Put it on a persistent disk |
| `STATIC_DIR` | `./dist` | The built client |
| `TRUST_PROXY` | off | Set to `1` behind a reverse proxy, so rate limits use the real client address from `X-Forwarded-For` |
| `ALLOWED_ORIGINS` | none | Comma-separated extra origins allowed to open the game socket. The site's own origin is always allowed |

Behind a proxy (nginx, Caddy or a platform router):

- Terminate HTTPS there and forward WebSocket upgrades on `/ws`.
- Keep the `Host` header, since the server checks `Origin` against it.
- Run **one** instance. Rooms live in one SQLite database, and timers run in that process.

`GET /healthz` returns `ok` for health checks.

A minimal container:

```dockerfile
FROM node:24-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev
ENV DATA_DIR=/data NODE_ENV=production
VOLUME /data
EXPOSE 3000
CMD ["node", "server/index.ts"]
```

## How it fits together

```
client/   React 19 app: screens, Spotlight stage, drag-and-drop ranking, view transitions
shared/   protocol.ts (types shared by both sides), schema.ts (server-side validation), scoring.ts
server/   db.ts (SQLite schema), game.ts (rules engine), app.ts (HTTP + WebSocket), questions.ts
tests/    unit, engine and socket tests; e2e/ for browser games
docs/     SCORING.md, logo/ (logo files and usage guide), avatars/sheet.png (every look), design previews, screenshots
```

- **One source of truth.**
  - Every action runs in a single SQLite transaction through the engine's explicit phase machine (lobby → picking → question → results → … → final).
  - Invalid moves are rejected: early reveals, double submits, actions out of turn, non-host controls.
  - Each round is scored exactly once; a primary key enforces it.
- **Time.**
  - Rounds end when everyone still connected has submitted, or at the deadline plus a short grace period for slow networks.
  - Phones correct for clock skew using the lowest-latency ping.
  - Timers are rebuilt from the database after a restart.
- **People.**
  - If the host disconnects, hosting moves to someone else after 20 seconds.
  - Players who join mid-round sit that round out.
  - Players who are away don't hold up the round.
- **Privacy and safety.**
  - Each phone gets a random session token. The server stores only its SHA-256 hash.
  - Other players' rankings stay hidden until a round is scored, and only if the host turned on “show rankings”.
  - Names and custom questions are cleaned of control and direction-override characters, and always shown as plain text, never as HTML.
  - Sockets are rate-limited and size-limited, and refused from foreign origins.
  - Rooms are deleted once nobody has been connected and nothing has happened for 6 hours.

## Questions

The game ships with 164 questions in 11 categories, at three levels: family, friends and adults. Levels include the ones below them. Questions don't repeat within a game, and the game prefers ones the room hasn't seen in earlier games.

### Your own questions

- **Adding.** In the lobby, add one question at a time or paste a list (up to 20 at once). Each line is checked as you type, and a preview shows the question as it will look in the game. Questions are 10 to 140 characters long; a missing question mark is added and the first letter is made a capital.
- **Players can send some in.** With *Everyone can add questions* on, every player can send up to 15. They wait for the host, who can approve, edit or remove each one, or approve them all. A player can edit or remove their own; an edit to an approved one sends it back for review.
- **Anonymous or named.** A player chooses whether their name is shown. Anonymous questions show no name to anyone, the host included: the server never sends it. Named ones show "From Sam" in the game.
- **Private until played.** Guests see only their own questions. Nobody sees which one comes next.
- **No duplicates.** A room holds up to 60 questions. Repeats are skipped, ignoring case, spacing, punctuation and accents, and so are questions already in Rankaroo's own set.
- **The mix.** The host picks *Standard* (Rankaroo's only), *Mix* or *Own only*. In a mix, own questions come up now and then, half the time or mostly (about 25, 50 or 75% of rounds). The game uses exactly that share when there are enough. Own only needs as many approved questions as rounds.
- **Collections.** Save a room's questions as a collection on your phone, or build collections from the home screen. Use one in a later game with a tap. Collections are kept in the browser (there are no accounts), so they stay on the phone that made them.

## Looks

Players pick from 44 characters in four groups (animals, characters, fantasy, party), or build their own from shapes, colours, faces and hats as before. Two people in a room never share a look. Someone who joins with a look that's taken is given a free one from the same group and told so, and taken looks are marked with the owner's name in the picker. Changes show on everyone's phone at once. Render every look at game sizes with `node scripts/avatar-sheet.mjs`.
