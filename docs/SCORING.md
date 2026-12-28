# How scoring works

All scoring happens on the server, in [`shared/scoring.ts`](../shared/scoring.ts). It's pure and deterministic: the same lists always give the same result, in any order. Each example below is a test in [`tests/scoring.test.ts`](../tests/scoring.test.ts).

## The rules

1. **Everyone ranks the whole group, themselves included.** Everyone gets the same list of names, each in their own shuffled order, and puts it in order from "most likely" to "least likely".
2. **The group's ranking is each person's average position.** Add up the spots someone was given on every list, divide by the number of lists, and sort from lowest (most likely) to highest. Every submitted list counts, your own included.
3. **You get 100 points for every person you put in exactly the same spot as the group's ranking.** A wrong spot scores nothing, even if it's only one off.
4. **Ties:** people with the same average share a block of spots, and any spot in that block counts. If two people tie for first, they share spots 1 and 2, and putting either of them 1st or 2nd scores.
5. **No list before the timer runs out, no points** that round.
6. **At least two lists are needed.** With only one, that player would set the answer on their own, so the round scores nothing.

A perfect list is worth 100 points per player in the room: 400 with four players, 1,200 with twelve. Picking at random puts about one person in the right spot on average, whatever the group size.

## Example 1: a clear order

Four players. Each list goes from most to least likely.

| List from | 1st | 2nd | 3rd | 4th |
|---|---|---|---|---|
| A | A | B | C | D |
| B | B | A | C | D |
| C | A | B | D | C |
| D | A | C | B | D |

Average positions: A is (1 + 2 + 1 + 1) ÷ 4 = **1.25**, B **2**, C **3**, D **3.75**. So the group's ranking is A, B, C, D.

| Player | Right spots | Points |
|---|---|---|
| A | A, B, C, D | **400** |
| B | C, D (swapped A and B) | **200** |
| C | A, B (swapped C and D) | **200** |
| D | A, D (swapped B and C) | **200** |

## Example 2: a tie at the top

| List from | 1st | 2nd | 3rd | 4th |
|---|---|---|---|---|
| A | A | B | C | D |
| B | B | A | C | D |
| C | B | A | C | D |
| D | A | B | D | C |

A and B both average **1.5**, so they share first place and the block of spots 1–2. C averages **3.25** (3rd), D **3.75** (4th).

- A, B and C each put A and B in spots 1 and 2, and C and D in the right places: **400** each.
- D also gets A and B right, because either order counts, but swapped C and D: **200**.

## Your own vote counts

Your list is part of the average, so it nudges the group's ranking slightly towards your own answer. The effect is small, and the same for everyone. It's what lets the whole room share one ranking and see the same podium.

## Totals and ties

Round points add up. Equal totals share a place on the leaderboard and the podium. Final awards go to one person each, and are skipped when people tie for one.
