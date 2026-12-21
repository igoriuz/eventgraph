# Mapping an existing app

For code that already runs and has no model yet. The result is a map you can
read (`view`), ask (`impact`, `slice`, `query`) and check.

An agent finds the same steps in `eventgraph guide`. This is enough to start one:

> Run `npx -y eventgraph-cli guide` and map this app. Start with the flow I use most.

## 1. Draft it from the code

In the repository root:

```bash
eventgraph init --yes --context orders
eventgraph scaffold --context orders > draft.yaml
```

`scaffold` finds screens, endpoints, CLI commands, agent tools and tables in
TypeScript, JavaScript, Dart and Prisma ([what exactly](scaffold.md)). It does not
guess what happens between them. Other languages are counted and named, not
read; for those, go to step 2.

Read `draft.yaml` before applying it and edit it by hand: rename ids that say
little, delete what is not a real screen, and tables that store nothing of their
own (join tables, caches). Tables in `.sql` files are not found; add them. Then:

```bash
eventgraph apply draft.yaml
```

## 2. Add one flow at a time

Take the flow people use most. Start at the code that handles the action and
answer from the code:

| Question | On the map |
| --- | --- |
| Who does it, and on which screen? | `actor`, `issues`, `sees`, `offers` |
| What does it change? | `command`, `acts-on`, `aggregate` |
| When does it refuse? | `rejects` on the command |
| What has happened afterwards? | `event`, `produces`, `belongs-to` |
| Where does the user see that? | `read-model`, `projects-to`, `reads` |
| What does the app do next by itself? | `policy`, `triggers`, `invokes` |

Write down what the code does today, not what it should do. Give every node a
`src` pointing at its file. Merge the fragment and check the pointers:

```bash
eventgraph apply place-order.yaml
eventgraph verify
```

The model file is plain YAML. Rename or delete something later by editing it.

## 3. Sort the gaps

```bash
eventgraph check --next 3
```

On an app that already runs, a finding means one of two things:

- **The map is incomplete.** The code does it, the map does not say so yet. Add it.
- **The app is incomplete.** The code does not do it either: a payment is refused
  and no screen says so. That is a bug or an open decision. Leave the finding
  until it is fixed.

Read the code to tell which. If the gap is intended, set the flag the finding
names, with the reason.

## 4. Read it

`eventgraph view` opens the map as pages in plain language. Someone who knows the
app will spot what is wrong faster there than in YAML.

## How much to map

One context per area of the app (orders, payments, accounts), each on its own.
The flows you are about to change are enough to start: `impact` answers for what
is on the map, and only for that.
