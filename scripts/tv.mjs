#!/usr/bin/env node
// Install Live TV on a TV — see scripts/tv-lib.mjs for the commands, or run with no arguments.
import { runVerb, realDeps } from './tv-lib.mjs';

process.exitCode = await runVerb(process.argv.slice(2), realDeps());
