import { getRandomQuestions } from './api.js';
import { loadConfig, saveResult, addSeenQuestions } from './storage.js';
import { Timer } from './timer.js';
import {
  prepareQuestion, calculateResult,
  SUBJECT_LABELS, SUBJECT_ICONS, getLetter
} from './quiz.js';
import { initTheme } from './theme.js';

const DIFFICULTY_LABELS = { easy: 'Fácil', medium: 'Médio', hard: 'Difícil' };
const DIFFICULTY_CLASS  = { easy: 'badge-difficulty-easy', medium: 'badge-difficulty-medium', hard: 'badge-difficulty-hard' };

const state = {
  questions:    [],
  answers:      {},
  flagged:      new Set(),
  instantMode:  false,
  currentIndex: 0,
  timer:        null,
  config:       null,
  startTime:    null
};

const $ = id => document.getElementById(id);

async function init() {
  initTheme();
  const config = loadConfig();
  if (!config) { window.location.href = '/'; return; }
  state.config = config;
  state.instantMode = config.instant !== undefined ? Boolean(config.instant) : !config.timed;

  try {
    const questions = await fetchQuestions(config);
    if (!questions.length) throw new Error('Nenhuma questão encontrada.');

    state.questions = questions.map(prepareQuestion);
    state.startTime = Date.now();

    showExam();
    renderQuestion(0);

    if (config.timed && config.duration) {
      setupTimer(config.duration, false);
    } else if (config.mode === 'practice') {
      setupTimer(0, true);
    }
  } catch (err) {
    console.error(err);
    showError();
  }
}

async function fetchQuestions(config) {
  if (Array.isArray(config.retryQuestions) && config.retryQuestions.length > 0) {
    return config.retryQuestions;
  }

  const subjectsList = Array.isArray(config.subjects) ? config.subjects : [];
  const isSingleSubject = subjectsList.length === 1 && !config.timed;

  const params = {
    subjects:   subjectsList.join(','),
    perSubject: config.perSubject || (isSingleSubject ? (config.total || 20) : 5)
  };
  if (config.total)       params.total      = config.total;
  if (config.difficulty)  params.difficulty = config.difficulty;
  if (config.style)       params.style      = config.style;
  if (config.discipline)  params.discipline = config.discipline;
  if (config.exam)        params.exam       = config.exam;

  if (isSingleSubject && Array.isArray(config.seenQuestions) && config.seenQuestions.length) {
    params.exclude = config.seenQuestions.join(',');
  }

  const data = await getRandomQuestions(params);

  if (subjectsList.length === 1) {
    const ids = data.questions.map(q => q.id).filter(Boolean);
    if (ids.length) addSeenQuestions(subjectsList[0], ids);
  }

  return data.questions;
}

function setupTimer(seconds, countUp = false) {
  const display = $('timer-display');
  display.textContent = countUp ? '00:00' : state.timer?.format(seconds) ?? '00:00';

  $('timer-wrap').classList.remove('hidden');
  $('btn-pause').classList.remove('hidden');

  state.timer = new Timer({
    seconds,
    countUp,
    onTick: (val) => {
      display.textContent = state.timer.format(val);
      if (!countUp) {
        display.className = 'timer-display' +
          (val <= 60 ? ' danger' : val <= 300 ? ' warning' : '');
      }
    },
    onEnd: countUp ? () => {} : () => submitExam(true)
  });

  state.timer.start();

  $('btn-pause').addEventListener('click', openPause);
  $('btn-resume').addEventListener('click', closePause);
}

function openPause() {
  state.timer?.pause();
  $('pause-overlay').classList.remove('hidden');
}

function closePause() {
  $('pause-overlay').classList.add('hidden');
  state.timer?.resume();
}

function showExam() {
  $('loading').classList.add('hidden');
  $('question-area').classList.remove('hidden');

  const instantToggle = $('instant-mode-toggle');
  instantToggle.checked = state.instantMode;
  instantToggle.addEventListener('change', () => {
    state.instantMode = instantToggle.checked;
    renderQuestion(state.currentIndex);
  });

  $('btn-flag-q').addEventListener('click', () => {
    if (state.flagged.has(state.currentIndex)) state.flagged.delete(state.currentIndex);
    else state.flagged.add(state.currentIndex);
    updateFlagButton();
    updateDots(state.currentIndex);
  });

  buildDots();
  bindNavigation();
  bindShortcuts();
  bindReportForm();
}

function showError() {
  $('loading').classList.add('hidden');
  $('error-state').classList.remove('hidden');
}

function updateFlagButton() {
  const isFlagged = state.flagged.has(state.currentIndex);
  $('btn-flag-q').classList.toggle('active', isFlagged);
  $('flag-label').textContent = isFlagged ? 'Marcada p/ revisão' : 'Revisar depois';
}

function renderQuestion(index) {
  state.currentIndex = index;
  const q = state.questions[index];
  const total = state.questions.length;
  const chosen = state.answers[index];
  const showInstant = state.instantMode && chosen !== undefined;

  $('progress-text').textContent = `Questão ${index + 1} de ${total}`;
  $('progress-bar').style.width = `${((index + 1) / total) * 100}%`;

  $('question-number').textContent = `Questão ${index + 1}`;
  $('question-subject').textContent = `${q.subjectIcon || SUBJECT_ICONS[q.subject] || ''} ${q.subjectLabel || SUBJECT_LABELS[q.subject] || q.subject}`;

  const diffBadge = $('question-difficulty');
  diffBadge.textContent = DIFFICULTY_LABELS[q.difficulty] || q.difficulty;
  diffBadge.className = `badge ${DIFFICULTY_CLASS[q.difficulty] || ''}`;

  $('question-statement').textContent = q.statement;

  const list = $('options-list');
  list.innerHTML = '';
  q.displayOptions.forEach((text, i) => {
    const btn = document.createElement('button');
    let cls = 'option-btn';
    if (showInstant) {
      if (i === q.correctDisplayIndex) cls += ' correct';
      else if (i === chosen)           cls += ' wrong';
      btn.disabled = true;
    } else if (chosen === i) {
      cls += ' selected';
    }
    btn.className = cls;
    btn.innerHTML = `
      <span class="option-letter">${getLetter(i)}</span>
      <span class="option-text">${text}</span>
    `;
    btn.addEventListener('click', () => selectOption(index, i));
    list.appendChild(btn);
  });

  const fb = $('instant-feedback');
  if (showInstant) {
    const isCorrect = chosen === q.correctDisplayIndex;
    fb.className = `instant-feedback ${isCorrect ? 'is-ok' : 'is-err'}`;
    $('instant-feedback-title').textContent = isCorrect
      ? 'Resposta correta!'
      : `Resposta incorreta — Gabarito: ${getLetter(q.correctDisplayIndex)}`;
    $('instant-feedback-body').textContent = q.explanation || '';
  } else {
    fb.className = 'instant-feedback hidden';
  }

  $('btn-help').onclick = () => openReportModal(q.id);
  $('btn-prev').disabled = index === 0;
  $('btn-next').disabled = index === total - 1;

  updateFlagButton();
  updateDots(index);
}

function selectOption(questionIndex, optionIndex) {
  if (state.instantMode && state.answers[questionIndex] !== undefined) return;
  state.answers[questionIndex] = optionIndex;
  renderQuestion(questionIndex);
}

function buildDots() {
  const container = $('question-dots');
  container.innerHTML = '';
  state.questions.forEach((_, i) => {
    const dot = document.createElement('button');
    dot.className = 'q-dot';
    dot.textContent = i + 1;
    dot.addEventListener('click', () => renderQuestion(i));
    container.appendChild(dot);
  });
}

function updateDots(currentIndex) {
  const dots = document.querySelectorAll('.q-dot');
  dots.forEach((dot, i) => {
    dot.className = 'q-dot' +
      (i === currentIndex             ? ' active'   : '') +
      (state.answers[i] !== undefined ? ' answered' : '') +
      (state.flagged.has(i)           ? ' flagged'  : '');
  });
}

function bindNavigation() {
  $('btn-prev').addEventListener('click', () => {
    if (state.currentIndex > 0) renderQuestion(state.currentIndex - 1);
  });

  $('btn-next').addEventListener('click', () => {
    if (state.currentIndex < state.questions.length - 1) renderQuestion(state.currentIndex + 1);
  });

  $('btn-submit').addEventListener('click', () => openSubmitModal());
  $('btn-confirm-submit').addEventListener('click', () => submitExam(false));
  $('btn-cancel-submit').addEventListener('click', () => $('submit-modal').classList.add('hidden'));
}

function bindShortcuts() {
  document.addEventListener('keydown', (e) => {
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (!$('submit-modal').classList.contains('hidden')) return;
    if (!$('report-modal').classList.contains('hidden')) return;
    if (!$('pause-overlay').classList.contains('hidden')) return;

    const key = e.key.toLowerCase();
    const map = { '1': 0, '2': 1, '3': 2, '4': 3, a: 0, b: 1, c: 2, d: 3 };
    if (key in map) {
      const idx = map[key];
      const q = state.questions[state.currentIndex];
      if (q && idx < q.displayOptions.length) selectOption(state.currentIndex, idx);
    } else if (e.key === 'ArrowLeft' && state.currentIndex > 0) {
      renderQuestion(state.currentIndex - 1);
    } else if (e.key === 'ArrowRight' && state.currentIndex < state.questions.length - 1) {
      renderQuestion(state.currentIndex + 1);
    }
  });
}

function openSubmitModal() {
  const total = state.questions.length;
  const answered = Object.keys(state.answers).length;
  const unanswered = total - answered;

  const msg = unanswered > 0
    ? `Você ainda tem ${unanswered} questão(ões) sem resposta. Deseja finalizar mesmo assim?`
    : `Todas as ${total} questões foram respondidas. Confirma o envio?`;

  $('modal-unanswered').textContent = msg;
  $('submit-modal').classList.remove('hidden');
}

function submitExam(byTimer) {
  state.timer?.stop();
  $('submit-modal').classList.add('hidden');
  $('pause-overlay').classList.add('hidden');

  const score = calculateResult(state.questions, state.answers);
  const timeUsed = Math.round((Date.now() - state.startTime) / 1000);

  const cleanConfig = { ...state.config };
  delete cleanConfig.retryQuestions;

  const result = {
    date:     new Date().toISOString(),
    mode:     state.config.mode,
    byTimer,
    timeUsed,
    score,
    config:   cleanConfig
  };

  saveResult(result);
  window.location.href = '/resultado';
}

// ---- RELATO DE PROBLEMA ----

let _reportQuestionId = null;

function openReportModal(questionId) {
  _reportQuestionId = questionId;
  $('report-name').value    = '';
  $('report-email').value   = '';
  $('report-message').value = '';
  $('report-send').disabled = false;
  $('report-send').textContent = 'Enviar';
  $('report-modal').classList.remove('hidden');
  state.timer?.pause();
}

function bindReportForm() {
  $('btn-close-report').addEventListener('click', () => {
    $('report-modal').classList.add('hidden');
    state.timer?.resume();
  });

  $('report-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('report-send');
    btn.disabled = true;
    btn.textContent = 'Enviando...';

    try {
      const res = await fetch('/api/report', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name:       $('report-name').value.trim(),
          email:      $('report-email').value.trim(),
          message:    $('report-message').value.trim(),
          questionId: _reportQuestionId
        })
      });

      if (!res.ok) throw new Error('Falha no envio');

      $('report-modal').classList.add('hidden');
      state.timer?.resume();
      showToast('Relato enviado! Obrigado pelo feedback.');
    } catch {
      btn.disabled = false;
      btn.textContent = 'Erro — tente novamente';
    }
  });
}

function showToast(msg, type = '') {
  const toast = document.createElement('div');
  toast.className = `toast${type ? ' ' + type : ''}`;
  toast.textContent = msg;
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 3500);
}

init();
