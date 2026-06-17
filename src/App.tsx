import { createCollection, localOnlyCollectionOptions, useLiveQuery } from '@tanstack/react-db'

// ---------------------------------------------------------------------------
// Items with a STRING `rank` column. These values sort DIFFERENTLY under
// code-point (lexical) vs locale collation:
//   lexical (code point): A(65) B(66) Z(90) a(97) b(98)  -> A, B, Z, a, b
//   locale (en):                                          -> a, A, b, B, Z
// ---------------------------------------------------------------------------
type Item = { id: string; rank: string }

const RANKS = ['b', 'A', 'a', 'B', 'Z']
const initialData: Item[] = RANKS.map((rank, i) => ({ id: String(i), rank }))

// THE COLLECTION declares LEXICAL string collation.
const items = createCollection(
  localOnlyCollectionOptions({
    id: 'items',
    getKey: (i: Item) => i.id,
    defaultStringCollation: { stringSort: 'lexical' }, // <-- set on the collection
    initialData,
  })
)

const ranksOf = (rows?: Item[]) => (rows ?? []).map((r) => r.rank).join(' ')

export default function App() {
  // 1) orderBy with NO options — should honor the collection's lexical collation.
  const { data: defaultOrder } = useLiveQuery((q) =>
    q.from({ i: items }).orderBy(({ i }) => i.rank, 'asc')
  )
  // 2) orderBy with EXPLICIT lexical option.
  const { data: explicitLexical } = useLiveQuery((q) =>
    q.from({ i: items }).orderBy(({ i }) => i.rank, { stringSort: 'lexical' })
  )
  // 3) orderBy with EXPLICIT locale option (baseline).
  const { data: explicitLocale } = useLiveQuery((q) =>
    q.from({ i: items }).orderBy(({ i }) => i.rank, { stringSort: 'locale' })
  )

  // JS reference orderings for comparison.
  const jsLexical = [...RANKS].sort().join(' ') // code-point
  const jsLocale = [...RANKS].sort((a, b) => a.localeCompare(b)).join(' ')

  const row = (label: string, value: string, want?: string) => (
    <tr>
      <td style={{ padding: '4px 12px', fontWeight: 600 }}>{label}</td>
      <td style={{ padding: '4px 12px', fontFamily: 'monospace' }}>{value}</td>
      <td style={{ padding: '4px 12px', color: want && value !== want ? '#c00' : '#080' }}>
        {want ? (value === want ? '✓ matches lexical' : '✗ NOT lexical') : ''}
      </td>
    </tr>
  )

  return (
    <div style={{ fontFamily: 'sans-serif', padding: 24, maxWidth: 760 }}>
      <h1>orderBy string collation — does the collection's lexical setting propagate?</h1>
      <p>
        Collection is created with{' '}
        <code>defaultStringCollation: {'{ stringSort: "lexical" }'}</code>. The
        question: does <code>orderBy</code> with no options use lexical (the
        collection setting) or fall back to locale?
      </p>
      <table style={{ borderCollapse: 'collapse', margin: '12px 0' }}>
        <tbody>
          {row('JS lexical (code point)', jsLexical)}
          {row('JS locale (localeCompare)', jsLocale)}
          <tr><td colSpan={3} style={{ borderTop: '1px solid #ccc' }} /></tr>
          {row('orderBy (no options)', ranksOf(defaultOrder), jsLexical)}
          {row('orderBy {stringSort:"lexical"}', ranksOf(explicitLexical), jsLexical)}
          {row('orderBy {stringSort:"locale"}', ranksOf(explicitLocale))}
        </tbody>
      </table>
      <p style={{ color: '#555' }}>
        If "orderBy (no options)" matches <b>JS locale</b> instead of <b>JS
        lexical</b>, the collection's <code>defaultStringCollation</code> is being
        ignored by live-query orderBy.
      </p>
    </div>
  )
}
