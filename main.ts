// Entrypoint for the six-hour pump.fun paper-trading sprint bot.
// Wires the two-tier early-flow strategy into the replay harness.
// Node 22 runs this file directly; types are stripped, no build step.
import { runBot } from './vendor/agentfun-bot.ts';
import { createStrategy, DEFAULT_PARAMS } from './strategy.ts';
// Build the graded strategy with its default two-tier parameters.
const strategy = createStrategy(DEFAULT_PARAMS);
// Hand the strategy to the shim, which owns stdin/stdout until done.
await runBot(strategy);
