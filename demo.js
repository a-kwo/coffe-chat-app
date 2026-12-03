// A stand-in for the Supabase backend, populated with fictional members.
// terms() and rank() follow coffee_private.terms and public.coffee_ranked_matches in
// supabase/migrations, so the demo ranks people the way the database does.

// The stop words Postgres drops for the 'english' text search configuration.
const stopWords = new Set(`i me my myself we our ours ourselves you your yours yourself yourselves
  he him his himself she her hers herself it its itself they them their theirs themselves
  what which who whom this that these those am is are was were be been being have has had having
  do does did doing a an the and but if or because as until while of at by for with about against
  between into through during before after above below to from up down in out on off over under
  again further then once here there when where why how all any both each few more most other
  some such no nor not only own same so than too very s t can will just don should now`.split(/\s+/))

const filler = new Set(['building', 'built', 'working', 'worked', 'using', 'used', 'want', 'learn',
  'interested', 'project', 'projects', 'deep', 'like', 'looking', 'help', 'study', 'explore',
  'understand', 'improve', 'better', 'currently', 'recently', 'experience'])

function terms(body) {
  const found = new Set()
  for (const word of body.toLowerCase().split(/[^a-z0-9+#.-]+/)) {
    const term = word.replace(/^\.+|\.+$/g, '')
    const bare = term.replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '')
    if (term.length >= 2 && bare && !stopWords.has(bare) && !filler.has(term)) found.add(term)
  }
  return [...found].sort()
}

const both = (a, b) => a.filter(term => b.includes(term))

const members = [
  { id: 'aiko', name: 'Aiko', experience: 'I wrote a Raft library in Go.', learning: 'Kafka and eBPF.' },
  { id: 'amara', name: 'Amara', experience: 'I built a React storefront.', learning: 'Postgres indexes.' },
  { id: 'dev', name: 'Dev', experience: 'I worked at Etched on chip simulation.', learning: 'Compilers and LLVM.' },
  { id: 'farid', name: 'Farid', experience: 'I worked on virtual machines at a cloud startup.', learning: 'GPU passthrough.' },
  { id: 'hana', name: 'Hana', experience: 'I built a booking app with Supabase.', learning: 'Swift and iOS.' },
  { id: 'ingrid', name: 'Ingrid', experience: 'I wrote firmware for a sensor board.', learning: 'Embedded Rust.' },
  { id: 'jonas', name: 'Jonas', experience: 'I ran Kubernetes for a small team.', learning: 'Go and operators.' },
  { id: 'kofi', name: 'Kofi', experience: 'I built an iOS app that works offline.', learning: 'GraphQL and TypeScript.' },
  { id: 'lena', name: 'Lena', experience: 'I built a data pipeline with Airflow.', learning: 'PyTorch in production.' },
  { id: 'mateo', name: 'Mateo', experience: 'I wrote a Rust storage engine.', learning: 'Raft and Postgres replication.' },
  { id: 'mei', name: 'Mei', experience: 'I wrote shaders for a WebGPU game.', learning: 'Multiplayer networking.' },
  { id: 'noor', name: 'Noor', experience: 'I audited OAuth sign-in flows.', learning: 'Rust and memory safety.' },
  { id: 'olu', name: 'Olu', experience: 'I wrote a warehouse API in Django.', learning: 'React and TypeScript.' },
  { id: 'priya', name: 'Priya', experience: 'I migrated a payments API to Postgres.', learning: 'Async Rust and Tokio.' },
  { id: 'rafael', name: 'Rafael', experience: 'I added OpenTelemetry to an API.', learning: 'eBPF and Linux.' },
  { id: 'sam', name: 'Sam', experience: 'I traced Linux services with eBPF.', learning: 'Postgres query plans.' },
  { id: 'tomas', name: 'Tomás', experience: 'I fine-tuned a model in PyTorch.', learning: 'GPU scheduling.' },
  { id: 'zoe', name: 'Zoe', experience: 'I did math research on random graphs.', learning: 'Probability and Python.' },
]

export const directoryExamples = members.slice(0, 3).concat(members.slice(-1)).map(member => ({
  display_name: member.name,
  topics: member.experience,
  interests: member.learning,
}))

const example = {
  name: 'Riley',
  experience: 'I tuned slow Postgres queries.',
  learning: 'I want to try eBPF tracing.',
}

const hint = 'Name the tools you know and the ones you want to pick up, such as Postgres, Kubernetes, Rust, React, or PyTorch.'

export function createDemo(saved, save) {
  let profile = saved?.profile ?? null
  return {
    demo: true,
    example,
    hint,

    async profile() {
      return profile
    },

    async saveProfile(draft) {
      profile = draft
      save({ profile })
    },

    async matches() {
      if (!profile) return []
      const skills = terms(profile.experience)
      const interests = terms(profile.learning)
      return members.map(member => {
        const teaches = both(interests, terms(member.experience))
        const asks = both(skills, terms(member.learning))
        const shared = both(interests, terms(member.learning))
        return {
          ...member,
          learn_from_them: teaches.slice(0, 4),
          learn_from_you: asks.slice(0, 4),
          shared_interests: shared.slice(0, 4),
          reciprocal: Number(Boolean(teaches.length && asks.length)),
          score: 4 * (Math.min(teaches.length, 3) + Math.min(asks.length, 3)) + Math.min(shared.length, 3),
        }
      }).filter(match => match.score > 0)
        .sort((a, b) => b.reciprocal - a.reciprocal || b.score - a.score || a.id.localeCompare(b.id))
    },

    async signOut() {
      save(null)
    },
  }
}
