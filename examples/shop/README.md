# Shop

A customer places an order at the checkout; a policy reserves the stock with the
warehouse. Every node looks fine on its own:

<!-- file: eventgraph/contexts/shop/model.yaml -->
```yaml
context: shop
nodes:
  customer:       { type: actor }
  order:          { type: aggregate, immortal: true }
  place-order:    { type: command }
  order-placed:   { type: event }
  order-summary:  { type: read-model, consistency: immediate }
  checkout:       { type: screen, entry: true }
  reserve-stock:  { type: policy, idempotent: true }
  reserve:        { type: command }
  stock-reserved: { type: event, terminal: shown in the warehouse tool }
  warehouse-api:  { type: service }
edges:
  issues:      { customer: [place-order] }
  sees:        { customer: [checkout] }
  offers:      { checkout: [place-order] }
  produces:    { place-order: [order-placed], reserve: [stock-reserved] }
  acts-on:     { place-order: [order], reserve: [order] }
  belongs-to:  { order-placed: [order], stock-reserved: [order] }
  projects-to: { order-placed: [order-summary] }
  triggers:    { order-placed: [reserve-stock] }
  invokes:     { reserve-stock: [reserve] }
  calls:       { reserve: [warehouse-api] }
```
<!-- /file -->

<!-- run: check -->
```
$ eventgraph check
✗ shop.order-summary
  nothing reads this read-model  [read-model-unused]
  → Add a reads edge from a screen or policy, or delete it.

! shop.reserve
  calls a service but models no way for the call to fail  [service-call-unhandled]
  → Produce an event with data.failure for a failed call, list the codes in data.rejects, or point a decision at it with affects to accept the loss.

✗ shop.place-order
  the issuing actor cannot observe this command’s outcome  [command-no-feedback]
  → Project one of its events into a read-model shown on a surface this actor reaches, or mark the events terminal.

2 error(s), 1 warning(s) across 10 nodes
```
<!-- /run -->

- **`order-summary` is computed and never shown.** Nothing reads it.
- **`place-order` has no visible outcome.** The checkout offers the button, but
  no surface the customer sees shows any of its events. Same root cause as the
  first finding, seen from the actor's side.
- **`reserve` cannot fail.** It calls the warehouse API, and the model only
  knows the happy path. When the warehouse is down, nothing says what happens.

## Closing the gaps

<!-- file: fix.yaml -->
```yaml
context: shop
nodes:
  stock-unavailable: { type: event, failure: true }
edges:
  reads:       { checkout: [order-summary] }
  produces:    { reserve: [stock-unavailable] }
  belongs-to:  { stock-unavailable: [order] }
  projects-to: { stock-reserved: [order-summary], stock-unavailable: [order-summary] }
```
<!-- /file -->

The checkout reads the summary, which closes the first two findings at once. A
failed reservation becomes an event of its own, and since it lands in the same
summary, the customer learns about it too.

<!-- run: apply fix.yaml -->
```
$ eventgraph apply fix.yaml
Applied 1 context(s):
  shop: 1 node(s) added, 5 edge(s) added
```
<!-- /run -->

<!-- run: check -->
```
$ eventgraph check
✓ 11 nodes, no findings
```
<!-- /run -->
