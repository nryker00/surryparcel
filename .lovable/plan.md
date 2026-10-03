# Fix: OBXF "couldn't itemize" on parcel 590700025308

## Why it happened

That parcel's record card has one outbuilding row: **MH PARK 6** (AYB 1992, value $133,000). On this card's PDF, the description text "MH PARK 6" is printed 4 pixels higher on the page than the numbers on the same line (y=226 vs y=222). The parser in `src/lib/obxf.ts` groups text into rows by rounding the vertical position to 3-pixel buckets, so the description and its numbers landed in two separate "rows":

- The description row had no numbers → skipped
- The numbers row had no description → skipped

Result: zero items parsed, so the panel showed the "couldn't itemize this card" fallback. Cards where the text and numbers are perfectly aligned (like the earlier test parcels) parse fine, which is why this only showed up on some parcels.

## The fix

In `src/lib/obxf.ts`, replace the fixed 3-pixel bucket grouping with tolerance-based row clustering:

1. Sort the table tokens by vertical position (top to bottom).
2. Walk through them, adding each token to the current row if its y is within ~6px of the row's tokens; otherwise start a new row.
3. Keep everything else the same (code/description/AYB/value extraction).

This merges slightly offset text like "MH PARK 6" with its numbers, while still keeping genuinely separate rows apart (rows on these cards are ~12+px apart).

## Verification

- Run the parser logic against the real downloaded card for 590700025308 and confirm it returns one item: description "MH PARK 6", AYB 1992, value 133000, with the red "No OBXF Code Added" warning (this row has no code).
- Re-check the previously working parcel (408100871296) still parses its 3 items correctly.
- `bunx tsgo --noEmit` and build check.

## Technical details

- Only file changed: `src/lib/obxf.ts` (the `rows` grouping block, lines ~34–39).
- No UI, data, or backend changes.
