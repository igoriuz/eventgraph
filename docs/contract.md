# Contract

`verify` is a text search: a comment counts as handling. `contract` writes the model's ids as types, so the compiler holds the code to the model.

```bash
eventgraph contract --lang ts    -o src/contract.generated.ts
eventgraph contract --lang swift -o Sources/Core/ModelContract.generated.swift
eventgraph contract --lang dart  -o lib/contract.generated.dart
eventgraph contract --lang ts    -o src/contract.generated.ts --check   # in CI: fails when stale
```

In every language: each command with its refusal codes and emittable events; every event and refusal code; per refusing command, a type of exactly its codes. TypeScript also lists every surface with the commands it offers.

## TypeScript

`Refusals<'place-order'>` must name every code the command can refuse with, `SurfaceRefusals<'checkout'>` every code of every command the screen offers. `Outcome<'place-order'>` accepts only the events the model lists for it and only its own codes.

```ts
import type { Outcome, SurfaceRefusals } from './contract.generated.js';

// Does not compile once the model adds a code to place-order.
const messages: SurfaceRefusals<'checkout'> = {
  'place-order': { OUT_OF_STOCK: 'Sold out', CART_EMPTY: 'Your cart is empty' },
};
```

## Swift and Dart

Hand-written command and event types carry payloads the model does not know, so the generated file does not replace them. It adds `ModelCommand`, `ModelEvent`, `ModelRejection` and one enum per refusing command (`PlaceOrderRejection`). A `switch` over that enum is checked for exhaustiveness, and a test can hold the hand-written types to the generated ones:

```swift
@Test func everyRefusalCodeIsInTheModel() {
    #expect(Set(Rejection.allCases.map(\.rawValue)) == Set(ModelRejection.allCases.map(\.rawValue)))
}
```

## Ids

Bare where unique in the model, qualified (`billing.refund`) where two contexts share one. Swift and Dart cases are camel-cased (`OUT_OF_STOCK` → `outOfStock`); a keyword gets backticks in Swift and a trailing underscore in Dart.
