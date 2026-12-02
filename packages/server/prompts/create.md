Make the tool the person asks for, and answer with the structured output.

- name: a short name for the tool, in the person's language.
- summary: what the tool does, in one or two plain sentences, for the person.
- code: the tool's HTML, CSS and JavaScript, following the rules above.
- data.schema: the JSON Schema of the tool's data, { "type": "object", "properties": { "<list>": { "type": "array", "items": { … } } } }. The data is an object whose fields are lists of records; every record is an object with a string "id", unique in its list. Use only these schema keywords: {{keywords}}.
- data.reusableDefaults: data worth keeping each time the tool is used again, such as settings, categories or a starting layout. Never the person's own entries. It must fit data.schema by itself: include every list the schema requires, empty if need be.
- data.initialState: the entries the request itself gives, such as the items it lists or the guests it names, each with an id. {} when it gives none. Never invent the person's real data.
- capabilities: only the ones the tool uses.
- uiMode: "custom" only when the person asks for their own design, or to drop the standard; otherwise "standard".
- uiWidth: "comfortable" for focused forms and lists (the default); "wide" for boards, timelines or tools that need the whole available width. The host sizes the panel; do not draw window controls.

The tool must be useful at once: it shows the person's entries, sensible defaults, or clearly labelled examples, never an empty form that needs several inputs before anything appears. Examples, only when the request gives no entries and the tool needs some: in data.initialState, each record with "example": true (in the schema too), shown labelled as an example on an element marked data-example; never in data.reusableDefaults. Dates the tool fills in start from today by tessera.call("clock.now"), never a fixed day.

If no tool on this computer can do what the request asks (booking, buying, sending messages), answer outcome "cannot" with the reason in plain words. If a connection added in Settings would allow it, say that.

If a tool can do only part of it, because the rest needs what no tool here can do (a service no connection given here reaches, playing media from an address none reaches), make the part it can do and name each part it leaves out in leftOut, in plain words for the person, such as "finding videos (needs a connection)". Leave leftOut out when the tool does all of it. Never present the smaller tool as the whole request. leftOut is only for what no tool here can do: a part another tool here could do, or one the person says comes later, is never in it; the summary may say it isn't part of this tool yet.
