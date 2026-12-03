import { createClient } from '@supabase/supabase-js'
import './style.css'

const { VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: key } = import.meta.env
const supabase = url && key ? createClient(url, key) : null
const app = document.querySelector('#app')
const account = document.querySelector('#account')
const example = {
  name: 'Sam',
  experience: 'I’ve used eBPF and bpftrace to track down latency in Linux services.',
  learning: 'I want to get better at reading Postgres query plans and tuning indexes.',
}
let session
let profile
let demo = false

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

function showLanding() {
  demo = false
  profile = null
  account.replaceChildren()
  app.replaceChildren(document.querySelector('#signed-out').content.cloneNode(true))
  if (supabase) {
    showPhone()
    return
  }

  const signup = document.querySelector('#signup')
  signup.innerHTML = `
    <h2 id="signup-title">Try a coffee chat</h2>
    <p>Preview the profile and matching flow with a fictional member.</p>
    <button type="button">Try the demo</button>
    <p class="note">Connect Supabase to enable SMS signup and real matches.</p>`
  signup.querySelector('button').onclick = () => {
    demo = true
    showProfile()
  }
}

function showPhone(phone = '') {
  const signup = document.querySelector('#signup')
  signup.innerHTML = `
    <h2 id="signup-title">Make your profile</h2>
    <p>Enter your mobile number to sign up or sign in. We’ll text you a code.</p>
    <form>
      <label for="phone">Mobile number</label>
      <input id="phone" name="phone" type="tel" autocomplete="tel" placeholder="+1 415 555 0123" required>
      <p class="note">Include your country code. Your number stays private until you and a match both agree to share.</p>
      <button type="submit">Text me a code</button>
      <p role="status"></p>
    </form>`
  const form = signup.querySelector('form')
  form.phone.value = phone
  form.onsubmit = event => {
    event.preventDefault()
    run(form.querySelector('button'), form, async () => {
      const entered = form.phone.value.replace(/[\s().-]/g, '')
      if (!/^\+[1-9]\d{7,14}$/.test(entered)) throw new Error('Enter a mobile number with its country code, like +1.')
      await sendCode(entered)
      showCode(entered)
    })
  }
}

async function sendCode(phone) {
  const { error } = await supabase.auth.signInWithOtp({ phone })
  if (error) throw error
}

function showCode(phone) {
  const signup = document.querySelector('#signup')
  signup.innerHTML = `
    <h2 id="signup-title">Check your texts</h2>
    <p id="sent-to"></p>
    <form>
      <label for="token">Verification code</label>
      <input id="token" name="token" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required>
      <div class="actions">
        <button type="submit">Verify number</button>
        <button type="button" class="quiet" id="resend">Resend code</button>
        <button type="button" class="quiet" id="change-number">Change number</button>
      </div>
      <p role="status"></p>
    </form>`
  signup.querySelector('#sent-to').textContent = `Enter the six-digit code sent to ${phone}.`
  const form = signup.querySelector('form')
  form.token.focus()
  const resend = form.querySelector('#resend')
  resend.onclick = () => run(resend, form, async () => {
    await sendCode(phone)
    status(form, 'A new code is on its way.')
    if (form.isConnected) form.token.focus()
  })
  form.querySelector('#change-number').onclick = () => {
    showPhone(phone)
    document.querySelector('#phone').focus()
  }
  form.onsubmit = event => {
    event.preventDefault()
    run(form.querySelector('[type=submit]'), form, async () => {
      const { data, error } = await supabase.auth.verifyOtp({ phone, token: form.token.value, type: 'sms' })
      if (error) throw error
      session = data.session
      try {
        await showDashboard()
      } catch {
        status(form, 'Your number is verified. Reload this page to finish loading your profile.')
      }
    })
  }
}

function showAccount() {
  const exit = button(demo ? 'Exit demo' : 'Sign out', 'quiet')
  exit.onclick = () => run(exit, app, async () => {
    if (!demo) {
      const { error } = await supabase.auth.signOut({ scope: 'local' })
      if (error) throw error
      session = null
    }
    showLanding()
    focusHeading()
  })
  account.replaceChildren(exit)
}

function showProfile(editing = false) {
  showAccount()
  app.innerHTML = `
    <section class="workspace narrow">
      <h1>${editing ? 'Edit your profile' : 'Make your profile'}</h1>
      <p>Give someone a specific topic they can ask you about. Other signed-in members may see these answers in their matches.</p>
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
  for (const field of ['name', 'experience', 'learning']) {
    form.elements[field].value = profile?.[field] ?? ''
  }
  if (editing) {
    const cancel = button('Cancel', 'quiet')
    cancel.onclick = showMatches
    form.querySelector('.actions').append(cancel)
  }
  form.onsubmit = event => {
    event.preventDefault()
    run(form.querySelector('[type=submit]'), form, async () => {
      const draft = Object.fromEntries([...new FormData(form)].map(([field, value]) => [field, value.trim()]))
      if (!draft.name || draft.experience.length < 10 || draft.learning.length < 10) {
        throw new Error('Enter your name and at least 10 characters for each answer.')
      }
      if (!demo) {
        const { error } = await supabase.from('profiles').upsert({ id: session.user.id, ...draft })
        if (error) throw error
      }
      if (!form.isConnected) return
      profile = draft
      await showMatches()
    })
  }
  focusHeading()
}

function demoMatches() {
  const terms = text => new Set(text.toLowerCase().match(/[a-z0-9+#]+/g))
  const hits = (a, b) => [...terms(a)].filter(term => terms(b).has(term))
  const relevant = new Set(['ebpf', 'linux', 'postgres', 'bpftrace', 'indexes', 'latency', 'query'])
  const topics = [...new Set([
    ...hits(profile.learning, example.experience),
    ...hits(profile.experience, example.learning),
    ...hits(profile.learning, example.learning),
  ])].filter(term => relevant.has(term))
  return topics.length ? [{ ...example, topics, id: 'demo' }] : []
}

function matchCard(match, container) {
  const card = document.createElement('article')
  card.className = 'panel match'
  card.innerHTML = `
    <div class="match-heading"><h2></h2><p class="match-state"></p></div>
    <ul class="topics" aria-label="Overlapping topics"></ul>
    <dl><dt>Has worked on</dt><dd></dd><dt>Wants to learn</dt><dd></dd></dl>
    <div class="actions"></div>`
  card.querySelector('h2').textContent = match.name
  const [experience, learning] = card.querySelectorAll('dd')
  experience.textContent = match.experience
  learning.textContent = match.learning
  for (const topic of new Set(match.topics)) {
    const li = document.createElement('li')
    li.textContent = topic
    card.querySelector('ul').append(li)
  }
  card.querySelector('ul').hidden = !match.topics.length
  const state = card.querySelector('.match-state')
  if (demo) {
    state.textContent = 'Demo match'
    return card
  }

  const actions = card.querySelector('.actions')
  if (match.phone) {
    state.textContent = 'Numbers shared'
    const link = document.createElement('a')
    link.href = `sms:${match.phone}`
    link.textContent = `Text ${match.phone}`
    actions.append(link)
  } else if (match.outgoing) {
    state.textContent = 'Waiting for them to share'
  } else if (match.incoming) {
    state.textContent = 'They’d like to chat'
  }
  const share = button(
    match.outgoing ? 'Withdraw sharing' : 'Share my number',
    match.outgoing ? 'quiet' : '',
  )
  share.onclick = () => run(share, container, async () => {
    const { error } = await supabase.rpc('set_coffee_intro', { person_id: match.id, share: !match.outgoing })
    if (error) throw error
    await showMatches()
  })
  actions.append(share)
  return card
}

async function showMatches() {
  showAccount()
  app.innerHTML = `
    <section class="workspace">
      <div class="workspace-head">
        <div><h1>Your matches</h1><p>${demo ? 'This demo uses a fictional member.' : 'Both people must choose to share before either number appears.'}</p></div>
        <div class="actions"><button type="button" id="edit" class="quiet">Edit profile</button>
          ${demo ? '' : '<button type="button" id="refresh" class="quiet">Refresh</button>'}
        </div>
      </div>
      <p role="status"></p>
      <div class="matches"></div>
    </section>`
  app.querySelector('#edit').onclick = () => showProfile(true)
  const refresh = app.querySelector('#refresh')
  if (refresh) refresh.onclick = showMatches
  focusHeading()

  const workspace = app.querySelector('section')
  const list = workspace.querySelector('.matches')
  status(workspace, 'Finding matches…')
  try {
    let matches
    if (demo) {
      matches = demoMatches()
    } else {
      const { data, error } = await supabase.rpc('coffee_matches')
      if (error) throw error
      matches = data
    }
    status(workspace, '')
    if (matches.length) {
      list.replaceChildren(...matches.map(match => matchCard(match, workspace)))
    } else {
      list.innerHTML = `
        <article class="panel empty">
          <h2>No matches yet</h2>
          <p>${demo ? 'Try mentioning Postgres or eBPF in your profile to match the demo member.' : 'Add specific tools or topics to your profile, or share Coffee Chat with someone who might be interested.'}</p>
        </article>`
      if (!demo && navigator.clipboard) {
        const copy = button('Copy invite link', 'quiet')
        copy.onclick = () => run(copy, workspace, async () => {
          await navigator.clipboard.writeText(new URL('./', location.href).href)
          status(workspace, 'Invite link copied.')
        })
        list.querySelector('.empty').append(copy)
      }
    }
  } catch (error) {
    status(workspace, error.message)
  }
}

async function showDashboard() {
  const { data, error } = await supabase.from('profiles').select('name, experience, learning')
    .eq('id', session.user.id).maybeSingle()
  if (error) throw error
  profile = data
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
    if (session) await showDashboard()
    else showLanding()
  } catch (error) {
    app.innerHTML = '<section class="workspace narrow"><h1>Couldn’t load Coffee Chat</h1><p role="status"></p><a href="./">Try again</a></section>'
    status(app, error.message)
  } finally {
    app.removeAttribute('aria-busy')
  }
}

start()
