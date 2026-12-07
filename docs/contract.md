# Contract

`verify` searches the code for what the model names. That finds a missing code,
but it is a text search: a comment counts as handling. `contract` goes one step
further and writes the model's ids as types, so the **compiler** holds the code
to the model.

```bash
eventgraph contract --lang ts    -o src/contract.generated.ts
eventgraph contract --lang swift -o Sources/Core/ModelContract.generated.swift
eventgraph contract --lang dart  -o lib/contract.generated.dart
eventgraph contract --lang ts    -o src/contract.generated.ts --check   # in CI: fails when stale
```

What it contains, in every language:

- every command with the codes it can refuse with and the events it can emit;
- every event and every refusal code;
- per refusing command, a type of exactly its codes;
- every surface with the commands it offers (TypeScript).

## What the compiler then catches

**TypeScript.** `Refusals<'place-order'>` must name every code the command can
refuse with, `SurfaceRefusals<'checkout'>` every code of every command the
screen offers. `Outcome<'place-order'>` only accepts the events the model lists
for it and only its own codes.

```ts
import type { Outcome, SurfaceRefusals } from './contract.generated.js';

// Does not compile once the model adds a code to place-order.
const messages: SurfaceRefusals<'checkout'> = {
  'place-order': { OUT_OF_STOCK: 'Sold out', CART_EMPTY: 'Your cart is empty' },
};
```

**Swift and Dart.** Hand-written command and event types carry payloads the
model does not know, so the generated file does not replace them. It adds
`ModelCommand`, `ModelEvent`, `ModelRejection` and one enum per refusing
command (`PlaceOrderRejection`). A `switch` over that enum is checked for
exhaustiveness by both compilers, and a test can hold the hand-written types to
the generated ones:

```swift
@Test func everyRefusalCodeIsInTheModel() {
    #expect(Set(Rejection.allCases.map(\.rawValue)) == Set(ModelRejection.allCases.map(\.rawValue)))
}
```

Formox does exactly this (`ModelContractTests`), and its
[behaviour](behaviour.md) replay test keys its commands by `ModelCommand`.

## Ids

Bare where unique in the model, qualified (`billing.refund`) where two contexts
share one. Swift and Dart cases are camel-cased (`OUT_OF_STOCK` → `outOfStock`);
a keyword gets backticks in Swift and a trailing underscore in Dart.
