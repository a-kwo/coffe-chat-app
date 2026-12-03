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
    const { data, error } = await supabase.rpc('coffee_matches')
    if (error) throw error
    return data
  },
  async setIntro(id, share) {
    const { error } = await supabase.rpc('set_coffee_intro', { person_id: id, share })
    if (error) throw error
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

async function fictionalMembers(saved, save) {
  const { createDemo } = await import('./demo.js')
  const members = createDemo(saved, save)
  members.subscribe(message => {
    const workspace = app.querySelector('.matches')?.closest('section')
    if (workspace) loadMatches(workspace, message)
  })
  return members
}

async function startDemo(saved) {
  backend = await fictionalMembers(saved, saveDemo)
}

// A signed-in member sees real matches first, then the fictional members as
// labelled examples. Introductions with examples never leave this browser.
async function useAccount() {
  saveDemo(null)
  backend = live
  try {
    const key = `${demoKey}:${session.user.id}`
    const examples = await fictionalMembers(stored('localStorage', key), state => store('localStorage', key, state))
    backend = {
      async profile() {
        const mine = await live.profile()
        if (mine) await examples.saveProfile(mine)
        return mine
      },
      async saveProfile(draft) {
        await live.saveProfile(draft)
        await examples.saveProfile(draft)
      },
      async matches() {
        const real = await live.matches()
        return [...real, ...(await examples.matches()).map(match => ({ ...match, example: true }))]
      },
      setIntro: (id, share, example) => (example ? examples : live).setIntro(id, share),
      async signOut() {
        await live.signOut()
        await examples.signOut()
      },
    }
  } catch {
    // Real matches still work if the examples fail to load.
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
    showPhone()
    return
  }

  const signup = document.querySelector('#signup')
  signup.innerHTML = `
    <h2 id="signup-title">Try a coffee chat</h2>
    <p>Write a profile, see who you match with among fictional members, and trade numbers.</p>
    <p class="note">Connect Supabase to enable SMS signup and real matches.</p>
    <p role="status"></p>`
  signup.querySelector('.note').before(demoButton())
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
    </form>
    <div class="demo-offer">
      <p class="note">Want a look first? The demo has fictional members and needs no phone number.</p>
    </div>`
  signup.querySelector('.demo-offer').append(demoButton('quiet'))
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
      await useAccount()
      try {
        await showDashboard()
      } catch {
        status(form, 'Your number is verified. Reload this page to finish loading your profile.')
      }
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
      <p>Give someone a specific topic they can ask you about.${backend.demo ? '' : ' Other signed-in members may see these answers in their matches.'}</p>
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

function matchCard(match, workspace) {
  const card = document.createElement('article')
  card.className = 'panel match'
  card.dataset.id = match.id
  card.innerHTML = `
    <div class="match-heading"><h2></h2><p class="match-state"></p></div>
    <ul class="topics" aria-label="Overlapping topics"></ul>
    <dl><dt>Has worked on</dt><dd></dd><dt>Wants to learn</dt><dd></dd></dl>
    <div class="actions"></div>`
  card.querySelector('h2').textContent = match.name
  if (match.example) {
    const tag = document.createElement('p')
    tag.className = 'example-tag'
    tag.textContent = 'Example member'
    card.querySelector('.match-heading').after(tag)
  }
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
  share.onclick = () => run(share, workspace, async () => {
    await backend.setIntro(match.id, !match.outgoing, match.example)
    await loadMatches(workspace, '', match.id)
  })
  actions.append(share)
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

// Redraws the list in place. Focus stays on the card the person was using,
// which is `focusId` after sharing or withdrawing, even when the card moves.
async function loadMatches(workspace, message = '', focusId) {
  const load = ++loads
  const list = workspace.querySelector('.matches')
  try {
    const matches = await backend.matches()
    if (load !== loads || !workspace.isConnected) return
    focusId ??= document.activeElement?.closest('.match')?.dataset.id
    status(workspace, message)
    const real = matches.filter(match => !match.example)
    const examples = matches.filter(match => match.example)
    const cards = real.length ? real.map(match => matchCard(match, workspace)) : [emptyCard(workspace)]
    if (examples.length) {
      const head = document.createElement('div')
      head.className = 'examples-head'
      head.innerHTML = `
        <h2>Example members</h2>
        <p>These people are fictional. They show how matching and sharing numbers work while the group is small. Nothing you do with them is sent to anyone.</p>`
      cards.push(head, ...examples.map(match => matchCard(match, workspace)))
    }
    list.replaceChildren(...cards)
    if (focusId) {
      [...list.children].find(card => card.dataset.id === focusId)?.querySelector('button').focus()
    }
  } catch (error) {
    if (load === loads && workspace.isConnected) status(workspace, error.message)
  }
}

async function showMatches() {
  showAccount()
  app.innerHTML = `
    <section class="workspace">
      ${demoNote('Share your number with a match to see how introductions work.')}
      <div class="workspace-head">
        <div><h1>Your matches</h1><p>Both people must choose to share before either number appears.</p></div>
        <div class="actions">
          <button type="button" id="edit" class="quiet">Edit profile</button>
          <button type="button" id="refresh" class="quiet">Refresh</button>
        </div>
      </div>
      <p role="status"></p>
      <div class="matches"></div>
    </section>`
  const workspace = app.querySelector('section')
  workspace.querySelector('#edit').onclick = () => showProfile(true)
  const refresh = workspace.querySelector('#refresh')
  refresh.onclick = () => run(refresh, workspace, async () => {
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
      await useAccount()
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

start()
