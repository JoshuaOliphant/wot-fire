# Context

Words this game's code and issues use.

- **Season turn order**: whose turn it is and what the game does or waits for next. Every ruled
  province gets one turn a season, in an order shuffled fresh each time. One module, `src/turns.ts`.
- **Order**: what a province does with its turn. A province that has acted is done for the season.
- **Defense**: an AI army marched on a province of the player's and waits for the player's answer.
- **Season report**: what happened since the last report, shown when the season turns. The next
  season starts once it is dismissed.
- **Chronicle**: the running log of the whole game, capped at 200 lines. The season report does not
  read from it.
