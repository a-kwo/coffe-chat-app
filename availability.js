const minute = 60_000
const dayCount = 7
const slotMinutes = 30
const maxSelections = 32
const labels = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
const times = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })
const fullTime = new Intl.DateTimeFormat(undefined, {
  weekday: 'long', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
})

export function openAvailability(match, request) {
  const dialog = document.createElement('dialog')
  dialog.className = 'availability'
  dialog.setAttribute('aria-labelledby', 'availability-title')
  dialog.innerHTML = `
    <div class="availability-head">
      <h2 id="availability-title"></h2>
      <form method="dialog"><button class="quiet" aria-label="Close availability">Done</button></form>
    </div>
    <p>Pick 30-minute times you’re free over the next seven days. Your match can see the times you have in common.</p>
    <div class="availability-key"><p class="availability-zone"></p><span>Your picks</span><span>Both free</span></div>
    <div class="availability-scroll" tabindex="0" aria-label="Availability grid"></div>
    <div class="availability-actions">
      <button type="button" data-save disabled>Save times</button>
      <button type="button" data-refresh class="quiet">Refresh</button>
      <button type="button" data-clear class="quiet" disabled>Clear selections</button>
    </div>
    <p role="status"></p>
    <section class="availability-overlap" aria-label="Shared times"></section>`
  dialog.querySelector('h2').textContent = match.isExample
    ? `Practice scheduling with ${match.name}`
    : `Find a time with ${match.name}`
  if (match.isExample) {
    dialog.querySelector('p').textContent =
      'Pick 30-minute times and save to see what overlaps with this example schedule. Your choices stay in this tab.'
  }
  dialog.querySelector('.availability-zone').textContent = Intl.DateTimeFormat().resolvedOptions().timeZone.replaceAll('_', ' ')
  const wrapper = dialog.querySelector('.availability-scroll')
  const save = dialog.querySelector('[data-save]')
  const refresh = dialog.querySelector('[data-refresh]')
  const clear = dialog.querySelector('[data-clear]')
  const feedback = dialog.querySelector('[role="status"]')
  const summary = dialog.querySelector('.availability-overlap')
  const controls = new Map()
  let selected = new Set()
  let saved = new Set()
  let overlap = new Set()
  let loaded = false
  let busy = false
  let drag = null

  const today = new Date()
  const days = Array.from({ length: dayCount }, (_, day) =>
    new Date(today.getFullYear(), today.getMonth(), today.getDate() + day))
  const table = document.createElement('table')
  table.setAttribute('aria-label', 'Pick available times')
  table.innerHTML = '<thead><tr><th scope="col">Time</th></tr></thead><tbody></tbody>'
  for (const day of days) {
    const th = document.createElement('th')
    th.scope = 'col'
    th.textContent = labels.format(day)
    table.tHead.rows[0].append(th)
  }

  function dateAt(day, hour, minutes) {
    const date = new Date(day)
    date.setHours(hour, minutes)
    return date
  }

  for (let half = 14; half < 44; half++) {
    const row = table.tBodies[0].insertRow()
    const hour = Math.floor(half / 2)
    const minutes = half % 2 * slotMinutes
    const label = document.createElement('th')
    label.scope = 'row'
    label.textContent = times.format(dateAt(today, hour, minutes))
    row.append(label)
    for (const day of days) {
      const date = dateAt(day, hour, minutes)
      const key = date.getTime() / minute
      const control = document.createElement('button')
      control.type = 'button'
      control.setAttribute('aria-label', fullTime.format(date))
      control.setAttribute('aria-pressed', 'false')
      control.disabled = true
      const cell = row.insertCell()
      cell.append(control)
      controls.set(key, control)
      control.onclick = () => {
        if (drag?.moved) return
        pick(key, !selected.has(key))
      }
      control.onpointerdown = event => {
        if (event.pointerType !== 'mouse' || event.button !== 0) return
        drag = { start: key, value: !selected.has(key), moved: false }
      }
      control.onpointerenter = () => {
        if (!drag || drag.start === key || control.disabled) return
        if (!drag.moved) pick(drag.start, drag.value)
        drag.moved = true
        pick(key, drag.value)
      }
    }
  }
  wrapper.append(table)

  function paint(key) {
    const control = controls.get(key)
    const shared = selected.has(key) && overlap.has(key)
    control.setAttribute('aria-pressed', String(selected.has(key)))
    control.classList.toggle('shared-slot', shared)
    control.textContent = shared ? '✓' : ''
    control.title = shared ? 'Both free' : ''
  }

  function updateControls() {
    const dirty = selected.size !== saved.size || [...selected].some(key => !saved.has(key))
    save.disabled = busy || !loaded || !dirty
    clear.disabled = busy || !loaded || !selected.size
    refresh.disabled = busy
  }

  function pick(key, on) {
    if (busy || controls.get(key).disabled) return
    if (on && !selected.has(key) && selected.size >= maxSelections) {
      feedback.textContent = 'Choose up to 32 times.'
      return
    }
    if (on) selected.add(key)
    else selected.delete(key)
    feedback.textContent = ''
    paint(key)
    updateControls()
  }

  function render(result) {
    saved = new Set(result.my_slots.filter(key => controls.has(key) && key * minute >= Date.now()))
    selected = new Set(saved)
    overlap = new Set(result.overlap)
    for (const [key, control] of controls) {
      control.disabled = key * minute < Date.now()
      paint(key)
    }
    summary.replaceChildren()
    const heading = document.createElement('h3')
    heading.textContent = 'When you’re both free'
    summary.append(heading)
    const text = document.createElement('p')
    text.textContent = overlap.size ? [...overlap].slice(0, 4).map(key => fullTime.format(key * minute)).join(' · ')
      : result.match_shared ? 'No overlap yet. Try adding a few more options.' : 'Your match hasn’t shared times yet.'
    if (overlap.size > 4) text.textContent += ` · +${overlap.size - 4} more marked in the grid`
    summary.append(text)
    loaded = true
  }

  async function sync(slots) {
    busy = true
    updateControls()
    feedback.textContent = slots ? 'Saving times…' : 'Checking availability…'
    try {
      const result = await request(match.id, slots)
      if (!dialog.isConnected) return
      render(result)
      feedback.textContent = slots ? 'Times saved.' : ''
    } catch (error) {
      feedback.textContent = error.message || 'Couldn’t load availability. Try again.'
    } finally {
      busy = false
      updateControls()
    }
  }

  clear.onclick = () => {
    for (const key of selected) pick(key, false)
  }
  save.onclick = () => sync([...selected].filter(key => key * minute >= Date.now()))
  refresh.onclick = async () => {
    if (selected.size !== saved.size || [...selected].some(key => !saved.has(key))) {
      feedback.textContent = 'Save your changes before refreshing.'
      return
    }
    await sync()
  }
  function stopDrag() {
    if (drag) setTimeout(() => { drag = null }, 0)
  }
  window.addEventListener('pointerup', stopDrag)
  window.addEventListener('blur', stopDrag)
  dialog.addEventListener('close', () => {
    window.removeEventListener('pointerup', stopDrag)
    window.removeEventListener('blur', stopDrag)
    dialog.remove()
  }, { once: true })
  document.body.append(dialog)
  dialog.showModal()
  void sync()
}
