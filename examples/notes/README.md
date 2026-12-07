# Notes

A notes app built around a headless core. A person uses two screens; a script
uses three CLI subcommands; an agent uses one MCP tool. All of them are
surfaces over the same commands and read-models, told apart by `kind`:

<!-- file: eventgraph/contexts/notes/model.yaml -->
```yaml
context: notes
nodes:
  writer:          { type: actor }
  note:            { type: aggregate }

  add-note:        { type: command }
  edit-note:       { type: command, rejects: [NOTE_ARCHIVED] }
  archive-note:    { type: command }
  reorder-notes:   { type: command, ui_only: dragging is the interface; the order is plain data }

  note-added:      { type: event }
  note-edited:     { type: event }
  note-archived:   { type: event, ends_lifecycle: true }
  notes-reordered: { type: event }

  note-list:       { type: read-model, consistency: immediate }
  archived-is-read-only: { type: invariant }

  list-screen:     { type: screen, entry: true }
  editor-screen:   { type: screen }
  add-cli:         { type: screen, kind: cli }
  edit-cli:        { type: screen, kind: cli }
  list-cli:        { type: screen, kind: cli }
  notes-tool:      { type: screen, kind: tool }
edges:
  issues:       { writer: [add-note, edit-note, archive-note, reorder-notes] }
  sees:         { writer: [list-screen, editor-screen] }
  offers:
    list-screen:   [add-note, archive-note, reorder-notes]
    editor-screen: [edit-note]
    add-cli:       [add-note]
    edit-cli:      [edit-note]
    notes-tool:    [add-note, edit-note]
  navigates-to: { list-screen: [editor-screen], editor-screen: [list-screen] }
  reads:
    list-screen: [note-list]
    list-cli:    [note-list]
    notes-tool:  [note-list]
  produces:
    add-note:      [note-added]
    edit-note:     [note-edited]
    archive-note:  [note-archived]
    reorder-notes: [notes-reordered]
  acts-on:      { add-note: [note], edit-note: [note], archive-note: [note], reorder-notes: [note] }
  belongs-to:   { note-added: [note], note-edited: [note], note-archived: [note], notes-reordered: [note] }
  projects-to:  { note-added: [note-list], note-edited: [note-list], note-archived: [note-list], notes-reordered: [note-list] }
  enforces:     { edit-note: [archived-is-read-only] }
  guards:       { archived-is-read-only: [note] }
```
<!-- /file -->

As soon as a `cli` or `tool` surface offers something, the parity lane asks
whether the headless side reaches everything the UI does:

<!-- run: check -->
```
$ eventgraph check
! notes.archive-note
  offered on 1 human-facing surface(s) but by no cli, tool or endpoint  [command-ui-only]
  → Offer it from a cli, tool or endpoint surface so an agent or a test can issue it, or set data.ui_only to a reason.

0 error(s), 1 warning(s) across 18 nodes
```
<!-- /run -->

`archive-note` is only on `list-screen`. An agent can add and edit notes but
never archive one, and a test that archives has to click through the UI. There
are two honest answers:

- offer it headlessly: an `archive-cli` surface with an `offers` edge to
  `archive-note`, or add it to `notes-tool`;
- say it belongs to the UI, as `reorder-notes` does: `ui_only: <reason>`.

Once the nodes point at real code with `src`, `eventgraph verify` also checks
that every surface offering `edit-note` handles its `NOTE_ARCHIVED` refusal and
that each `cli` surface's id appears as a subcommand name in its source. See
[Verify](../../docs/verify.md).
