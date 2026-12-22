import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, access} from 'node:fs/promises';
import {
  checkExercise, normalizeAnswer, recordAnswer, resetLessonRun, lessonStatus, courseSummary, nextLesson,
  filterLessons, normalizeCourseProgress, emptyCourseProgress, validateCourse, stripMarkup, MASTERY_THRESHOLD
} from '../src/grammar-course.js';
import {GRAMMAR_TOC} from '../scripts/grammar-toc.js';

const read = async path => readFile(new URL(path, import.meta.url), 'utf8');
const course = JSON.parse(await read('../content/grammar-course.json'));
const clone = value => JSON.parse(JSON.stringify(value));
const lesson = course.lessons[0];

const miniLesson = {
  id: 'gc-90', number: 90, sectionId: 's', level: 'A2', title: 'Mini', summary: 'Mini lesson for tests only',
  exercises: [
    {id: 'gc-90-e1', type: 'choice', prompt: 'Pick', options: ['a', 'b'], answer: 'a', explanation: 'because a is right here'},
    {id: 'gc-90-e2', type: 'fill', prompt: 'Fill ___', answers: ['über', 'drüber'], explanation: 'because über is right here'},
    {id: 'gc-90-e3', type: 'order', prompt: 'Order', tokens: ['b', 'a', 'c'], answers: ['a b c'], explanation: 'because the order is a b c'}
  ]
};
const miniCourse = {sections: [{id: 's', title: 'S'}, {id: 't', title: 'T'}], lessons: [
  miniLesson,
  {...miniLesson, id: 'gc-91', number: 91, sectionId: 't', level: 'B1', title: 'Zweite Lektion', exercises: miniLesson.exercises.map(e => ({...e, id: e.id.replace('gc-90', 'gc-91')}))}
]};

test('course has exactly the 88 lessons from the table of contents, grouped by section', () => {
  assert.equal(course.lessons.length, 88);
  assert.equal(course.sections.length, GRAMMAR_TOC.length);
  assert.deepEqual(course.lessons.map(item => item.title), GRAMMAR_TOC.flatMap(section => section.titles));
  for (const section of GRAMMAR_TOC) {
    const ids = course.sections.find(item => item.title === section.title)?.id;
    assert.equal(course.lessons.filter(item => item.sectionId === ids).length, section.titles.length, section.title);
  }
  assert.deepEqual(course.lessons.map(item => item.number), Array.from({length: 88}, (_, i) => i + 1));
});

test('the shipped course passes full schema validation', () => {
  assert.deepEqual(validateCourse(course, {expectedLessons: 88, expectedToc: GRAMMAR_TOC}), []);
});

test('every grammar lesson records a contiguous source range from the reference book', () => {
  assert.match(course.sourceNote, /Grammatik aktiv B2.?C1/);
  let expectedPdfPage = 9;
  for (const [index, item] of course.lessons.entries()) {
    const source = item.sourceRef;
    assert.equal(source.title, 'Grammatik aktiv B2–C1', item.id);
    assert.equal(source.publisher, 'Cornelsen', item.id);
    assert.equal(source.chapter, index + 1, item.id);
    assert.equal(source.pdfPages[0], expectedPdfPage, `${item.id} PDF start`);
    assert.equal(source.bookPages[0], source.pdfPages[0] + 1, `${item.id} printed start`);
    assert.equal(source.bookPages[1], source.pdfPages[1] + 1, `${item.id} printed end`);
    assert.ok(source.pdfPages[1] >= source.pdfPages[0], `${item.id} non-empty source range`);
    expectedPdfPage = source.pdfPages[1] + 1;
  }
  assert.equal(expectedPdfPage, 231);
});

test('every lesson meets the minimum content requirements', () => {
  for (const item of course.lessons) {
    assert.ok(item.explanation.length >= 200, `${item.id} explanation`);
    assert.ok(item.rule.length >= 20, `${item.id} rule`);
    assert.ok(item.whenToUse.length >= 2, `${item.id} whenToUse`);
    assert.ok(item.examples.length >= 3, `${item.id} examples`);
    assert.ok(item.examples.every(example => example.de && example.en), `${item.id} example text`);
    assert.ok(item.mistakes.length >= 2, `${item.id} mistakes`);
    assert.ok(item.exercises.length >= 3, `${item.id} exercises`);
    assert.ok(new Set(item.exercises.map(exercise => exercise.type)).size >= 2, `${item.id} formats`);
    for (const exercise of item.exercises) {
      assert.ok(exercise.explanation.length >= 25, `${exercise.id} explanation`);
      assert.ok(checkExercise(exercise, exercise.type === 'choice' ? exercise.answer : exercise.answers[0]).correct, `${exercise.id} answer accepted`);
    }
  }
});

test('every lesson teaches a beginner with steps, schemas, variations, choices and memory tips', () => {
  for (const item of course.lessons) {
    const aids = item.learningAids;
    assert.ok(aids, `${item.id} learningAids`);
    assert.ok(Array.isArray(aids.startHere) && aids.startHere.length >= 3, `${item.id} startHere`);
    assert.ok(Array.isArray(aids.buildForms) && aids.buildForms.length >= 2, `${item.id} buildForms`);
    for (const pattern of aids.buildForms) {
      assert.ok(pattern.label && pattern.formula && pattern.explanation, `${item.id} complete pattern`);
      assert.ok(Array.isArray(pattern.examples) && pattern.examples.length >= 1, `${item.id} pattern examples`);
    }
    const table = aids.variations;
    assert.ok(table?.title && table.columns?.length >= 2 && table.rows?.length >= 3, `${item.id} variations table`);
    assert.ok(table.rows.every(row => row.length === table.columns.length), `${item.id} variation row width`);
    assert.ok(Array.isArray(aids.chooseBySituation) && aids.chooseBySituation.length >= 2, `${item.id} chooseBySituation`);
    assert.ok(aids.chooseBySituation.every(choice => choice.situation && choice.use && choice.example), `${item.id} complete choice`);
    assert.ok(Array.isArray(aids.memoryTips) && aids.memoryTips.length >= 1, `${item.id} memoryTips`);
  }
});

test('lesson text is topic-specific rather than repeated template filler', () => {
  const unique = field => new Set(course.lessons.map(item => item[field])).size;
  for (const field of ['explanation', 'rule', 'summary']) assert.equal(unique(field), 88, field);
  const exampleSentences = course.lessons.flatMap(item => item.examples.map(example => stripMarkup(example.de)));
  assert.ok(new Set(exampleSentences).size >= exampleSentences.length * 0.97);
  assert.ok(course.lessons.every(item => item.title.length >= 2));
  assert.ok(course.lessons.every(item => !/lorem|todo|tbd/i.test(JSON.stringify(item))));
});

test('exercise ids are globally unique and level coverage is progressive', () => {
  const ids = course.lessons.flatMap(item => item.exercises.map(exercise => exercise.id));
  assert.equal(new Set(ids).size, ids.length);
  const levels = new Set(course.lessons.map(item => item.level));
  for (const level of ['A2', 'B1', 'B2', 'C1']) assert.ok(levels.has(level), level);
  const first = course.lessons.slice(0, 8).map(item => item.level);
  assert.ok(first.every(level => ['A1', 'A2', 'B1', 'B2'].includes(level)));
});

test('validateCourse rejects missing and malformed content', () => {
  const broken = clone(course);
  broken.lessons.pop();
  assert.ok(validateCourse(broken, {expectedLessons: 88}).some(message => message.includes('exactly 88')));
  const sparse = clone(course);
  sparse.lessons[3].examples = sparse.lessons[3].examples.slice(0, 2);
  sparse.lessons[4].exercises = sparse.lessons[4].exercises.slice(0, 2);
  const messages = validateCourse(sparse, {expectedLessons: 88});
  assert.ok(messages.some(message => message.startsWith('lesson 4') && message.includes('3 examples')));
  assert.ok(messages.some(message => message.startsWith('lesson 5') && message.includes('3 exercises')));
  const bad = clone(course);
  bad.lessons[0].exercises[0].answer = 'not an option';
  bad.lessons[1].exercises[1].answers = [];
  bad.lessons[2].title = 'Wrong title';
  const badMessages = validateCourse(bad, {expectedLessons: 88, expectedToc: GRAMMAR_TOC});
  assert.ok(badMessages.some(message => message.includes('answer must be one of the options') || message.includes('needs answers')));
  assert.ok(badMessages.some(message => message.includes('title must be')));
  const dup = clone(course);
  dup.lessons[1].exercises[0].id = dup.lessons[0].exercises[0].id;
  assert.ok(validateCourse(dup, {expectedLessons: 88}).some(message => message.includes('duplicate id')));
});

test('answer checking handles choice, fill, ordering, empty and odd input', () => {
  const [choice, fill, order] = miniLesson.exercises;
  assert.deepEqual(checkExercise(choice, 'a'), {correct: true});
  assert.equal(checkExercise(choice, 'b').correct, false);
  assert.equal(checkExercise(choice, '').empty, true);
  assert.equal(checkExercise(fill, '  ÜBER. ').correct, true);
  assert.equal(checkExercise(fill, 'drüber').correct, true);
  assert.deepEqual(checkExercise(fill, 'ueber'), {correct: true, transliterated: true});
  assert.equal(checkExercise(fill, 'unter').correct, false);
  assert.equal(checkExercise(fill, '   ').empty, true);
  assert.equal(checkExercise(order, ['a', 'b', 'c']).correct, true);
  assert.equal(checkExercise(order, 'A b c').correct, true);
  assert.equal(checkExercise(order, ['b', 'a', 'c']).correct, false);
  assert.equal(checkExercise(order, []).empty, true);
  assert.equal(checkExercise(null, 'x').correct, false);
  assert.equal(normalizeAnswer('  Die   Lösung!  '), 'die lösung');
  assert.equal(normalizeAnswer(undefined), '');
});

test('order exercises in the real course accept every listed alternative and reject the shuffled tokens', () => {
  for (const item of course.lessons) for (const exercise of item.exercises.filter(e => e.type === 'order')) {
    for (const answer of exercise.answers) assert.ok(checkExercise(exercise, answer.split(' ')).correct, exercise.id);
    assert.equal(checkExercise(exercise, exercise.tokens).correct, exercise.answers.some(answer => answer === exercise.tokens.join(' ')), exercise.id);
  }
});

test('progress records first-try score, completion and best score without mutating input', () => {
  const start = emptyCourseProgress();
  const afterWrong = recordAnswer(start, miniLesson, 'gc-90-e1', false, '2026-10-12T10:00:00.000Z');
  assert.deepEqual(start, emptyCourseProgress(), 'input stays unchanged');
  assert.equal(lessonStatus(afterWrong, miniLesson).state, 'progress');
  const afterFix = recordAnswer(afterWrong, miniLesson, 'gc-90-e1', true, '2026-10-12T10:01:00.000Z');
  assert.equal(afterFix.lessons['gc-90-e1'], undefined);
  assert.equal(afterFix.lessons['gc-90'].answers['gc-90-e1'].firstTry, false);
  let progress = recordAnswer(afterFix, miniLesson, 'gc-90-e2', true);
  assert.equal(lessonStatus(progress, miniLesson).completed, false);
  progress = recordAnswer(progress, miniLesson, 'gc-90-e3', true, '2026-10-12T10:03:00.000Z');
  const status = lessonStatus(progress, miniLesson);
  assert.equal(status.completed, true);
  assert.equal(status.score, 67);
  assert.equal(status.best, 67);
  assert.equal(status.state, 'completed');
  assert.equal(progress.lessons['gc-90'].completedAt, '2026-10-12T10:03:00.000Z');
  assert.equal(progress.lastLessonId, 'gc-90');
  assert.ok(progress.lessons['gc-90'].bestScore < MASTERY_THRESHOLD);
});

test('a correct answer is final for the run and perfect first-try runs become mastered', () => {
  let progress = emptyCourseProgress();
  for (const exercise of miniLesson.exercises) progress = recordAnswer(progress, miniLesson, exercise.id, true);
  progress = recordAnswer(progress, miniLesson, 'gc-90-e1', false);
  assert.equal(progress.lessons['gc-90'].answers['gc-90-e1'].correct, true);
  assert.equal(lessonStatus(progress, miniLesson).state, 'mastered');
  assert.equal(lessonStatus(progress, miniLesson).best, 100);
  assert.equal(recordAnswer(progress, miniLesson, 'unknown', true), progress, 'unknown exercises are ignored');
});

test('retrying a lesson clears the run but keeps completion and the best score', () => {
  let progress = emptyCourseProgress();
  for (const exercise of miniLesson.exercises) progress = recordAnswer(progress, miniLesson, exercise.id, true);
  const reset = resetLessonRun(progress, 'gc-90');
  assert.deepEqual(reset.lessons['gc-90'].answers, {});
  assert.equal(reset.lessons['gc-90'].completed, true);
  assert.equal(reset.lessons['gc-90'].bestScore, 100);
  assert.equal(reset.lessons['gc-90'].runs, 2);
  assert.equal(lessonStatus(reset, miniLesson).score, 0);
  assert.equal(resetLessonRun(progress, 'nope'), progress);
  let again = recordAnswer(reset, miniLesson, 'gc-90-e1', false);
  again = recordAnswer(again, miniLesson, 'gc-90-e1', true);
  assert.equal(again.lessons['gc-90'].bestScore, 100, 'a worse retry never lowers best');
});

test('stored or imported progress is sanitised without losing valid data', () => {
  let progress = emptyCourseProgress();
  for (const exercise of miniLesson.exercises) progress = recordAnswer(progress, miniLesson, exercise.id, true);
  const roundTrip = normalizeCourseProgress(JSON.parse(JSON.stringify(progress)), miniCourse);
  assert.deepEqual(roundTrip.lessons['gc-90'], progress.lessons['gc-90']);
  const hostile = {lessons: {'gc-90': {answers: {'gc-90-e1': {tries: -5, correct: true}, 'gc-90-zzz': {tries: 2, correct: true}, 'gc-90-e2': 'oops'}, bestScore: 5000, runs: 'x'}, 'gc-404': {answers: {}}, '__proto__': {answers: {}}}, lastLessonId: 'gc-404'};
  const clean = normalizeCourseProgress(hostile, miniCourse);
  assert.deepEqual(Object.keys(clean.lessons), [], 'nothing valid to keep');
  assert.equal(clean.lastLessonId, null);
  assert.deepEqual(normalizeCourseProgress(undefined, miniCourse), emptyCourseProgress());
  assert.deepEqual(normalizeCourseProgress('nope', miniCourse), emptyCourseProgress());
  const keep = normalizeCourseProgress({lessons: {'gc-91': {answers: {'gc-91-e1': {tries: 1, correct: true, firstTry: true}}, bestScore: 250}}, lastLessonId: 'gc-91'}, miniCourse);
  assert.equal(keep.lessons['gc-91'].bestScore, 0, 'unfinished lessons never carry a best score');
  assert.equal(keep.lastLessonId, 'gc-91');
  const done = {answers: Object.fromEntries(miniLesson.exercises.map(e => [e.id, {tries: 1, correct: true, firstTry: true}])), completed: true, bestScore: 250};
  assert.equal(normalizeCourseProgress({lessons: {'gc-90': done}}, miniCourse).lessons['gc-90'].bestScore, 100, 'best score is clamped to 100');
});

test('state written by an older WerkWort version (no grammarCourse) yields empty course progress', () => {
  const oldState = {schemaVersion: 1, cards: {}, activity: {}, savedIds: ['a']};
  assert.deepEqual(normalizeCourseProgress(oldState.grammarCourse, course), emptyCourseProgress());
  assert.equal(courseSummary(emptyCourseProgress(), course).completed, 0);
});

test('continue-learning picks the unfinished lesson, then the next one, then wraps', () => {
  assert.deepEqual([nextLesson(emptyCourseProgress(), miniCourse).lesson.id, nextLesson(emptyCourseProgress(), miniCourse).reason], ['gc-90', 'start']);
  let progress = recordAnswer(emptyCourseProgress(), miniLesson, 'gc-90-e1', true);
  assert.deepEqual([nextLesson(progress, miniCourse).lesson.id, nextLesson(progress, miniCourse).reason], ['gc-90', 'resume']);
  for (const exercise of miniLesson.exercises) progress = recordAnswer(progress, miniLesson, exercise.id, true);
  assert.deepEqual([nextLesson(progress, miniCourse).lesson.id, nextLesson(progress, miniCourse).reason], ['gc-91', 'next']);
  const second = miniCourse.lessons[1];
  for (const exercise of second.exercises) progress = recordAnswer(progress, second, exercise.id, true);
  assert.equal(nextLesson(progress, miniCourse), null);
  const summary = courseSummary(progress, miniCourse);
  assert.deepEqual([summary.completed, summary.mastered, summary.percent, summary.averageBest], [2, 2, 100, 100]);
});

test('lesson search and CEFR/status filters work on titles, summaries, sections and numbers', () => {
  assert.equal(filterLessons(course, emptyCourseProgress()).length, 88);
  const passive = filterLessons(course, emptyCourseProgress(), {q: 'passiv'});
  assert.ok(passive.length >= 6 && passive.every(item => /passiv/i.test(`${item.title} ${item.summary} ${course.sections.find(s => s.id === item.sectionId).title}`)));
  assert.deepEqual(filterLessons(course, emptyCourseProgress(), {q: '47'}).map(item => item.number), [47]);
  assert.ok(filterLessons(course, emptyCourseProgress(), {level: 'C1'}).every(item => item.level === 'C1'));
  let progress = emptyCourseProgress();
  for (const exercise of lesson.exercises) progress = recordAnswer(progress, lesson, exercise.id, true);
  assert.deepEqual(filterLessons(course, progress, {status: 'done'}).map(item => item.id), [lesson.id]);
  assert.equal(filterLessons(course, progress, {status: 'open'}).length, 87);
  assert.equal(filterLessons(course, progress, {q: 'does-not-exist-xyz'}).length, 0);
});

test('offline cache lists every file the course needs and the navigation links to it', async () => {
  const sw = await read('../sw.js');
  const html = await read('../index.html');
  const assets = [...sw.matchAll(/'(\.\/[^']*)'/g)].map(match => match[1]);
  for (const required of ['./content/grammar-course.json', './src/grammar-course.js', './src/grammar-course-ui.js', './src/app.js', './styles.css']) assert.ok(assets.includes(required), required);
  for (const asset of assets.filter(item => item !== './')) await access(new URL(`../${asset.slice(2)}`, import.meta.url));
  assert.match(sw, /werkwort-v([7-9]|\d{2,})/);
  assert.equal((html.match(/data-route="grammar"/g) || []).length, 2, 'side and bottom navigation');
});

test('the grammar UI renders the beginner learning path before examples and practice', async () => {
  const source = await read('../src/grammar-course-ui.js');
  for (const heading of ['Start here', 'Build the forms', 'Variations', 'How to choose', 'Memory tricks']) {
    assert.ok(source.includes(heading), heading);
  }
  assert.match(source, /learningAidsHtml\(lesson\)/);
  assert.ok(source.indexOf('learningAidsHtml(lesson)') < source.indexOf('Examples <span'), 'learning path precedes examples');
});

test('the grammar UI never injects raw learner input or lesson text without escaping', async () => {
  const source = await read('../src/grammar-course-ui.js');
  assert.ok(!/\.innerHTML\s*=\s*[^;`]*view\.response/.test(source));
  assert.match(source, /const rich = text => esc\(text\)/);
  assert.match(source, /value="\$\{esc\(value\)\}"/);
});
