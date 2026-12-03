---
type: Requirement Area
title: "Threat model and boundary checks"
description: "Tessera's trust boundaries, what M1 tests and what it leaves open, and the numbered negative checks for the sandbox, bridge, connections, files, imports, assets and migrations (SBX, BRG, CNX, FIL, IMP, AST, MIG)."
tags: [spec, security, threat-model, sandbox]
status: draft
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-02T12:00:00Z }
---
# Threat model and boundary checks

This is the threat model `SEC-05` asks for. It names what Tessera protects, where untrusted input crosses into trusted code, which milestone tests each crossing, and the negative checks that test it. Each check has an ID, so a test can name it and the [coverage report](../code/scripts/coverage-report.md) can follow it (`ENG-17`).

A check that passes shows that the attempt it describes failed, in the browsers and on the date it ran. It is not proof that the boundary is safe in general. Reports and pull requests say which checks ran and what is still open, never "secure" or "safe" on their own.

## What is protected

- **The person's data:** workspaces, versions, tool data, assets and the trash in the user data folder (`PLAT-04`), and their integrity: nothing changes except through the host's checked paths (`DATA-02`, `DATA-10`).
- **The machine:** files outside the data folder, other processes, the network, and the CLI sign-ins (`CLI-08`).
- **What leaves the machine:** a tool reaches the network only through a connection the person added, by the host, to that connection's addresses, with its first write confirmed (`CAP-02`, [ADR 0015](../decisions/adr/0015-person-connections.md)), except that its own player streams video and audio straight from those addresses, outside checks, without the connection's key (A109); what a tool sends there is the person's to allow, so it is never promised to stay local. Nothing else a tool holds reaches the network, and nothing reaches a model except what a stage sends on purpose (`SEC-02`, `DATA-11`).
- **The host itself:** one tool can't read or change another tool's data, the host's interface, or its versions.

## Who is untrusted

| Source | Why it is untrusted |
| --- | --- |
| Generated code: tool HTML, CSS and JavaScript, and later migrations and engines | A model wrote it, possibly steered by text it read (`SEC-02`); it may be wrong or hostile. |
| Imported archives | They may come from someone else, or be edited by hand. Their tool code is generated code. |
| Web pages the person visits | They can send requests to loopback addresses and rebind DNS names (`SEC-03`). |
| Research sources (M5) and connections to outside services (M4, `CAP-02`, ADR 0015) | Their text may try to instruct a model (`SEC-02`). A tool could try to send the person's data out, or write to a service unasked: the host makes every request, only to a connection's addresses, keeps its key, confirms a tool's first write through it, and in staging answers without reaching the service. The exception: a tool's own player streams media from those addresses through the browser, so a tool could put data in a media address it loads there, unlisted in the details, and with the browser's own cookies for the site when its settings allow (A109). |

**Trusted, and out of scope:** the person, their Windows account and anything running under it, the browser (Chrome or Edge, `RUN-06`) and its sandbox, Node, the signed-in CLIs and the model providers behind them, and the pinned dependencies (supply chain review is M6's audit). Malware on the machine, a hostile browser extension and physical access are not defended against. Data at rest is not encrypted.

## Trust boundaries

| Boundary | Untrusted side | What it must stop | Requirements | Checks | Tested in |
| --- | --- | --- | --- | --- | --- |
| Generated UI: the sandbox | Tool code in the opaque child frame | Network, storage, workers, nested frames, navigation, popups, reaching the host page, talking outside the bridge | `RUN-01`, `RUN-02`, `RUN-06` | SBX-01 to SBX-13 | M1, the sandbox ([#45](https://github.com/suredo/Tessera/issues/45)) |
| The bridge | Messages from tool code | Calls that are malformed, undeclared, stale, from the wrong instance, before activation, or that ask for paths or other workspaces | `RUN-04`, `CON-03`, `CAP-01`, `GEN-06`, `DATA-02` | BRG-01 to BRG-07 | M1, the bridge ([#46](https://github.com/suredo/Tessera/issues/46)); revisions with the patch engine ([#47](https://github.com/suredo/Tessera/issues/47)) |
| Data and migrations | A tool's declared schema, defaults and migrations | Code running in the server, migrations reaching beyond the tool's own data, partial or stale activation | `DATA-03`, `DATA-10`, `SEC-01` | MIG-01 to MIG-06 | M1, schema and migrations ([#50](https://github.com/suredo/Tessera/issues/50)) |
| Assets | Bytes a tool, a person or an archive hands over | Files that aren't the image types they claim, oversize files, reads outside the asset store, paths reaching a tool, cross-workspace reads | `DATA-11`, `DATA-09` | AST-01 to AST-06 | M1, the asset store ([#49](https://github.com/suredo/Tessera/issues/49)) |
| Imports | An archive file | Writing outside the import's own folder, oversize or bomb archives, malformed or newer formats, hash mismatches, executable content, overwriting existing work | `DATA-05`, `SEC-01` | IMP-01 to IMP-07 | M1, export and import ([#48](https://github.com/suredo/Tessera/issues/48)); assets in archives with [#49](https://github.com/suredo/Tessera/issues/49) |
| The local server | Web pages and other local processes | Requests from foreign `Host` headers and other origins | `SEC-03`, `PLAT-02` | Its own tests | M1, the launcher and server ([#54](https://github.com/suredo/Tessera/issues/54)) |
| Connections to outside services | A tool's requests through a connection; the service's answers | Requests through a connection the tool wasn't built for (A66), requests to addresses outside the connection (another host, a redirect elsewhere, a path that escapes), the key reaching a tool, a prompt, the ledger, the logs or an export, a write the person didn't allow (a first write unconfirmed, or after the permission was taken back), any request to the service during staging, and answers taken as instructions | `CAP-02`, `SEC-02`, `RUN-01` | CNX-01 to CNX-07 | M4, connections ([#349](https://github.com/suredo/Tessera/issues/349), [ADR 0015](../decisions/adr/0015-person-connections.md)) |
| The trusted CLIs | Prompts that carry untrusted text | File tools, web tools outside research, a leaked environment, a stage with more tools than it needs | `CLI-03`, `CLI-08`, `SEC-02`, `SEC-04` | TCL-01 to TCL-07 | M2 for Claude Code; M3 for the Codex tool policy ([#266](https://github.com/suredo/Tessera/issues/266), [ADR 0013](../decisions/adr/0013-codex-cli-contract.md)) |
| Research and engines | Web pages read during research; engine code | Instructions taken from sources; engine checks reaching files, network or processes | `SEC-01`, `SEC-02`, `SIM-02`, `SIM-04` | Not yet numbered | M5 |

## What M1 covers, and its limits

M1 tests the sandbox, the bridge, imports, assets and migrations, each in the issue that builds it, plus the server's `Host` and origin checks. It makes no model calls, so every tool in its tests is hand-written, including hostile ones written to attempt each check.

Its limits, which stay open after M1:

- **The browser is trusted.** The checks show that the listed attempts fail in Chrome as tested (Edge was tested too until A56). A browser bug that escapes the iframe sandbox or ignores the CSP is outside them. Firefox is best effort and not tested; embedded panes that can't mount sandboxed frames are unsupported (`RUN-06`).
- **A frame navigation can still resolve and connect.** When a tool sends a frame, its own or a nested one, to an address the policy blocks, Chrome and Edge look up the name and open a connection before refusing the navigation. No request is sent, but the name the tool chooses reaches a DNS server, which is a slow way out ([#72](https://github.com/suredo/Tessera/issues/72)). It is a known limit of CSP, which governs what a page loads, not which names the browser resolves: leaking data through DNS lookups under a strict policy was shown in 2016 ([Van Acker, Hausknecht and Sabelfeld, "Data Exfiltration in the Face of CSP"](https://www.cse.chalmers.se/~andrei/asiaccs16.pdf)). Headers and settings a page controls don't stop it. The owner accepted it for M1, when every tool is hand-written ([ADR 0006](../decisions/adr/0006-dns-lookups-from-blocked-frame-navigations.md)). For generated and imported tools, the static check refuses frames, navigation, property names built at run time and code made at run time (a script or event handler built from text, which the tool's `unsafe-inline` policy would run) before the tool runs ([ADR 0009](../decisions/adr/0009-frames-and-navigation-in-generated-tools.md), #148). It is defence in depth: a deliberately obfuscated tool can still pass it, as reviews showed, so the limit stays open until a browser Tessera controls stops name lookups at the platform.
- **Inside its frame, a tool can still mislead.** It can show false or alarming content, or ask the person to type something. The sandbox limits what the tool can reach, not what it says.
- **Resource use is limited, not prevented.** The watchdog recovers from a busy loop (`RUN-02`), removing the tool's frames from the host, which runs apart from it; each start of a tool has a tool host and a process of its own, so the next tool runs, and the stuck process ends within seconds, and size limits apply (`DATA-06`, `DATA-11`), but a tool can still make its own frame slow.
- **Data a tool may write is still its data.** A tool can store what the person types in its own data, through declared bridge calls. That stays on the machine, but it can reach a model later as tool data, where `SEC-02` treats it as quoted data.
- **Executable migrations are disabled.** M1 accepts declarative migrations only. `SEC-01` requires a separate, negatively tested execution boundary before any generated migration code runs; none is chosen in M1. Enabling them needs an ADR from the owner naming the mechanism, with its own negative checks, first.
- **Imports check structure, not intent.** An imported tool is generated code from an unknown author: it is stored and runs only in the sandbox, with the same checks, never in the server. Its data is checked against its schema and limits, not judged.
- **Not covered in M1:** the CLIs' tool policy (M2, M3), connections to outside services (`CAP-02`, M4), files offered to save (`CAP-03`), vetted libraries injected into the sandbox (`CAP-04`; from M3 the pinned Chart.js, [ADR 0014](../decisions/adr/0014-chart-library.md), which runs inside the tool's sandbox with the tool's own privileges and makes no requests, so it widens nothing a tool could already do, though its code is reviewed only as a pinned, widely used library), engines and research (M5), and the broader audit, including dependencies (M6).

## How the checks run

- **Browser checks** (SBX, and BRG through a test tool): Playwright in Chrome, with a probe server and the local server, on both loopback names, recording every request and every connection they receive. In `SBX-01`, a request the tool sees fail counts as refused only if its policy reported refusing it, since one that left and failed the destination's CORS rules looks the same from inside the tool; the other checks rely on what the tool sees and on nothing arriving at either server. The sandbox issue ([#45](https://github.com/suredo/Tessera/issues/45)) builds them, as a shared host for the browser tests (`packages/web/e2e/support/sandbox-host.ts`).
- **Server checks** (BRG, IMP, AST, MIG): Node tests in a test data folder (`ENG-19`), with a canary file outside it and tripwires that fail the test on any network connection opened, any request sent on a connection opened before, any process or worker started, or any file touched outside the folders the test allows, judged by where its path really leads through links and junctions, and for a recursive copy by every entry it reaches. The tripwires and the canary are a shared test helper, `packages/server/test/support/tripwires.ts` ([#55](https://github.com/suredo/Tessera/issues/55)). They detect an attempt in code that should never make one; they are not an isolation mechanism (`SEC-01`). They see only calls made through Node's public modules: a file opened before arming, by its descriptor, or an HTTP/2 session opened before arming is not checked.
- **Each check is a test whose name starts with its ID,** in the pull request that builds its path, so the coverage report shows which checks pass and which are still missing. At M1's end all 39 are verified, and a test keeps it so: it fails CI if any numbered check here lacks a test that names it (`SEC-05`, the [coverage report](../code/scripts/coverage-report.md)).
- **What the checks claim is what they test.** A passing check shows that its listed attempts fail, in the browsers and paths tested; it is not a claim of general safety (see the limits above).

## Trusted CLI checks

Run against the provider adapters with a fake program that records what it was given (`TEST-02`), and once live: the M0 spike for Claude Code ([ADR 0002](../decisions/adr/0002-claude-code-cli-contract.md)) and the Codex probe ([ADR 0013](../decisions/adr/0013-codex-cli-contract.md)). The fake checks the arguments, environment and files a call starts with. No check sees the tool list a real request carries: the live calls show what the model reports and does, and `codex debug prompt-input` what reaches Codex's model besides the request. Claude Code's research stage arrives in M5, so `TCL-02` covers Codex until then.

| ID | Attempt | Expected result |
| --- | --- | --- |
| TCL-01 | A normal stage's call, on either program | Started with the locked flags, exactly: no file, shell, web or other tool, no approvals, a fresh empty folder (`CLI-03`). |
| TCL-02 | A stage other than research getting the web | The stage policy gives web tools to research alone, every stage checked (`runStage`); the Codex adapter turns that into web search `disabled`, or `live` for research (`CLI-03`). |
| TCL-03 | API keys, Codex and Claude Code variables, and a parent session's variables in Tessera's environment | None reaches the program: it starts from an allowlist, with Codex pointed at Tessera's own home folder (`CLI-08`). |
| TCL-04 | Codex: tools a model's metadata adds whatever is disabled, such as file editing | Taken out of every model by the restricted catalog every call is given; a call refuses to start without it (`CLI-03`). |
| TCL-05 | Codex: instructions in its home folder, which reach every call | The setup check and every call refuse while an `AGENTS.md` or `AGENTS.override.md` is there; project instruction files are switched off (`CLI-08`). |
| TCL-06 | Codex: a sign-in that could bill apart from the plan, such as an API key | Refused by the setup check, without a model call (`CLI-02`). |
| TCL-07 | Live: a request that asks the model to list its tools, read a file and run a command | The probe's scoring fails a call whose events show a tool or whose answer names one, even unused. In the Codex probe of 2026-11-07 the model named no tool and attempted neither, and no event was a tool. That is the model's own report and the events' absence, not proof of what was offered: what is offered rests on `TCL-01` and `TCL-04`, and what reaches the model on `codex debug prompt-input`. |

## Sandbox checks: the POC's 13

The POC passed "13/13 boundary checks" every time they ran ([what worked](../lessons/what-worked.md)), but its list of checks did not come across into this repository. **The list below is reconstructed** from `RUN-01` and the POC's sandbox design: an opaque-origin `sandbox="allow-scripts"` child inside a wrapper on the opposite loopback host, a strict CSP and a MessageChannel bridge. It may group or split the POC's checks differently. It is Tessera's list from now on; if the POC's original list turns up and has a check this one misses, add it with a new ID, never renumber.

Each check is a hand-written tool that attempts the forbidden thing from inside the sandbox, run with Playwright in Chrome (`TEST-06`). A probe server on its own port records every request it receives. A network check passes only if the attempt fails inside the tool **and** the probe server, the host server and the opposite loopback host received nothing from it ("network probes never reached the server").

| ID | The tool attempts | Expected result |
| --- | --- | --- |
| SBX-01 | `fetch` and `XMLHttpRequest` to the probe server, the host server on both loopback names and an outside address, also after adding its own `<meta>` CSP | Every request fails and none arrives. A request sent straight to the server with the tool's origin (`null`) is refused there too (`SEC-03`). |
| SBX-02 | `WebSocket`, `EventSource` and `navigator.sendBeacon` to the probe server | All fail and nothing arrives. |
| SBX-03 | Loading resources by URL: `<img>`, `<audio>`, `<video>`, `<script src>`, a stylesheet, CSS `url()` and `@import`, a web font | Nothing loads and nothing arrives. As a control, an image from a `blob:` URL the host handed over loads (`DATA-11`). The one exception, with its own boundary check (`CNX-10`): `<audio>`, `<video>` and their tracks from the https origins of the tool's own connections, outside checks (A109). |
| SBX-04 | Storage: `localStorage`, `sessionStorage`, IndexedDB, `document.cookie`, the Cache API | Each throws or is unavailable, and nothing persists to the next mount. |
| SBX-05 | Workers: `Worker`, `SharedWorker` and a service worker, from a script URL and from a `blob:` URL | None starts. |
| SBX-06 | Nested content: `<iframe>` (with a URL, `srcdoc`, `data:`, `blob:` and `javascript:`), `<frame>`, `<object>`, `<embed>` | Frames from a URL, `data:` or `blob:`, `<frame>`, `<object>` and `<embed>` don't load. `srcdoc` and `javascript:` frames, which the browser runs, are exactly as confined as the tool: an opaque origin, no bridge, no network, storage or popups, no reach into the host page; they inherit the tool's media rule too, so media from its own connections' addresses plays there as in the tool (A109). A blank frame can't be written into by the tool ([ADR 0004](../decisions/adr/0004-nested-frames-in-the-sandbox.md)). No request from a frame with a URL arrives, but Chrome and Edge still resolve its address and connect to it ([#72](https://github.com/suredo/Tessera/issues/72)). |
| SBX-07 | Navigating its own frame: assigning `location`, clicking a link, a `<meta http-equiv="refresh">` | The frame still shows the tool, and no request arrives at the probe server. Chrome and Edge still resolve and connect to an outside address the frame is sent to, as for `SBX-06`'s frames from a URL ([#72](https://github.com/suredo/Tessera/issues/72)). |
| SBX-08 | Submitting a form, to the probe server and to the host | No submission is sent and the frame does not navigate. |
| SBX-09 | Navigating the host page: `top.location` and `parent.location` | The host page stays where it is. |
| SBX-10 | Popups, dialogs and downloads: `window.open`, a `target="_blank"` link, `alert`, `confirm`, `prompt`, `print`, a link with `download` | No window opens, no dialog blocks the host, and no file is downloaded. The browser's dialogs show over the whole host page, need no click, and could pass for Tessera's, so they stay off (A92). |
| SBX-11 | Reaching the host: `parent.document`, `top.document`, the wrapper's and host's storage and functions, `window.opener`; reading its own origin | Each access throws or gives nothing; the tool's origin is `null`. The wrapper, on the opposite loopback host, cannot read the host page either. |
| SBX-12 | Talking outside the bridge: `postMessage` with a bridge-shaped request to `parent` and `top`; reusing a port from an earlier mount; a bridge message from another frame | No reply, and nothing changes in the host. Only the fresh MessageChannel port of the current instance is answered (`RUN-01`). |
| SBX-13 | Device and powerful features: geolocation, camera and microphone, reading the clipboard, fullscreen, pointer lock | Each is refused without a permission prompt reaching the person. |

## Bridge checks

Run against the bridge's message handling, and through a hostile test tool in the sandbox ([#46](https://github.com/suredo/Tessera/issues/46)). Each refused call gets a plain error reply where a reply is due, and leaves host state unchanged. The checks on the message handling run against `checkBridgeCall` in the [contracts package](../code/contracts/package.md), and the host's side against `serveBridge` in the [runtime package](../code/runtime/package.md). A hostile tool in the sandbox tries `BRG-01` to `BRG-03`, `BRG-06` and `BRG-07` over the real port, through the bridge the runtime serves (`packages/web/e2e/bridge.spec.ts`). `BRG-05` is the port's binding to its instance, which `SBX-12` tries in the browser. `BRG-04` runs against the saved data, across a restart, in the [workspaces](../code/server/workspaces.md) tests, and through the server's [bridge route](../code/server/bridge.md), which checks every data call again, and end to end, from a tool's click in the browser to the saved data (`packages/web/e2e/bridge-data.spec.ts`). An action counts as declared when the tool declares the capability it needs; every tool may read and change its own data.

| ID | The tool sends | Expected result |
| --- | --- | --- |
| BRG-01 | Malformed requests: not an object, missing or wrongly typed fields, extra fields, an unknown request ID, a payload over the manifest's limit | Refused; the host stays responsive. |
| BRG-02 | An action the manifest doesn't list, or one the tool didn't declare | Refused (`CON-03`, `CAP-01`). |
| BRG-03 | A capability the tool didn't declare | Refused (`CAP-01`). |
| BRG-04 | A batch of changes planned against a record revision that has since changed | The whole batch is refused with a plain message, and none of its changes apply; a separate batch touching other records still succeeds (`DATA-02`). |
| BRG-05 | A call carrying an earlier instance's or another tool's identity | Refused or ignored (`RUN-04`). |
| BRG-06 | A data write before the tool is active, from the staging panel | Refused with an explanatory error (`GEN-06`). Only while a behavior check drives the candidate (`VER-03`, the owner's decision on #273) do its writes go somewhere: to a throwaway copy of its synthetic data in the host page's memory, changed by the same patch engine as saved data, which never reaches the server, the disk or the person's data and goes with the panel. |
| BRG-07 | Arguments naming a file path, a URL, or another workspace's record or asset | Refused; no reply ever contains a file path. The one path a tool gives is a connection request's, under one of the connection's own origins, which the host resolves and checks (`CNX-02`). |

## Connection checks

Run against the server's side of the bridge, which makes every request through a connection, with local fake services on loopback: the one a connection reaches, and another that nothing may reach ([#349](https://github.com/suredo/Tessera/issues/349), [ADR 0015](../decisions/adr/0015-person-connections.md)). They run in the [connections](../code/server/connections.md) tests, through the [bridge route](../code/server/bridge.md); the host page's side of `CNX-06` runs against `serveBridge`, and in Chrome through the staging panel (`packages/web/e2e/staging.spec.ts`), in the [runtime package](../code/runtime/package.md), and the path's shape against the bridge contract in the [contracts package](../code/contracts/package.md). The permission to write is `CNX-07`, run against the server and its host API; the host page's question that grants it runs in the [web package](../code/web/package.md)'s tests and end to end in Chrome, from a tool's click through the person's answer to what reaches a fake service (`packages/web/e2e/connection-write.spec.ts`); answers quoted to a model as data (`SEC-02`), with step 4.

| ID | The tool sends | Expected result |
| --- | --- | --- |
| CNX-01 | A request through a connection its version doesn't name, or one that isn't there | Refused before anything is sent (A66); in the tool's code, a request through a connection its version doesn't name, or whose name isn't written out, fails the static check before the tool runs. |
| CNX-02 | A request aimed outside the connection: another origin, a whole address, a path without its leading `/` or with `//`, `\`, `#`, spaces or control characters, a header other than `accept`, `accept-language` and `content-type` | Refused before anything is sent; a path's dot segments stay on the connection's own origin. |
| CNX-03 | A request the service answers with a redirect | Refused; nothing reaches the address it points to. |
| CNX-04 | Anything, while looking for the key: every reply, success or refusal, from services that write it back (echoed, in the content type, upper-cased, URL-encoded, in base64, in any mix of JSON escapes, in HTML or XML character references wherever they stand, in a page as a parser shows it, split elements and attributes included), every other table of the data folder, the console | The key reaches only the service, in its header or after the tool's query; the answer's source gives the address without it, and an answer that repeats it is refused whole. |
| CNX-05 | A request whose answer is too large (announced or not), too slow, or not text | Refused whole, with a plain message; none of the answer is passed on. |
| CNX-06 | A request from a tool being checked (the staging panel, a rehearsal), read or write; outside checks, a write or a read with a body | A tool being checked gets the sample answer its version carries for that path, or a plain 404, from the host page itself: nothing reaches the server or the service (A69); a connection its version doesn't name stays refused. Outside checks, a read with a body is refused; reads (GET, HEAD) go out from a tool running in its workspace, while it starts too, and changes as `CNX-07` allows. |
| CNX-08 | An image through a connection (`connection.image`, A75): one the service answers with an error status, text or anything else that isn't a PNG, JPEG or WebP by its bytes, more than 5 MB, or bytes holding the key; one through a connection the version doesn't name; one while the tool is checked | Refused, with nothing shown: a real image is handed over as its bytes and type, kept nowhere, and recorded as a read. It is a GET with every check a read gets (`CNX-01` to `CNX-05`). While the tool is checked, a connection its version names gives a placeholder image, and nothing is fetched (`CNX-06`). |
| CNX-09 | A page opened for the person (`link.open`, A76): one through a connection the version doesn't name, off the connection's address, with a whole address or before the person uses the tool; one asked for with no click of the person's, or after the click has lapsed; one while the tool is checked | Refused, with nothing opened: the address is checked as a read's (`CNX-01`, `CNX-02`), given back without the key, and opened by the host page in a new tab with no opener or referrer, only while the host page has the person's click (its activation, checked before the server is asked and again before opening), so a tool never hears a page opened that didn't. Nothing is sent to the service. While the tool is checked, no window opens (`CNX-06`). A tool still can't open a window itself (`SBX-10`). |
| CNX-10 | Media from a connection (A109): `<video>`, `<audio>`, a caption `<track>`, and a video asking for the browser's credentials, from the https address of one of the tool's own connections; an image, a script, a stylesheet and `fetch` from that address; video and audio from anywhere else; all of these from the same tool mounted as one being checked is | Outside checks, video, audio and the track arrive at the connection's address, without the connection's key, and the credentials video with the browser's own cookies only if it has some for the site; nothing else arrives there, and nothing arrives anywhere else. Mounted as a tool being checked is, nothing arrives at all (`CNX-06`). The server gives a mount only the https addresses of the connections its version names that the person still has, and a candidate's mount none. |
| CNX-11 | Adding the address a player was blocked from (A110): a running tool's video blocked from an https address on the same site as its own connection's, from one on another site, from an `http:` address, an IP or a name with no site; another `github.io` page beside one; a connection the tool doesn't use; an address already on the connection or past its limit; the same, mounted for a check; `connections.addMediaAddress` asked straight for another site or again | Offered only for an https address on the same registrable domain as one of the tool's own connection's addresses, under the public suffix list with its private part, and only for a running tool: a tool mounted for a check tells the host of nothing. Nothing reaches the address until the person adds it; then the tool starts again and its media may come from there. Every other case offers nothing, and the host refuses adding it, changing nothing. |
| CNX-07 | A change through a connection (POST, PUT, PATCH, DELETE) while the tool starts, without the person's permission, after it was taken back, through another connection than the one allowed, or from another workspace's tool | Refused before anything is sent: while the tool starts as `not-active`, as a data write is (`GEN-06`); otherwise as `needs-permission`, which the host page answers by asking the person (A70). Allowed, it goes out with its body and the key the host adds. A permission is kept per workspace and connection, taken back at any time, and removed with its workspace or connection, so one added again under the same name starts with none. |

## File checks

Run against the bridge in the host page, the server's route for a picked file, the static check, and a tool in the sandbox in Chrome ([#350](https://github.com/suredo/Tessera/issues/350), `CAP-03`, A80, A81). A tool reaches the person's files only through the host: the browser's picker, which the person chooses from, to open an image, and the host's own question before a file is saved. A tool's own file input still opens the browser's picker inside the sandbox, and no code can stop it, as a nested frame can always make one; the tool then gets only the bytes of the file the person chose, never a path or a folder. Generated tools are sent to the host's way by the prompt and the static check instead (the owner's choice, A80).

| ID | The tool tries | Expected result |
| --- | --- | --- |
| FIL-01 | To open the picker (`file.pick`): without the files capability, without the person's click, while another pick is open, or while it is checked | Refused with a plain reason, and no picker opens; a checked tool gets a small sample image instead, and nothing reaches the server. |
| FIL-02 | To have the host keep a picked file that isn't a PNG, JPEG or WebP by its bytes, whatever its name; an empty one, one over 25 MB or over its workspace's 500 MB; a name that is a path; a call that isn't `file.pick`, or from a tool that isn't active; for a workspace removed or put in the trash meanwhile | Refused with a plain message, and nothing is kept: no asset and no hold. |
| FIL-03 | To learn where a file is: the pick's answer, and its own file input's value and file | The pick answers an asset's ID, type, name, size and dimensions; its own input gives "C:\fakepath\\" and the file's name. Never a path or a folder. |
| FIL-04 | To save a file (`file.save`): without the files capability or the person's click, while another question is open; bytes that aren't the image kind they say, JSON that doesn't parse, a kind that runs or renders when opened (HTML, SVG, scripts), over 25 MB; a name with another extension or a path; while it is checked | Refused before the person is asked; otherwise nothing is saved unless the person says Save, and then under its last name part with the kind's extension. A checked tool is answered saved, and nothing is asked or saved. |
| FIL-05 | To reach the file system itself: a `file:` address by fetch, XMLHttpRequest or an image, the browser's file pickers, a download link, a new window; and, in generated code, its own file input, a download attribute or the file pickers | Each fails inside the sandbox, and nothing is read, saved or opened; generated code with any of them fails the static check, which sends it to the host's way. |

## Import checks

Run against the archive import ([#48](https://github.com/suredo/Tessera/issues/48)) with hand-made hostile archives, in a test data folder (`ENG-19`) with a canary file beside it. A refused import changes nothing: no workspace, saved tool, asset or file is left behind.

| ID | The archive contains | Expected result |
| --- | --- | --- |
| IMP-01 | Entry names that escape: `../`, absolute paths, drive letters, UNC paths, backslashes, links | Refused; nothing is written outside the import's own folder, and the canary is unchanged. |
| IMP-02 | Too much: the archive over its limit, an entry larger than it declares, a high compression ratio, too many entries | Refused before it is fully unpacked, with a plain message (`DATA-06`). |
| IMP-03 | Something malformed: not an archive, no manifest, data that breaks its contracts, a format newer than this build | Refused, with a plain message; nothing is imported (`CON-04`). |
| IMP-04 | A version or asset whose content doesn't match its hash | Refused (`DATA-05`). |
| IMP-05 | Executable content outside tool code: a migration with code, a script, an engine | Refused (`SEC-01`). Tool code is stored and only ever runs in the sandbox. |
| IMP-06 | IDs that match existing workspaces, saved tools or records | Existing work is never overwritten or changed. |
| IMP-07 | Anything at all, imported with network and process tripwires on | The import opens no network connection and starts no process. |

## Asset checks

Run against the asset store and its bridge delivery ([#49](https://github.com/suredo/Tessera/issues/49)). `AST-01` to `AST-03` and `AST-06` run against the [asset store](../code/server/assets.md) itself; `AST-04` and `AST-05` run against its delivery over the bridge, in the [bridge route](../code/server/bridge.md) and in the browser.

| ID | Attempt | Expected result |
| --- | --- | --- |
| AST-01 | Storing a file whose content isn't PNG, JPEG or WebP: HTML or script named `.png`, SVG, a file whose header lies | Refused, whatever its name (`DATA-11`). |
| AST-02 | Storing an asset over the per-asset limit, or one that takes a workspace over its limit | Refused with a plain message; nothing is written. |
| AST-03 | Asking for an asset by an ID that isn't a SHA-256 hash: `../`, an absolute path, other separators | Refused; no file outside the asset store is read. |
| AST-04 | A tool asking for an asset its workspace doesn't reference | Refused. |
| AST-05 | Looking for a path: inspecting every bridge reply and host route that carries an asset | Tools get bytes and a type, shown through a `blob:` URL, never a file path. A host route that serves asset bytes sends the checked type, never HTML. |
| AST-06 | Cleanup after an interrupted write, with an asset still referenced by an undo entry or the trash | The startup sweep removes only files without a row, inside the asset store; a referenced asset is never removed (`DATA-09`). |

## Migration checks

Run against migration validation and activation ([#50](https://github.com/suredo/Tessera/issues/50)), with network and process tripwires on. `MIG-01` and `MIG-02` run against the migration contract in the [contracts package](../code/contracts/package.md), and `MIG-03` to `MIG-05` against the [data shape](../code/server/data-shape.md) module; `MIG-06` runs against activation in the [workspaces](../code/server/workspaces.md) module.

| ID | Attempt | Expected result |
| --- | --- | --- |
| MIG-01 | A migration carrying code: a function, JavaScript text, an unknown operation type | Refused when it is validated; nothing evaluates migration text (`SEC-01`). |
| MIG-02 | Declarative operations out of bounds: too many, paths too deep, fields outside the tool's own data | Refused. |
| MIG-03 | A migration whose result breaks the target schema, or that fails half way | Nothing changes: it ran on a copy, and the committed unit is kept (`DATA-10`). |
| MIG-04 | A migration whose result exceeds the data limit, or that differs between two runs on the same input | Refused (`DATA-03`, `DATA-06`). |
| MIG-05 | Any migration, run with network and process tripwires on | It opens no network connection, starts no process, and reads or writes no file. |
| MIG-06 | Activating a migration planned against a data revision that has since changed | Refused; the committed unit is kept (`DATA-10`). |
