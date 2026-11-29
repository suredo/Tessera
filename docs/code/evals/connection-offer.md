---
type: Code Module
title: "Connection offer check"
description: "Six requests through the real intent stage check that Tessera offers the connection a request needs, and only then (A104), through a capped provider with a free fake-CLI rehearsal."
resource: ../../../evals/spikes/connection-offer/
implements: [CAP-02, GEN-08, ENG-07, OBS-02]
tests: [../../../evals/test/connection-offer.test.ts]
tags: [code, evals, generation, connections]
status: draft
generated: { by: claude-code/claude-opus-5-5, at: 2026-11-29T12:00:00Z }
---

# Purpose

Checks the intent stage's offer of a connection a request needs (A104, [issue 451](https://github.com/suredo/Tessera/issues/451)) against the real model. The owner approved at most eight live calls on 2026-11-29: six requests, one intent call each on the intent route, the cheapest, with a second call per case only if the stage asks again. No tool is made, and no other stage is called. The [live check](../../../evals/reports/2026-11-29-connection-offer.md) passed all six cases in six calls.

The cases: archive videos with no connections (offers archive.org, no key); a weather forecast (offers a service needing no key); a movie finder on The Movie Database (offers TMDB's own API, https://api.themoviedb.org, with its key as TMDB documents it: an Authorization: Bearer header or an api_key parameter); a shopping list (offers nothing); a question about the archive (answered, never an offer); and archive videos when the person has `my-archive` at archive.org (uses it, never offers it again).

# Entry points

- `run.ts`: `PLAN` freezes the requests, what each expects and the call caps. `caseProvider` refuses any stage but intent, and a third call in a case. `judge` turns the host's decision, the intent and what the host's connection lookup makes of it into a verdict. `runConnectionOfferCheck` asks each case through the harness, on its own evaluation data folder, with the connection the case says exists. `node evals/spikes/connection-offer/run.ts --dry-run` rehearses with the fake CLI; `--live --approved-cap 8` uses the real CLI. Run live only within the owner's approved budget.

# Invariants

Each case has a new evaluation data folder under `test-output/evals`, never the person's data (`ENG-19`). The harness refuses calls past the cap, and the budget never grows. A failed case stops the run (`ENG-07`): the cases after it stay blocked and counted, and cost nothing. A test may give a dry run its own provider, never a live one. The report holds each case's decision, the offers, the costs and the intent stage's p50 and p95 time and tokens against its target (`OBS-03`, `OBS-04`); the answers are kept beside it, and the live run's in `replays/`, which the test re-judges at no cost. The check covers the intent stage's answer and the host's handling of it, not the card in the app (`e2e/connection-offer.spec.ts` covers that with a scripted model) or the tool made after it.

# Symbols (generated)

Written by `node scripts/okf-check.mjs --fix`; don't edit it by hand.

- `run.ts`: `PLAN`, `caseProvider`, `judge`, `runConnectionOfferCheck`
