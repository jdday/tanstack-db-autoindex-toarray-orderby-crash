// Does the base collection's defaultStringCollation propagate THROUGH a derived
// live query collection to a downstream orderBy?
// Run: node repro-collation.mjs
import {
  createCollection,
  localOnlyCollectionOptions,
  createLiveQueryCollection,
} from '@tanstack/db'

const RANKS = ['b', 'A', 'a', 'B', 'Z']

// Base collection declares LEXICAL collation.
const items = createCollection(
  localOnlyCollectionOptions({
    id: 'items',
    getKey: (i) => i.id,
    defaultStringCollation: { stringSort: 'lexical' },
    initialData: RANKS.map((rank, i) => ({ id: String(i), rank })),
  })
)

// A derived live query collection over the base (no ordering here).
const liveItems = createLiveQueryCollection((q) => q.from({ i: items }))

// Downstream live query that uses the DERIVED collection as its source + orderBy.
const downstream = createLiveQueryCollection((q) =>
  q.from({ i: liveItems }).orderBy(({ i }) => i.rank, 'asc')
)

// For comparison: orderBy directly on the base collection.
const direct = createLiveQueryCollection((q) =>
  q.from({ i: items }).orderBy(({ i }) => i.rank, 'asc')
)

for (const c of [liveItems, downstream, direct]) c.subscribeChanges(() => {})
await new Promise((r) => setTimeout(r, 80))

const ranks = (c) => [...c.values()].map((r) => r.rank).join(' ')

console.log('JS lexical (code point)         :', [...RANKS].sort().join(' '))
console.log('JS locale  (localeCompare)      :', [...RANKS].sort((a, b) => a.localeCompare(b)).join(' '))
console.log('---')
console.log('base.compareOptions             :', JSON.stringify(items.compareOptions))
console.log('liveItems.compareOptions        :', JSON.stringify(liveItems.compareOptions))
console.log('---')
console.log('orderBy on BASE collection      :', ranks(direct))
console.log('orderBy on DERIVED liveItems    :', ranks(downstream))
