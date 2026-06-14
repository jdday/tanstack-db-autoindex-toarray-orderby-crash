import { useState } from 'react'
import {
  createCollection,
  localOnlyCollectionOptions,
  useLiveQuery,
  eq,
  toArray,
} from '@tanstack/react-db'
import { BTreeIndex } from '@tanstack/db'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
type Project = { id: string; name: string }
type Issue = { id: string; projectId: string; title: string; order: number }

// ---------------------------------------------------------------------------
// Collections (plain in-memory localOnly — no network, no QueryClient).
// The issues collection uses EAGER auto-indexing with a B-tree default index.
// ---------------------------------------------------------------------------
const projectsCollection = createCollection(
  localOnlyCollectionOptions({
    id: 'projects',
    getKey: (p: Project) => p.id,
    initialData: [
      { id: 'p1', name: 'Project One' },
      { id: 'p2', name: 'Project Two' },
    ],
  })
)

const issuesCollection = createCollection(
  localOnlyCollectionOptions({
    id: 'issues',
    getKey: (i: Issue) => i.id,
    // THE TRIGGER: eager auto-indexing. (Index type is irrelevant — BasicIndex
    // also crashes. An EXPLICIT createIndex with autoIndex:'off' does NOT crash.)
    autoIndex: 'eager',
    defaultIndexType: BTreeIndex,
    initialData: [
      { id: 'i1', projectId: 'p1', title: 'First issue', order: 0 },
      { id: 'i2', projectId: 'p1', title: 'Second issue', order: 1 },
      { id: 'i3', projectId: 'p1', title: 'Third issue', order: 2 },
      { id: 'i4', projectId: 'p2', title: 'Other issue', order: 0 },
    ],
  })
)

// ---------------------------------------------------------------------------
// App: a parent live query that groups children with toArray() + orderBy
// (no trailing select), and one "Move" button that reparents children.
// ---------------------------------------------------------------------------
export default function App() {
  const [error, setError] = useState<string | null>(null)

  const { data: projects } = useLiveQuery((q) =>
    q.from({ p: projectsCollection }).select(({ p }) => ({
      id: p.id,
      name: p.name,
      issues: toArray(
        q
          .from({ i: issuesCollection })
          .where(({ i }) => eq(i.projectId, p.id))
          .orderBy(({ i }) => i.order, 'asc')
      ),
    }))
  )

  function move() {
    // Reparent children back and forth a few times. With the B-tree index this
    // throws inside flushIncludesState (the toArray materialization):
    //   TypeError: Cannot read properties of undefined (reading 'Symbol(liveQueryInternal)')
    const seq: Array<[string, string]> = [
      ['i1', 'p2'],
      ['i3', 'p2'],
      ['i1', 'p1'],
      ['i2', 'p2'],
      ['i1', 'p2'],
      ['i3', 'p1'],
      ['i2', 'p1'],
      ['i1', 'p1'],
    ]
    try {
      setError(null)
      for (const [id, to] of seq) {
        issuesCollection.update(id, (d) => {
          d.projectId = to
          d.order = 0
        })
      }
    } catch (e) {
      console.error(e)
      setError(String((e as Error)?.stack || e))
    }
  }

  return (
    <div style={{ fontFamily: 'sans-serif', padding: 24, maxWidth: 640 }}>
      <h1>TanStack DB — toArray + orderBy + eager auto-index crash</h1>

      <button
        onClick={move}
        style={{ background: '#06c', color: 'white', padding: '8px 16px' }}
      >
        Move
      </button>

      {error && (
        <pre
          style={{
            background: '#fee',
            color: '#900',
            padding: 12,
            whiteSpace: 'pre-wrap',
            border: '1px solid #f99',
            marginTop: 16,
          }}
        >
          ERROR: {error}
        </pre>
      )}

      {projects?.map((project) => (
        <div key={project.id} style={{ marginTop: 16 }}>
          <h2 style={{ margin: '0 0 4px' }}>{project.name}</h2>
          <ul>
            {project.issues.map((issue) => (
              <li key={issue.id}>
                [{issue.order}] {issue.title}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  )
}
