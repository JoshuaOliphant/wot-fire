import { aiProvinceTurn } from '../src/ai';
import { captorDecides, defendWithCaptains, exileCaptive } from '../src/rules';
import { MENACE } from '../src/setting';
import { dismissReport, next, pass, type Next } from '../src/turns';
import type { GameState } from '../src/types';

/**
 * Take one step of a game with the AI answering for the player too, for the sim and the tests.
 * When the player's nation falls, the game follows another living nation so it can play on.
 */
export function step(s: GameState): Next {
  const n = next(s);
  switch (n.kind) {
    case 'order':
      aiProvinceTurn(s, n.province);
      pass(s, n.province);
      break;
    case 'defense':
      defendWithCaptains(s);
      break;
    case 'captive':
      // a menace lord can only be exiled
      if (s.heroes[n.lord].owner === MENACE) exileCaptive(s, n.lord);
      else captorDecides(s, [n.lord]);
      break;
    case 'report':
      dismissReport(s);
      break;
    case 'over': {
      const heir = Object.values(s.factions).find((f) => f.alive && f.id !== MENACE);
      if (!n.winner && heir) s.player = heir.id;
      break;
    }
  }
  return n;
}
