---
type: Milestone
title: "Conversation and history"
description: "A separate milestone after the UI redesign: History becomes a tab of the conversation panel, the floating panel moves freely with the pointer, and replies and versions link to each other."
tags: [roadmap, ux, app]
status: draft
generated: { by: claude-code/claude-opus-5-5, at: 2026-11-29T14:00:00Z }
---
# Conversation and history

The owner asked for this on 2026-11-29, after signing off the [UI redesign](ui-redesign.md), and chose a milestone of its own rather than M4's release work. It changes how the conversation panel and History are framed (`APP-01`, `APP-05`), not how tools are made. Tracked in the [Conversation and history milestone](https://github.com/suredo/Tessera/milestone/9).

## Why

History is a panel of its own, opened from the tool's header, apart from the conversation that made its versions. The person can't see which reply made which version, or go from a point in the conversation to the version it made. The floating conversation sits only in four corners and jumps there when moved, so it can't be put beside what the person is looking at.

## The design

1. **History as a tab** (A105). The conversation panel has two tabs, Conversation and History, floating, docked and in the phone sheet. The header's History button opens the panel on History. History keeps everything it does today: each version with its summary, time and checks, Restore with its preview and confirmation, and the change records.
2. **Free movement** (A106). The floating panel is dragged by its header and follows the pointer as it moves; it stays where it is dropped, inside the window, and is remembered. It replaces the four corners. Docking on the right stays, and the keyboard can still move it in steps.
3. **Links both ways** (A107). A reply that made or changed a version links to it ("Version 4"), opening History at that version, highlighted, with its Restore; each version links back to the message that made it. A reply keeps the version it made, so older messages have no link. Following a link never restores anything.

The look comes from mockups the owner approves first ([issue 460](https://github.com/suredo/Tessera/issues/460)), in `design/conversation-history/`, compared under `ENG-32` as each slice lands.

## Approved decisions

A105, A106 and A107 in the [decision log](../decisions/decision-log.md), chosen by the owner on 2026-11-29. `APP-01` and `APP-05` in the [spec](../spec/app.md) say so.

## Exit criteria

- Every mockup state works at its desktop or phone width, and every current History function still works from the tab (`APP-05`, `DATA-04`).
- Switching tabs, moving the panel and following a link keep the running tool, its scroll and unfinished input (`RUN-02`).
- A reply's version is kept from one contract definition, generated schemas agree, and chats from before still read (`CON-01`, `CON-04`).
- Browser checks at 1280 and 320 px, keyboard operation, and automated accessibility (`APP-11`).
- CI passes and the owner signs off the milestone report. No live calls are planned; any would need a separately approved budget (`ENG-07`).

## Suggested pull requests

1. [Issue 460](https://github.com/suredo/Tessera/issues/460): the mockups, for the owner's approval.
2. [Issue 461](https://github.com/suredo/Tessera/issues/461): History as a tab of the conversation panel (A105).
3. [Issue 462](https://github.com/suredo/Tessera/issues/462): the floating panel moves freely with the pointer (A106).
4. [Issue 463](https://github.com/suredo/Tessera/issues/463): replies and versions link to each other (A107).
