# Examples

Each folder is a complete eventgraph project with a few gaps left in on purpose.
Its README shows what `check` reports and how to close each gap; the output
there is regenerated from the real CLI, so it is what you will see.

| Example | Shows |
| --- | --- |
| [shop](shop/) | the model from the main README: an outcome nobody sees, a service call that cannot fail |
| [notes](notes/) | an app with a CLI and an agent tool next to its UI, and the parity lane |
| [payments](payments/) | a backend: endpoints, a job, a headless partner system, the backend lane |

Run one on a copy, so the fix does not land in the repo:

```bash
cp -R examples/shop /tmp/shop && cd /tmp/shop
npx eventgraph-cli check
npx eventgraph-cli apply fix.yaml && npx eventgraph-cli check
npx eventgraph-cli view            # browse the model as pages
```
