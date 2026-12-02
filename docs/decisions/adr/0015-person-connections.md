---
type: Decision
title: "ADR 0015. Outside services through connections the person adds"
description: "Decides D11 (CAP-02, A65): no vetted sources; the person adds a connection to any service, a tool uses one by name through the host, reads run freely, a tool's first write through a connection is confirmed, and checks never reach the real service."
tags: [decisions, capabilities, outside-data, security]
status: draft
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-02T09:00:00Z }
---
# ADR 0015. Outside services through connections the person adds

Decides [D11](../open/d11-outside-data.md), due at the start of M4 (A42), and amends `CAP-02`. The approach is the owner's choice of 2026-11-14, after a comparison of movie sources (the Internet Archive, TMDB, OMDb and Wikidata) for the movie finder (T7).

## Context

`CAP-02` planned host-owned providers on vetted sources, chosen by Tessera, with only search terms sent. The owner doesn't want Tessera to choose: a person may want data from a particular API, to add something to a service through its API, or anything else, and Tessera shouldn't limit what they can reach.

What must still hold:

- **A tool's code is written by a model and read by no one.** It runs beside the person's data. If it could reach any address, a bad answer, or text injected into what it fetched (`SEC-02`), could send the workspace anywhere, unseen (`RUN-01`).
- **History and undo stop at the machine.** A write to an outside service (a post, a delete, a payment) can't be undone by Tessera (`DATA-04`).
- **A key in a tool's code can be read by the tool.** Any tool, or anything injected into one, could leak it.
- **Every candidate is checked before the person sees it** (`VER-02`, `VER-03`), and a check must not do anything real (`BRG-06`).

The comparison put to the owner, for the movie finder: the **Internet Archive** (no key; public-domain films that play on its site; mostly older films, uneven fields), **TMDB** (almost every film; a key per person, non-commercial use only, its logo and a notice, cached at most 6 months; where a film can be streamed, rented or bought, by country, from JustWatch, credited as such, with a link to TMDB's page rather than to the film ([watch providers](https://developer.themoviedb.org/reference/movie-watch-providers)); the comparison put to the owner wrongly said TMDB doesn't say where a film can be watched), **OMDb** (IMDb-based details; a key, 1,000 requests a day free, posters only for patrons) and **Wikidata** (film facts, no key, a descriptive User-Agent and a processing-time limit). The recommendation was the Internet Archive first. The owner chose none, as below.

## Decision

1. **The person adds connections.** In Tessera's settings, a connection names a service, the addresses it may reach (a host such as `api.example.com`, with its scheme), and, if the service needs one, a key or token and how it is sent. Tessera chooses no sources: any service the person names can be one. Keys are stored by the host, never in a tool or its data, and never sent to a model. **Amended by A104 (2026-11-29):** when a request needs a service no connection reaches, Tessera may propose a connection in the conversation, which the person can edit and must confirm before it is added; the key, if any, is typed by the person there. Nothing is ever added without the person.
   **A section of its own** (A71, the owner's choice of 2026-11-14): Connections, beside the trash and the status, and from the first-run screen. The form asks whether the service needs a key, in three plain choices, a header first as Authorization: Bearer, and keeps the key in a hidden field; the list shows each connection's addresses and how its key is sent, never the key; removing one is confirmed.
2. **A tool uses a connection by name,** as it uses the clock or the chart helper: it declares the capability, and calls a bridge action with the connection's name, a path under its addresses, and the request. The host makes the request, adds the key, and returns the answer with where it came from. Generated code still never fetches anything itself, and the sandbox is unchanged (`RUN-01`), but for a tool's own player, point 6 (A109).
   **Only the connections it was built for** (A66, the owner's choice of 2026-11-14). The names of the connections a tool uses are part of its version, recorded when it is created or edited to use them, and the checks confirm it uses no other before the person sees it. A call through any other connection is refused, so a weather tool can never read through the person's bank connection, or carry what it holds there. Using another connection takes an edit, which the person sees.
3. **Reads run freely.** A request that only reads (GET, HEAD) runs without asking.
4. **A tool's first write through a connection is confirmed.** The first request that may change something (POST, PUT, PATCH, DELETE) from a tool through a connection asks the person, in plain words, where it goes and what it sends: the connection's name, the action in plain words (send, change, delete), the address without the key, and the text it sends, cut to a few lines with a way to see it all, with Allow and Don't allow (A70, the owner's choice of 2026-11-14). Once they allow it, that tool's later writes through that connection run without asking. They can take the permission back at any time in the details view.
5. **Checks never reach the real service.** In staging, a connection answers with recorded or made-up answers, never the service, so building and checking a tool reads and writes nothing outside.
   **Sample answers carried by the tool** (A69, the owner's choice of 2026-11-14). A tool's version carries, for each connection it uses, a few sample answers by path, written with the tool, and in staging a request gets the sample whose path matches it best. Checks then see realistic data: a movie finder's list renders, and its behavior check means something.
6. **What comes back is data, never instructions** (`SEC-02`). Wherever it is quoted to a model, it is quoted as data. Images in an answer that the tool shows are fetched by the host and handed over as assets (`DATA-11`): **handed over, never kept** (A75, the owner's choice of 2026-11-14), as the bytes and type an asset is shown with, checked as an asset is, while a tool being checked gets a placeholder; a page or video opens in a new browser tab through the host, after the person clicks, as before: **only an address under one of the tool's own connections** (A76, the owner's choice of 2026-11-15), never with the key, with no way back to Tessera.
   **A tool's own player** (A109, the owner's choice of 2026-12-01): a tool may play video and audio, with their caption tracks, straight from the addresses of its own connections, outside checks, never with the connection's key. Its document allows media from those origins and nothing else; a tool being checked gets none. This is the one place the browser, not the host, reaches a connection's site for a tool: a tool could put some of its data in an address it plays, to its own connections' sites only; the details view doesn't list those loads; and the browser may send its own cookies for that site when its settings allow.
   **An address its player was blocked from** (A110, the owner's choice of 2026-12-02, once [#472](https://github.com/suredo/Tessera/issues/472) delivers it): when a running tool's media is blocked from an https address on the same site as one of its connection's, Tessera offers to add it to that connection, and nothing is added until the person adds it.
7. **The details view shows each tool's connections, its permission to write, and its recent requests** (where, when, read or write, the outcome), never the key (`OBS-01`).
   **Beside the checks** (A72, chosen by Claude Code on 2026-11-14, for the owner's review at the end of M4): each connection by name, with what the tool may do through it in plain words, Take back beside an allowed permission, and a connection the person no longer has said as not added. **Recent requests** (A73): each request of a running tool, kept with the workspace, the newest 50, with the address the tool asked for before the host adds the key; the details list the newest 20 in plain words.

## Consequences

- D11 is closed without a source. The movie finder (T7) is tested through a connection to whatever movie service its scenario sets up, so the release acceptance keeps it.
- `CAP-02` becomes connections: its search-terms-only rule becomes "only what the tool's request says, to the connection's addresses", and P7 says so.
- New work for M4: the connections settings, key storage, the bridge action and capability, the first-write confirmation, staging's recorded answers, and the details view's part ([#349](https://github.com/suredo/Tessera/issues/349)). The threat model gains a row for connections.
- A tool's version records the connections it uses: the artifact's contract gains a list of connection names, empty for every earlier tool (`CON-04`); with A69, a map from each name to the sample answers its checks get.
- Rejected: **vetted sources only** (the owner's choice: too limiting); **tools fetching any address** (an unreviewed tool could send the person's data anywhere, and a check would reach the real service); **confirming every write** (the owner chose the first write per tool and connection, so a tool that posts often stays usable); **any tool using any connection** and **asking on a tool's first read** (the owner chose a tool's own connections, A66).
- Open for later: whether a connection can be shared between people or exported with a workspace (a key must never travel in an archive), and limits on how often a tool may call.
