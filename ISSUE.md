<!-- Paste the body below into github.com/TanStack/db/issues/new (Bug report template). -->

- [x] I've validated the bug against the latest version of DB packages

### Describe the bug

With a parent live query that groups children via `toArray()` + `orderBy`, and
the children collection configured with `autoIndex: 'eager'`, **any single
`update()` to a child throws** — it doesn't have to change the grouped or
ordered field; even editing an unrelated field (e.g. `title`) crashes:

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

Minimal repro — single page, one **Update** button, plain in-memory `localOnly`
collections (no query collection, network, on-demand sync, or async):

- StackBlitz: https://stackblitz.com/github/jdday/tanstack-db-autoindex-toarray-orderby-crash
- Repo: https://github.com/jdday/tanstack-db-autoindex-toarray-orderby-crash

Steps:
1. Open the app.
2. Click **Update** — it runs a single `issuesCollection.update('i1', d => { d.title += '!' })`.
3. The error above is thrown and shown on the page.

The setup:

```ts
const issuesCollection = createCollection(
  localOnlyCollectionOptions({
    id: 'issues',
    getKey: (i) => i.id,
    autoIndex: 'eager',        // <-- required
    defaultIndexType: BTreeIndex,
    initialData: [/* { id, projectId, title, order } */],
  })
)

useLiveQuery((q) =>
  q.from({ p: projectsCollection }).select(({ p }) => ({
    id: p.id,
    name: p.name,
    issues: toArray(
      q.from({ i: issuesCollection })
        .where(({ i }) => eq(i.projectId, p.id))
        .orderBy(({ i }) => i.order, 'asc'),   // <-- required
    ),
  })),
)

// A single update to ANY field of a child throws:
issuesCollection.update('i1', (d) => { d.title += '!' })
```

### Expected behavior

Updating a child should not throw. At minimum, the `DuplicateKeySyncError`
construction should not crash when `config.utils` is `undefined`.

### What I isolated (A/B)

Three structural ingredients are required together — removing **any one**
prevents the crash (the triggering action is just a single child `update()`):

| Variant | Result |
|---|---|
| `toArray` + `orderBy` + `autoIndex: 'eager'` | 💥 crash on any child `update()` |
| flat query (no `toArray`) + `autoIndex: 'eager'` | ✅ no crash |
| `toArray` **without `orderBy`** + `autoIndex: 'eager'` | ✅ no crash |
| `toArray` + `orderBy` + `autoIndex: 'off'` | ✅ no crash |
| `toArray` + `orderBy` + `autoIndex: 'off'` + **explicit** `createIndex(BTreeIndex)` | ✅ no crash |
| `toArray` + `orderBy` + `autoIndex: 'eager'` + `BasicIndex` | 💥 crash |

So it's the **eager auto-index mechanism** specifically — not the index type
(`BasicIndex` crashes too), and not explicit indexes (`createIndex` with
`autoIndex: 'off'` is fine).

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
