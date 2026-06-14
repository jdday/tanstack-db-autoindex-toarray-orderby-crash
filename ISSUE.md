<!--
Paste the body below into github.com/TanStack/db/issues/new (Bug report template).
Replace <YOUR-USERNAME> in the links before posting.
-->

- [x] I've validated the bug against the latest version of DB packages

### Describe the bug

`autoIndex: 'eager'` crashes an **ordered `toArray()` child subquery** when I
`update()` a child so it moves to a different group (e.g. reparenting a child
from one parent to another).

Calling `update()` throws synchronously:

```
TypeError: Cannot read properties of undefined (reading 'Symbol(liveQueryInternal)')
    at Object.write (@tanstack/db/.../collection/sync.js)
    at flushIncludesState (...)
    at syncState.flushPendingChanges (...)
```

The throw is in `flushIncludesState` (the `toArray`/includes materialization).
A non-truncate `insert` arrives for an already-synced key with a changed value;
the duplicate-key branch in `sync.js` reads `this.config.utils[LIVE_QUERY_INTERNAL]`,
but on the internal `__child-collection` `config.utils` is `undefined`, so the
error construction itself throws (masking the intended `DuplicateKeySyncError`).

### Reproduction

Minimal repro (single page, one button, plain in-memory `localOnly` collections —
no query collection, network, on-demand sync, or async):

- StackBlitz: https://stackblitz.com/github/<YOUR-USERNAME>/tanstack-db-autoindex-toarray-orderby-crash
- Repo: https://github.com/<YOUR-USERNAME>/tanstack-db-autoindex-toarray-orderby-crash

Steps:
1. Open the app.
2. Click **Move** (reparents children between two parents via `collection.update()`).
3. The error above is thrown and shown on the page.

The core query:

```ts
const issuesCollection = createCollection(
  localOnlyCollectionOptions({
    id: 'issues',
    getKey: (i) => i.id,
    autoIndex: 'eager',        // <-- the trigger
    defaultIndexType: BTreeIndex,
    initialData: [/* issues with { id, projectId, title, order } */],
  })
)

useLiveQuery((q) =>
  q.from({ p: projectsCollection }).select(({ p }) => ({
    id: p.id,
    name: p.name,
    issues: toArray(
      q.from({ i: issuesCollection })
        .where(({ i }) => eq(i.projectId, p.id))
        .orderBy(({ i }) => i.order, 'asc'),
    ),
  })),
)

// Then: issuesCollection.update(id, (d) => { d.projectId = otherParent })
```

### Expected behavior

Moving a child to a different group should relocate it cleanly in the `toArray`
result and never throw — regardless of `autoIndex`. At minimum, the
`DuplicateKeySyncError` construction should not crash when `config.utils` is
`undefined`.

### What I isolated (A/B)

All three are required together — removing **any one** prevents the crash:

| Variant | Result |
|---|---|
| `toArray` + `orderBy` + `autoIndex: 'eager'` | 💥 crash |
| flat query (no `toArray`) + `autoIndex: 'eager'` | ✅ no crash, data correct |
| `toArray` **without `orderBy`** + `autoIndex: 'eager'` | ✅ no crash |
| `toArray` + `orderBy` + `autoIndex: 'off'` | ✅ no crash (silent row dupes only) |
| `toArray` + `orderBy` + `autoIndex: 'off'` + **explicit** `createIndex(BTreeIndex)` | ✅ no crash |
| `toArray` + `orderBy` + `autoIndex: 'eager'` + `BasicIndex` | 💥 crash |

So it's the **eager auto-index mechanism** specifically — not the index type
(`BasicIndex` crashes too), and not explicit indexes (`createIndex` with
`autoIndex: 'off'` is fine). Note: even with `autoIndex: 'off'` the moves still
produce *incorrect* results (a child briefly materialized under two parents);
eager auto-indexing turns that latent inconsistency into the hard throw.

### Workaround

Set `autoIndex: 'off'` (the default) on the collection used inside the `toArray`
subquery; use explicit `createIndex(...)` if indexing is needed.

### Desktop

- OS: Windows 11
- Browser: Chrome (any modern browser)

### Versions

- `@tanstack/db`: 0.6.8
- `@tanstack/react-db`: 0.1.86
- react: 19, Vite
