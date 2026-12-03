import { createClient } from '@supabase/supabase-js'
import './style.css'

const { VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: key } = import.meta.env
const supabase = url && key ? createClient(url, key) : null
const app = document.querySelector('#app')
const account = document.querySelector('#account')
const demoKey = 'coffee-chat-demo'
let session
let profile
let backend
let loads = 0
let lastMatchRequest = 0
const refreshAfter = 60_000

const live = {
  async profile() {
    const { data, error } = await supabase.from('profiles').select('name, experience, learning')
      .eq('id', session.user.id).maybeSingle()
    if (error) throw error
    return data
  },
  async saveProfile(draft) {
    const { error } = await supabase.from('profiles').upsert({ id: session.user.id, ...draft })
    if (error) throw error
  },
  async matches() {
    const { data, error } = await supabase.rpc('coffee_ranked_matches')
    if (error) throw error
    return data
  },
  async signOut() {
    const { error } = await supabase.auth.signOut({ scope: 'local' })
    if (error) throw error
    session = null
  },
}

function button(label, className = '') {
  const element = document.createElement('button')
  element.type = 'button'
  element.className = className
  element.textContent = label
  return element
}

function status(container, message) {
  container.querySelector('[role="status"]').textContent = message
}

function focusHeading() {
  const heading = app.querySelector('h1')
  heading.tabIndex = -1
  heading.focus()
}

async function run(control, container, task) {
  control.disabled = true
  status(container, '')
  try {
    await task()
  } catch (error) {
    status(container, error.message || 'Something went wrong. Try again.')
  } finally {
    control.disabled = false
  }
}

function stored(storage, key) {
  try {
    return JSON.parse(window[storage].getItem(key))
  } catch {
    return null
  }
}

function store(storage, key, state) {
  try {
    if (state) window[storage].setItem(key, JSON.stringify(state))
    else window[storage].removeItem(key)
  } catch {
    // Without storage the fictional members still work until the page reloads.
  }
}

const saveDemo = state => store('sessionStorage', demoKey, state)

async function startDemo(saved) {
  const { createDemo } = await import('./demo.js')
  backend = createDemo(saved, saveDemo)
}

function useAccount() {
  saveDemo(null)
  backend = {
    ...live,
    async matches() {
      const real = await live.matches()
      try {
        const { createDemo } = await import('./demo.js')
        const examples = await createDemo({ profile }, () => {}).matches()
        return [...real, ...examples.map(match => ({ ...match, example: true }))]
      } catch {
        return real
      }
    },
  }
}

function demoButton(className) {
  const enter = button('Try the demo', className)
  enter.onclick = () => run(enter, document.querySelector('#signup'), async () => {
    await startDemo()
    showProfile()
  })
  return enter
}

function demoNote(next) {
  return backend.demo
    ? `<p class="demo-note"><strong>Demo.</strong> Everyone you meet here is fictional, and what you write stays in this browser. ${next}</p>`
    : ''
}

function showLanding() {
  backend = null
  profile = null
  account.replaceChildren()
  app.replaceChildren(document.querySelector('#signed-out').content.cloneNode(true))
  if (supabase) {
    showEmail()
    return
  }

  const signup = document.querySelector('#signup')
  signup.innerHTML = `
    <h2 id="signup-title">Try a coffee chat</h2>
    <p>Write a profile, see who you match with among fictional members,.</p>
    <p class="note">Connect Supabase to enable email sign-in and real matches.</p>
    <p role="status"></p>`
  signup.querySelector('.note').before(demoButton())
}

function showEmail() {
  const signup = document.querySelector('#signup')
  signup.innerHTML = `
    <h2 id="signup-title">Make your profile</h2>
    <p>Enter your email to get a sign-in link.</p>
    <form>
      <label for="email">Email address</label>
      <input id="email" name="email" type="email" autocomplete="email" required>
      <p class="note">Your email stays private.</p>
      <button type="submit">Email me a link</button>
      <p role="status"></p>
    </form>
    <div class="demo-offer">
      <p class="note">Try matching with fictional members first.</p>
    </div>`
  signup.querySelector('.demo-offer').append(demoButton('quiet'))
  const form = signup.querySelector('form')
  const submit = form.querySelector('button')
  const email = form.elements.email
  form.onsubmit = event => {
    event.preventDefault()
    run(submit, form, async () => {
      const { error } = await supabase.auth.signInWithOtp({
        email: email.value.trim(),
        options: { emailRedirectTo: new URL('./', location.href).href },
      })
      if (error) throw error
      status(form, 'Check your inbox for a sign-in link.')
      submit.textContent = 'Send another link'
    })
  }
}

function showAccount() {
  const exit = button(backend.demo ? 'Exit demo' : 'Sign out', 'quiet')
  exit.onclick = () => run(exit, app, async () => {
    await backend.signOut()
    showLanding()
    focusHeading()
  })
  account.replaceChildren(exit)
}

function showProfile(editing = false) {
  const fields = ['name', 'experience', 'learning']
  showAccount()
  app.innerHTML = `
    <section class="workspace narrow">
      ${demoNote('Matches come from the tools and topics you mention.')}
      <h1>${editing ? 'Edit your profile' : 'Make your profile'}</h1>
      <p>Give someone a specific topic they can ask you about.${backend.demo ? '' : ' Other members may see these answers. Keep contact details out of your profile.'}</p>
      <form class="panel profile-form">
        <label for="name">First name or display name</label>
        <input name="name" id="name" maxlength="60" autocomplete="given-name" required>
        <label for="experience">What have you worked on?</label>
        <textarea name="experience" id="experience" rows="4" minlength="10" maxlength="1200" placeholder="I tuned Postgres query plans for a dashboard that kept timing out." required></textarea>
        <label for="learning">What do you want to learn?</label>
        <textarea name="learning" id="learning" rows="4" minlength="10" maxlength="1200" placeholder="I want to trace slow requests with eBPF and understand the overhead." required></textarea>
        <div class="actions"><button type="submit">Find my matches</button></div>
        <p role="status"></p>
      </form>
    </section>`
  const form = app.querySelector('form')
  const submit = form.querySelector('[type=submit]')
  for (const field of fields) form.elements[field].value = profile?.[field] ?? ''
  if (editing) {
    const cancel = button('Cancel', 'quiet')
    cancel.onclick = showMatches
    submit.after(cancel)
  } else if (backend.demo) {
    const fill = button('Fill in an example', 'quiet')
    fill.onclick = () => {
      for (const field of fields) form.elements[field].value = backend.example[field]
      submit.focus()
    }
    submit.after(fill)
  }
  form.onsubmit = event => {
    event.preventDefault()
    run(submit, form, async () => {
      const draft = Object.fromEntries([...new FormData(form)].map(([field, value]) => [field, value.trim()]))
      if (!draft.name || draft.experience.length < 10 || draft.learning.length < 10) {
        throw new Error('Enter your name and at least 10 characters for each answer.')
      }
      await backend.saveProfile(draft)
      if (!form.isConnected) return
      profile = draft
      await showMatches()
    })
  }
  focusHeading()
}

function matchCard(match) {
  const card = document.createElement('article')
  card.className = 'panel match'
  card.innerHTML = `
    <div class="match-heading"><h2></h2></div>
    <dl class="match-reasons" aria-label="Why you matched"></dl>
    <dl><dt>Has worked on</dt><dd></dd><dt>Wants to learn</dt><dd></dd></dl>`
  card.querySelector('h2').textContent = match.name
  if (match.example) {
    const tag = document.createElement('p')
    tag.className = 'example-tag'
    tag.textContent = 'Example member'
    card.querySelector('.match-heading').after(tag)
  }
  const [experience, learning] = card.querySelectorAll('dl:last-child dd')
  experience.textContent = match.experience
  learning.textContent = match.learning
  const reasons = card.querySelector('.match-reasons')
  for (const [label, topics] of [
    ['Learn from them', match.learn_from_them],
    ['They want to learn', match.learn_from_you],
    ['Both curious about', match.shared_interests],
  ]) {
    if (!topics.length) continue
    const title = document.createElement('dt')
    const value = document.createElement('dd')
    title.textContent = label
    value.textContent = topics.join(', ')
    reasons.append(title, value)
  }
  return card
}

function emptyCard(workspace) {
  const card = document.createElement('article')
  card.className = 'panel empty'
  card.innerHTML = '<h2>No matches yet</h2><p></p>'
  card.querySelector('p').textContent = backend.hint
    ?? 'Add specific tools or topics to your profile, or share Coffee Chat with someone who might be interested.'
  if (!backend.demo && navigator.clipboard) {
    const copy = button('Copy invite link', 'quiet')
    copy.onclick = () => run(copy, workspace, async () => {
      await navigator.clipboard.writeText(new URL('./', location.href).href)
      status(workspace, 'Invite link copied.')
    })
    card.append(copy)
  }
  return card
}

async function loadMatches(workspace) {
  lastMatchRequest = Date.now()
  const load = ++loads
  const list = workspace.querySelector('.matches')
  try {
    const matches = await backend.matches()
    if (load !== loads || !workspace.isConnected) return
    status(workspace, '')
    const real = matches.filter(match => !match.example)
    const examples = matches.filter(match => match.example)
    const cards = real.length ? real.map(match => matchCard(match)) : [emptyCard(workspace)]
    if (examples.length) {
      const head = document.createElement('div')
      head.className = 'examples-head'
      head.innerHTML = `
        <h2>Example members</h2>
        <p>These people are fictional. They give you examples of the profiles you might match with.</p>`
      cards.push(head, ...examples.map(match => matchCard(match)))
    }
    list.replaceChildren(...cards)
  } catch (error) {
    if (load === loads && workspace.isConnected) status(workspace, error.message)
  }
}

async function showMatches() {
  showAccount()
  app.innerHTML = `
    <section class="workspace">
      ${demoNote('Matches come from the tools and topics you mention.')}
      <div class="workspace-head">
        <div><h1>Your matches</h1><p>People you can learn from and people who want to learn what you know.</p></div>
        <div class="actions">
          <button type="button" id="edit" class="quiet">Edit profile</button>
          ${backend.demo ? '' : '<button type="button" id="refresh" class="quiet">Refresh matches</button>'}
        </div>
      </div>
      <p role="status"></p>
      <div class="matches"></div>
    </section>`
  const workspace = app.querySelector('section')
  workspace.querySelector('#edit').onclick = () => showProfile(true)
  const refresh = workspace.querySelector('#refresh')
  if (refresh) refresh.onclick = () => run(refresh, workspace, async () => {
    status(workspace, 'Finding matches…')
    await loadMatches(workspace)
  })
  focusHeading()
  status(workspace, 'Finding matches…')
  await loadMatches(workspace)
}

async function showDashboard() {
  profile = await backend.profile()
  if (profile) await showMatches()
  else showProfile()
}

async function start() {
  try {
    if (supabase) {
      const { data, error } = await supabase.auth.getSession()
      if (error) throw error
      session = data.session
    }
    const demo = !session && stored('sessionStorage', demoKey)
    if (session) {
      useAccount()
    } else if (demo?.profile) {
      await startDemo(demo)
    }
    if (backend) await showDashboard()
    else showLanding()
  } catch (error) {
    app.innerHTML = '<section class="workspace narrow"><h1>Couldn’t load Coffee Chat</h1><p role="status"></p><a href="./">Try again</a></section>'
    status(app, error.message)
  } finally {
    app.removeAttribute('aria-busy')
  }
}

function refreshOnReturn() {
  if (document.visibilityState !== 'visible' || Date.now() - lastMatchRequest < refreshAfter) return
  const workspace = document.querySelector('#refresh')?.closest('section')
  if (workspace && !workspace.querySelector('.matches').contains(document.activeElement)) {
    void loadMatches(workspace)
  }
}

window.addEventListener('focus', refreshOnReturn)
document.addEventListener('visibilitychange', refreshOnReturn)
start()
