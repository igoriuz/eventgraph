<!-- Generated from the rule definitions by `pnpm docs:gen`. Do not edit by hand. -->

# Rules

48 rules in 7 lanes. The lanes come in the order `check` reports them, the rules within one alphabetically. The `event-modeling` preset enables all of them; a preset without a `rules:` key checks shape only. How to silence a finding on purpose is in [Checking](checking.md#saying-yes-deliberately).

✗ is an error, ! a warning. `eventgraph rules` prints the same list.

## bootstrap

Always on. An empty graph must not report success, or the plan-forward loop has nothing to pull on.

| Rule | | Why |
| --- | --- | --- |
| `graph-empty` | ✗ | An empty graph is not a finished one. This is the entry point of the plan-forward loop: it names the first two things to write down. |
| `no-actor` | ✗ | Nothing has a beneficiary until somebody is named. |
| `no-aggregate` | ✗ | Without an aggregate there is no state, so commands change nothing and events belong nowhere. |

## structure

Always on. Every node has both halves: what causes it and what consumes it.

| Rule | | Why |
| --- | --- | --- |
| `actor-idle` | ! | An actor who issues nothing and sees nothing does not belong in the model. |
| `aggregate-no-events` | ✗ | An aggregate with no events has no state changes, so it is data, not an aggregate. |
| `aggregate-no-lifecycle-end` | ! | Most aggregates need an end state — archived, cancelled, deleted. Missing one usually means the lifecycle was never thought through. |
| `command-no-actor` | ✗ | Every command needs an origin: an actor, a policy, a screen — or a named non-human trigger. |
| `command-no-effect` | ✗ | A command producing no event changes nothing observable. |
| `derived-event-triggers-policy` | ✗ | A derived event is computed when someone reads, so nothing ever emits it: no message carries it, and a policy hanging on it never runs. Something has to notice the moment — a job that runs then and issues a command, whose event the policy reacts to. |
| `event-no-consumer` | ✗ | A fact nobody reacts to is dead weight. Either something projects it, a policy acts on it, or it is explicitly terminal. |
| `event-orphan` | ! | An event belonging to no aggregate has no owner of its consistency. |
| `event-uncaused` | ✗ | Facts do not appear on their own — some command must produce them. The exception is a moment that time decides (capture closed, offer expired): it is computed on read, and data.derived says how. |
| `invariant-unenforced` | ✗ | An invariant no command upholds is prose, not design. |
| `open-question-blocking` | ! | Unanswered questions gating other nodes should surface before more design is piled on top of them. |
| `policy-incomplete` | ✗ | A policy is by definition event-in, command-out. Missing either half makes it inert. |
| `read-model-unused` | ✗ | A projection no screen shows and no policy uses is work nobody asked for. |
| `screen-empty` | ✗ | A screen that shows nothing and does nothing is a placeholder, not a design. |
| `service-call-unhandled` | ! | A call to another system can fail for reasons the core does not control — a timeout, a refusal, a changed contract. A command that calls a service and models only the happy path leaves that failure to whatever the code happens to do, which is usually to drop it or show a generic error. Producing a failure event, or naming the codes it answers with in rejects, puts the failure where the rest of the model can route it to someone who sees it. |
| `service-unused` | ! | A service nothing calls is either left over from a flow that changed or a dependency nobody has wired in yet. Either way the model claims a reliance it does not show, and impact on that service reports nothing. |

## ux

Always on. Structural only: nothing about visual design, copy or layout, which are not graph problems.

| Rule | | Why |
| --- | --- | --- |
| `actor-cannot-issue` | ✗ | A screen offers an actor a command they may not issue — the button is there, the permission is not. |
| `command-buried` | ! | A command only reachable after more than 3 navigations is effectively hidden. Set data.buried to a reason where the depth is the design, as behind an onboarding funnel. |
| `command-no-feedback` | ✗ | The user does something and never learns whether it worked. Every screen looks fine on its own, which is why reviews miss it. Followed transitively through policy chains, and satisfied by notifications as well as screens. |
| `command-unoffered` | ✗ | A person is said to issue this command, yet no screen they can reach offers it — there is no button. Every other rule passes: the command has an actor, and its outcome may even be displayed. Only offers on screens reachable from an entry screen count, and on endpoints, CLI subcommands and agent tools, which are called rather than navigated to; a policy, or a named trigger in data.triggered_by, explains a command nobody presses. |
| `headless-rejection-lost` | ✗ | A sensor or scheduler cannot notice a refusal — it has no screen to show one on. So a command it issues that an invariant may reject needs somewhere for that rejection to go: a retry on the sender, or a decision saying the loss is accepted. Without either, the refused call is data that silently never arrives, and the first sign of it is a reader noticing the state is wrong. |
| `no-entry-screen` | ✗ | Without an entry point there is nothing to measure reachability from. |
| `screen-dead-end` | ! | A screen the user can only leave by going back. Fine for a detail view, suspicious otherwise. |
| `screen-unreachable` | ✗ | No path of navigations leads here from any entry screen, so the user can never arrive. |
| `unreadable-state` | ✗ | State whose store no reader may open. Not "nothing reads it yet" — nothing *can*, because visibility is refused at the store: a table without a public flag, a collection with no read rule, a private field. Both halves get built and tested and neither is wrong on its own; the writer works, the display works, and the display is empty forever. Set data.subscribable to false wherever that is known, and this finds the events written into it that were meant to be seen. |

## backend

Silent until the model declares an endpoint, consumer or job, or `backend: true` in eventgraph.yaml. See [Surfaces](surfaces.md#backends).

| Rule | | Why |
| --- | --- | --- |
| `command-no-rejection` | ! | A command that upholds an invariant can refuse. If the refusal neither produces an event nor comes back to the caller as a code in rejects, the caller is told nothing and the refusal cannot be observed, alerted on, or counted. A code in rejects is enough when the caller hears it synchronously; verify then checks that every caller handles it. |
| `endpoint-anonymous` | ✗ | An endpoint that names no caller has no stated authorisation. Some endpoints genuinely are public, but that has to be a decision rather than an omission — the two look identical in code and differ only in intent. |
| `failure-silenced` | ✗ | A rejection marked terminal is a swallowed error. `terminal` says "nothing reacts, deliberately", which is a defensible call for a success and almost never one for a failure — an unobserved refusal cannot be alerted on or counted. An unconsumed failure that is *not* marked terminal is already reported by event-no-consumer, so this rule deliberately covers only what that one lets through. |
| `job-spans-aggregates` | ! | A command that a job, a consumer or a headless actor issues on its own and that writes to several aggregates has the same problem as such a policy: the writes are separate transactions, nobody watches, and a crash in between leaves half of them done. A command a person issues is left alone; its handler normally writes in one transaction, and the person sees a failure. |
| `policy-not-idempotent` | ✗ | Across a real message boundary delivery is at-least-once, so every policy will eventually run twice on the same event. A policy that is not safe to repeat is a double-charge or a duplicate row waiting for a retry to happen. A policy the code runs inside the triggering write (same_transaction) crosses no boundary and is never redelivered. |
| `policy-spans-aggregates` | ! | One reaction writing to several aggregates cannot be atomic — each write is its own transaction. Partial completion is therefore a state the system will reach, and it needs a compensating path rather than an assumption that it will not happen. A policy the code runs inside the triggering write (same_transaction) is atomic by construction. |
| `read-model-consistency-unstated` | ! | A projection fed by events is either read-your-own-write or lagging, and callers are built against whichever the author assumed. Leaving it unsaid is how "I saved it but the list is empty" reaches production. |

## behaviour

Silent until an aggregate declares `state`. See [Behaviour](behaviour.md).

| Rule | | Why |
| --- | --- | --- |
| `behaviour-incomplete` | ✗ | Once an aggregate declares state, everything acting on it has to say what it does: when each refusal applies, which event a command emits when, what each event changes, what each invariant requires. A half-described aggregate would be checked against behaviour nobody wrote, so it is not checked at all until it is whole. The same goes for a state in which a command passes its refusals but none of its emits branches applies: the code does something there, and the model does not say what. |
| `command-never-succeeds` | ! | In no reachable state does the command get past its refusals. It is either dead, or a refusal condition is wider than intended. |
| `event-never-happens` | ! | No reachable sequence emits the event, so everything reacting to it is dead too. |
| `idempotency-broken` | ✗ | The policy is declared idempotent, but delivering the same event twice changes the state again. At-least-once delivery will do exactly that, so the duplicate charge or row is a matter of time. |
| `invariant-can-break` | ✗ | Some sequence of commands, each allowed on its own, ends in a state the invariant forbids. The trace is the shortest such sequence: either a refusal is missing on the way, or an effect is wrong, or the invariant is. |
| `lifecycle-trap` | ✗ | A state the aggregate can reach but never leave towards its end: no sequence of allowed commands emits an event with ends_lifecycle any more. The user is stuck, or the record stays open forever. |
| `reaction-refused` | ! | In some order of events the command a policy runs is refused, for example because the user acted first. The reaction then does not happen, and since a policy has no screen, nobody is told. The trace is the shortest such order: handle it with a compensating path (a failure event someone sees), or make the refusal impossible. |
| `refusal-never-happens` | ! | A refusal whose condition is false in every state where it would be asked, often because an earlier refusal already covers it. The caller handles a code that never comes. A refusal that only the command's input or the caller decides (a wrong token, not the host) is written with the condition input and is not reported. |
| `state-out-of-range` | ✗ | An event sets a field to a value outside what the state declares, such as moving past the last item. In code this is an index out of range or an enum case nobody handles. |

## parity

Silent until a `cli` or `tool` surface offers or reads something. See [Surfaces](surfaces.md#surfaces-without-a-ui).

| Rule | | Why |
| --- | --- | --- |
| `command-ui-only` | ! | A command a person can issue from a screen but no CLI, tool or endpoint offers. An agent or a test driving the app headlessly cannot reach it, so whatever depends on it is untestable without clicking through the UI. Some commands genuinely belong to the UI — say so with ui_only and a reason. |
| `read-model-ui-only` | ! | A read-model a person can see but no CLI, tool or endpoint reads. An agent can issue commands and then cannot find out what became of them, which turns every headless run into a guess. Set ui_only with a reason where only a person needs it. |

## platform

Silent until eventgraph.yaml declares `platforms`. See [Verify](verify.md#two-codebases-one-product).

| Rule | | Why |
| --- | --- | --- |
| `platform-drift` | ! | A node built on one platform but missing on another. Two codebases of the same product drift apart silently, and the evidence sits between the repositories where no single-repo tool can reach it. |
| `platform-unknown` | ✗ | An implementation is claimed for a platform the project never declared. |
