# How scoring works

All scoring happens on the server, in [`shared/scoring.ts`](../shared/scoring.ts). The code is pure and deterministic: the same rankings always give the same result, in any order. [`tests/scoring.test.ts`](../tests/scoring.test.ts) checks every example below.

Each round has two steps:

1. **The group ranking**: who the room as a whole put on top.
2. **Your points**: how well your ranking matched everyone else's.

## 1. The group ranking

Every player ranks everyone except themselves. That self-exclusion makes the obvious method, averaging each person's position, unfair. Take five friends who all agree the order is A, B, C, D, E:

| Voter | Their list |
|---|---|
| A | B C D E |
| B | A C D E |
| C | A B D E |
| D | A B C E |
| E | A B C D |

B gets position 1 from A (who can't vote for themselves) and position 2 from everyone else. B's average is 1.75, better than an honest 2. The person a voter leaves out shifts everyone below them up a place.

**So the game compares people in pairs instead.** For every pair, say B and C, it asks only the voters who ranked *both* of them which one they put higher. B and C themselves don't count for that pair, so nobody can push down a rival in their own head-to-head.

- A person's **share** is the average fraction of these head-to-heads they win, from 0 to 1.
- **Places** come from shares: higher is better, and equal shares tie and share a place (1, 1, 3…).
- The **average place** on screen is the share on a 1-to-n scale: `1 + (n − 1) × (1 − share)`.

In the example above, B wins exactly ⅔ of their head-to-heads and gets an average place of exactly 2. That's the fair answer.

### Example 1: everyone agrees

Four players, and every list is in the order A, B, C, D (minus the voter).

| Player | Share | Average place | Place |
|---|---|---|---|
| A | 1.000 | 1.00 | 1 |
| B | 0.667 | 2.00 | 2 |
| C | 0.333 | 3.00 | 3 |
| D | 0.000 | 4.00 | 4 |

## 2. Your points (0 to 1,000)

You're scored against a group ranking built from **everyone else's** rankings. Your own vote is left out, so you can't steer the answer you're marked on. A test checks this: changing your ranking never changes your yardstick.

1. The game looks at every pair in your list.
2. For each pair, the **gap** is how far apart the group put those two people (the difference in their shares).
3. Getting a pair the right way round earns its gap. A big, obvious difference counts for more than a near tie.
4. Pairs the group is exactly tied on have no right answer, so they're skipped.

`points = round(1000 × earned gaps ÷ total gaps)`

- A perfect read scores 1,000 and the exact reverse scores 0.
- Pure random guessing averages exactly 500, in every room size (tested).
- If everyone else is tied on everything, you get a neutral 500.
- If nobody else submitted, there is nothing to compare with and you get 0.
- A round with fewer than two rankings isn't scored at all.
- No ranking before the timer runs out means no points that round (house rule).

### Example 2: a near miss (750 points)

A, B and C all ranked in the order A, B, C, D. D ranked B, A, C. Leaving D out, the group's shares are A 1, B ⅔, C ⅓.

| D's pair | Gap | Right way round? |
|---|---|---|
| B above A | ⅓ | no |
| B above C | ⅓ | yes, +⅓ |
| A above C | ⅔ | yes, +⅔ |

D earned 1 out of 1⅓, which is 0.75, so **750 points**. Swapping the top two costs less than getting the bottom wrong would, because A and C were further apart.

### Example 3: the group can't decide

B put A above C and D. A put B above C and D. The only other voter is D. Leaving D out, A and B are tied, so it doesn't matter which one D put first: both orders score 1,000.

### Example 4: three players

With three players, each of your pairs is judged through the other two. B ranked A above C; C ranked B above A. Leaving A out, the group's shares are B 1, A ½, C 0. A ranking B above C scores 1,000; C above B scores 0.

## Totals and ties

The game adds up round points. Equal totals share a place on the leaderboard and on the podium. Final awards go to one person each, and an award is skipped when people tie for it.

## Why not something else?

- **Average position** has the self-exclusion bias shown above.
- **Borda count** has the same bias: it's average position under another name.
- **Distance between your list and one shared list** (footrule, Kendall tau) needs a single "true" order to compare with. Ties and incomplete rankings make that order ambiguous. Pairwise gaps handle both directly and still give partial credit.
