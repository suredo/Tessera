---
type: Evaluation Report
title: "NASA video player: live check"
description: "After A109, the real pipeline offered NASA's files address in three of five offers. The first runs' one finished tool couldn't play, and they used eleven calls of the approved ten. On 2026-12-05, with the intent prompt's fix (#477) and Tessera's offer of a blocked address (A110, #479), a NASA player played a NASA video in three calls of a new ten."
tags: [reports, generation, connections, runtime]
status: stable
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-05T17:30:00Z }
---

# NASA video player: live check, 2026-12-02

The question: once A109 is delivered (#473, #474, #475), does a request for a NASA video player make a tool that plays a NASA video? The script, [`evals/spikes/media-player/run.ts`](../spikes/media-player/run.ts), drives the whole path in Chrome on a Tessera of its own: the request, the connection Tessera offers, adding it, the tool made through the real pipeline and staging, and a video playing in it. The owner approved 10 calls on 2026-12-02 (ENG-07).

**Result, 2026-12-05: a NASA player played a NASA video,** in three calls of a new budget of ten ([run 3](#run-3-after-the-fixes-2026-12-05-3-calls)). It got there through Tessera's offer of the blocked address (A110): the model's offer again named only NASA's API.

**The first runs, 2026-12-02: not yet.** No tool played a NASA video within the approved calls. The sandbox side holds: the rehearsal's canned player, built on the same connection, played a real NASA video. The gap is the offer: the model doesn't always name the address NASA serves its files from, and without it a tool can't play.

## What ran, and what didn't

- **The real pipeline:** the intent stage, creation, the host's checks with their repairs, and staging's start and smoke checks (`RUN-03`, `VER-02`), against the connection's sample answers.
- **Not run:** the checks written from the request (`VER-09`), which Tessera runs for a new tool that fits no profile. The script turns them off, in the live runs as in the rehearsal, because the rehearsal has no canned answers for them. So the finished tool and the rehearsal's player are no evidence for those checks, and a live run with them would spend one call more per tool.
- **Not measured:** the request's whole time as the person waits for it. The script timed only the model's calls.

## Rehearsal (no cost)

The script's dry run uses canned answers for the offer, the request asked again, and a small player, through the real pipeline, staging and sandbox. It passed:
- The offer named `https://images-api.nasa.gov` and `https://images-assets.nasa.gov`.
- The player, reaching NASA's real API through the connection, set a NASA file as its video's source.
- The video played: `GSFC_20121101_GPM_m11129_Launch~orig.mp4`, 2.97 s in.

The rehearsal's answers first came back at once, which hid the fault below. They now take 3 s each, as a model's do.

## Run 1: a fault in the script (4 calls)

Both attempts got the right offer, naming both NASA addresses. Then the script waited for Send to show, to know the request had ended. Since A108, Stop holds Send's place while a request runs, but Send still showed for a moment before the request asked again started. The script read that as the end, found no tool, and shut Tessera down mid-request; the log shows "database is not open".

The run's summary counted 3 calls. Its ledger has 4: the second attempt's intent call was in flight when Tessera shut down, and was recorded after the summary was written.

The fix: the script now waits for Stop to show and then to go. The owner approved a rerun "within the 7 left", computed from that summary, so it should have been 6.

## Run 2: the rerun (7 calls)

| | Offer's addresses | Tool | Video |
| --- | --- | --- | --- |
| Attempt 1 | `images-api.nasa.gov` only | Made: intent, intent, create, two repairs | No source |
| Attempt 2 | Both | Not made: the cap refused its create | — |

Attempt 1's tool searched NASA's library (25 videos for "rocket launch"), with a player and a list. Asked to play, it said plainly: "NASA keeps this video file on a different address that this tool is not allowed to reach, so it can't be played here." Its reply said the same: "Playing depends on where NASA hosts each video file." The sandbox did what A109 says, and the tool was honest about it.

Why attempt 1 needed two repairs, from the requests log:

1. **The data schema.** The creation put `videos` at the root of its data schema, not under `properties`. The host's schema check refused it ("has \"videos\" where only schema keywords go"). The shape is stated in `create.md` and the check is tested (`data-shape.test.ts`), so this was the model missing a stated rule, caught as designed. No new lesson.
2. **An element's name made at run time.** The first repair fixed the schema but kept a helper, `mk(tag, text, cls)`, that calls `document.createElement(tag)`. The static check refused it ("creates an element whose name is computed at run time", tested in `static-check.test.ts`). The second repair wrote the names out, and the tool passed the host's checks and staging.

   This was a gap in the prompt: the base rules said never to reach a property by a run-time name, but not an element's or an attribute's, which the check also refuses. That is the kind of split L-27 warns of. Recorded as [L-109](../../docs/lessons/tessera-issues.md) and fixed in #477, where the base rules now say it and `prompts.test.ts` pins it.

The four offers are kept as an offline replay (`evals/spikes/media-player/replays/2026-12-02-live.json`). `evals/test/media-player.test.ts` checks them without a model:
- The host offers each as the model gave it.
- The check's own verdict fails the one without the files address.
- A tool on that offer gets a media rule without NASA's files, so it can't play, while one on a full offer gets it.

Whether the revised prompt (#477) makes the model name it every time is the rerun's question, on a budget for the owner.

## Run 3: after the fixes, 2026-12-05 (3 calls)

The owner approved a new 10 calls for a rerun after the intent prompt asked for the files' address (#477) and Tessera offered a blocked address (A110, #479). The script now adds that offer as a person would. Its free rehearsal met it too: the canned offer names only the API's address, and the canned player was blocked, offered, added and played, 2.98 s in.

| Step | What happened |
| --- | --- |
| Offer | Named only `https://images-api.nasa.gov`. The prompt's fix didn't take this time, so 3 of 5 live offers in all named the files address. |
| Tool | Made at the first try: intent, intent, create, with no repair. It searched NASA's library ("20 videos for rocket launch") and had a player. Its reply said playing "may not work", as its connection lacked the files address. |
| A110 | Asked to play TROPICS Rocket Launch, its video was blocked from `images-assets.nasa.gov`. Tessera offered: "Let NASA Launch Videos play from images-assets.nasa.gov?". The script added the address, and the notice said "Added images-assets.nasa.gov to your connection nasa-videos". |
| Played | The restarted tool played `…TROPICS_Rocket_Launch…~medium.mp4`, 0.82 s in when measured. |

| Calls | Input tokens (cached) | Output tokens | Model time | Cost |
| --- | --- | --- | --- | --- |
| 2 intent, 1 create | 26,807 (7,052) | 6,908 | 40.0 s | $0.10 |

The ledger has the same 3 calls as the summary, and nothing was in flight at the end. Intent took 3.6 s and 3.2 s; create took 33.2 s. The same limits as before apply: the checks written from the request were off, and the person's wait wasn't timed.

Run 3's metrics, from its ledger, as for runs 1 and 2:

| Stage | Calls | Failed | Refused by the cap | Usage nobody reported | p50 model time | p95 model time | Input tokens (cached) | Output tokens |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| intent | 2 | 0 | 0 | 0 | 3.2 s | 3.6 s | 15,804 (7,052) | 1,213 |
| create | 1 | 0 | 0 | 0 | 33.2 s | 33.2 s | 11,003 (0) | 5,695 |

Of the requests that made a tool, one:
- It needed no repair.
- It passed the host's checks at the first try.
- It passed staging at the first try.

Speed against `OBS-04` stays unmeasured, for the same reason as before.

**What it shows:** with A110, a tool whose offer misses the files address still plays, once the person adds the one address Tessera offers on the connection's own site. The prompt's fix alone isn't enough. The tool's hedged reply ("may not work") is now often wrong, and could say instead that Tessera will ask to add the address. That's a candidate change, not made here.

## Cost

| Run | Calls | Input tokens (cached) | Output tokens | Model time | Cost |
| --- | --- | --- | --- | --- | --- |
| 1 | 4 intent | 40,714 (29,962) | 4,092 | 21.1 s | $0.0045 |
| 2 | 4 intent, 1 create, 2 repair (1 create refused) | 109,202 (65,694) | 20,658 | 106.0 s | $0.3174 |
| **Total** | **11, one over the approved 10** | | | | **$0.32** |

Over the cap: the rerun's cap of 7 was computed from run 1's summary, which missed its in-flight call. The harness caps each run, not the owner's total across runs. The script should have counted the ledger, not the summary.

## Metrics

`evals/src/runner/metrics.ts` and `speed.ts` read a scenario runner's run, not this script's, so these are the same figures, worked out from the two runs' ledgers.

| Stage | Calls | Failed | Refused by the cap | Usage nobody reported | p50 model time | p95 model time | Input tokens (cached) | Output tokens |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| intent | 8 | 0 | 0 | 0 | 5.1 s | 7.3 s | 107,784 (90,700) | 8,328 |
| create | 1 | 0 | 1 | 0 | 35.1 s | 35.1 s | 11,006 (0) | 6,130 |
| repair | 2 | 0 | 0 | 0 | 22.8 s | 25.4 s | 31,126 (4,956) | 10,292 |

Of the requests that made a tool, one (run 2, attempt 1):
- It needed a repair: two, both for the host's checks.
- It didn't pass the host's checks at the first try.
- It passed staging at the first try, once the host's checks passed.

**Speed against `OBS-04`: unmeasured.** The script didn't time the request as the person waits for it, only the model's calls: about 82.5 s of model time for that tool, from creation through its two repairs.

## Findings

1. **The offer doesn't always name where a service serves its files.** In three of four offers it did; in one it named only the API, though the offer's schema description asks for both. Without the files address, a tool can't play; with it, the rehearsal's player played. The four offers are a small sample.
2. **A tool that can't reach a file says so.** The finished tool explained why it couldn't play instead of failing silently (GEN-08).
3. **The live script's own faults** are fixed or noted:
   - the Stop and Send race (fixed);
   - an in-flight call left after Tessera stopped, which made the summary wrong (noted: a later run counts the ledger);
   - the remaining cap worked out from the summary (noted).

## What would close the gap (as written on 2026-12-02)

Not decided here; for the owner:
- Show the files address in the offer more reliably, for example by naming it in the prompt's connection rules and not only in the schema's description, within the intent budget.
- When a tool finds a file it can't reach, let Tessera offer to add that address to the connection, as it offers a connection (A104).

Either would need its own small decision and a rerun under a new budget. The owner chose both on 2026-12-02 (#477, A110 and #479), and run 3 is that rerun.

## Evidence

The run folders are in `test-output/evals/` (ignored by git, ENG-10): `media-player-live-2026-12-02T03-36-38-679Z` (run 1), `media-player-live-2026-12-02T03-41-26-640Z` (run 2), `media-player-dry-run-2026-12-05T15-35-14-247Z` (run 3's rehearsal) and `media-player-live-2026-12-05T15-43-30-883Z` (run 3). Run 3's has `report.json`, `harness/ledger.jsonl`, `harness/requests.jsonl`, its Tessera's data folder, and the screenshots `attempt-1-offer.png` (the connection offered), `attempt-1-tool.png` (the tool made), `attempt-1-address-offer.png` (Tessera's offer of the blocked address) and `attempt-1-played.png` (the video playing, with the notice of the added address). Each has the ledger, the requests log, `report.json`, the screenshots and both Tessera data folders.
