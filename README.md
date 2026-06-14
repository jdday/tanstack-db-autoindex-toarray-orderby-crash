# TanStack DB — `toArray()` + `orderBy` + eager auto-index crash

Minimal reproduction (single page, one button) for:

```
TypeError: Cannot read properties of undefined (reading 'Symbol(liveQueryInternal)')
    at Object.write (@tanstack/db .../collection/sync.js)
    at flushIncludesState (...)
```

## Run

```bash
npm install
npm run dev    # open the page, click "Move"
```

Clicking **Move** reparents children between two parents via plain
`collection.update()` calls. It throws the error above.

## What it is (and isn't)

Plain in-memory `localOnly` collections. **No** query collection, network,
on-demand sync, dnd-kit, or async — just:

- a parent live query grouping children with **`toArray()` + `orderBy`** (no `select`)
- the children collection configured with **`autoIndex: 'eager'`**
- `update()` calls that move children between parents

## The three required ingredients (see [ISSUE.md](./ISSUE.md))

Removing **any one** stops the crash:

1. **`toArray()`** grouping — a flat query (no grouping) never crashes.
2. **`orderBy`** on the subquery — `toArray` without `orderBy` never crashes.
3. **`autoIndex: 'eager'`** — `autoIndex: 'off'` never crashes. It's the eager
   auto-index *mechanism*, not the index type: `BasicIndex` crashes too, and an
   **explicit** `createIndex(...)` with `autoIndex: 'off'` does **not** crash.

(Plus the action: an `update()` that moves a child to a different group.)

## Deploy to StackBlitz

Push to GitHub and open `https://stackblitz.com/github/<user>/<repo>`, or import
the folder at stackblitz.com — it's a standard Vite app and runs as-is.
