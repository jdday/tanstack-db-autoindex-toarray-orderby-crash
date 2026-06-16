import { useState } from 'react'
import {
  createCollection,
  useLiveQuery,
  eq,
  isNull,
  toArray,
} from '@tanstack/react-db'
import {
  queryCollectionOptions,
  parseLoadSubsetOptions,
} from '@tanstack/query-db-collection'
import { QueryClient } from '@tanstack/react-query'

// ---------------------------------------------------------------------------
// Types — projectId is nullable; null === "in the backlog".
// ---------------------------------------------------------------------------
type Project = { id: string; name: string }
type Issue = {
  id: string
  projectId: string | null
  title: string
  order: number
}

// ---------------------------------------------------------------------------
// Fake server store. onUpdate writes here (slowly); queryFns read from here.
// ---------------------------------------------------------------------------
const serverProjects: Project[] = [
  { id: 'p1', name: 'Project One' },
  { id: 'p2', name: 'Project Two' },
]
const serverIssues: Issue[] = [
  { id: 'i1', projectId: 'p1', title: 'First issue', order: 0 },
  { id: 'i2', projectId: 'p1', title: 'Second issue', order: 1 },
  { id: 'i3', projectId: 'p2', title: 'Other issue', order: 0 },
  { id: 'i4', projectId: null, title: 'Already backlog', order: 0 },
]

const queryClient = new QueryClient()

// Server write is SLOWER than the read, so a refetch triggered by the optimistic
// move can read the server BEFORE onUpdate has written it -> stale -> revert.
const READ_MS = 120
const WRITE_MS = 500
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

// ---------------------------------------------------------------------------
// projects collection (simple, static key).
// ---------------------------------------------------------------------------
const projectsCollection = createCollection(
  queryCollectionOptions({
    id: 'projects',
    queryKey: ['projects'],
    queryClient,
    getKey: (p: Project) => p.id,
    queryFn: async () => {
      await sleep(READ_MS)
      return serverProjects.map((p) => ({ ...p }))
    },
  })
)

// ---------------------------------------------------------------------------
// issues collection — ON-DEMAND. Each distinct live-query filter (per parent,
// and the backlog's isNull) becomes its own pushed-down subset/network request.
// ---------------------------------------------------------------------------
let loadCount = 0
function loadIssues(loadSubsetOptions: unknown): Issue[] {
  const parsed = parseLoadSubsetOptions(
    loadSubsetOptions as Parameters<typeof parseLoadSubsetOptions>[0]
  )
  loadCount++
  let rows = serverIssues.map((i) => ({ ...i }))
  for (const f of parsed.filters) {
    const key = f.field[f.field.length - 1] as keyof Issue
    if (f.operator === 'eq') rows = rows.filter((r) => r[key] === f.value)
    else if (f.operator === 'in' && Array.isArray(f.value))
      rows = rows.filter((r) => (f.value as unknown[]).includes(r[key]))
    else if (f.operator === 'isNull') rows = rows.filter((r) => r[key] == null)
  }
  for (const s of [...parsed.sorts].reverse()) {
    const key = s.field[s.field.length - 1] as keyof Issue
    rows.sort((a, b) => {
      const av = a[key] as number | string
      const bv = b[key] as number | string
      const cmp = av < bv ? -1 : av > bv ? 1 : 0
      return s.direction === 'desc' ? -cmp : cmp
    })
  }
  console.log(
    `[queryFn] load #${loadCount}`,
    JSON.stringify(parsed.filters),
    '->',
    rows.map((r) => r.id)
  )
  return rows
}

const issuesCollection = createCollection(
  queryCollectionOptions({
    id: 'issues',
    queryKey: (opts) => {
      const parsed = parseLoadSubsetOptions(
        opts as Parameters<typeof parseLoadSubsetOptions>[0]
      )
      return ['issues', JSON.stringify(parsed.filters)]
    },
    queryClient,
    getKey: (i: Issue) => i.id,
    syncMode: 'on-demand',
    queryFn: async (ctx) => {
      await sleep(READ_MS)
      return loadIssues(ctx.meta?.loadSubsetOptions)
    },
    onUpdate: async ({ transaction }) => {
      // Persist to the server — but SLOWLY (simulating real latency).
      await sleep(WRITE_MS)
      for (const m of transaction.mutations) {
        const row = serverIssues.find((i) => i.id === m.key)
        if (row) Object.assign(row, m.changes)
      }
      console.log('[onUpdate] server written')
      // default: refetch after settle
    },
  })
)

// ---------------------------------------------------------------------------
// App
// ---------------------------------------------------------------------------
export default function App() {
  const [log, setLog] = useState<string[]>([])
  const note = (s: string) => setLog((l) => [...l.slice(-8), s])

  // Parents with their (ordered) children.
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

  // SEPARATE live query: the backlog = children with no parent.
  const { data: backlog } = useLiveQuery((q) =>
    q
      .from({ i: issuesCollection })
      .where(({ i }) => isNull(i.projectId))
      .orderBy(({ i }) => i.order, 'asc')
  )

  function sendToBacklog(id: string) {
    note(`click: send ${id} to backlog`)
    issuesCollection.update(id, (d) => {
      d.projectId = null // orphan -> backlog
      d.order = 0 // top of backlog
    })
  }

  const cell = { border: '1px solid #ccc', padding: 12, borderRadius: 6 }

  return (
    <div style={{ fontFamily: 'sans-serif', padding: 24, maxWidth: 820 }}>
      <h1>On-demand backlog: optimistic move reverts after refetch</h1>
      <p style={{ color: '#555' }}>
        Click <b>→ backlog</b> on a child. It jumps to the backlog optimistically,
        then a refetch (the parent subset + the backlog subset both reload) reverts
        it. Watch the console for <code>[queryFn] load …</code> ordering vs{' '}
        <code>[onUpdate] server written</code>.
      </p>

      <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start' }}>
        <div style={{ flex: 1 }}>
          <h2>Projects</h2>
          {projects?.map((project) => (
            <div key={project.id} style={{ ...cell, marginBottom: 12 }}>
              <b>{project.name}</b>
              <ul>
                {project.issues.map((issue) => (
                  <li key={issue.id}>
                    [{issue.order}] {issue.title}{' '}
                    <button onClick={() => sendToBacklog(issue.id)}>
                      → backlog
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div style={{ flex: 1 }}>
          <h2>Backlog (no parent)</h2>
          <div style={cell}>
            <ul>
              {backlog?.map((issue) => (
                <li key={issue.id}>
                  [{issue.order}] {issue.title}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      <h3>Log</h3>
      <pre style={{ background: '#f6f6f6', padding: 12, minHeight: 60 }}>
        {log.join('\n')}
      </pre>
    </div>
  )
}
