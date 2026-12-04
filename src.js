import { createClient } from '@supabase/supabase-js'
import './style.css'
import { openAvailability } from './availability.js'
import { clearPracticeSelections, exampleMatches, practiceAvailability, samplePeople } from './sample-people.js'

const { VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: key } = import.meta.env
const supabase = url && key ? createClient(url, key) : null
const app = document.querySelector('#app')
const account = document.querySelector('#account')
let session
let profile
let loads = 0
let requestLoads = 0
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
  async availability(id, slots) {
    const args = { other_id: id }
    if (slots) args.selected_slots = slots
    const { data, error } = await supabase.rpc('boba_match_availability', args).single()
    if (error) throw error
    return data
  },
  async signOut() {
    const { error } = await supabase.auth.signOut({ scope: 'local' })
    if (error) throw error
    session = null
    clearPracticeSelections()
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

function showLanding() {
  profile = null
  account.replaceChildren()
  app.replaceChildren(document.querySelector('#signed-out').content.cloneNode(true))
  app.append(document.querySelector('#member-directory').content.cloneNode(true))
  void showDirectory(app.querySelector('#people'))
  if (supabase) {
    showCredentials(true)
    return
  }

  const signup = document.querySelector('#signup')
  signup.innerHTML = `
    <h2 id="signup-title">Sign-in unavailable</h2>
    <p>Connect Supabase to enable sign-in and member browsing.</p>`
}

function directoryCard(member, isExample, action) {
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
  const heading = document.createElement('div')
  heading.className = 'directory-card-heading'
  heading.append(name)
  if (isExample) {
    const tag = document.createElement('span')
    tag.className = 'directory-example'
    tag.textContent = 'Example'
    heading.append(tag)
  }
  item.append(heading, details)
  if (action) item.append(action)
  return item
}

async function showDirectory(section) {
  const search = section.querySelector('input')
  const list = section.querySelector('#people-list')
  const outcomes = new Map()
  let members = []
  let notice = supabase ? 'Loading member listings…' : 'Member listings are unavailable.'

  function render() {
    const normalize = text => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    const query = normalize(search.value.trim())
    const matches = ({ display_name, topics, interests }) =>
      normalize(`${display_name} ${topics} ${interests ?? ''}`).includes(query)
    const real = members.filter(matches)
    const samples = samplePeople.filter(matches)
    list.replaceChildren(
      ...real.map(member => directoryCard(member, false, requestButton(member))),
      ...samples.map(member => directoryCard(member, true, practiceButton(member))),
    )
    const noResults = !real.length && !samples.length
    status(section, [notice, noResults ? 'No profiles match that search.' : ''].filter(Boolean).join(' '))
  }

  function requestButton(member) {
    if (!session || !profile || member.own_listing || !member.listing_id) return null
    const result = outcomes.get(member.listing_id)
    const labels = { pending: 'Request sent', incoming: 'They requested a chat', accepted: 'Chat accepted', closed: 'Request closed' }
    const control = button(labels[result] ?? 'Request chat', 'quiet')
    control.disabled = Boolean(result)
    control.classList.add('directory-action')
    control.onclick = async () => {
      await run(control, section, async () => {
        const { data, error } = await supabase.rpc('boba_request_chat', { target_listing: member.listing_id })
        if (error) throw error
        outcomes.set(member.listing_id, data)
        control.textContent = labels[data]
        status(section, data === 'pending' ? 'Request sent. It’ll appear under Chat requests.' : 'See Chat requests for the latest status.')
      })
      control.disabled = outcomes.has(member.listing_id)
    }
    return control
  }

  function practiceButton(member) {
    if (!session) return null
    const control = button('Try a chat', 'quiet')
    control.classList.add('directory-action')
    control.onclick = () => openAvailability({
      id: member.id, name: member.display_name, isExample: true,
    }, practiceAvailability)
    return control
  }

  search.addEventListener('input', render)
  render()
  if (!supabase) return
  try {
    const { data, error } = await supabase.rpc('boba_chat_directory')
    if (error) throw error
    members = data
    notice = data.length ? '' : 'No member listings yet.'
  } catch {
    notice = 'Member listings are temporarily unavailable.'
  }
  if (section.isConnected) render()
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

function showCredentials(signUp = false, username = '', message = '') {
  const signup = document.querySelector('#signup')
  signup.innerHTML = `
    <h2 id="signup-title">${signUp ? 'Create an account' : 'Sign in'}</h2>
    <form>
      <label for="username">Username</label>
      <input id="username" name="username" autocomplete="username" maxlength="24"
        pattern="[A-Za-z0-9_]{3,24}" title="3–24 letters, numbers, or underscores" required>
      <label for="password">Password</label>
      <input id="password" name="password" type="password"
        autocomplete="${signUp ? 'new-password' : 'current-password'}" ${signUp ? 'minlength="12"' : ''} maxlength="72" required>
      ${signUp ? '<p class="note">Use at least 12 characters. Save your password somewhere safe. There’s no email reset.</p>' : ''}
      <button type="submit">${signUp ? 'Create account' : 'Sign in'}</button>
      <p role="status"></p>
    </form>`
  const form = signup.querySelector('form')
  const submit = form.querySelector('button')
  const toggle = button(signUp ? 'Back to sign in' : 'Create an account', 'quiet')
  signup.append(toggle)
  form.elements.username.value = username
  status(form, message)
  toggle.onclick = () => {
    showCredentials(!signUp, form.elements.username.value)
    document.querySelector('#username').focus()
  }
  form.onsubmit = event => {
    event.preventDefault()
    const entered = form.elements.username.value.trim().toLowerCase()
    const password = form.elements.password.value
    toggle.disabled = true
    void run(submit, form, async () => {
      if (signUp) {
        const result = await supabase.functions.invoke('register-username', {
          body: { username: entered, password },
        })
        if (result.error) {
          const body = await result.error.context?.json?.().catch(() => null)
          throw new Error(body?.message || 'Couldn’t create an account. Try again shortly.')
        }
      }

      const { data, error } = await supabase.auth.signInWithPassword({
        email: `${entered}@accounts.bobachats.invalid`,
        password,
      })
      if (error) {
        if (signUp) {
          showCredentials(false, entered, 'Account created. Sign in with the username and password you just chose.')
          return
        }
        if (error.code === 'invalid_credentials') throw new Error('That username or password didn’t match.')
        throw error
      }
      session = data.session
      form.reset()
      try {
        await showDashboard()
      } catch {
        status(form, 'You’re signed in. Reload the page to open your profile.')
      }
    }).finally(() => { toggle.disabled = false })
  }
}

function showDirectoryPage() {
  const previous = app.querySelector(':scope > section')
  const previousScroll = window.scrollY
  const returnLabel = previous.querySelector('.matches') ? 'Back to matches' : 'Back to profile'
  previous.hidden = true
  app.append(document.querySelector('#member-directory').content.cloneNode(true))

  const directory = app.querySelector('#people')
  directory.classList.add('signed-in-directory')
  const heading = document.createElement('h1')
  const oldHeading = directory.querySelector('h2')
  heading.id = oldHeading.id
  heading.textContent = oldHeading.textContent
  oldHeading.replaceWith(heading)

  const explanation = directory.querySelector('.workspace-head p')
  explanation.textContent = profile
    ? 'Request a chat with a member to share your profile display name. Try a practice chat with any example.'
    : 'Try a practice chat with any example. Save your profile to request chats with members.'

  const back = button(returnLabel, 'quiet')
  back.classList.add('directory-back')
  back.onclick = () => {
    directory.remove()
    previous.hidden = false
    showAccount()
    account.querySelector('button').focus({ preventScroll: true })
    window.scrollTo(0, previousScroll)
    if (previous.querySelector('.chat-requests')) void loadChatRequests(previous)
  }
  directory.prepend(back)
  showAccount(true)
  heading.tabIndex = -1
  heading.focus({ preventScroll: true })
  window.scrollTo(0, 0)
  void showDirectory(directory)
}

function showAccount(inDirectory = false) {
  const exit = button('Sign out', 'quiet')
  exit.onclick = () => run(exit, app.querySelector(':scope > section:not([hidden])'), async () => {
    await live.signOut()
    showLanding()
    focusHeading()
  })
  account.replaceChildren(exit)
  if (!inDirectory) {
    const browse = button('Browse people', 'quiet')
    browse.onclick = showDirectoryPage
    account.prepend(browse)
  }
}

function showProfile(editing = false) {
  const fields = ['name', 'experience', 'learning']
  showAccount()
  app.innerHTML = `
    <section class="workspace narrow">
      <h1>${editing ? 'Edit your profile' : 'Make your profile'}</h1>
      <p>Give someone a specific topic they can ask you about. Other members may see these answers. Keep contact details out of your profile.</p>
      <form class="panel profile-form">
        <label for="name">First name or display name</label>
        <input name="name" id="name" maxlength="60" autocomplete="given-name" required>
        <label for="experience">What have you worked on?</label>
        <textarea name="experience" id="experience" rows="4" minlength="10" maxlength="1200" placeholder="i worked on bci" required></textarea>
        <label for="learning">What do you want to learn?</label>
        <textarea name="learning" id="learning" rows="4" minlength="10" maxlength="1200" placeholder="i want to learn about chip design" required></textarea>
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
  }
  form.onsubmit = event => {
    event.preventDefault()
    run(submit, form, async () => {
      const draft = Object.fromEntries([...new FormData(form)].map(([field, value]) => [field, value.trim()]))
      if (!draft.name || draft.experience.length < 10 || draft.learning.length < 10) {
        throw new Error('Enter your name and at least 10 characters for each answer.')
      }
      await live.saveProfile(draft)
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
  if (match.isExample) {
    const tag = document.createElement('span')
    tag.className = 'directory-example'
    tag.textContent = 'Example'
    card.querySelector('.match-heading').append(tag)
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
  const findTime = button(match.isExample ? 'Try scheduling' : 'Find a time', 'quiet')
  findTime.classList.add('match-time')
  findTime.onclick = () => openAvailability(match, match.isExample ? practiceAvailability : live.availability)
  card.append(findTime)
  return card
}

function emptyCard(workspace) {
  const card = document.createElement('article')
  card.className = 'panel empty'
  card.innerHTML = '<h2>No matches yet</h2><p></p>'
  card.querySelector('p').textContent = 'Add specific tools or topics to your profile, or share Boba Chats with someone who might be interested.'
  if (navigator.clipboard) {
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
    const realMatches = await live.matches()
    const matches = [...realMatches, ...exampleMatches(profile)]
    if (load !== loads || !workspace.isConnected) return
    status(workspace, '')
    const cards = matches.length ? matches.map(matchCard) : [emptyCard(workspace)]
    list.replaceChildren(...cards)
  } catch (error) {
    if (load === loads && workspace.isConnected) status(workspace, error.message)
  }
}

async function loadChatRequests(workspace) {
  const load = ++requestLoads
  const panel = workspace.querySelector('.chat-requests')
  const list = panel.querySelector('ul')
  const { data, error } = await supabase.rpc('boba_chat_requests')
  if (load !== requestLoads || !workspace.isConnected) return
  if (error) {
    panel.hidden = false
    status(panel, 'Couldn’t load chat requests. Try refreshing.')
    return
  }
  status(panel, '')
  panel.hidden = !data.length
  list.replaceChildren(...data.map(request => {
    const item = document.createElement('li')
    item.className = 'chat-request'
    const description = document.createElement('p')
    description.textContent = request.state === 'accepted' ? `You and ${request.name} can find a time.`
      : request.incoming ? `${request.name} requested a chat.` : `Waiting for ${request.name} to respond.`
    const actions = document.createElement('div')
    actions.className = 'actions'

    function action(label, operation, className) {
      const control = button(label, className)
      control.onclick = () => run(control, panel, async () => {
        const { error } = await supabase.rpc('boba_update_chat', { request_id: request.id, action: operation })
        if (error) throw error
        await loadChatRequests(workspace)
      })
      actions.append(control)
    }

    if (request.state === 'accepted') {
      const schedule = button('Find a time', 'quiet')
      schedule.onclick = () => openAvailability({ id: request.person_id, name: request.name }, live.availability)
      actions.append(schedule)
      action('Close request', 'close', 'quiet')
    } else if (request.incoming) {
      action('Accept', 'accept')
      action('Decline', 'close', 'quiet')
    } else {
      action('Withdraw', 'close', 'quiet')
    }
    item.append(description, actions)
    return item
  }))
}

async function showMatches() {
  showAccount()
  app.innerHTML = `
    <section class="workspace">
      <div class="workspace-head">
        <div><h1>Your matches</h1><p>People you can learn from and people who want to learn what you know.</p></div>
        <div class="actions">
          <button type="button" id="edit" class="quiet">Edit profile</button>
          <button type="button" id="listing" class="quiet">Public listing</button>
          <button type="button" id="refresh" class="quiet">Refresh matches</button>
        </div>
      </div>
      <p role="status"></p>
      <section class="panel chat-requests" aria-labelledby="chat-requests-title" hidden>
        <h2 id="chat-requests-title">Chat requests</h2>
        <p role="status"></p>
        <ul></ul>
      </section>
      <div class="matches"></div>
    </section>`
  const workspace = app.querySelector('section')
  workspace.querySelector('#edit').onclick = () => showProfile(true)
  const listing = workspace.querySelector('#listing')
  listing.onclick = showListingEditor
  const refresh = workspace.querySelector('#refresh')
  refresh.onclick = () => run(refresh, workspace, async () => {
    status(workspace, 'Finding matches…')
    await Promise.all([loadMatches(workspace), loadChatRequests(workspace)])
  })
  focusHeading()
  status(workspace, 'Finding matches…')
  await Promise.all([loadMatches(workspace), loadChatRequests(workspace)])
}

async function showDashboard() {
  profile = await live.profile()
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
    app.innerHTML = '<section class="workspace narrow"><h1>Couldn’t load Boba Chats</h1><p role="status"></p><a href="./">Try again</a></section>'
    status(app, error.message)
  } finally {
    app.removeAttribute('aria-busy')
  }
}

function refreshOnReturn() {
  if (document.visibilityState !== 'visible' || Date.now() - lastMatchRequest < refreshAfter) return
  const workspace = document.querySelector('#refresh')?.closest('section')
  if (workspace && !workspace.hidden && !workspace.querySelector('.matches').contains(document.activeElement)) {
    void Promise.all([loadMatches(workspace), loadChatRequests(workspace)])
  }
}

window.addEventListener('focus', refreshOnReturn)
document.addEventListener('visibilitychange', refreshOnReturn)
start()
