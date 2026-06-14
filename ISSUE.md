# `toArray()` + `orderBy` child subquery + `autoIndex: 'eager'` crashes on update

- [x] I've validated the bug against the latest version of DB packages

## Describe the bug
A parent live query that groups children with `toArray()` + `orderBy`, where the
children collection has **eager auto-indexing** (`autoIndex: 'eager'`), throws when
you `update()` a child so it moves between parents:

```
TypeError: Cannot read properties of undefined (reading 'Symbol(liveQueryInternal)')
    at Object.write (.../collection/sync.js)
    at flushIncludesState (...)
    at syncState.flushPendingChanges (...)
```

The throw is in `flushIncludesState` (the `toArray`/includes materialization). A
non-truncate `insert` arrives for an already-synced key with a changed value; the
duplicate-key branch in `sync.js` reads `this.config.utils[LIVE_QUERY_INTERNAL]`,
but on the internal `__child-collection` `config.utils` is `undefined`, so the
error construction itself throws (masking the intended `DuplicateKeySyncError`).

## To Reproduce
1. `npm install && npm run dev`
2. Click **Move** (reparents children between two parents via `collection.update()`).
3. See the error rendered on the page / in the console.

The repro is a single page with plain in-memory `localOnly` collections — no query
collection, network, on-demand sync, dnd-kit, or async.

## The three required ingredients (isolated via A/B)
Removing **any one** prevents the crash:

| Variant | Result |
|---|---|
| `toArray` + `orderBy` + `autoIndex: 'eager'` | 💥 crash |
| **flat** query (no `toArray`) + `autoIndex: 'eager'` | ✅ no crash, data stays correct |
| `toArray` **without `orderBy`** + `autoIndex: 'eager'` | ✅ no crash |
| `toArray` + `orderBy` + `autoIndex: 'off'` (no index) | ✅ no crash (silent row dupes only) |
| `toArray` + `orderBy` + `autoIndex: 'off'` + **explicit** `createIndex(BTreeIndex)` | ✅ no crash |
| `toArray` + `orderBy` + `autoIndex: 'eager'` + `BasicIndex` | 💥 crash |

So all three are required together:
1. a **`toArray`** includes subquery (grouping children),
2. with an **`orderBy`** on it, and
3. **`autoIndex: 'eager'`** on the children collection (the eager auto-index
   *mechanism* — not the index type: `BasicIndex` crashes too; explicit
   `createIndex` with `autoIndex:'off'` does not).

Plus the action: an `update()` that moves a child to a different group.

Note: even with `autoIndex: 'off'` the moves still produce *incorrect* results
(a child briefly materialized under two parents); the index turns that latent
inconsistency into the hard `liveQueryInternal` throw.

## Expected behavior
Moving a child between parents (an `update()` that changes the grouped/ordered
field) should relocate it cleanly in the `toArray` result and never throw —
regardless of `autoIndex`. At minimum the `DuplicateKeySyncError` construction
should not crash when `config.utils` is `undefined`.

## Workaround
Set `autoIndex: 'off'` (the default) on the collection used inside the `toArray`
subquery; use explicit `createIndex(...)` if you need indexing.

## Versions / environment
- `@tanstack/db` 0.6.8, `@tanstack/react-db` 0.1.86 (latest)
- react 19, Vite, Chrome (any modern browser)
