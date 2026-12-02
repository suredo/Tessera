---
type: Evaluation Report
title: "NASA video player: live check"
description: "After A109, the real pipeline offered NASA's files address in three of four offers, and the one tool it finished searched NASA's library but couldn't play, honestly, as its offer lacked that address; the approved ten calls ran out before a second tool, and the runs used eleven, one over."
tags: [reports, generation, connections, runtime]
status: stable
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-02T05:00:00Z }
---

# NASA video player: live check, 2026-12-02

The question: once A109 is delivered (#473, #474, #475), does a request for a NASA video player make a tool that plays a NASA video? The script, [`evals/spikes/media-player/run.ts`](../spikes/media-player/run.ts), drives the whole path in Chrome on a Tessera of its own: the request, the connection Tessera offers, adding it, the tool made through the real pipeline and staging, and a video playing in it. The owner approved 10 calls on 2026-12-02 (ENG-07).

**Result: not yet.** No tool played a NASA video within the approved calls. The sandbox side holds: the rehearsal's canned player, built on the same connection, played a real NASA video. The gap is the offer: the model doesn't always name the address NASA serves its files from, and without it a tool can't play.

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

The script never checked why attempt 1 needed two repairs; the requests log has the failures.

## Cost

| Run | Calls | Input tokens (cached) | Output tokens | Model time | Cost |
| --- | --- | --- | --- | --- | --- |
| 1 | 4 intent | 40,714 (most cached) | 4,092 | 21.1 s | $0.0045 |
| 2 | 4 intent, 1 create, 2 repair (1 create refused) | 109,202 (65,694) | 20,658 | 106.0 s | $0.3174 |
| **Total** | **11, one over the approved 10** | | | | **$0.32** |

Over the cap: the rerun's cap of 7 was computed from run 1's summary, which missed its in-flight call. The harness caps each run, not the owner's total across runs. The script should have counted the ledger, not the summary.

Per stage, run 2: intent p50 about 5.9 s; create 35.1 s; repair 22.8 to 25.4 s. `evals/src/runner/metrics.ts` reads a scenario runner's run, not this script's, so these are from the ledgers.

## Findings

1. **The offer doesn't always name where a service serves its files.** In three of four offers it did; in one it named only the API, though the offer's schema description asks for both. Without the files address, a tool can't play; with it, the rehearsal's player played. The four offers are a small sample.
2. **A tool that can't reach a file says so.** The finished tool explained why it couldn't play instead of failing silently (GEN-08).
3. **The live script's own faults** are fixed or noted:
   - the Stop and Send race (fixed);
   - an in-flight call left after Tessera stopped, which made the summary wrong (noted: a later run counts the ledger);
   - the remaining cap worked out from the summary (noted).

## What would close the gap

Not decided here; for the owner:
- Show the files address in the offer more reliably, for example by naming it in the prompt's connection rules and not only in the schema's description, within the intent budget.
- When a tool finds a file it can't reach, let Tessera offer to add that address to the connection, as it offers a connection (A104).

Either would need its own small decision and a rerun under a new budget.

## Evidence

The run folders are in `test-output/evals/` (ignored by git, ENG-10): `media-player-live-2026-12-02T03-36-38-679Z` (run 1) and `media-player-live-2026-12-02T03-41-26-640Z` (run 2). Each has the ledger, the requests log, `report.json`, the screenshots and both Tessera data folders.
