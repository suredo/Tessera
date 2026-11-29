---
type: Evaluation Report
title: "UI redesign: closing report"
description: "What the UI redesign milestone delivered across both design rounds, each exit criterion with its evidence, the final comparison of all 17 mockup states, the full suite on the closing commit, live calls, what the milestone learned, and where each open item goes. Signed off by the owner on 2026-11-29."
tags: [reports, milestone, ui-redesign]
status: stable
generated: { by: claude-code/claude-opus-5-5, at: 2026-11-29T04:30:00Z }
---

# UI redesign: closing report, 2026-11-29

Milestone: [UI redesign: the tool comes first](../../docs/roadmap/ui-redesign.md). **Status: signed off by the owner on 2026-11-29, after hands-on testing.**

The goal was that the tool comes first: it opens at its declared width with the conversation and workspaces out of the way, one ask bar in a footer, a 64 px header with every tool action, and a phone layout. The first design round's seven mockup states, and the second round's ten (the first run, Settings, My tools and Trash, approved on 2026-11-25), in `design/ui-redesign/`, are the approved design.

## What was delivered

37 pull requests merged, #409 to #450 (#409, #410, #417, #419, #421 to #436, #438, #443 to #450), each reviewed by Codex before merging. Issues #411 to #415, #420 and #440 to #442 are closed; #416 closes with this report.

| Deliverable | Pull requests | Result |
| --- | --- | --- |
| Approved scope, mockups and the reworded `APP-01` | #409 | Delivered |
| Tools declare `comfortable` or `wide`, in the contract, prompt and check; earlier tools stay readable (#411) | #410 | Delivered; checked live in two calls ([width check](2026-11-20-ui-width.md)) |
| The header with Undo, History, Save, full screen and one More menu (#412) | #417, #423, #427, #428, #435 | Delivered |
| The workspaces drawer, replacing the left column (#413) | #419, #429 | Delivered |
| Focus, the footer ask bar, and the conversation floating in four corners or docked on the right, remembered (#414) | #421, #425, #426, #433 | Delivered |
| The phone screen and the conversation as a modal bottom sheet (#415) | #431, #432 | Delivered |
| The look: the sage tints, fewer borders, text actions, the mockups' sizes, icons and colors (#416) | #430, #433, #435, #436 | Delivered, with the departures the owner approved (below) |
| A rule and a tool for comparing the app with its design: `ENG-32` (A93) and `pnpm design:compare`, at the browser tests' widths and at each mockup's own size, with measured differences | #424, #434 | Delivered; all 17 states since the second round |
| The second design round: its ten mockups and decisions A100 to A103 | #443, #444 | Delivered |
| The first-run screen: the invitation and large field, the first request as a conversation, and the first tool opening in Focus (#440) | #444, #445, #448 | Delivered |
| One Settings page: AI program, Connections and This computer (#441) | #446, #447 | Delivered |
| My tools and Trash: one list each, text actions, More for the rest (#442) | #449, #450 | Delivered |

Also: the roadmap's status corrected (#422), one browser test quarantined under `ENG-20` (#438, issue #437), and open decision D13 recorded from the owner's test (#452, below).

## Exit criteria

| Criterion | Result | Evidence |
| --- | --- | --- |
| All the mockup states work at the relevant desktop or phone width, with the host keeping its workspace, library, version, import, trash and setup actions | Met | The final comparison below; the browser specs `chat-layout`, `tool-header`, `workspace-drawer`, `shell`, `request`, `chat`, `app`, `history`, `library`, `trash`, `archives`, `connections` and `status` in the full suite |
| Switching chat or drawer state keeps the running tool, its scroll and unfinished input | Met | "APP-01, APP-11, RUN-02: chat toggles, floating corners and docking preserve runtime, input and scroll"; "modal drawer contains focus and preserves the tool, input and scroll"; "header panels keep the running tool, unfinished input and its scroll" |
| The width declaration is checked from one contract definition, schemas agree, and earlier tools stay readable | Met | #410's contract and compatibility tests; the generated schemas' test |
| Browser checks at 1280 px and 320 px: keyboard, modal focus containment and return, automated accessibility | Met | The layout specs run at both widths (A56); axe checks in `a11y`, `tool-header`, `workspace-drawer` and `chat-layout`, with Settings, My tools and its open More menu, and Trash among them; the sheet's and drawer's focus tests |
| CI passes and the owner signs off this report; no live calls beyond the approved four | Met | The full suite below; the owner's sign-off on 2026-11-29; 2 of the 4 approved calls used |

## The final comparison (`ENG-32`)

On `df14e76`, after a fresh build, `pnpm design:compare` compared all 17 states with their mockups at the mockups' own sizes (1440x900, 390x844) and at 1280 and 320 px. Slices 7 to 9 compared their own states before merging, after every fix; the closing run confirms them and the first round's seven, which this round's changes to the drawer's rows and dates touched. Each difference left is one the owner approved, or content:

| State | Result |
| --- | --- |
| a-focus, b-chat-floating, c-chat-docked, d-workspaces-open, g-wide-tool, e-mobile, f-mobile-chat | Match, apart from the approved differences; the drawer's bottom rows are now Import from a file, Trash and Settings, as its mockup has them |
| h-start, i-start-working, j-start-setup, k-start-mobile | Match, apart from the approved differences; the first tool opens in Focus (A100); `j-start-setup`'s notice is as tall as the setup check's own words |
| l-settings, m-settings-mobile | Match; a ready program keeps its path after its version, as `PLAT-03` requires |
| n-library, o-library-mobile | Match; My tools lists by name; its More is named "Actions for …" as in the drawer, both kept by the owner |
| p-trash, q-trash-mobile | Match |

The approved departures, each recorded in the [decision log](../../docs/decisions/decision-log.md):

- **A89:** the tool's card fits its page (at least 20rem), not the mockup's fixed 700 px.
- **A94:** no "Today · tool" line above the messages; the Position menu lines up with its button.
- **A95:** each recent row keeps its More menu, shown on hover or focus.
- **A96:** the tool's page keeps the UI standard's #f9faf8; the ask bar keeps the controls' #81867e border.
- **A97:** the scrollbar's reserved room, so the tool sits 7.5 px left of centre or is 15 px narrower; Save's darker border; the floating title after its grip; the UI standard's text colors; 44 px Send and phone Open conversation, so the ask field is narrower.
- **A98:** Close conversation stays 44 px; the drawer search keeps the controls' border.
- **A99:** the docked divider's handle is darker than the mockup's, for 3:1 contrast.
- **A103:** the first run keeps the Workspaces drawer, and its Details is a quiet link once something was asked.

Not differences in the app: the mockups show other sample tools, dates and content; `d-workspaces-open`'s page is 18 px taller than its window; the mockup's New tool plus is drawn green on green by its own stylesheet; the phone mockups draw a home indicator.

**Not checked:** hover and focus styles against the mockups, real phones, screen readers, and windows other than these four sizes. The comparison is by eye and by measuring named parts; a part no selector names is seen only in the pictures.

## The full suite on the closing commit

The closing commit is `df14e76` on `main`, the merge of #450, the last code change; #452 after it changes docs only. CI's [run 46202733932](https://github.com/suredo/Tessera/actions/runs/46202733932) there: **every job passed** (`ENG-31`).

| Check | Result |
| --- | --- |
| typecheck, lint, format:check, secrets, build | passed |
| unit tests (`test`) | passed: 120 files, 1,235 tests |
| OKF check, merge-ready, coverage | passed |
| Windows platform | passed |
| Windows browser tests, three parts | passed: **401 passed, 2 skipped**, in Chrome, every spec at 1280 px and the layout specs at 320 px |

The two skipped tests are quarantined under `ENG-20`: `file-pick.spec.ts:108` (#437, M4) and `samples.spec.ts:28`, whose issue #214 was closed while the test is still skipped. Neither belongs to this milestone; both are listed below.

## The owner's test

On 2026-11-29 the owner tested the app by hand on the development folder (`pnpm dev`) and signed off. One finding: "A video player with a list of videos coming from archive", on a Tessera with no connections, was answered "Tessera can't make that … Tools here can't reach the internet … visit archive.org". Through a connection to the archive a tool can list its videos and open each one there (A76), so most of it was possible, and the reply didn't say so: the create stage's "cannot" rule doesn't mention connections. The owner wants Tessera to offer the connection itself. Recorded as open decision [D13](../../docs/decisions/open/d13-offered-connections.md) (#452) and issue #451; the owner chose its option A, Tessera proposes and the person confirms, to be decided in the decision log and built next.

## What the milestone learned

- **Behaviour tests don't check a design.** The first four slices passed every test and review while a menu opened in the wrong corner and most of the mockups' look was missing. `ENG-32` now asks each look-changing pull request to compare named mockup states, and only the owner approves a departure.
- **Scaled pictures hide sizes, and "matches" by eye was often wrong.** Pairs of a 1440 px mockup shrunk beside a 1280 px app hid a 16 px strip under the footer, stretched drawer rows and a 40 px Send that three pull requests called 44 px. Measuring at the same size found them; `pnpm design:compare` now does both.
- **Measuring isn't enough either.** After the measurements showed only approved differences, reading the pictures found a missing divider handle, other icons, paragraph gaps, and in the second round the first-run title's secondary colour and the field's black text. The final check reads every picture as well.
- **A fixture can hide a layout.** The sage page of Settings came from the first-run screen, so it showed only with no workspaces, which the Settings states had; the Trash state, with a workspace kept, showed the gap (#449).
- **A reviewer reading CSS can find what tests don't.** Codex, unable to render, found that a My tools form squeezed the tool's name to no width on desktop (#450); axe and visibility checks passed. The test now measures where the form and the name sit.
- **Matching a mockup can break a rule.** The mockup's handle had 2:1 contrast, under the 3:1 `APP-11` needs, and Settings' mockup leaves out a path `PLAT-03` requires; the rule wins in both.
- **Hands-on testing finds what the design doesn't cover.** The owner's first request found a wording gap in generation (D13) that no mockup state could show.

## Live calls

**2 of the 4 calls the owner approved** on 2026-11-20, for the width check ([report](2026-11-20-ui-width.md)), billed as plan use. No other live call was made by an assistant; the owner's own requests while testing are theirs.

## Coverage

From `pnpm coverage` on `df14e76` (current milestone M4): 173 of 189 requirements due are verified, 16 proposed. The redesign's requirements, `APP-01` to `APP-11` and `RUN-02`, are among the verified ones.

## Open items and where they go

| Item | Where it goes |
| --- | --- |
| #416, verify and polish all the states | Closes with this report |
| #451 and D13, Tessera offers the connection a request needs | M4; the owner chose option A, to be recorded in the decision log and built next |
| #418, Chrome's `ERR_NO_BUFFER_SPACE` in CI | Moved to M4 with the owner's approval, 2026-11-24 |
| #437, the quarantined `file-pick` test | M4, where its test belongs; fixed before M4 closes (`ENG-20`) |
| `samples.spec.ts:28`, still quarantined under the closed #214 | Not this milestone's; to reopen #214 or file a new M4 issue, for the owner to choose |
| Pages with no mockup: History and Details | They take the new tints and header but keep their outlined buttons; no approved design covers them |

**Sign-off:** the owner, 2026-11-29.
