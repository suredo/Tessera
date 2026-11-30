# Conversation and history mockups

Static, self-contained HTML mockups for the [Conversation and history](../../docs/roadmap/conversation-history.md) milestone (decisions A105 to A107, issue 460), built from the UI redesign's own pages (`b-chat-floating`, `c-chat-docked`, `f-mobile-chat`) so the tool, header and look stay the same and only the conversation panel changes. They are the design the later slices match under `ENG-32` once the owner approves them; they don't establish behavior or accessibility on their own. **Approved by the owner on 2026-11-29**, as drawn.

| State | Size | Shows |
| --- | --- | --- |
| `r-conversation` | 1440x900 | The floating panel placed freely, away from the corners, on its Conversation tab; the replies that made versions 3 and 4 link to them; a reply that made nothing has no link (A105 to A107) |
| `s-history` | 1440x900 | The same panel on its History tab, as a reply's link opens it: version 4 highlighted, with its link back to the conversation; older versions with Restore and their links (A105, A107) |
| `t-dragging` | 1440x900 | The floating panel while it is dragged by its header: lifted, between corners, following the pointer (A106) |
| `u-docked-history` | 1440x900 | The docked panel on its History tab (A105) |
| `v-phone-history` | 390x844 | The phone sheet with both tabs, on History (A105) |

Like the redesign pages they are built from, they draw a "Today · <tool name>" line above the messages, which the app leaves out by the owner's earlier choice, [A94](../../docs/decisions/decision-log.md); A94's departures still apply. The Position menu keeps Float or Dock; its corners give way to "Drag the header to move it · arrow keys on the grip" (A106). Render them offline with the redesign's renderer, giving it this folder's list:

```
node design/ui-redesign/render.mjs design/conversation-history test-output/conversation-history '[["r-conversation.html",1440,900],["s-history.html",1440,900],["t-dragging.html",1440,900],["u-docked-history.html",1440,900],["v-phone-history.html",390,844]]'
```
