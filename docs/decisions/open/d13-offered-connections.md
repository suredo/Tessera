---
type: Open Decision
title: "D13. Tessera offers the connection a request needs"
description: "Decided on 2026-11-29 by A104: Tessera proposes the connection a request needs, and the person confirms it."
tags: [decisions, outside-data, connections]
status: deprecated
generated: { by: claude-code/claude-opus-5-5, at: 2026-11-29T05:00:00Z }
---
# D13. Tessera offers the connection a request needs

> **Decided** by the owner on 2026-11-29 in [A104](../decision-log.md), option A: Tessera proposes and the person confirms; ADR 0015 point 1 is amended. Built under [issue 451](https://github.com/suredo/Tessera/issues/451). What follows is the original question.

Requirements: `CAP-02`, `GEN-08`, `GEN-12`, `SEC-02`. Would amend [ADR 0015](../adr/0015-person-connections.md) point 1. **Decide after the owner signs off the UI redesign**, before more connection work.

## Why it came up

Testing the redesign on 2026-11-29, the owner asked for "a video player with a list of videos coming from archive" on a Tessera with no connections. The create stage answered "cannot": tools "can't reach the internet", visit archive.org instead. Through a connection to `https://archive.org`, a tool can list the archive's videos and open each one's page there (A76), so the request was mostly possible; nothing said so. The owner: Tessera should add the connection itself when it is needed, so things are easier for the person.

## What must still hold

ADR 0015 made the person add connections because a connection decides where data may leave the computer. A tool's code is written by a model and read by no one; if a model's answer, or text injected into what a tool fetched (`SEC-02`), could open a route to any address, the workspace could be sent anywhere, unseen (`RUN-01`). "Tools fetching any address" was rejected there. Keys never reach a model.

## The proposal

1. **Tessera proposes.** When a request needs an outside service and no connection reaches one, the intent stage names the service it would need, and the conversation offers a ready-made connection in plain words: "To list videos from the Internet Archive, Tessera needs to reach archive.org. Add a connection named archive, to https://archive.org, with no key?"
2. **The person confirms, in one click.** Nothing is added without it, so the person still decides where data goes. The proposal can be edited first. Once confirmed, the request carries on and the tool is made, with no trip to Settings.
3. **Keys stay the person's.** A service that needs a key shows the key field in the confirmation, for the person to fill; the key never goes to a model.
4. **One check.** The proposed name and addresses pass the same checks as the Settings form (the contracts' schemas, P3). The model proposes only a name, addresses and how a key is sent.
5. **When nothing is confirmed,** the reply says what the tool could do with the connection and that it can be added in Settings, instead of "tools can't reach the internet".

## Options

- **A. Propose and confirm** (above).
- **B. Point the way only:** keep ADR 0015 as it is, but when a connection is missing, the reply names the service and links to Settings, with the form filled in. Smaller; still a detour.
- **C. Add it without asking:** rejected by ADR 0015's reasons; listed for completeness.

Either A or B also fixes the misleading "cannot" reply (point 5), whose rule in `packages/server/prompts/create.md` doesn't mention connections.

## What it would take

A change to the intent stage's answer (the service a request needs), a confirmation in the conversation, resuming the request after it, the create stage's "cannot" wording, browser tests, and live evaluation runs, under a budget the owner approves (`docs/practices/live-evaluation.md`), to check that Tessera proposes the right services and never a wrong address.
