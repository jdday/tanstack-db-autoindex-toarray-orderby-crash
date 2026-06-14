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

  function update() {
    // A SINGLE update to one child — just a title change (not the where field,
    // not the orderBy field, no move). With toArray + orderBy + eager auto-index
    // this throws inside flushIncludesState (the toArray materialization):
    //   TypeError: Cannot read properties of undefined (reading 'Symbol(liveQueryInternal)')
    try {
      setError(null)
      issuesCollection.update('i1', (d) => {
        d.title = d.title + '!'
      })
    } catch (e) {
      console.error(e)
      setError(String((e as Error)?.stack || e))
    }
  }

  return (
    <div style={{ fontFamily: 'sans-serif', padding: 24, maxWidth: 640 }}>
      <h1>TanStack DB — toArray + orderBy + eager auto-index crash</h1>

      <button
        onClick={update}
        style={{ background: '#06c', color: 'white', padding: '8px 16px' }}
      >
        Update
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
