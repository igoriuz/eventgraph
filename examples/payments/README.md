# Payments

A payment backend. Nobody looks at a screen here: a partner system calls an
endpoint, a policy emails a receipt, a nightly job settles. Declaring an
`endpoint`, `consumer` or `job` surface switches on the backend lane.

<!-- file: eventgraph/contexts/payments/model.yaml -->
```yaml
context: payments
nodes:
  merchant:         { type: actor, headless: true, retried: the merchant SDK retries until it gets an answer }
  finance:          { type: actor }
  payment:          { type: aggregate }
  psp:              { type: service, label: Payment service provider }
  mailer:           { type: service, label: Mail API }

  take-payment:     { type: command, rejects: [CARD_DECLINED] }
  send-receipt:     { type: command }
  settle-payments:  { type: command, triggered_by: nightly job }

  payment-taken:    { type: event }
  payment-declined: { type: event, failure: true }
  receipt-sent:     { type: event, terminal: the customer reads it in their inbox }
  payments-settled: { type: event, ends_lifecycle: true }

  email-receipt:    { type: policy }
  ledger:           { type: read-model }
  one-charge-per-order: { type: invariant }

  payments-api:     { type: screen, label: POST /payments, kind: endpoint }
  ledger-api:       { type: screen, label: GET /ledger, kind: endpoint }
  settle-job:       { type: screen, kind: job }
edges:
  issues:      { merchant: [take-payment] }
  sees:        { merchant: [payments-api], finance: [ledger-api] }
  offers:      { payments-api: [take-payment], settle-job: [settle-payments] }
  reads:       { ledger-api: [ledger] }
  produces:
    take-payment:    [payment-taken, payment-declined]
    send-receipt:    [receipt-sent]
    settle-payments: [payments-settled]
  acts-on:     { take-payment: [payment], send-receipt: [payment], settle-payments: [payment] }
  belongs-to:  { payment-taken: [payment], payment-declined: [payment], receipt-sent: [payment], payments-settled: [payment] }
  projects-to: { payment-taken: [ledger], payment-declined: [ledger], payments-settled: [ledger] }
  triggers:    { payment-taken: [email-receipt] }
  invokes:     { email-receipt: [send-receipt] }
  calls:       { take-payment: [psp], send-receipt: [mailer] }
  enforces:    { take-payment: [one-charge-per-order] }
  guards:      { one-charge-per-order: [payment] }
```
<!-- /file -->

The merchant is `headless`: it has no screen, so the feedback rules do not
apply to it. It is `retried`, so a refused payment is not silently lost either.

<!-- run: check -->
```
$ eventgraph check
! payments.send-receipt
  calls a service but models no way for the call to fail  [service-call-unhandled]
  → Produce an event with data.failure for a failed call, list the codes in data.rejects, or point a decision at it with affects to accept the loss.

✗ payments.email-receipt
  reaction is not declared idempotent, but redelivery is guaranteed  [policy-not-idempotent]
  → Make the invoked command safe to repeat (dedupe key, conditional write) and set data.idempotent, or set data.same_transaction to a reason if the code runs it inside the triggering write.

! payments.ledger
  projection does not state whether reads are immediate or eventual  [read-model-consistency-unstated]
  → Set data.consistency to immediate if it is written in the same transaction, otherwise eventual.

1 error(s), 2 warning(s) across 18 nodes
```
<!-- /run -->

- **`email-receipt` will run twice.** A policy across a message boundary is
  delivered at least once, so sooner or later a customer gets two receipts.
- **`send-receipt` cannot fail.** The mail API will bounce at some point, and
  the model has no event for it.
- **`ledger` leaves its consistency open.** Whoever calls `GET /ledger` right
  after a payment either sees it or does not; the model should say which.

## Closing the gaps

<!-- file: fix.yaml -->
```yaml
context: payments
nodes:
  email-receipt:   { type: policy, idempotent: true }
  ledger:          { type: read-model, consistency: eventual }
  receipt-bounced: { type: event, failure: true }
edges:
  produces:    { send-receipt: [receipt-bounced] }
  belongs-to:  { receipt-bounced: [payment] }
  projects-to: { receipt-bounced: [ledger] }
```
<!-- /file -->

`idempotent: true` is a claim about the code: the receipt command needs a
dedupe key (the payment id) before the flag is true. A node in `fix.yaml` that
already exists replaces the old one, so it carries its whole definition.

<!-- run: apply fix.yaml -->
```
$ eventgraph apply fix.yaml
Applied 1 context(s):
  payments: 1 node(s) added, 2 replaced, 3 edge(s) added
```
<!-- /run -->

<!-- run: check -->
```
$ eventgraph check
✓ 19 nodes, no findings
```
<!-- /run -->
