export const samplePeople = [
  ['Anya', 'I built a BCI cursor with EEG.', 'Chip design and analog circuits.'],
  ['Min-jun', 'I did chip design for a RISC-V core.', 'BCI signal processing.'],
  ['Marisol', 'I made a zine about neighborhood bookstores.', 'Oral history and bookbinding.'],
  ['Nikhil', 'I did math research on random graphs.', 'Chess puzzles and game design.'],
  ['Leilani', 'I cataloged plants in a community garden.', 'Native plants and soil restoration.'],
  ['Sofía', 'I animated a short film on paper.', 'Stop motion and costume design.'],
  ['Adebayo', 'I recorded a live jazz set.', 'Mixing vocals and audio synthesis.'],
  ['Thảo', 'I measured water quality with cheap sensors.', 'River ecology and mapping.'],
  ['Omar', 'I wrote a compiler for a tiny language.', 'Computer architecture.'],
  ['Zainab', 'I made a tactile map with a laser cutter.', 'Accessibility and haptics.'],
  ['Daria', 'I interviewed riders about their bus routes.', 'Transit planning and urban design.'],
  ['Yuki', 'I analyzed telescope light curves.', 'Bayesian statistics and astrophotography.'],
  ['Amara', 'I wrote poems in English and Igbo.', 'Translation and spoken word.'],
  ['Rafael', 'I fermented hot sauce with friends.', 'Food science and recipe testing.'],
  ['Noor', 'I ran a clothing repair workshop.', 'Visible mending and textile history.'],
  ['Esme', 'I designed a low-power sensor board.', 'PCB design and radio antennas.'],
  ['Mateo', 'I built a goalie practice drill from match clips.', 'Sports analytics and coaching.'],
  ['Aisha', 'I edited a podcast about local elections.', 'Interviewing and civic education.'],
  ['Núria', 'I built a puzzle game from paper cutouts.', 'Illustration and printmaking.'],
  ['Samir', 'I trained a model to identify bird calls.', 'Bird migration and edge ML.'],
].map(([display_name, topics, interests], id) => ({ id, display_name, topics, interests }))

const ignored = new Set(`a an and about at as be been but by for from had has have how i in is it me
  my of on or our that the their them there they this to up us was we were what when where which
  who with you your worked work want wants can could did made built learn learning used using
  interested curious try project projects research wrote studied designed practiced`.split(/\s+/))

const broad = new Set(['design', 'systems', 'data', 'science', 'model', 'processing'])

function terms(text) {
  const tokens = (text.toLowerCase().match(/[a-z0-9][a-z0-9+#.-]*/g) ?? [])
    .map(word => word.replace(/\.+$/, ''))
  const isTopic = word => word?.length >= 2 && !ignored.has(word)
  const topics = new Set(tokens.filter(word => isTopic(word) && !broad.has(word)))
  tokens.forEach((word, index) => {
    const next = tokens[index + 1]
    if (isTopic(word) && isTopic(next)) topics.add(`${word} ${next}`)
  })
  return topics
}

function sharedTerms(left, right) {
  const shared = [...left].filter(word => right.has(word))
  const phrases = shared.filter(word => word.includes(' '))
  const covered = new Set(phrases.flatMap(phrase => phrase.split(' ')))
  return [...phrases, ...shared.filter(word => !word.includes(' ') && !covered.has(word))]
}

export function exampleMatches(profile) {
  const skills = terms(profile.experience)
  const interests = terms(profile.learning)

  return samplePeople.map((person, index) => {
    const work = terms(person.topics)
    const curiosity = terms(person.interests)
    const fromThem = sharedTerms(interests, work)
    const fromYou = sharedTerms(skills, curiosity)
    const shared = sharedTerms(interests, curiosity)
    const reciprocal = Number(fromThem.length > 0 && fromYou.length > 0)
    const score = 4 * (Math.min(fromThem.length, 3) + Math.min(fromYou.length, 3))
      + Math.min(shared.length, 3)
    return {
      id: index,
      name: person.display_name,
      experience: person.topics,
      learning: person.interests,
      learn_from_them: fromThem.slice(0, 4),
      learn_from_you: fromYou.slice(0, 4),
      shared_interests: shared.slice(0, 4),
      isExample: true,
      reciprocal,
      score,
    }
  }).filter(match => match.score > 0)
    .sort((a, b) => b.reciprocal - a.reciprocal || b.score - a.score)
    .slice(0, 6)
}

const practiceSelections = new Map()

export function clearPracticeSelections() {
  practiceSelections.clear()
}

export function practiceAvailability(id, selections) {
  const now = new Date()
  const nowMinute = now.getTime() / 60_000
  if (selections) practiceSelections.set(id, selections)
  const mine = (practiceSelections.get(id) ?? []).filter(slot => slot >= nowMinute)
  const mockTimes = new Set()
  for (let offset = 0; offset < 7; offset++) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset)
    const starts = day.getDay() % 2 === id % 2 ? [9, 14, 18] : [10, 13, 17]
    const shift = id % 3 * 30
    for (const hour of starts) {
      for (const step of [0, 30, 60]) {
        const slot = new Date(day)
        slot.setHours(hour, shift + step)
        mockTimes.add(slot.getTime() / 60_000)
      }
    }
  }
  return {
    my_slots: mine,
    overlap: mine.filter(slot => mockTimes.has(slot)).sort((a, b) => a - b),
    match_shared: true,
  }
}
