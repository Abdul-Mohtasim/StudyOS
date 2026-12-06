# Word Match

A timed matching game on the League page (the red cards button). Pairs are written for StudyOS (`services/wordBank.js`), the rules are decided by the server (`services/wordMatch.js`).

## How a round works
1. The student picks **English - English** or **English - Urdu** and taps START. This costs **one Timer Boost**.
2. The clock is **45 seconds + 60 seconds from the Timer Boost = 1:45**. Four pairs are on the screen. A matched pair is replaced by the next one.
3. **5 / 10 / 20 matches = 5 / 10 / 20 XP** (League XP). Matching all 20 ends the round, pays **one Common chest** (3 a day at most) and moves the student up a level (levels 1 to 9).
4. Word Match adds at most **60 League XP a day**.

## What the server decides (the phone is never trusted)
- The pairs come from the server and are stored with the round. The phone only says WHICH pairs it matched.
- The boost is taken in one database step. The same START tap sent twice (`idem`) gives the same round and costs nothing more.
- A finished round is closed in one step, so two answers can never pay twice. A round answered more than about 2.5 minutes after it should have ended is `expired` and pays nothing.
- A human pace limit: at most about 1.7 matches per second of play. A script that "solves" a round in a few seconds is counted for only a handful of pairs.
- League XP is added up from finished rounds (`WordRound.xpPaid`), already limited by the daily cap.

## Word lists
Kinds: word and meaning, synonyms, antonyms, idioms (from level 6), and English to Urdu. 9 levels. A round at level N uses levels N-1 and N, and borrows a neighbouring level when it needs more words. A pair can carry a **tag**: two pairs with the same tag are never in the same round, because a student could honestly match them the other way round (for example `big|large` and `huge|enormous`).
To add words, add a line `left|right` (or `left|right|tag`) to the right level in `wordBank.js`, then run `npm run test:words`: it checks for repeated words, words on both sides, Urdu letters and tiles that are too long.

## API
- `GET  /api/words/state`
- `POST /api/words/start  { mode: "en" | "ur", idem }`
- `POST /api/words/finish { id, matched: [pair ids], wrong, maxCombo, activeMs }`

## Tests
`npm run test:words` runs the real service files on an in-memory database stand-in (no database needed). It does not test the HTTP routes, a real MongoDB or the phone screen.
Run `npm run sync-indexes` once after deploying (it creates the WordRound indexes).
