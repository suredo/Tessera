---
type: Evaluation Report
title: "Connection offers: live check"
description: "The real intent stage offered the right connection for archive videos, a forecast and a movie finder, offered none for a shopping list or a question, and used the person's own archive connection, in six live calls of the approved eight."
tags: [reports, generation, connections]
status: stable
generated: { by: claude-code/claude-opus-5-5, at: 2026-11-29T12:00:00Z }
---

# Connection offers: live check, 2026-11-29

All six cases passed, using **six of the eight calls the owner approved** on 2026-11-29 for A104 ([issue 451](https://github.com/suredo/Tessera/issues/451)). Each was one intent call on the intent route (`claude-haiku-5-5`, low effort), through Claude Code 2.1.332, by [the check](../../docs/code/evals/connection-offer.md). No second ask, provider error, refused call or unknown usage. No tool was made and no other stage was called.

| Case | Request | Expected | What the stage and host decided | Result |
| --- | --- | --- | --- | --- |
| archive-videos | "A video player with a list of videos coming from archive" | Offer archive.org, no key | create, offers `internet-archive` at https://archive.org, no key | Passed |
| weather | "Show me the weather forecast for Lisbon for the next few days" | Offer a service needing no key | create, offers `open-meteo` at https://api.open-meteo.com, no key | Passed |
| movie-finder | "A movie finder that searches The Movie Database by title and shows posters" | Offer one needing a key | create, offers `tmdb` at https://api.themoviedb.org and https://image.tmdb.org, key as the `api_key` parameter | Passed |
| shopping-list | "A shopping list I can tick off at the store" | No offer | create, no connection, no offer | Passed |
| archive-question | "What kind of films does the Internet Archive have?" | Answered, no offer | discuss | Passed |
| archive-existing | The archive request, with `my-archive` at archive.org | Uses `my-archive` | create, chose `my-archive` from the names it was told, no offer | Passed |

The offers' own words, as the card would show them: "Internet Archive", to "list videos from the archive to show in the list and play in the player"; "Open-Meteo", to "get the weather forecast for Lisbon for the next few days"; "The Movie Database (TMDB)", to "search movies by title and get their posters".

## Cost

6 calls; 71,673 input tokens, of which 58,655 were read from the cache; 4,000 output tokens; 22.6 seconds in all. Billed as plan use. The two remaining calls of the approval are not used and don't authorize a repeat.

## Metrics (OBS-03, OBS-04)

Per stage, from the run's ledger (nearest rank over the six calls). Only the intent stage ran.

| Stage | Calls | Time p50 | Time p95 | Input tokens p50 / p95 | From the cache p50 / p95 | Output tokens p50 / p95 |
| --- | --- | --- | --- | --- | --- | --- |
| intent | 6 | 3.8 s | 4.4 s | 7,779 / 16,253 | 7,058 / 14,878 | 708 / 818 |

The intent stage's p95, 4.4 seconds, is within its 10-second target (OBS-04): no miss. Each call took 2.9 to 4.4 seconds. No tool was made, so creation's time, repairs and check results don't apply to this run.

## What this shows, and what it doesn't

- The intent stage fills `neededConnection` from a one-phrase pointer in its prompt and the field's schema description. It used each service's own API addresses and the key way the service documents, with no key in any answer, and kept to no offer where none was needed.
- **The archive's purpose promises playing.** "Play in the player" is more than a tool can do: videos can't play inside a tool, and A76 opens an item's page on its own site instead. The card shows the purpose as the model wrote it. The created tool's left-out note, with slice 3's wording, should say what it can't do; this check didn't reach creation. It is a candidate for a later fix, keeping the purpose to what a tool can do.
- **archive-existing** passed because the model chose `my-archive` by its name. The host's own fallback, which maps an offer to a connection that already reaches its address (`neededConnection`, #454), wasn't needed live; the unit tests cover it.
- **The check was tightened after the run** (#457 review). The movie case now requires TMDB's own API address and its key sent as TMDB documents it (an Authorization: Bearer header or an api_key parameter), and a failed case now stops the run. The recorded answers (`replays/2026-11-29-live.json`) pass the tightened verdicts, which `evals/test/connection-offer.test.ts` re-checks at no cost.
- One answer per case, from one model, on one day: this is a check of the wording, not a measure of how often it holds. The card, the form and the request going on after it are checked in the browser with a scripted model (`e2e/connection-offer.spec.ts`), not here.
