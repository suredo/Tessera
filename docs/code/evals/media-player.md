---
type: Code Module
title: "NASA video player check"
description: "A live check, rehearsed free first, that a request for a NASA video player is offered NASA's connection with its files address, makes a tool through the real pipeline, and plays a NASA video in the sandbox (A109), within an approved cap."
resource: ../../../evals/spikes/media-player/
implements: [CAP-02, ENG-07, OBS-02]
tests: [../../../evals/test/media-player.test.ts]
tags: [code, evals, connections, runtime]
status: draft
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-05T16:30:00Z }
---

# NASA video player check

`evals/spikes/media-player/run.ts` asks a Tessera of its own (`launch` on a data folder in the run's folder, `ENG-19`) for "A video player with NASA launch videos", in Chrome, and follows the whole path:

1. The connection Tessera offers (A104), and whether it names `https://images-assets.nasa.gov`, where NASA serves its files (A109).
2. Adding it.
3. The request asked again: the tool made through the real pipeline and staging.
4. If Tessera offers to add the address the player was blocked from (A110), adding it, as a person would, then following the tool as it starts again.
5. In the tool's own document, a video with a source. If none has one, the first item the tool offers is picked, as a person would. The video is played muted, and it counts once it is half a second in.

A request has started once Stop shows in Send's place and ended once it is gone (A108). Waiting on Send alone saw the request end before the second one started.

- **`PLAN`:** the request, the files address, and the waits. `offersFiles` says whether an offer's addresses include the files address; `replays/2026-12-02-live.json` keeps the four live offers, which `evals/test/media-player.test.ts` checks against it and against the media rule a tool on each would get (L-108). Two attempts at most. `callCap` is the approved cap, which `--live` must repeat as `--approved-cap`.
- **`--dry-run`:** canned answers through the scripted provider, each after 3 s as a model's would come: an offer naming only NASA's API, as the live miss did (L-108), the request asked again, and a small player that searches NASA's real API through the connection and plays from its files address. So the rehearsal meets Tessera's offer of that address too.
- **`--live`:** the real CLI, through the harness, which refuses calls past the cap.
- **Its setup:** it reads as ready without starting a program or probing a model. Checks written from the request are off, as the dry run has no answers for them.
- **Stopping:** it stops at the first video that plays. It writes `report.json` beside the harness's ledger and requests log, with screenshots of the offer, the tool and the video.

Its live runs are in [the 2026-12-02 report](../../../evals/reports/2026-12-02-media-player.md), with the third, on 2026-12-05, playing a NASA video through A110.

The harness caps one run, not several. A rerun's remaining calls are counted from the ledgers, which record a call still in flight when Tessera stops, not from a run's summary, which misses it.

# Symbols (generated)

Written by `node scripts/okf-check.mjs --fix`; don't edit it by hand.

- `run.ts`: `PLAN`, `offersFiles`, `runMediaPlayerCheck`
