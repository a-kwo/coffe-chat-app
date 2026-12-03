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
  void showDirectory(app.querySelector('#people'))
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

async function showDirectory(section) {
  const search = section.querySelector('input')
  const list = section.querySelector('ul')
  status(section, 'Loading members…')
  try {
    const { data, error } = supabase ? await supabase.rpc('coffee_directory_with_interests') : { data: [] }
    if (error) throw error
    const isExample = !data.length
    const members = isExample ? (await import('./demo.js')).directoryExamples : data
    if (!section.isConnected) return
    section.querySelector('.workspace-head p').textContent = isExample
      ? 'Example profiles. Members can choose to add a public listing.'
      : 'Members who choose to be listed.'
    function render() {
      const query = search.value.trim().toLowerCase()
      const visible = members.filter(({ display_name, topics, interests }) =>
        `${display_name} ${topics} ${interests ?? ''}`.toLowerCase().includes(query))
      list.replaceChildren(...visible.map(member => {
        const item = document.createElement('li')
        item.className = 'panel'
        const name = document.createElement('h3')
        name.textContent = member.display_name
        const details = document.createElement('dl')
        for (const [label, text] of [['Worked on', member.topics], ['Curious about', member.interests]]) {
          if (!text) continue
          const title = document.createElement('dt')
          const detail = document.createElement('dd')
          title.textContent = label
          detail.textContent = text
          details.append(title, detail)
        }
        item.append(name, details)
        return item
      }))
      status(section, visible.length ? '' : 'No one matches that search.')
    }
    search.addEventListener('input', render)
    render()
  } catch {
    status(section, 'The member directory is temporarily unavailable.')
  }
}

async function showListingEditor() {
  app.innerHTML = `
    <section class="workspace narrow">
      <h1>Public listing</h1>
      <p>Anyone can see this listing. Use a nickname and broad topics. Leave out your full name, contact details, school, and workplace.</p>
      <form class="panel profile-form">
        <label for="display_name">Public nickname</label>
        <input id="display_name" name="display_name" maxlength="40" required>
        <label for="topics">Worked on</label>
        <input id="topics" name="topics" minlength="2" maxlength="100" placeholder="Chip simulation" required>
        <label for="interests">Curious about <span class="optional">(optional)</span></label>
        <input id="interests" name="interests" minlength="2" maxlength="100" placeholder="Compilers and hardware design">
        <div class="actions">
          <button type="submit" disabled>Publish listing</button>
          <button type="button" id="unlist" class="quiet" hidden>Unpublish listing</button>
          <button type="button" id="back" class="quiet">Back to matches</button>
        </div>
        <p role="status"></p>
      </form>
    </section>`
  focusHeading()
  const form = app.querySelector('form')
  const submit = form.querySelector('[type=submit]')
  const unlist = form.querySelector('#unlist')
  const id = session.user.id
  form.querySelector('#back').onclick = showMatches
  status(form, 'Loading your listing…')
  const { data, error } = await supabase.from('member_listings').select('display_name, topics, interests').eq('member_id', id).maybeSingle()
  if (!form.isConnected) return
  if (error) {
    status(form, 'Couldn’t load your listing. Go back and try again.')
    return
  }
  status(form, '')
  if (data) {
    form.elements.display_name.value = data.display_name
    form.elements.topics.value = data.topics
    form.elements.interests.value = data.interests ?? ''
    unlist.hidden = false
    submit.textContent = 'Save public listing'
  }
  submit.disabled = false
  let saving = false
  form.onsubmit = event => {
    event.preventDefault()
    if (saving) return
    run(submit, form, async () => {
      saving = true
      try {
        const listing = Object.fromEntries([...new FormData(form)].map(([field, value]) => [field, value.trim()]))
        if (!listing.display_name || listing.topics.length < 2) throw new Error('Enter a nickname and at least one topic.')
        if (listing.interests.length === 1) throw new Error('Enter at least two characters for interests or leave it blank.')
        const { error } = await supabase.from('member_listings').upsert({
          member_id: id, ...listing, interests: listing.interests || null,
        })
        if (error) throw error
        unlist.hidden = false
        submit.textContent = 'Save public listing'
        status(form, 'Your listing is visible in Browse people.')
      } finally {
        saving = false
      }
    })
  }
  unlist.onclick = () => {
    if (saving) return
    run(unlist, form, async () => {
      saving = true
      try {
        const { error } = await supabase.from('member_listings').delete().eq('member_id', id)
        if (error) throw error
        unlist.hidden = true
        submit.textContent = 'Publish listing'
        status(form, 'Your listing was removed.')
        if (form.isConnected) submit.focus()
      } finally {
        saving = false
      }
    })
  }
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
        <textarea name="experience" id="experience" rows="4" minlength="10" maxlength="1200" placeholder="I worked at Etched on chip simulation." required></textarea>
        <label for="learning">What do you want to learn?</label>
        <textarea name="learning" id="learning" rows="4" minlength="10" maxlength="1200" placeholder="I want to learn about random graphs." required></textarea>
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
    <dl class="match-profile"><dt>Worked on</dt><dd></dd><dt>Curious about</dt><dd></dd></dl>`
  card.querySelector('h2').textContent = match.name
  if (match.example) {
    const tag = document.createElement('p')
    tag.className = 'example-tag'
    tag.textContent = 'Example member'
    card.querySelector('.match-heading').after(tag)
  }
  const [experience, learning] = card.querySelectorAll('.match-profile dd')
  experience.textContent = match.experience
  learning.textContent = match.learning
  const reasons = card.querySelector('.match-reasons')
  const topicNames = new Map()
  for (const word of `${match.experience} ${match.learning}`.split(/[^a-z0-9+#.-]+/i)) {
    const term = word.replace(/^\.+|\.+$/g, '')
    if (/[A-Z]/.test(term)) topicNames.set(term.toLowerCase(), term)
  }
  const displayTopic = topic => topicNames.get(topic) ?? topic
  const [theirTopic] = match.learn_from_them.map(displayTopic)
  const [yourTopic] = match.learn_from_you.map(displayTopic)
  const [sharedTopic] = match.shared_interests.map(displayTopic)
  const opener = document.createElement('p')
  opener.className = 'match-opener'
  if (theirTopic && yourTopic) {
    opener.textContent = `Trade notes on ${theirTopic} and ${yourTopic}.`
  } else if (theirTopic) {
    opener.textContent = `Ask what they wish they’d known when they started with ${theirTopic}.`
  } else if (yourTopic) {
    opener.textContent = `Tell them how you got started with ${yourTopic}.`
  } else if (sharedTopic) {
    opener.textContent = `Compare what you each want to try with ${sharedTopic}.`
  }
  if (opener.textContent) reasons.before(opener)
  for (const [label, topics] of [
    ['Learn from them', match.learn_from_them],
    ['They want to learn', match.learn_from_you],
    ['Both curious about', match.shared_interests],
  ]) {
    if (!topics.length) continue
    const title = document.createElement('dt')
    const value = document.createElement('dd')
    title.textContent = label
    value.textContent = topics.map(displayTopic).join(', ')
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
          ${backend.demo ? '' : '<button type="button" id="listing" class="quiet">Public listing</button>'}
          ${backend.demo ? '' : '<button type="button" id="refresh" class="quiet">Refresh matches</button>'}
        </div>
      </div>
      <p role="status"></p>
      <div class="matches"></div>
    </section>`
  const workspace = app.querySelector('section')
  workspace.querySelector('#edit').onclick = () => showProfile(true)
  const listing = workspace.querySelector('#listing')
  if (listing) listing.onclick = showListingEditor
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
