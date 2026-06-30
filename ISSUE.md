<!-- Paste the body below into github.com/TanStack/db/issues/new (Bug report template). -->

- [x] I've validated the bug against the latest version of DB packages

### Describe the bug

When **two live queries reference the same row** from a collection and **one of
those live queries unmounts** (component unmounts / `useLiveQuery` cleans up),
the rows it was tracking are **evicted from the shared collection cache**,
causing all other live queries that referenced the same rows to lose them too.

Steps to trigger:

1. Two `useLiveQuery` instances (A and B) both subscribe to the same
   `localOnlyCollection`.
2. Both see the rows correctly while both are mounted.
3. Unmount the component that hosts live query A.
4. **Bug**: Live query B's data becomes empty. The raw `collection.size` also
   drops to `0`.

**Expected**: Unmounting one subscriber should not affect a collection's cached
data or any other subscriber's view of it.

### Reproduction

Minimal repro — single page, one **Unmount Query A** button, plain in-memory
`localOnly` collection (no network, no QueryClient):

- StackBlitz: https://stackblitz.com/github/jdday/tanstack-db-autoindex-toarray-orderby-crash
- Repo: https://github.com/jdday/tanstack-db-autoindex-toarray-orderby-crash

Steps:
1. Open the app — both Query A and Query B show the two shared rows.
2. Click **Unmount Query A**.
3. Query B immediately shows 0 rows. `collection.size` is 0.

The setup:

```tsx
const itemsCollection = createCollection(
  localOnlyCollectionOptions({
    id: 'items',
    getKey: (i) => i.id,
    initialData: [
      { id: 'shared-1', label: 'Shared row A' },
      { id: 'shared-2', label: 'Shared row B' },
    ],
  })
)

// Component A — mounts first
function QueryA() {
  const { data } = useLiveQuery((q) => q.from({ i: itemsCollection }))
  return <ul>{data?.map(i => <li key={i.id}>{i.label}</li>)}</ul>
}

// Component B — always mounted; should NOT lose rows when A unmounts
function QueryB() {
  const { data } = useLiveQuery((q) => q.from({ i: itemsCollection }))
  return <ul>{data?.map(i => <li key={i.id}>{i.label}</li>)}</ul>
}
```

### Expected behavior

Unmounting one `useLiveQuery` subscriber should not evict shared rows from the
collection. Other live queries on the same collection should be unaffected.

### What I isolated

The bug appears to be in the live query cleanup path: when a query unsubscribes,
it clears rows from the underlying collection cache even when those rows are
still tracked by other active live queries. Reference counting (or equivalent)
is either absent or incorrect when multiple queries share the same source rows.

### Workaround

None found. Keeping all subscribers mounted prevents the eviction, but that is
not viable in real apps where components conditionally mount/unmount.

### Desktop

- OS: Windows 11
- Browser: Chrome (any modern browser)

### Versions

- `@tanstack/db`: 0.6.8
- `@tanstack/react-db`: 0.1.86
- react: 19, Vite
