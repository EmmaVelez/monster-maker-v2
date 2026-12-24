/**
 * Balance / soak simulation: plays full all-bot games for every player count
 * with and without the optional rules and prints a short summary.
 *
 *   npx tsx tools/simulate.ts            # 10 seeds per configuration
 *   npx tsx tools/simulate.ts 40         # 40 seeds per configuration
 */
import { botAction } from '../game-core/src/bot';
import { applyAction, countAllCards, createGame, winnersFromScores } from '../game-core/src/engine';
import { thresholdFor } from '../game-core/src/data/cards';
import type { GameState, RewardKey } from '../game-core/src/types';

const seedsPerConfig = Number(process.argv[2] ?? 10);
const ALL_REWARDS: RewardKey[] = ['monstersDefeated', 'monstersPlaced', 'labyrinthCards', 'trapsDrawn', 'treasuresDiscarded'];

interface Stats {
  games: number;
  unfinished: number;
  maxSteps: number;
  stepTotal: number;
  topScores: number[];
  winnerReached: number;
  battles: number;
  battleWins: number;
  trapsSprung: number;
  trapsIgnored: number;
  endPhaseGames: number;
}

function play(n: number, seed: number, opts: { shortGame?: boolean; rewardKeys?: RewardKey[] }): { state: GameState; steps: number } {
  let s = createGame(
    Array.from({ length: n }, (_, i) => ({ id: `b${i + 1}`, name: `Bot ${i + 1}`, isBot: true })),
    { seed, ...opts },
  );
  let steps = 0;
  while (s.phase !== 'finished' && steps < 4000) {
    const actorId = s.pending ? s.pending.playerId : s.players[s.current]!.id;
    s = applyAction(s, actorId, botAction(s, actorId));
    const counts = countAllCards(s);
    if (counts.adventure !== 125 || counts.treasure !== 25) {
      throw new Error(`Card conservation violated at seed ${seed}: ${JSON.stringify(counts)}`);
    }
    steps += 1;
  }
  return { state: s, steps };
}

const configs: { label: string; opts: { shortGame?: boolean; rewardKeys?: RewardKey[] } }[] = [
  { label: 'standard', opts: {} },
  { label: 'short + all rewards', opts: { shortGame: true, rewardKeys: ALL_REWARDS } },
];

const totals = new Map<number, Stats>();
let allUnfinished = 0;
let globalMaxSteps = 0;

for (const n of [2, 3, 4, 5, 6]) {
  for (const cfg of configs) {
    const stats: Stats = {
      games: 0, unfinished: 0, maxSteps: 0, stepTotal: 0, topScores: [], winnerReached: 0,
      battles: 0, battleWins: 0, trapsSprung: 0, trapsIgnored: 0, endPhaseGames: 0,
    };
    for (let i = 0; i < seedsPerConfig; i++) {
      const seed = 1000 * n + i * 37 + (cfg.opts.shortGame ? 500 : 0) + 1;
      const { state, steps } = play(n, seed, cfg.opts);
      stats.games += 1;
      stats.stepTotal += steps;
      stats.maxSteps = Math.max(stats.maxSteps, steps);
      globalMaxSteps = Math.max(globalMaxSteps, steps);
      if (state.phase !== 'finished') {
        stats.unfinished += 1;
        allUnfinished += 1;
        continue;
      }
      const top = Math.max(...state.scores!.map((r) => r.total));
      stats.topScores.push(top);
      const winnerIds = winnersFromScores(state.scores!);
      if (winnerIds.some((id) => state.scores!.find((r) => r.playerId === id)?.reachedChest === true)) stats.winnerReached += 1;
      if (state.endPhase) stats.endPhaseGames += 1;
      for (const l of state.log) {
        if (l.kind === 'battle') {
          stats.battles += 1;
          if (/defeats|banish|eliminated/i.test(l.text)) stats.battleWins += 1;
        }
        if (l.kind === 'trap') {
          if (/Thief in hand ignores/.test(l.text)) stats.trapsIgnored += 1;
          else if (/keep only 1 card|kept 1 card/.test(l.text)) stats.trapsSprung += 1;
        }
      }
    }
    totals.set(n * 10 + (cfg.opts.shortGame ? 1 : 0), stats);
    const avgTop = stats.topScores.length ? Math.round(stats.topScores.reduce((a, b) => a + b, 0) / stats.topScores.length) : 0;
    console.log(
      `${n}p ${cfg.label.padEnd(20)} games=${stats.games} finished=${stats.games - stats.unfinished} avgSteps=${(stats.stepTotal / stats.games).toFixed(1)} maxSteps=${stats.maxSteps} avgWinningScore=${avgTop} threshold=${thresholdFor(n, cfg.opts.shortGame)}`,
    );
  }
}

const all = [...totals.values()];
const sum = (pick: (s: Stats) => number): number => all.reduce((n, s) => n + pick(s), 0);
const finished = sum((s) => s.games) - allUnfinished;
console.log('---');
console.log(`games=${sum((s) => s.games)} finished=${finished} unfinished=${allUnfinished} maxSteps=${globalMaxSteps}`);
console.log(`avg winning score=${Math.round(sum((s) => s.topScores.reduce((a, b) => a + b, 0)) / Math.max(1, sum((s) => s.topScores.length)))}`);
console.log(`battles=${sum((s) => s.battles)} decisive=${sum((s) => s.battleWins)} trapsSprung=${sum((s) => s.trapsSprung)} trapsIgnoredByThief=${sum((s) => s.trapsIgnored)} endPhaseGames=${sum((s) => s.endPhaseGames)}/${finished}`);
if (allUnfinished > 0) process.exitCode = 1;
