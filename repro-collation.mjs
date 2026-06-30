// On-demand version: child collection via queryCollectionOptions (syncMode
// 'on-demand'), defaultStringCollation lexical, queryFn resolves with a LOCAL
// filter (simulating an API). Parent live query orders children by rank.
// Run: node repro-collation.mjs
import {
  createCollection,
  localOnlyCollectionOptions,
  createLiveQueryCollection,
  eq,
} from '@tanstack/db'
import {
  queryCollectionOptions,
  parseLoadSubsetOptions,
} from '@tanstack/query-db-collection'
import { QueryClient } from '@tanstack/query-core'

const RANKS = ['b', 'A', 'a', 'B', 'Z'] // insertion order (NOT sorted)
const serverChildren = RANKS.map((rank, i) => ({ id: 'c' + i, parentId: 'g', rank }))
const queryClient = new QueryClient()

// CHILD: on-demand query collection, lexical collation. queryFn honors the
// pushed-down where but returns rows in INSERTION order (like an API that
// didn't sort, or sorted differently). The client should then apply lexical.
const child = createCollection(
  queryCollectionOptions({
    id: 'child',
    queryKey: (opts) => [
      'child',
      JSON.stringify(parseLoadSubsetOptions(opts).filters),
    ],
    queryClient,
    getKey: (c) => c.id,
    syncMode: 'on-demand',
    defaultStringCollation: { stringSort: 'lexical' },
    queryFn: async (ctx) => {
      const parsed = parseLoadSubsetOptions(ctx.meta?.loadSubsetOptions)
      let rows = serverChildren.map((c) => ({ ...c }))
      for (const f of parsed.filters) {
        const key = f.field[f.field.length - 1]
        if (f.operator === 'eq') rows = rows.filter((r) => r[key] === f.value)
      }
      console.log('[queryFn] pushed sorts:', JSON.stringify(parsed.sorts), '| returning:', rows.map((r) => r.rank).join(''))
      return rows // intentionally NOT lexically sorted
    },
  })
)

const parent = createCollection(
  localOnlyCollectionOptions({
    id: 'parent',
    getKey: (p) => p.id,
    initialData: [{ id: 'g' }],
  })
)

const parentLQC = createLiveQueryCollection((q) =>
  q.from({ p: parent }).select(({ p }) => ({
    id: p.id,
    children: q
      .from({ c: child })
      .where(({ c }) => eq(c.parentId, p.id))
      .orderBy(({ c }) => c.rank, 'asc'),
  }))
)

parentLQC.subscribeChanges(() => {})
await new Promise((r) => setTimeout(r, 250))

const row = [...parentLQC.values()][0]
const kids = row?.children
const arr = Array.isArray(kids)
  ? kids
  : kids && typeof kids.values === 'function'
    ? [...kids.values()]
    : kids && typeof kids[Symbol.iterator] === 'function'
      ? [...kids]
      : []

console.log('---')
console.log('JS lexical (code point)    :', [...RANKS].sort().join(' '))
console.log('JS locale  (localeCompare) :', [...RANKS].sort((a, b) => a.localeCompare(b)).join(' '))
console.log('children (on-demand)       :', arr.map((r) => r.rank).join(' '))
