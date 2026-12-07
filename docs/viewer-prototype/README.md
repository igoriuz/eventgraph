# Viewer prototypes (2026-12-07)

Two throwaway prototypes for replacing the whole-graph viewer. Igor picked **B**,
which is now `packages/viewer`; these files are the record, not the source.

- `b-pages.template.html`: one page per node in plain language (a screen: comes
  from, shows, can do here, goes to; an action: who, where, does, what happens,
  updates, visible on, then automatically), findings and `src` on every page,
  search on `/`, the node in the URL hash. The home page has an app map: plain
  screens only, columns by navigation steps from the entry screen.
- `a-neighbourhood.template.html`: a three-pane browser around the
  neighbourhood of one node, grouped by edge type. Found hard to read without
  knowing the vocabulary; kept for reference.

Both read one JSON document, `{ name, nodes: [{ id, bare, label, type, context,
data }], edges: [{ from, to, type }], findings }`, put in place of `__DATA__`
(escape `<`), with `__NAME__` replaced by the project name.
