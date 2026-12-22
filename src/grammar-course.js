// Pure, DOM-free logic for the interactive Grammar course: answer checking,
// progress/mastery bookkeeping, filtering and content validation.

export const MASTERY_THRESHOLD = 80;
export const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1'];
export const EXERCISE_TYPES = ['choice', 'fill', 'order'];

export function emptyCourseProgress() {
  return {lessons: {}, lastLessonId: null};
}

export function normalizeAnswer(value = '') {
  return String(value ?? '').normalize('NFC').trim().replace(/\s+/g, ' ').replace(/[.!?]+$/u, '').trim().toLocaleLowerCase('de-DE');
}

export function transliterate(value = '') {
  return normalizeAnswer(value).replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss');
}

export function stripMarkup(value = '') {
  return String(value).replace(/\*\*/g, '');
}

function orderText(response) {
  return Array.isArray(response) ? response.join(' ') : String(response ?? '');
}

/** Returns {correct, empty?, transliterated?}. Never throws on odd input. */
export function checkExercise(exercise, response) {
  if (!exercise || typeof exercise !== 'object') return {correct: false, empty: true};
  if (exercise.type === 'choice') {
    if (response === null || response === undefined || response === '') return {correct: false, empty: true};
    return {correct: String(response) === exercise.answer};
  }
  const answers = exercise.type === 'order' ? (exercise.answers || []) : (exercise.answers || []);
  const given = exercise.type === 'order' ? orderText(response) : String(response ?? '');
  if (!normalizeAnswer(given)) return {correct: false, empty: true};
  if (answers.some(answer => normalizeAnswer(answer) === normalizeAnswer(given))) return {correct: true};
  if (exercise.type === 'fill' && answers.some(answer => transliterate(answer) === transliterate(given))) {
    return {correct: true, transliterated: true};
  }
  return {correct: false};
}

function cleanAnswerRecord(record) {
  const tries = Number.isInteger(record?.tries) && record.tries > 0 ? Math.min(record.tries, 999) : 0;
  if (!tries) return null;
  const correct = Boolean(record.correct);
  return {tries, correct, firstTry: correct && Boolean(record.firstTry) && tries >= 1};
}

function cleanLessonRecord(record, lesson) {
  const validExercises = new Set(lesson.exercises.map(exercise => exercise.id));
  const answers = {};
  for (const [id, value] of Object.entries(record?.answers && typeof record.answers === 'object' ? record.answers : {})) {
    const clean = validExercises.has(id) ? cleanAnswerRecord(value) : null;
    if (clean) answers[id] = clean;
  }
  const allSolved = lesson.exercises.every(exercise => answers[exercise.id]?.correct);
  const completed = Boolean(record?.completed) || allSolved;
  const best = Number.isFinite(record?.bestScore) ? Math.max(0, Math.min(100, Math.round(record.bestScore))) : 0;
  const result = {
    answers,
    completed,
    bestScore: completed ? Math.max(best, allSolved ? runScore({answers}, lesson) : 0) : 0,
    runs: Number.isInteger(record?.runs) && record.runs > 0 ? Math.min(record.runs, 9999) : 1
  };
  if (completed) result.completedAt = typeof record?.completedAt === 'string' ? record.completedAt : null;
  if (typeof record?.updatedAt === 'string') result.updatedAt = record.updatedAt;
  return result;
}

/** Sanitise stored/imported progress so unknown lessons or malformed values can never break the app. */
export function normalizeCourseProgress(raw, course) {
  const progress = emptyCourseProgress();
  if (!raw || typeof raw !== 'object' || !course?.lessons) return progress;
  const byId = new Map(course.lessons.map(lesson => [lesson.id, lesson]));
  for (const [id, record] of Object.entries(raw.lessons && typeof raw.lessons === 'object' ? raw.lessons : {})) {
    const lesson = byId.get(id);
    if (!lesson) continue;
    const clean = cleanLessonRecord(record, lesson);
    if (clean.completed || Object.keys(clean.answers).length) progress.lessons[id] = clean;
  }
  progress.lastLessonId = byId.has(raw.lastLessonId) ? raw.lastLessonId : null;
  return progress;
}

function runScore(record, lesson) {
  if (!lesson.exercises.length) return 0;
  const firstTry = lesson.exercises.filter(exercise => record.answers?.[exercise.id]?.firstTry).length;
  return Math.round(firstTry / lesson.exercises.length * 100);
}

/** Records one checked answer. Returns a new progress object; the input is never mutated. */
export function recordAnswer(progress, lesson, exerciseId, correct, now = new Date().toISOString()) {
  if (!lesson?.exercises?.some(exercise => exercise.id === exerciseId)) return progress;
  const previous = progress?.lessons?.[lesson.id] || {answers: {}, completed: false, bestScore: 0, runs: 1};
  const before = previous.answers?.[exerciseId] || {tries: 0, correct: false, firstTry: false};
  const tries = Math.min(before.tries + 1, 999);
  const answers = {...previous.answers};
  // A correct answer is final for this run: later checks of the same exercise do not lower the score.
  answers[exerciseId] = before.correct ? before : {tries, correct: Boolean(correct), firstTry: Boolean(correct) && before.tries === 0};
  const next = {...previous, answers, updatedAt: now};
  if (lesson.exercises.every(exercise => answers[exercise.id]?.correct)) {
    next.bestScore = Math.max(previous.bestScore || 0, runScore(next, lesson));
    if (!next.completed) { next.completed = true; next.completedAt = now; }
  }
  return {...progress, lessons: {...progress.lessons, [lesson.id]: next}, lastLessonId: lesson.id};
}

/** Starts a fresh attempt. Completion and best score are kept; the current run's answers are cleared. */
export function resetLessonRun(progress, lessonId) {
  const previous = progress?.lessons?.[lessonId];
  if (!previous) return progress;
  return {...progress, lessons: {...progress.lessons, [lessonId]: {...previous, answers: {}, runs: (previous.runs || 1) + 1}}};
}

export function lessonStatus(progress, lesson) {
  const record = progress?.lessons?.[lesson.id];
  const total = lesson.exercises.length;
  const answered = record ? lesson.exercises.filter(exercise => record.answers?.[exercise.id]).length : 0;
  const solved = record ? lesson.exercises.filter(exercise => record.answers?.[exercise.id]?.correct).length : 0;
  const score = record ? runScore(record, lesson) : 0;
  const best = record?.bestScore || 0;
  let state = 'new';
  if (record?.completed) state = best >= MASTERY_THRESHOLD ? 'mastered' : 'completed';
  else if (answered) state = 'progress';
  return {state, total, answered, solved, score, best, completed: Boolean(record?.completed)};
}

export function courseSummary(progress, course) {
  const summary = {total: course.lessons.length, completed: 0, mastered: 0, started: 0, percent: 0, averageBest: 0};
  let bestTotal = 0;
  for (const lesson of course.lessons) {
    const status = lessonStatus(progress, lesson);
    if (status.completed) { summary.completed++; bestTotal += status.best; }
    if (status.state === 'mastered') summary.mastered++;
    if (status.state !== 'new') summary.started++;
  }
  summary.percent = summary.total ? Math.round(summary.completed / summary.total * 100) : 0;
  summary.averageBest = summary.completed ? Math.round(bestTotal / summary.completed) : 0;
  return summary;
}

/** Picks the lesson for “Continue learning”: unfinished last lesson, else the next unfinished one, else null. */
export function nextLesson(progress, course) {
  const lessons = course.lessons;
  const last = lessons.find(lesson => lesson.id === progress?.lastLessonId);
  if (last && !lessonStatus(progress, last).completed) return {lesson: last, reason: 'resume'};
  const startIndex = last ? lessons.indexOf(last) + 1 : 0;
  const ordered = [...lessons.slice(startIndex), ...lessons.slice(0, startIndex)];
  const next = ordered.find(lesson => !lessonStatus(progress, lesson).completed);
  if (next) return {lesson: next, reason: last || Object.keys(progress?.lessons || {}).length ? 'next' : 'start'};
  return null;
}

export function filterLessons(course, progress, {q = '', level = '', status = ''} = {}) {
  const needle = normalizeAnswer(q);
  return course.lessons.filter(lesson => {
    if (level && lesson.level !== level) return false;
    if (status) {
      const state = lessonStatus(progress, lesson).state;
      if (status === 'open' ? ['completed', 'mastered'].includes(state) : status === 'done' ? !['completed', 'mastered'].includes(state) : state !== status) return false;
    }
    if (!needle) return true;
    const sectionTitle = course.sections.find(section => section.id === lesson.sectionId)?.title || '';
    return `${lesson.number} ${lesson.title} ${lesson.summary} ${sectionTitle}`.toLocaleLowerCase('de-DE').includes(needle)
      || String(lesson.number) === needle;
  });
}

const FILLER = /lorem ipsum|todo|tbd|placeholder|fill in later|coming soon|to be written/i;

function sameTokens(a, b) {
  const sort = list => list.map(token => token.toLocaleLowerCase('de-DE')).sort().join('\u0000');
  return sort(a) === sort(b);
}

/** Validates the full course. Returns an array of human-readable error strings (empty = valid). */
export function validateCourse(course, {expectedLessons = 88, expectedToc = null} = {}) {
  const errors = [];
  const text = (value, min = 1) => typeof value === 'string' && value.trim().length >= min;
  if (course?.schemaVersion !== 1) errors.push('grammar course schemaVersion must be 1');
  if (!text(course?.courseVersion)) errors.push('courseVersion is required');
  if (!Array.isArray(course?.sections) || !course.sections.length) { errors.push('sections are required'); return errors; }
  if (!Array.isArray(course?.lessons)) { errors.push('lessons are required'); return errors; }
  if (course.lessons.length !== expectedLessons) errors.push(`course must contain exactly ${expectedLessons} lessons (found ${course.lessons.length})`);
  const sectionIds = new Set();
  for (const section of course.sections) {
    if (!text(section.id) || !text(section.title)) errors.push('every section needs id and title');
    if (sectionIds.has(section.id)) errors.push(`duplicate section id: ${section.id}`);
    sectionIds.add(section.id);
  }
  const lessonIds = new Set();
  const exerciseIds = new Set();
  const explanations = new Set();
  const rules = new Set();
  course.lessons.forEach((lesson, index) => {
    const at = `lesson ${index + 1}`;
    if (lesson.number !== index + 1) errors.push(`${at}: number must be ${index + 1}`);
    if (!/^gc-\d{2}$/.test(lesson.id || '')) errors.push(`${at}: id must look like gc-01`);
    if (lessonIds.has(lesson.id)) errors.push(`${at}: duplicate id ${lesson.id}`);
    lessonIds.add(lesson.id);
    if (!sectionIds.has(lesson.sectionId)) errors.push(`${at}: unknown sectionId ${lesson.sectionId}`);
    if (!LEVELS.includes(lesson.level)) errors.push(`${at}: level must be one of ${LEVELS.join(', ')}`);
    if (!text(lesson.title)) errors.push(`${at}: title is required`);
    if (!text(lesson.summary, 20)) errors.push(`${at}: summary is required`);
    if (!text(lesson.explanation, 200)) errors.push(`${at}: explanation must be at least 200 characters`);
    if (!text(lesson.rule, 20)) errors.push(`${at}: rule is required`);
    if (explanations.has(lesson.explanation)) errors.push(`${at}: explanation duplicates another lesson`);
    if (rules.has(lesson.rule)) errors.push(`${at}: rule duplicates another lesson`);
    explanations.add(lesson.explanation); rules.add(lesson.rule);
    for (const field of ['summary', 'explanation', 'rule']) {
      if (FILLER.test(lesson[field] || '')) errors.push(`${at}: ${field} contains placeholder text`);
      if (((lesson[field] || '').match(/\*\*/g) || []).length % 2) errors.push(`${at}: ${field} has unbalanced ** markers`);
    }
    if (!Array.isArray(lesson.whenToUse) || lesson.whenToUse.length < 2 || lesson.whenToUse.some(item => !text(item, 10))) errors.push(`${at}: whenToUse needs at least 2 substantive items`);
    const aids = lesson.learningAids;
    if (!aids || !Array.isArray(aids.startHere) || aids.startHere.length < 3 || aids.startHere.some(item => !text(item, 15))) {
      errors.push(`${at}: learningAids.startHere needs at least 3 substantive steps`);
    }
    if (!Array.isArray(aids?.buildForms) || aids.buildForms.length < 2) {
      errors.push(`${at}: learningAids.buildForms needs at least 2 patterns`);
    } else aids.buildForms.forEach((pattern, i) => {
      if (!text(pattern?.label) || !text(pattern?.formula) || !text(pattern?.explanation, 15)) errors.push(`${at}: learning pattern ${i + 1} needs label, formula and explanation`);
      if (!Array.isArray(pattern?.examples) || !pattern.examples.length || pattern.examples.some(example => !text(example?.de, 3) || !text(example?.en, 3))) errors.push(`${at}: learning pattern ${i + 1} needs a German/English example`);
    });
    const table = aids?.variations;
    if (!text(table?.title, 3) || !Array.isArray(table?.columns) || table.columns.length < 2 || !Array.isArray(table?.rows) || table.rows.length < 3) {
      errors.push(`${at}: learningAids.variations needs a title, 2+ columns and 3+ rows`);
    } else if (table.rows.some(row => !Array.isArray(row) || row.length !== table.columns.length || row.some(cell => !text(cell)))) {
      errors.push(`${at}: every variation row must match its columns and contain text`);
    }
    if (!Array.isArray(aids?.chooseBySituation) || aids.chooseBySituation.length < 2 || aids.chooseBySituation.some(choice => !text(choice?.situation) || !text(choice?.use) || !text(choice?.example))) errors.push(`${at}: learningAids.chooseBySituation needs at least 2 complete choices`);
    if (!Array.isArray(aids?.memoryTips) || !aids.memoryTips.length || aids.memoryTips.some(tip => !text(tip, 8))) errors.push(`${at}: learningAids.memoryTips needs at least 1 substantive tip`);
    if (aids && /lorem ipsum|todo|tbd|fill in later|coming soon|to be written/i.test(JSON.stringify(aids))) errors.push(`${at}: learningAids contains placeholder text`);
    if (!Array.isArray(lesson.examples) || lesson.examples.length < 3) errors.push(`${at}: at least 3 examples are required`);
    const exampleSeen = new Set();
    (lesson.examples || []).forEach((example, i) => {
      if (!text(example?.de, 8) || !text(example?.en, 8)) errors.push(`${at}: example ${i + 1} needs German and English text`);
      if (((example?.de || '').match(/\*\*/g) || []).length % 2) errors.push(`${at}: example ${i + 1} has unbalanced ** markers`);
      if (exampleSeen.has(example?.de)) errors.push(`${at}: duplicate example ${i + 1}`);
      exampleSeen.add(example?.de);
    });
    if (!Array.isArray(lesson.mistakes) || lesson.mistakes.length < 2) errors.push(`${at}: at least 2 mistake/contrast notes are required`);
    (lesson.mistakes || []).forEach((mistake, i) => {
      if (!text(mistake?.note, 15)) errors.push(`${at}: mistake ${i + 1} needs a note`);
      if (Boolean(mistake?.wrong) !== Boolean(mistake?.right)) errors.push(`${at}: mistake ${i + 1} needs both wrong and right (or neither)`);
    });
    if (!Array.isArray(lesson.exercises) || lesson.exercises.length < 3) { errors.push(`${at}: at least 3 exercises are required`); return; }
    if (new Set(lesson.exercises.map(exercise => exercise.type)).size < 2) errors.push(`${at}: exercises must use at least 2 formats`);
    lesson.exercises.forEach((exercise, i) => {
      const where = `${at} exercise ${i + 1}`;
      if (!new RegExp(`^${lesson.id}-e\\d+$`).test(exercise.id || '')) errors.push(`${where}: id must start with ${lesson.id}-e`);
      if (exerciseIds.has(exercise.id)) errors.push(`${where}: duplicate id ${exercise.id}`);
      exerciseIds.add(exercise.id);
      if (!EXERCISE_TYPES.includes(exercise.type)) { errors.push(`${where}: unknown type ${exercise.type}`); return; }
      if (!text(exercise.prompt, 8)) errors.push(`${where}: prompt is required`);
      if (!text(exercise.explanation, 25)) errors.push(`${where}: explanation is required`);
      if (exercise.hint !== undefined && !text(exercise.hint, 3)) errors.push(`${where}: hint must be non-empty when present`);
      if (FILLER.test(`${exercise.prompt} ${exercise.explanation}`)) errors.push(`${where}: placeholder text`);
      if (exercise.type === 'choice') {
        const options = exercise.options;
        if (!Array.isArray(options) || options.length < 2 || options.length > 5 || new Set(options).size !== options.length) errors.push(`${where}: choice needs 2–5 distinct options`);
        else if (!options.includes(exercise.answer)) errors.push(`${where}: answer must be one of the options`);
        else if (!checkExercise(exercise, exercise.answer).correct) errors.push(`${where}: answer is not accepted by the checker`);
      }
      if (exercise.type === 'fill') {
        if (!Array.isArray(exercise.answers) || !exercise.answers.length || exercise.answers.some(answer => !text(answer))) errors.push(`${where}: fill needs answers`);
        else if (exercise.answers.some(answer => !checkExercise(exercise, answer).correct)) errors.push(`${where}: an answer is not accepted by the checker`);
        if ((String(exercise.prompt).match(/___/g) || []).length !== 1) errors.push(`${where}: fill prompt needs exactly one ___ blank`);
      }
      if (exercise.type === 'order') {
        if (!Array.isArray(exercise.tokens) || exercise.tokens.length < 3 || exercise.tokens.some(token => !text(token))) errors.push(`${where}: order needs at least 3 tokens`);
        else if (!Array.isArray(exercise.answers) || !exercise.answers.length) errors.push(`${where}: order needs answers`);
        else {
          for (const answer of exercise.answers) {
            if (!sameTokens(answer.split(' '), exercise.tokens)) errors.push(`${where}: answer “${answer}” does not use exactly the given tokens`);
          }
          if (exercise.answers.every(answer => answer === exercise.tokens.join(' '))) errors.push(`${where}: tokens are not shuffled`);
        }
      }
    });
  });
  if (expectedToc) {
    const flat = expectedToc.flatMap(section => section.titles.map(title => ({sectionTitle: section.title, title})));
    flat.forEach((entry, index) => {
      const lesson = course.lessons[index];
      if (!lesson) return;
      if (lesson.title !== entry.title) errors.push(`lesson ${index + 1}: title must be “${entry.title}”`);
      const section = course.sections.find(item => item.id === lesson.sectionId);
      if (section?.title !== entry.sectionTitle) errors.push(`lesson ${index + 1}: must be in section “${entry.sectionTitle}”`);
    });
    if (course.sections.length !== expectedToc.length) errors.push(`expected ${expectedToc.length} sections`);
  }
  return errors;
}
