import { useState } from 'react'
import {
  createCollection,
  localOnlyCollectionOptions,
  useLiveQuery,
} from '@tanstack/react-db'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
type Item = { id: string; label: string }

// ---------------------------------------------------------------------------
// Shared collection — both live queries reference the same rows.
// ---------------------------------------------------------------------------
const itemsCollection = createCollection(
  localOnlyCollectionOptions({
    id: 'items',
    getKey: (i: Item) => i.id,
    initialData: [
      { id: 'shared-1', label: 'Shared row A' },
      { id: 'shared-2', label: 'Shared row B' },
    ],
  })
)

// ---------------------------------------------------------------------------
// QueryA — mounts first, references the same rows as QueryB.
// When this unmounts the bug evicts the rows from the collection cache,
// so QueryB loses them too.
// ---------------------------------------------------------------------------
function QueryA() {
  const { data: items } = useLiveQuery((q) => q.from({ i: itemsCollection }))
  return (
    <div style={{ border: '2px solid #06c', borderRadius: 6, padding: 12, marginBottom: 8 }}>
      <strong>Query A (mounted)</strong>
      <ul style={{ margin: '6px 0 0' }}>
        {items?.map((i) => <li key={i.id}>{i.label}</li>)}
      </ul>
    </div>
  )
}

// ---------------------------------------------------------------------------
// QueryB — always mounted; should keep seeing rows after A unmounts.
// ---------------------------------------------------------------------------
function QueryB() {
  const { data: items } = useLiveQuery((q) => q.from({ i: itemsCollection }))
  return (
    <div style={{ border: '2px solid #090', borderRadius: 6, padding: 12, marginBottom: 8 }}>
      <strong>Query B (always mounted)</strong>
      <ul style={{ margin: '6px 0 0' }}>
        {items?.length === 0
          ? <li style={{ color: '#c00' }}>⚠ rows disappeared — BUG</li>
          : items?.map((i) => <li key={i.id}>{i.label}</li>)
        }
      </ul>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Also verify the raw collection state after A unmounts.
// ---------------------------------------------------------------------------
function CollectionSnapshot() {
  const size = itemsCollection.size
  return (
    <p style={{ fontSize: 13, color: size === 0 ? '#c00' : '#333' }}>
      Raw collection size: <strong>{size}</strong>
      {size === 0 ? ' ← evicted by cleanup (BUG)' : ' ← correct'}
    </p>
  )
}

// ---------------------------------------------------------------------------
// App
// ---------------------------------------------------------------------------
export default function App() {
  const [showA, setShowA] = useState(true)

  return (
    <div style={{ fontFamily: 'sans-serif', padding: 24, maxWidth: 560 }}>
      <h1 style={{ marginTop: 0 }}>
        TanStack DB — shared-row cache eviction on live query unmount
      </h1>
      <p style={{ color: '#555', fontSize: 14 }}>
        Two live queries reference the same rows. When Query A unmounts, the
        shared rows should remain in the collection cache and stay visible in
        Query B. With the bug, Query B loses them immediately.
      </p>

      <button
        onClick={() => setShowA(false)}
        disabled={!showA}
        style={{
          background: showA ? '#c00' : '#aaa',
          color: 'white',
          padding: '8px 16px',
          border: 'none',
          borderRadius: 4,
          cursor: showA ? 'pointer' : 'default',
          marginBottom: 16,
        }}
      >
        {showA ? 'Unmount Query A' : 'Query A unmounted'}
      </button>

      {showA && <QueryA />}
      <QueryB />
      <CollectionSnapshot />

      {!showA && (
        <p style={{ fontSize: 13, color: '#555' }}>
          Query A is gone. Query B and the raw collection should still show both
          rows.
        </p>
      )}
    </div>
  )
}
