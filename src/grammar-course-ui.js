// Interactive UI for the 88-lesson Grammar course. It renders into the shared #app element and
// keeps all persisted progress in state.grammarCourse (handled by the pure helpers in grammar-course.js).
import {
  checkExercise, courseSummary, filterLessons, lessonStatus, nextLesson, recordAnswer, resetLessonRun, stripMarkup, MASTERY_THRESHOLD, LEVELS
} from './grammar-course.js';

const STATE_LABEL = {new: 'Not started', progress: 'In progress', completed: 'Completed', mastered: 'Mastered'};
const TYPE_LABEL = {choice: 'Multiple choice', fill: 'Fill in the blank', order: 'Put in order'};

export function createGrammarCourseUI({app, getState, saveState, esc, showToast, speak, getCourse, getLoadError}) {
  let filter = {q: '', level: '', status: ''};
  let view = {lessonId: null, index: 0, hint: false, response: null, feedback: null};

  const progress = () => getState().grammarCourse;
  const rich = text => esc(text).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  const paragraphs = text => String(text).split('\n').map(part => `<p>${rich(part)}</p>`).join('');
  const ruleLines = text => String(text).split(/\s{3,}/).map(part => part.trim()).filter(part => part && part !== '|').map(part => `<p>${rich(part)}</p>`).join('');
  const blank = text => esc(text).replace('___', '<span class="gc-blank" role="img" aria-label="blank">_____</span>');
  const lessonHref = lesson => `#/grammar/${lesson.id}`;
  const pct = value => `${Math.max(0, Math.min(100, Math.round(value)))}%`;

  function routeLessonId() {
    const parts = location.hash.replace('#/', '').split('?')[0].split('/');
    return parts[0] === 'grammar' && parts[1] ? parts[1] : null;
  }

  function resetView(lessonId = null) {
    view = {lessonId, index: 0, hint: false, response: null, feedback: null};
  }

  // ---------- Overview ----------
  function statusChip(status) {
    const detail = status.state === 'new' ? '' : status.state === 'progress' ? ` · ${status.solved}/${status.total}` : ` · ${status.best}%`;
    return `<span class="gc-status state-${status.state}">${STATE_LABEL[status.state]}${detail}</span>`;
  }

  function listHtml(course) {
    const visible = filterLessons(course, progress(), filter);
    const visibleIds = new Set(visible.map(lesson => lesson.id));
    const filtered = Boolean(filter.q || filter.level || filter.status);
    const target = nextLesson(progress(), course)?.lesson;
    const sections = course.sections.map(section => {
      const all = course.lessons.filter(lesson => lesson.sectionId === section.id);
      const shown = all.filter(lesson => visibleIds.has(lesson.id));
      if (!shown.length) return '';
      const done = all.filter(lesson => lessonStatus(progress(), lesson).completed).length;
      const open = filtered || (target && all.some(lesson => lesson.id === target.id));
      return `<details class="card gc-section" ${open ? 'open' : ''}><summary><span class="gc-section-title">${esc(section.title)}</span><span class="gc-section-meta">${done} / ${all.length} done</span></summary><ol class="gc-lessons">${shown.map(lesson => {
        const status = lessonStatus(progress(), lesson);
        return `<li><a class="gc-lesson-row state-${status.state}" href="${lessonHref(lesson)}" data-gc-lesson="${esc(lesson.id)}"><span class="gc-num" aria-hidden="true">${lesson.number}</span><span class="gc-lesson-text"><b lang="de"><span class="sr-only">Lesson ${lesson.number}: </span>${esc(lesson.title)}</b><small>${esc(lesson.summary)}</small></span><span class="gc-lesson-side"><span class="badge level">${esc(lesson.level)}</span>${statusChip(status)}</span></a></li>`;
      }).join('')}</ol></details>`;
    }).join('');
    return {html: sections || '<div class="empty">No lessons match these filters.</div>', count: visible.length};
  }

  function renderOverview(course) {
    const summary = courseSummary(progress(), course);
    const next = nextLesson(progress(), course);
    const lowest = [...course.lessons].sort((a, b) => lessonStatus(progress(), a).best - lessonStatus(progress(), b).best || a.number - b.number)[0];
    const label = !next ? `Review lesson ${lowest.number}: ${lowest.title}` : next.reason === 'resume' ? `Continue lesson ${next.lesson.number}: ${next.lesson.title}` : next.reason === 'next' ? `Next lesson ${next.lesson.number}: ${next.lesson.title}` : `Start lesson ${next.lesson.number}: ${next.lesson.title}`;
    const target = next?.lesson || lowest;
    const list = listHtml(course);
    app.innerHTML = `<header class="page-head"><div><p class="eyebrow">Interactive course</p><h1>Grammar course</h1><p>${course.lessons.length} original lessons with plain-English explanations, examples and checked exercises. Progress stays in this browser and works offline.</p></div></header>
    <section class="card gc-summary" aria-label="Course progress">
      <div class="gc-summary-main"><div class="big-progress"><b>${summary.completed}</b><span>of ${summary.total} lessons completed</span></div>
        <div class="progress-line" role="progressbar" aria-label="Course completion" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${summary.percent}"><i style="width:${summary.percent}%"></i></div>
        <div class="gc-stats"><span><b>${summary.mastered}</b> mastered (${MASTERY_THRESHOLD}%+)</span><span><b>${summary.started}</b> started</span><span><b>${summary.completed ? summary.averageBest + '%' : '–'}</b> average score</span></div></div>
      <div class="actions"><a class="button primary" id="gcContinue" href="${lessonHref(target)}">${esc(label)}</a></div>
    </section>
    <div class="gc-tools" role="search"><input id="gcSearch" type="search" value="${esc(filter.q)}" placeholder="Search topics, e.g. Passiv, dass, Genitiv…" aria-label="Search grammar lessons" autocomplete="off">
      <select id="gcLevel" aria-label="Filter by CEFR level"><option value="">All levels</option>${LEVELS.map(level => `<option ${filter.level === level ? 'selected' : ''}>${level}</option>`).join('')}</select>
      <select id="gcStatus" aria-label="Filter by progress"><option value="">All progress</option><option value="new" ${filter.status === 'new' ? 'selected' : ''}>Not started</option><option value="progress" ${filter.status === 'progress' ? 'selected' : ''}>In progress</option><option value="open" ${filter.status === 'open' ? 'selected' : ''}>Not completed</option><option value="done" ${filter.status === 'done' ? 'selected' : ''}>Completed</option><option value="mastered" ${filter.status === 'mastered' ? 'selected' : ''}>Mastered</option></select></div>
    <p class="muted gc-count" id="gcCount" role="status">Showing ${list.count} of ${course.lessons.length} lessons</p>
    <div id="gcList" class="gc-list">${list.html}</div>`;
  }

  function refreshList() {
    const course = getCourse();
    const list = listHtml(course);
    const box = document.querySelector('#gcList');
    if (!box) return;
    box.innerHTML = list.html;
    document.querySelector('#gcCount').textContent = `Showing ${list.count} of ${course.lessons.length} lessons`;
  }

  // ---------- Lesson ----------
  function lessonById(id) { return getCourse().lessons.find(lesson => lesson.id === id); }
  function currentLesson() { return lessonById(view.lessonId); }

  function progressBarHtml(lesson) {
    const status = lessonStatus(progress(), lesson);
    const percent = Math.round(status.solved / status.total * 100);
    return `<div class="gc-sticky-text"><span><b>${lesson.number}</b> / ${getCourse().lessons.length} · <span lang="de">${esc(lesson.title)}</span></span><span>${status.solved} / ${status.total} solved · score ${status.score}%${status.best ? ` · best ${status.best}%` : ''}</span></div><div class="progress-line" role="progressbar" aria-label="Exercises solved" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent}"><i style="width:${percent}%"></i></div>`;
  }

  function examplesHtml(lesson) {
    return lesson.examples.map((example, index) => `<figure class="gc-example"><blockquote lang="de">${rich(example.de)}</blockquote><figcaption>${esc(example.en)}${example.note ? `<small>${esc(example.note)}</small>` : ''}</figcaption><button type="button" class="audio-button" data-gc-speak="${index}" aria-label="Play German example ${index + 1}">Play</button></figure>`).join('');
  }

  function mistakesHtml(lesson) {
    return lesson.mistakes.map(mistake => `<div class="gc-mistake"><p>${rich(mistake.note)}</p>${mistake.wrong ? `<div class="gc-pair"><p class="gc-wrong" lang="de"><span class="gc-mark">✗ Not</span> ${esc(mistake.wrong)}</p><p class="gc-right" lang="de"><span class="gc-mark">✓ Better</span> ${esc(mistake.right)}</p></div>` : ''}</div>`).join('');
  }

  function learningAidsHtml(lesson) {
    const aids = lesson.learningAids;
    if (!aids) return '';
    const forms = aids.buildForms.map(pattern => `<article class="gc-pattern"><h3>${esc(pattern.label)}</h3><p class="gc-formula" lang="de">${rich(pattern.formula)}</p><p>${rich(pattern.explanation)}</p><div class="gc-pattern-examples">${pattern.examples.map(example => `<p><span lang="de">${rich(example.de)}</span><small>${esc(example.en)}</small></p>`).join('')}</div></article>`).join('');
    const table = aids.variations;
    const variations = `<div class="gc-table-wrap"><table class="gc-variation-table"><caption>${esc(table.title)}</caption><thead><tr>${table.columns.map(column => `<th scope="col">${esc(column)}</th>`).join('')}</tr></thead><tbody>${table.rows.map(row => `<tr>${row.map((cell, index) => index === 0 ? `<th scope="row">${rich(cell)}</th>` : `<td>${rich(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>${table.note ? `<p class="gc-table-note">${rich(table.note)}</p>` : ''}`;
    const choices = aids.chooseBySituation.map(choice => `<article class="gc-choice"><p class="eyebrow">If ${esc(choice.situation)}</p><h3>${rich(choice.use)}</h3><p lang="de">${rich(choice.example)}</p></article>`).join('');
    return `<details class="card gc-chunk gc-start" open><summary>Start here</summary><ol class="gc-body gc-steps">${aids.startHere.map(step => `<li>${rich(step)}</li>`).join('')}</ol></details>
      <details class="card gc-chunk" open><summary>Build the forms</summary><div class="gc-body gc-patterns">${forms}</div></details>
      <details class="card gc-chunk" open><summary>Variations</summary><div class="gc-body">${variations}</div></details>
      <details class="card gc-chunk" open><summary>How to choose</summary><div class="gc-body gc-choices">${choices}</div></details>
      <aside class="gc-memory" aria-label="Memory tricks"><p class="eyebrow">Memory tricks</p><ul>${aids.memoryTips.map(tip => `<li>${rich(tip)}</li>`).join('')}</ul></aside>`;
  }

  function renderLesson(lesson) {
    const course = getCourse();
    const section = course.sections.find(item => item.id === lesson.sectionId);
    const index = course.lessons.indexOf(lesson);
    const prev = course.lessons[index - 1], next = course.lessons[index + 1];
    app.innerHTML = `<article class="gc-lesson" aria-labelledby="gcTitle">
      <nav class="gc-crumbs" aria-label="Lesson navigation"><a href="#/grammar">← All lessons</a><span>${esc(section?.title || '')}</span></nav>
      <div class="card gc-sticky" id="gcProgress">${progressBarHtml(lesson)}</div>
      <header class="gc-head"><p class="eyebrow">${esc(section?.title || '')} · <span class="gc-level">${esc(lesson.level)}</span></p><h1 id="gcTitle" tabindex="-1" lang="de"><span class="gc-title-num">${lesson.number}</span> ${esc(lesson.title)}</h1><p>${esc(lesson.summary)}</p><div class="actions"><button class="button primary" type="button" data-gc-to-practice>Jump to practice</button></div></header>
      <details class="card gc-chunk" open><summary>In plain English</summary><div class="gc-body">${paragraphs(lesson.explanation)}</div></details>
      ${learningAidsHtml(lesson)}
      <aside class="gc-rule" aria-label="Rule to remember"><p class="eyebrow">Rule to remember</p><div class="gc-rule-text" lang="de">${ruleLines(lesson.rule)}</div></aside>
      <details class="card gc-chunk" open><summary>When to use it</summary><ul class="gc-body gc-uses">${lesson.whenToUse.map(item => `<li>${rich(item)}</li>`).join('')}</ul></details>
      <details class="card gc-chunk" open><summary>Examples <span class="gc-count-pill">${lesson.examples.length}</span></summary><div class="gc-body">${examplesHtml(lesson)}</div></details>
      <details class="card gc-chunk"><summary>Common mistakes and contrasts <span class="gc-count-pill">${lesson.mistakes.length}</span></summary><div class="gc-body">${mistakesHtml(lesson)}</div></details>
      <section class="card gc-practice" id="gcPractice" aria-labelledby="gcPracticeTitle"><h2 id="gcPracticeTitle">Practice</h2><div id="gcPanel"></div></section>
      <nav class="gc-pager" aria-label="Previous and next lesson">${prev ? `<a class="button" href="${lessonHref(prev)}" rel="prev">← ${prev.number}. ${esc(prev.title)}</a>` : '<span></span>'}${next ? `<a class="button" href="${lessonHref(next)}" rel="next">${next.number}. ${esc(next.title)} →</a>` : '<span></span>'}</nav>
    </article>`;
    renderPanel();
  }

  function exerciseRecord(lesson, exercise) { return progress().lessons?.[lesson.id]?.answers?.[exercise.id]; }

  function stepperHtml(lesson) {
    return `<nav class="gc-stepper" aria-label="Exercises">${lesson.exercises.map((exercise, i) => {
      const record = exerciseRecord(lesson, exercise);
      const state = record?.correct ? (record.firstTry ? 'ok' : 'late') : record ? 'bad' : 'todo';
      const text = state === 'ok' ? 'correct' : state === 'late' ? 'correct after retry' : state === 'bad' ? 'not solved yet' : 'not answered';
      const mark = state === 'ok' || state === 'late' ? '✓' : state === 'bad' ? '✗' : '';
      return `<button type="button" class="gc-step ${state}" data-gc-goto="${i}" ${i === view.index ? 'aria-current="step"' : ''} aria-label="Exercise ${i + 1} of ${lesson.exercises.length}: ${text}">${i + 1}${mark ? `<span aria-hidden="true">${mark}</span>` : ''}</button>`;
    }).join('')}</nav>`;
  }

  function answerAreaHtml(lesson, exercise, solved) {
    const locked = solved || Boolean(view.feedback && !view.feedback.correct && !view.feedback.empty);
    if (exercise.type === 'choice') {
      return `<fieldset class="gc-options" ${locked ? 'disabled' : ''}><legend class="gc-prompt" lang="de">${blank(exercise.prompt)}</legend>${exercise.options.map((option, i) => {
        const checked = (solved ? exercise.answer : view.response) === option;
        const wrongPick = locked && !solved && view.response === option && option !== exercise.answer;
        const cls = `gc-option${wrongPick ? ' wrong' : ''}${locked && option === exercise.answer ? ' right' : ''}`;
        return `<label class="${cls}"><input type="radio" name="gcChoice" value="${esc(option)}" ${checked ? 'checked' : ''}><span lang="de">${esc(option)}</span>${wrongPick ? '<b class="gc-option-flag">✗ your answer</b>' : locked && option === exercise.answer ? '<b class="gc-option-flag">✓ correct</b>' : ''}</label>`;
      }).join('')}</fieldset>`;
    }
    if (exercise.type === 'fill') {
      const value = solved ? exercise.answers[0] : (view.response ?? '');
      return `<div class="gc-fill"><label class="gc-prompt" for="gcAnswer" lang="de">${blank(exercise.prompt)}</label><div class="gc-input-row"><input id="gcAnswer" name="answer" type="text" value="${esc(value)}" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" lang="de" aria-describedby="gcFeedback" ${locked ? 'readonly' : ''}></div>${locked ? '' : `<div class="gc-chars" role="group" aria-label="Insert a special character">${['ä', 'ö', 'ü', 'ß'].map(char => `<button type="button" class="gc-char" data-gc-insert="${char}" aria-label="Insert ${char}">${char}</button>`).join('')}</div>`}</div>`;
    }
    const picked = solved ? null : (Array.isArray(view.response) ? view.response : []);
    const tokens = exercise.tokens;
    const sentence = solved ? exercise.answers[0].split(' ') : picked.map(i => tokens[i]);
    const bank = solved ? [] : tokens.map((token, i) => ({token, i})).filter(item => !picked.includes(item.i));
    return `<div class="gc-order"><p class="gc-prompt">${esc(exercise.prompt)}</p><p class="gc-order-label" id="gcOrderLabel">Your sentence</p><ol class="gc-order-answer" aria-labelledby="gcOrderLabel" lang="de">${sentence.length ? sentence.map((token, pos) => `<li>${locked ? `<span class="gc-token fixed">${esc(token)}</span>` : `<button type="button" class="gc-token chosen" data-gc-remove="${pos}" aria-label="Remove ${esc(token)}">${esc(token)}</button>`}</li>`).join('') : '<li class="gc-order-empty">Choose words below in the right order.</li>'}</ol>
      ${locked ? '' : `<p class="gc-order-label" id="gcBankLabel">Word bank</p><ul class="gc-bank" aria-labelledby="gcBankLabel" lang="de">${bank.map(item => `<li><button type="button" class="gc-token" data-gc-token="${item.i}">${esc(item.token)}</button></li>`).join('')}</ul><button type="button" class="button gc-clear" data-gc-clear ${picked.length ? '' : 'disabled'}>Clear sentence</button>`}</div>`;
  }

  function feedbackHtml(lesson, exercise, solved) {
    const record = exerciseRecord(lesson, exercise);
    const fb = view.feedback;
    if (fb?.empty) return `<div class="gc-feedback warn" role="alert"><b>Answer first</b><p>${exercise.type === 'choice' ? 'Choose an option' : exercise.type === 'fill' ? 'Type your answer' : 'Build the sentence'}, then press Check.</p></div>`;
    const answerText = exercise.type === 'choice' ? exercise.answer : exercise.answers.join('  /  ');
    if (solved && (fb?.correct || !fb)) {
      const first = record?.firstTry;
      return `<div class="gc-feedback ok"><b>✓ ${fb?.correct ? 'Correct!' : 'Solved'}${first ? ' First try.' : ''}</b>${fb?.transliterated ? '<p>Accepted: remember the real spelling uses ä/ö/ü/ß.</p>' : ''}<p class="gc-answer-line">Answer: <span lang="de">${esc(answerText)}</span></p><p>${rich(exercise.explanation)}</p></div>`;
    }
    if (fb && !fb.correct) return `<div class="gc-feedback bad"><b>✗ Not quite.</b><p class="gc-answer-line">Correct answer: <span lang="de">${esc(answerText)}</span></p><p>${rich(exercise.explanation)}</p></div>`;
    return '';
  }

  function summaryHtml(lesson) {
    const status = lessonStatus(progress(), lesson);
    const course = getCourse();
    const next = course.lessons[course.lessons.indexOf(lesson) + 1];
    const unsolved = lesson.exercises.filter(exercise => !exerciseRecord(lesson, exercise)?.correct).length;
    const headline = unsolved ? `${unsolved} exercise${unsolved === 1 ? '' : 's'} still to solve` : status.score >= MASTERY_THRESHOLD ? 'Lesson mastered' : 'Lesson completed';
    return `<div class="gc-summary-panel"><p class="eyebrow">Lesson result</p><h3 tabindex="-1" id="gcResult">${headline}</h3><div class="gc-score"><b>${status.score}%</b><span>first-try score${status.best ? ` · best ${status.best}%` : ''}</span></div><p class="muted">${unsolved ? 'Solve every exercise to complete the lesson.' : status.score >= MASTERY_THRESHOLD ? `You answered at least ${MASTERY_THRESHOLD}% of the exercises correctly on the first try.` : `Mastery is ${MASTERY_THRESHOLD}% first-try accuracy. Retry the exercises to improve your score.`}</p>
      <div class="actions">${unsolved ? '<button class="button primary" type="button" data-gc-missed>Solve remaining</button>' : ''}<button class="button ${unsolved ? '' : 'primary'}" type="button" data-gc-restart>Retry exercises</button>${next ? `<a class="button" href="${lessonHref(next)}">Next lesson →</a>` : ''}<a class="button" href="#/grammar">Back to course</a></div></div>`;
  }

  function renderPanel(focus = 'auto') {
    const lesson = currentLesson();
    const box = document.querySelector('#gcPanel');
    if (!lesson || !box) return;
    const bar = document.querySelector('#gcProgress');
    if (bar) bar.innerHTML = progressBarHtml(lesson);
    if (view.index >= lesson.exercises.length) {
      box.innerHTML = `${stepperHtml(lesson)}${summaryHtml(lesson)}`;
      if (focus !== 'none') document.querySelector('#gcResult')?.focus({preventScroll: true});
      return;
    }
    const exercise = lesson.exercises[view.index];
    const record = exerciseRecord(lesson, exercise);
    const solved = Boolean(record?.correct);
    const wrong = Boolean(view.feedback && !view.feedback.correct && !view.feedback.empty);
    const last = view.index === lesson.exercises.length - 1;
    box.innerHTML = `${stepperHtml(lesson)}
      <form id="gcForm" class="gc-form" novalidate><p class="gc-type"><span class="badge">${TYPE_LABEL[exercise.type]}</span> <span class="muted">Exercise ${view.index + 1} of ${lesson.exercises.length}</span></p>
        ${answerAreaHtml(lesson, exercise, solved)}
        ${view.hint && exercise.hint ? `<p class="gc-hint" id="gcHint"><b>Hint:</b> ${rich(exercise.hint)}</p>` : ''}
        <div class="gc-actions">${solved ? '' : wrong ? '<button class="button primary" type="button" data-gc-retry>Try again</button>' : '<button class="button primary" type="submit" id="gcCheck">Check</button>'}${exercise.hint && !solved && !wrong ? `<button class="button" type="button" data-gc-hint aria-expanded="${view.hint}" ${view.hint ? 'aria-controls="gcHint"' : ''}>${view.hint ? 'Hide hint' : 'Hint'}</button>` : ''}${solved || wrong ? `<button class="button ${solved ? 'primary' : ''}" type="button" data-gc-next id="gcNext">${last ? 'Finish lesson' : 'Next exercise'}</button>` : ''}</div>
        <div id="gcFeedback" class="gc-feedback-slot" role="status" aria-live="polite">${feedbackHtml(lesson, exercise, solved)}</div></form>`;
    if (focus === 'none') return;
    const target = focus === 'next' ? '#gcNext' : focus === 'retry' ? '[data-gc-retry]' : solved || wrong ? '#gcNext' : exercise.type === 'fill' ? '#gcAnswer' : exercise.type === 'choice' ? 'input[name="gcChoice"]' : '.gc-bank .gc-token';
    document.querySelector(target)?.focus({preventScroll: true});
  }

  function captureResponse() {
    const lesson = currentLesson();
    if (!lesson || view.index >= lesson.exercises.length) return;
    const type = lesson.exercises[view.index].type;
    if (type === 'fill') { const input = document.querySelector('#gcAnswer'); if (input && !input.readOnly) view.response = input.value; }
    if (type === 'choice') { const picked = document.querySelector('input[name="gcChoice"]:checked'); view.response = picked ? picked.value : view.response; }
  }

  function goTo(index) {
    const lesson = currentLesson();
    if (!lesson) return;
    captureResponse();
    view = {...view, index: Math.max(0, Math.min(index, lesson.exercises.length)), hint: false, response: null, feedback: null};
    renderPanel();
  }

  function checkCurrent() {
    const lesson = currentLesson();
    if (!lesson || view.index >= lesson.exercises.length) return;
    const exercise = lesson.exercises[view.index];
    captureResponse();
    const response = exercise.type === 'order' ? (Array.isArray(view.response) ? view.response : []).map(index => exercise.tokens[index]) : view.response;
    const result = checkExercise(exercise, response);
    if (result.empty) { view.feedback = {empty: true, correct: false}; renderPanel('none'); document.querySelector(exercise.type === 'fill' ? '#gcAnswer' : exercise.type === 'choice' ? 'input[name="gcChoice"]' : '.gc-bank .gc-token')?.focus({preventScroll: true}); return; }
    getState().grammarCourse = recordAnswer(progress(), lesson, exercise.id, result.correct);
    saveState();
    view.feedback = {correct: result.correct, transliterated: Boolean(result.transliterated)};
    const justCompleted = result.correct && lessonStatus(progress(), lesson).completed && lesson.exercises.every(item => exerciseRecord(lesson, item)?.correct);
    renderPanel('auto');
    if (justCompleted) showToast(`Lesson complete · ${lessonStatus(progress(), lesson).best}% best score`);
  }

  function nextExercise() { goTo(view.index + 1); }

  function insertChar(char) {
    const input = document.querySelector('#gcAnswer');
    if (!input || input.readOnly) return;
    const start = input.selectionStart ?? input.value.length, end = input.selectionEnd ?? input.value.length;
    input.value = `${input.value.slice(0, start)}${char}${input.value.slice(end)}`;
    input.setSelectionRange(start + 1, start + 1);
    input.focus();
    view.response = input.value;
  }

  function orderChange(mutator) {
    const lesson = currentLesson();
    const exercise = lesson?.exercises[view.index];
    if (!exercise || exercise.type !== 'order') return;
    const picked = Array.isArray(view.response) ? [...view.response] : [];
    view.response = mutator(picked);
    view.feedback = null;
    renderPanel('none');
    const target = document.querySelector('.gc-bank .gc-token') || document.querySelector('#gcCheck');
    target?.focus({preventScroll: true});
  }

  // ---------- Public surface ----------
  function render() {
    const course = getCourse();
    if (!course) {
      app.innerHTML = `<div class="error-state"><h1>Grammar course unavailable</h1><p>${esc(getLoadError() || 'The course is still loading.')} Reload the page while online to fetch it.</p><button class="button primary" type="button" onclick="location.reload()">Reload</button></div>`;
      return;
    }
    const lessonId = routeLessonId();
    if (!lessonId) { resetView(null); renderOverview(course); return; }
    const lesson = lessonById(lessonId);
    if (!lesson) { app.innerHTML = `<div class="error-state"><h1>Lesson not found</h1><p>There is no grammar lesson “${esc(lessonId)}”.</p><a class="button primary" href="#/grammar">Back to the course</a></div>`; return; }
    const changed = view.lessonId !== lessonId;
    if (changed) resetView(lessonId); else captureResponse();
    renderLesson(lesson);
    if (changed) { window.scrollTo({top: 0, behavior: 'auto'}); document.querySelector('#gcTitle')?.focus({preventScroll: true}); }
    if (progress().lastLessonId !== lessonId) { progress().lastLessonId = lessonId; saveState(); }
  }

  function handleClick(event) {
    if (currentRoute() !== 'grammar') return false;
    const target = event.target.closest('button, a');
    if (!target) return false;
    const data = target.dataset;
    if ('gcGoto' in data) { goTo(Number(data.gcGoto)); return true; }
    if ('gcHint' in data) { captureResponse(); view.hint = !view.hint; renderPanel('none'); document.querySelector('[data-gc-hint]')?.focus({preventScroll: true}); return true; }
    if ('gcNext' in data) { nextExercise(); return true; }
    if ('gcRetry' in data) { view.feedback = null; view.response = view.response && Array.isArray(view.response) ? [] : null; renderPanel('auto'); return true; }
    if ('gcRestart' in data) { getState().grammarCourse = resetLessonRun(progress(), view.lessonId); saveState(); resetView(view.lessonId); renderPanel(); showToast('Exercises reset. Your best score is kept.'); return true; }
    if ('gcMissed' in data) { const lesson = currentLesson(); const i = lesson.exercises.findIndex(exercise => !exerciseRecord(lesson, exercise)?.correct); goTo(Math.max(0, i)); return true; }
    if ('gcToken' in data) { orderChange(list => [...list, Number(data.gcToken)]); return true; }
    if ('gcRemove' in data) { orderChange(list => list.filter((_, pos) => pos !== Number(data.gcRemove))); return true; }
    if ('gcClear' in data) { orderChange(() => []); return true; }
    if ('gcInsert' in data) { insertChar(data.gcInsert); return true; }
    if ('gcToPractice' in data) { const section = document.querySelector('#gcPractice'); section?.scrollIntoView({block: 'start', behavior: 'auto'}); renderPanel('auto'); return true; }
    if ('gcSpeak' in data) { const lesson = currentLesson(); const example = lesson?.examples[Number(data.gcSpeak)]; if (example) speak(stripMarkup(example.de)); return true; }
    return false;
  }

  function handleSubmit(event) {
    if (event.target.id !== 'gcForm') return false;
    event.preventDefault();
    checkCurrent();
    return true;
  }

  function handleInput(event) {
    if (event.target.id === 'gcSearch') { filter.q = event.target.value; refreshList(); return true; }
    if (event.target.id === 'gcAnswer') { view.response = event.target.value; return true; }
    return false;
  }

  function handleChange(event) {
    if (event.target.id === 'gcLevel') { filter.level = event.target.value; refreshList(); return true; }
    if (event.target.id === 'gcStatus') { filter.status = event.target.value; refreshList(); return true; }
    if (event.target.name === 'gcChoice') { view.response = event.target.value; return true; }
    return false;
  }

  return {render, resetView: () => resetView(null), handleClick, handleSubmit, handleInput, handleChange};
}

function currentRoute() { return location.hash.replace('#/', '').split('?')[0].split('/')[0]; }
