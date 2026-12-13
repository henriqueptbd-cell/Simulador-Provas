import { loadResult, saveConfig, saveToHistory } from './storage.js';
import {
  groupBySubject, getPerformanceLabel,
  getLetter, formatDate
} from './quiz.js';
import { initTheme } from './theme.js';

const $ = id => document.getElementById(id);

let reviewFilter = 'all';
let currentDetails = [];

function init() {
  initTheme();
  const result = loadResult();
  if (!result) { window.location.href = '/'; return; }

  if (!result._fromHistory) {
    saveToHistory(result);
  }

  currentDetails = result.score.details || [];
  render(result);
  bindRetry(result.config, currentDetails);
}

function formatDuration(sec) {
  if (!sec || sec < 0) return '';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}m ${String(s).padStart(2, '0')}s`;
}

function render(result) {
  const { score, timeUsed } = result;
  const perf = getPerformanceLabel(score.percentage);

  animateScore(score.percentage, perf.color);

  $('result-label').textContent = perf.label;
  $('score-detail').textContent = `${score.correct} de ${score.total} questões corretas`;
  const dur = formatDuration(timeUsed);
  $('result-date').textContent = dur ? `${formatDate(result.date)} · Tempo: ${dur}` : formatDate(result.date);

  renderBreakdown(currentDetails);
  renderReviewFilters(currentDetails);
  renderReview(currentDetails);
}

function animateScore(targetPct, color) {
  const circle = $('score-circle');
  const display = $('score-percent');
  let current = 0;

  circle.style.setProperty('--pct', '0%');
  display.textContent = '0%';

  const step = () => {
    current = Math.min(current + 2, targetPct);
    display.textContent = `${current}%`;
    circle.style.setProperty('--pct', `${current}%`);

    if (current < targetPct) requestAnimationFrame(step);
  };

  requestAnimationFrame(step);
  circle.style.background = `conic-gradient(${color} var(--pct, 0%), var(--c-border) 0%)`;
}

function renderBreakdown(details) {
  const groups = groupBySubject(details);
  const grid = $('breakdown-grid');
  grid.innerHTML = '';

  for (const [, data] of Object.entries(groups)) {
    const pct = Math.round((data.correct / data.total) * 100);
    const barClass = pct >= 70 ? 'high' : pct >= 50 ? 'mid' : 'low';

    const card = document.createElement('div');
    card.className = 'breakdown-card fade-in';
    card.innerHTML = `
      <div class="breakdown-subject">${data.icon} ${data.label}</div>
      <div class="breakdown-bar-wrap">
        <div class="breakdown-bar ${barClass}" style="width:0%" data-pct="${pct}"></div>
      </div>
      <div class="breakdown-score">${data.correct}/${data.total} corretas (${pct}%)</div>
    `;
    grid.appendChild(card);
  }

  requestAnimationFrame(() => {
    document.querySelectorAll('.breakdown-bar').forEach(bar => {
      bar.style.width = bar.dataset.pct + '%';
    });
  });
}

function renderReviewFilters(details) {
  const container = $('review-filters');
  const wrongCount = details.filter(d => !d.isCorrect).length;
  const correctCount = details.length - wrongCount;

  const tabs = [
    { id: 'all',     label: `Todas (${details.length})` },
    { id: 'wrong',   label: `Apenas erradas (${wrongCount})` },
    { id: 'correct', label: `Corretas (${correctCount})` }
  ];

  container.innerHTML = '';
  tabs.forEach(tab => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'review-filter-btn' + (tab.id === reviewFilter ? ' active' : '');
    btn.textContent = tab.label;
    btn.addEventListener('click', () => {
      reviewFilter = tab.id;
      renderReviewFilters(details);
      renderReview(details);
    });
    container.appendChild(btn);
  });
}

function renderReview(details) {
  const list = $('review-list');
  list.innerHTML = '';

  const filtered = details
    .map((d, idx) => ({ d, idx }))
    .filter(({ d }) => {
      if (reviewFilter === 'wrong') return !d.isCorrect;
      if (reviewFilter === 'correct') return d.isCorrect;
      return true;
    });

  if (!filtered.length) {
    list.innerHTML = '<p class="empty-state">Nenhuma questão nesta categoria.</p>';
    return;
  }

  filtered.forEach(({ d, idx }) => {
    const { question: q, userAnswer, isCorrect } = d;
    const item = document.createElement('div');
    item.className = `review-item ${isCorrect ? 'correct-item' : 'wrong-item'}${!isCorrect ? ' open' : ''}`;

    const preview = q.statement.length > 80 ? q.statement.slice(0, 80) + '…' : q.statement;
    const statusIcon = isCorrect ? '✓' : '✗';

    const optionsHtml = q.displayOptions.map((text, j) => {
      let cls = '';
      if (j === q.correctDisplayIndex) cls = 'correct-opt';
      else if (j === userAnswer && !isCorrect) cls = 'wrong-opt';
      return `
        <div class="review-option ${cls}">
          <strong>${getLetter(j)})</strong> ${text}
          ${j === q.correctDisplayIndex ? ' ✓' : ''}
          ${j === userAnswer && !isCorrect ? ' ✗' : ''}
        </div>
      `;
    }).join('');

    item.innerHTML = `
      <div class="review-header">
        <div class="review-status">${statusIcon}</div>
        <div class="review-question-preview">${idx + 1}. ${preview}</div>
        <div class="review-toggle">▼</div>
      </div>
      <div class="review-body">
        <p class="review-statement"></p>
        <div class="review-options">${optionsHtml}</div>
        <div class="review-explanation">
          <strong>Comentário:</strong> <span class="review-exp-text"></span>
        </div>
      </div>
    `;

    item.querySelector('.review-statement').textContent = q.statement;
    item.querySelector('.review-exp-text').textContent = q.explanation || '';

    item.querySelector('.review-header').addEventListener('click', () => {
      item.classList.toggle('open');
    });

    list.appendChild(item);
  });
}

function bindRetry(config, details) {
  $('btn-retry').addEventListener('click', () => {
    saveConfig(config);
    window.location.href = '/simulado';
  });

  const wrongQuestions = details
    .filter(d => !d.isCorrect)
    .map(d => {
      const { displayOptions, correctDisplayIndex, ...raw } = d.question;
      return raw;
    });

  const retryWrongBtn = $('btn-retry-wrong');
  if (wrongQuestions.length > 0) {
    retryWrongBtn.classList.remove('hidden');
    retryWrongBtn.textContent = `Refazer só as ${wrongQuestions.length} errada${wrongQuestions.length > 1 ? 's' : ''}`;
    retryWrongBtn.addEventListener('click', () => {
      saveConfig({
        ...config,
        mode:           'practice',
        instant:        true,
        timed:          false,
        duration:       0,
        retryQuestions: wrongQuestions
      });
      window.location.href = '/simulado';
    });
  }
}

init();
