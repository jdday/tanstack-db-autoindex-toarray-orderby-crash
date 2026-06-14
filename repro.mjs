// Standalone (no React) reproduction of the toArray + orderBy child-subquery
// update bug. Run with:  node repro.mjs
import {
  createCollection,
  localOnlyCollectionOptions,
  createLiveQueryCollection,
  eq,
  toArray,
} from '@tanstack/db'

const projects = createCollection(
  localOnlyCollectionOptions({
    id: 'projects',
    getKey: (p) => p.id,
    initialData: [
      { id: 'p1', name: 'Project One' },
      { id: 'p2', name: 'Project Two' },
    ],
  })
)

const issues = createCollection(
  localOnlyCollectionOptions({
    id: 'issues',
    getKey: (i) => i.id,
    initialData: [
      { id: 'i1', projectId: 'p1', title: 'First issue', order: 0 },
      { id: 'i2', projectId: 'p1', title: 'Second issue', order: 1 },
      { id: 'i3', projectId: 'p1', title: 'Third issue', order: 2 },
      { id: 'i4', projectId: 'p2', title: 'Other issue', order: 0 },
    ],
  })
)

const projectsWithIssues = createLiveQueryCollection((q) =>
  q.from({ p: projects }).select(({ p }) => ({
    id: p.id,
    name: p.name,
    issues: toArray(
      q
        .from({ i: issues })
        .where(({ i }) => eq(i.projectId, p.id))
        .orderBy(({ i }) => i.order, 'asc')
        .select(({ i }) => ({ id: i.id, title: i.title, order: i.order }))
    ),
  }))
)

// Materialize the live query.
projectsWithIssues.subscribeChanges(() => {})
await projectsWithIssues.preload?.()

console.log('Initial state:')
console.log(JSON.stringify([...projectsWithIssues.values()], null, 2))

console.log('\nUpdating issue i2 title...')
try {
  issues.update('i2', (draft) => {
    draft.title = draft.title + ' (edited)'
  })
  console.log('OK — no error. State after update:')
  console.log(JSON.stringify([...projectsWithIssues.values()], null, 2))
} catch (e) {
  console.error('REPRODUCED — update threw:')
  console.error(e)
  process.exit(1)
}
