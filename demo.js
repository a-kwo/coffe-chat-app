// A stand-in for the Supabase backend, populated with fictional members.
// terms() and rank() follow coffee_private.terms and public.coffee_matches in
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

// Phone numbers come from ranges reserved for fiction (555-01xx and 07700 900xxx).
// replyAfter is how long a member takes to share back, in milliseconds. Members
// without it never reply, which leaves the introduction waiting.
const members = [
  {
    id: 'aiko', name: 'Aiko', phone: '+12065550133', replyAfter: 5000,
    experience: 'A Raft library in Go, and Kafka clusters for an event pipeline.',
    learning: 'Kubernetes operators, and eBPF for network observability.',
  },
  {
    id: 'amara', name: 'Amara', phone: '+13125550148', replyAfter: 4000,
    experience: 'React and TypeScript frontends with GraphQL, and an accessibility audit of our design system.',
    learning: 'Backend fundamentals: SQL, Postgres indexes, and API design.',
  },
  {
    id: 'dev', name: 'Dev', phone: '+14085550183',
    experience: 'WebAssembly runtimes: a JIT in C++, LLVM passes, and garbage collection.',
    learning: 'Formal methods: TLA+ for the concurrency bugs that slip past testing.',
  },
  {
    id: 'farid', name: 'Farid', phone: '+19175550109', replyAfter: 4500,
    experience: 'Hypervisors: KVM, Firecracker microVMs, virtio devices, and live migration.',
    learning: 'Confidential computing and GPU passthrough, and Rust for the device model.',
  },
  {
    id: 'hana', name: 'Hana', phone: '+18085550197', replyAfter: 3000,
    experience: 'Solo founder shipping with Next.js, Supabase, and Stripe. Python and Django before that.',
    learning: 'iOS and Swift, and AWS with Terraform so I can move off my hosting provider.',
  },
  {
    id: 'ingrid', name: 'Ingrid', phone: '+15035550176',
    experience: 'Firmware in C for ARM Cortex-M microcontrollers, an RTOS, and Linux device drivers.',
    learning: 'Embedded Rust, and firmware testing in CI.',
  },
  {
    id: 'jonas', name: 'Jonas', phone: '+447700900141', replyAfter: 3000,
    experience: 'Kubernetes on AWS for forty services: Terraform, Helm, Argo CD, and Prometheus.',
    learning: 'Go, and Kubernetes operators as a replacement for my pile of YAML.',
  },
  {
    id: 'kofi', name: 'Kofi', phone: '+14045550171',
    experience: 'iOS in Swift and SwiftUI, and React Native with offline sync.',
    learning: 'GraphQL and TypeScript on the server, and API design that mobile clients enjoy.',
  },
  {
    id: 'lena', name: 'Lena', phone: '+16175550152', replyAfter: 4500,
    experience: 'A data platform on Airflow, dbt, and Snowflake, with Kafka streams feeding Spark jobs.',
    learning: 'Machine learning in production: PyTorch, feature stores, and honest model evaluation.',
  },
  {
    id: 'mateo', name: 'Mateo', phone: '+15125550127', replyAfter: 3500,
    experience: 'Rust on a storage engine: async I/O with Tokio, lock-free queues, and profiling with perf.',
    learning: 'Distributed consensus: implementing Raft, and the internals of Postgres replication.',
  },
  {
    id: 'mei', name: 'Mei', phone: '+16045550188', replyAfter: 3500,
    experience: 'Graphics programming: WebGPU, shaders, and a game engine in C++.',
    learning: 'Multiplayer networking and rollback netcode, and WebAssembly for shipping to browsers.',
  },
  {
    id: 'noor', name: 'Noor', phone: '+447700900165', replyAfter: 5000,
    experience: 'Application security: threat modeling, pentesting, and auth bugs in OAuth and SAML flows.',
    learning: 'Rust and memory safety, and fuzzing parsers with AFL.',
  },
  {
    id: 'olu', name: 'Olu', phone: '+17135550121', replyAfter: 3500,
    experience: 'Python APIs with Django, Celery, and Redis for warehouse logistics.',
    learning: 'React and TypeScript, and web security: OAuth and threat modeling.',
  },
  {
    id: 'priya', name: 'Priya', phone: '+12125550114', replyAfter: 4000,
    experience: 'Postgres for a payments API: partitioning, logical replication, and schema migrations with zero downtime.',
    learning: 'Async Rust and Tokio.',
  },
  {
    id: 'rafael', name: 'Rafael', phone: '+17865550190', replyAfter: 4000,
    experience: 'Observability for a high-traffic API: OpenTelemetry tracing, Prometheus, Grafana, and incident reviews.',
    learning: 'eBPF and Linux kernel internals, below the syscall layer.',
  },
  {
    id: 'sam', name: 'Sam', phone: '+14155550101', replyAfter: 3000,
    experience: 'Tracing latency in Linux services with eBPF and bpftrace, down to the scheduler and the network stack.',
    learning: 'Reading Postgres query plans and tuning indexes.',
  },
  {
    id: 'tomas', name: 'Tomás', phone: '+13035550160', replyAfter: 3000,
    experience: 'Fine-tuning models in PyTorch and shipping LLM features: agents, RAG, and evals.',
    learning: 'Kubernetes, GPU scheduling, and Spark for data pipelines.',
  },
  {
    id: 'zoe', name: 'Zoe', phone: '+16465550194',
    experience: 'Managing a platform team: hiring, roadmaps, and splitting a monolith into services.',
    learning: 'LLMs and agents, and Python for prototyping with them.',
  },
]

const example = {
  name: 'Riley',
  experience: 'I tuned Postgres query plans and indexes for a dashboard that kept timing out.',
  learning: 'I want to trace slow requests with eBPF and see what the Linux kernel is doing.',
}

const hint = 'Name the tools you know and the ones you want to pick up, such as Postgres, Kubernetes, Rust, React, or PyTorch.'

// `saved` is the state from an earlier createDemo in this tab, if any. `save`
// receives the state after every change, and null when the demo ends.
export function createDemo(saved, save) {
  const state = { profile: null, sent: [], received: [], replies: {}, greeted: false, ...saved }
  const listeners = new Set()
  const timers = new Map()

  function rank() {
    const skills = terms(state.profile.experience)
    const interests = terms(state.profile.learning)
    return members.map(member => {
      const teaches = both(interests, terms(member.experience))
      const asks = both(skills, terms(member.learning))
      const shared = both(interests, terms(member.learning))
      return {
        member,
        asks: asks.length,
        topics: [...teaches, ...asks, ...shared],
        score: (teaches.length + asks.length) * 3 + shared.length,
        outgoing: state.sent.includes(member.id),
        incoming: state.received.includes(member.id),
      }
    }).filter(match => match.outgoing || match.incoming || match.topics.length)
      .sort((a, b) =>
        (b.incoming && !b.outgoing) - (a.incoming && !a.outgoing)
        || (b.incoming && b.outgoing) - (a.incoming && a.outgoing)
        || b.score - a.score
        || (a.member.id < b.member.id ? -1 : 1))
  }

  // The first time the profile matches anyone, up to two members who want to
  // learn something the visitor knows have already asked to chat.
  function greet() {
    const ranked = rank()
    const curious = ranked.filter(match => match.asks)
    const first = curious.length ? curious.slice(0, 2) : ranked.slice(0, 1)
    if (!first.length) return
    state.received.push(...first.map(match => match.member.id))
    state.greeted = true
    save(state)
  }

  function expectReply(id) {
    timers.set(id, setTimeout(() => {
      timers.delete(id)
      delete state.replies[id]
      state.received.push(id)
      save(state)
      const { name } = members.find(member => member.id === id)
      for (const tell of listeners) tell(`${name} shared their number.`)
    }, Math.max(0, state.replies[id] - Date.now())))
  }

  Object.keys(state.replies).forEach(expectReply)

  return {
    demo: true,
    example,
    hint,

    async profile() {
      return state.profile
    },

    async saveProfile(draft) {
      state.profile = draft
      save(state)
    },

    async matches() {
      if (!state.greeted) greet()
      return rank().map(({ member, topics, outgoing, incoming }) => ({
        id: member.id,
        name: member.name,
        experience: member.experience,
        learning: member.learning,
        topics: topics.slice(0, 8),
        outgoing,
        incoming,
        phone: outgoing && incoming ? member.phone : null,
      }))
    },

    async setIntro(id, share) {
      if (share) {
        const match = rank().find(match => match.member.id === id)
        if (!match) throw new Error('This match is no longer available.')
        if (!match.outgoing) state.sent.push(id)
        if (!match.incoming && match.member.replyAfter && !(id in state.replies)) {
          state.replies[id] = Date.now() + match.member.replyAfter
          expectReply(id)
        }
      } else {
        state.sent = state.sent.filter(other => other !== id)
        clearTimeout(timers.get(id))
        timers.delete(id)
        delete state.replies[id]
      }
      save(state)
    },

    // Calls `tell` with a short message whenever a member responds.
    subscribe(tell) {
      listeners.add(tell)
    },

    async signOut() {
      for (const timer of timers.values()) clearTimeout(timer)
      listeners.clear()
      save(null)
    },
  }
}
