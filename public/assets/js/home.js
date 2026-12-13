import { getSubjects, getStats, getFilters, getCatalog } from './api.js';
import { saveConfig, saveResult, loadHistory, getSeenQuestions, resetSeenQuestions } from './storage.js';
import { initTheme } from './theme.js';

let revealObserver;

function countUp(el, target, duration = 700) {
  if (!el) return;
  const start = performance.now();
  const step = (now) => {
    const t = Math.min((now - start) / duration, 1);
    const ease = 1 - Math.pow(1 - t, 3);
    el.textContent = Math.round(ease * target);
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function initReveal() {
  revealObserver = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) {
        entry.target.classList.add('visible');
        revealObserver.unobserve(entry.target);
      }
    }
  }, { threshold: 0.1 });

  document.querySelectorAll('.reveal').forEach(el => revealObserver.observe(el));
}

function observeReveal(el) {
  if (revealObserver) revealObserver.observe(el);
}

const DIFF_LABELS = { easy: 'Fácil', medium: 'Médio', hard: 'Difícil' };
const STYLE_LABELS = {
  municipal_igecs:             'Concurso IGECS',
  municipal_vunesp:            'Concurso VUNESP',
  municipal_generico:          'Concurso Genérico',
  tecnico_adm:                 'Técnico em Adm.',
  fatec_dsm:                   'FATEC DSM',
  univesp_processos_gerenciais:'UNIVESP · Proc. Gerenciais'
};

const COURSE_LABELS = {
  DSM: 'FATEC DSM',
  ADM: 'Técnico ADM',
  'Processos Gerenciais': 'Processos Gerenciais'
};

function styleLabel(s) {
  if (STYLE_LABELS[s]) return STYLE_LABELS[s];
  const parts = s.split('_');
  return parts[parts.length - 1].toUpperCase();
}

let allSubjects = [];
let availableSubjects = [];
let catalog = { disciplines: [], exams: [], courses: [] };
let activeTrack = 'Todas';
let searchTerm = '';
let selectedSubjects = new Set();
let activeFilters = { difficulty: '', style: '', discipline: '', exam: '' };

async function init() {
  initTheme();
  initReveal();
  renderHistory();
  bindActions();
  await loadData();
}

async function loadData() {
  try {
    const [statsData, subjectsData, filtersData, catalogData] = await Promise.all([
      getStats(), getSubjects(), getFilters(), getCatalog()
    ]);

    countUp(document.getElementById('stat-questions'), statsData.totalQuestions);
    countUp(document.getElementById('stat-subjects'), subjectsData.subjects.length);

    const headerPill = document.getElementById('header-stats');
    if (headerPill) {
      headerPill.textContent = `${statsData.totalQuestions} questões · ${subjectsData.subjects.length} matérias`;
    }

    allSubjects = subjectsData.subjects;
    availableSubjects = allSubjects.filter(s => s.totalQuestions > 0);
    catalog = catalogData;

    renderTrackTabs();
    renderFilters({ ...filtersData, ...catalogData });
    renderSubjectGrid();
    updateBuilderUI();
  } catch (err) {
    console.error('Erro ao carregar dados:', err);
  }
}

function bindActions() {
  document.getElementById('btn-start-custom').addEventListener('click', startCustomSimulado);

  document.getElementById('search-input').addEventListener('input', (e) => {
    searchTerm = e.target.value.trim().toLowerCase();
    renderSubjectGrid();
  });

  document.getElementById('diff-select').addEventListener('change', async (e) => {
    activeFilters.difficulty = e.target.value;
    syncFilterPills('difficulty', activeFilters.difficulty);
    await refreshSubjects();
    renderSubjectGrid();
  });

  const moreBtn = document.getElementById('btn-more-filters');
  const filterBar = document.getElementById('filter-bar');
  moreBtn.addEventListener('click', () => {
    const isHidden = filterBar.classList.toggle('hidden');
    moreBtn.classList.toggle('active', !isHidden);
    moreBtn.setAttribute('aria-expanded', String(!isHidden));
  });
}

function getSubjectTracks(subject) {
  if (Array.isArray(subject.courses) && subject.courses.length > 0) {
    return subject.courses.map(c => COURSE_LABELS[c] || c);
  }
  return ['Concursos'];
}

function renderTrackTabs() {
  const container = document.getElementById('track-tabs');
  const dynamicCourses = (catalog.courses || []).map(c => COURSE_LABELS[c] || c);
  const hasConcursos = allSubjects.some(s => !s.courses || s.courses.length === 0);

  const tracks = ['Todas', ...dynamicCourses, ...(hasConcursos ? ['Concursos'] : [])];
  container.innerHTML = '';

  for (const track of tracks) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'track-tab' + (track === activeTrack ? ' active' : '');
    btn.textContent = track;
    btn.addEventListener('click', () => {
      activeTrack = track;
      renderTrackTabs();
      renderSubjectGrid();
      updateBuilderUI();
    });
    container.appendChild(btn);
  }
}

function renderFilters({ difficulties, styles, disciplines, exams }) {
  const bar = document.getElementById('filter-bar');
  bar.innerHTML = '';

  const groups = [
    {
      filter: 'discipline',
      label:  'Disciplina:',
      items:  (disciplines || []).map(d => ({ value: d.id, label: d.label }))
    },
    {
      filter: 'exam',
      label:  'Prova:',
      items:  (exams || []).map(e => ({ value: e.id, label: e.label }))
    },
    {
      filter: 'style',
      label:  'Banca / Origem:',
      items:  styles.map(v => ({ value: v, label: styleLabel(v) }))
    },
    {
      filter: 'difficulty',
      label:  'Dificuldade:',
      items:  difficulties.map(v => ({ value: v, label: DIFF_LABELS[v] || v }))
    }
  ];

  for (const group of groups) {
    if (!group.items.length) continue;

    const div = document.createElement('div');
    div.className = 'filter-group';
    div.innerHTML = `<span class="filter-label">${group.label}</span>`;

    const allPill = document.createElement('button');
    allPill.type = 'button';
    allPill.className = 'filter-pill active';
    allPill.dataset.filter = group.filter;
    allPill.dataset.value  = '';
    allPill.textContent    = 'Todas';
    div.appendChild(allPill);

    for (const item of group.items) {
      const pill = document.createElement('button');
      pill.type = 'button';
      pill.className      = 'filter-pill';
      pill.dataset.filter = group.filter;
      pill.dataset.value  = item.value;
      pill.textContent    = item.label;
      div.appendChild(pill);
    }

    bar.appendChild(div);
  }

  bar.querySelectorAll('.filter-pill').forEach(pill => {
    pill.addEventListener('click', async () => {
      const filter = pill.dataset.filter;
      activeFilters[filter] = pill.dataset.value;
      syncFilterPills(filter, activeFilters[filter]);
      if (filter === 'difficulty') {
        document.getElementById('diff-select').value = activeFilters.difficulty;
      }
      await refreshSubjects();
      renderSubjectGrid();
      updateBuilderUI();
    });
  });
}

function syncFilterPills(filter, value) {
  document.querySelectorAll(`.filter-pill[data-filter="${filter}"]`).forEach(p => {
    p.classList.toggle('active', p.dataset.value === value);
  });
}

async function refreshSubjects() {
  try {
    const params = {};
    if (activeFilters.discipline) params.discipline = activeFilters.discipline;
    if (activeFilters.exam)       params.exam       = activeFilters.exam;
    if (activeFilters.difficulty) params.difficulty = activeFilters.difficulty;
    if (activeFilters.style)      params.style      = activeFilters.style;
    const data = await getSubjects(params);
    availableSubjects = data.subjects.filter(s => s.totalQuestions > 0);
  } catch (err) {
    console.error('Erro ao atualizar matérias:', err);
  }
}

function getVisibleSubjects() {
  return availableSubjects.filter(s => {
    const tracks = getSubjectTracks(s);
    const matchTrack = activeTrack === 'Todas' || tracks.includes(activeTrack);
    const matchSearch = !searchTerm ||
      s.label.toLowerCase().includes(searchTerm) ||
      tracks.some(t => t.toLowerCase().includes(searchTerm));
    return matchTrack && matchSearch;
  });
}

function updateBuilderUI() {
  const count = selectedSubjects.size;
  const pill = document.getElementById('builder-count');
  const label = document.getElementById('btn-start-label');

  if (count === 0) {
    pill.textContent = activeTrack === 'Todas' ? 'Todas as trilhas' : activeTrack;
    label.textContent = activeTrack === 'Todas'
      ? 'Iniciar simulado geral'
      : `Iniciar simulado (${activeTrack})`;
  } else {
    pill.textContent = `${count} matéria${count > 1 ? 's' : ''}`;
    label.textContent = `Iniciar com ${count} matéria${count > 1 ? 's' : ''}`;
  }
}

function startCustomSimulado() {
  const qty = parseInt(document.getElementById('builder-qty').value, 10) || 20;
  const modeChoice = document.getElementById('builder-mode').value;
  const timed = modeChoice === 'timed';

  const pool = selectedSubjects.size > 0
    ? [...selectedSubjects]
    : getVisibleSubjects().map(s => s.id);

  if (!pool.length) return;

  const config = {
    mode:       timed ? 'full' : 'practice',
    instant:    !timed,
    subjects:   pool,
    perSubject: pool.length === 1 ? qty : Math.max(5, Math.ceil(qty / pool.length) + 2),
    total:      qty,
    timed,
    duration:   timed ? qty * 90 : 0
  };

  if (pool.length === 1) {
    const subjectObj = availableSubjects.find(s => s.id === pool[0]);
    let seen = getSeenQuestions(pool[0]);
    if (subjectObj && seen.length >= subjectObj.totalQuestions) {
      resetSeenQuestions(pool[0]);
      seen = [];
    }
    config.seenQuestions = seen;
  }

  if (activeFilters.difficulty) config.difficulty = activeFilters.difficulty;
  if (activeFilters.style)      config.style      = activeFilters.style;
  if (activeFilters.discipline) config.discipline = activeFilters.discipline;
  if (activeFilters.exam)       config.exam       = activeFilters.exam;

  saveConfig(config);
  window.location.href = '/simulado';
}

function startPractice(subject) {
  const qty = parseInt(document.getElementById('builder-qty').value, 10) || 20;
  const modeChoice = document.getElementById('builder-mode').value;
  const timed = modeChoice === 'timed';

  let seen = getSeenQuestions(subject.id);
  if (seen.length >= subject.totalQuestions) {
    resetSeenQuestions(subject.id);
    seen = [];
  }

  const config = {
    mode:           timed ? 'full' : 'practice',
    instant:        !timed,
    subjects:       [subject.id],
    perSubject:     qty,
    total:          qty,
    timed,
    duration:       timed ? qty * 90 : 0,
    seenQuestions:  seen,
    totalQuestions: subject.totalQuestions
  };
  if (activeFilters.difficulty) config.difficulty = activeFilters.difficulty;
  if (activeFilters.style)      config.style      = activeFilters.style;
  if (activeFilters.discipline) config.discipline = activeFilters.discipline;
  if (activeFilters.exam)       config.exam       = activeFilters.exam;

  saveConfig(config);
  window.location.href = '/simulado';
}

function renderSubjectGrid() {
  const grid = document.getElementById('subject-grid');
  grid.innerHTML = '';

  const visible = getVisibleSubjects();

  if (!visible.length) {
    grid.innerHTML = '<p class="empty-state">Nenhuma matéria encontrada para os filtros selecionados.</p>';
    return;
  }

  visible.forEach((subject, i) => {
    const isSelected = selectedSubjects.has(subject.id);
    const seen = getSeenQuestions(subject.id);
    const total = subject.totalQuestions;
    const seenCapped = Math.min(seen.length, total);
    const pct = total > 0 ? Math.round((seenCapped / total) * 100) : 0;

    const metaBits = [
      ...getSubjectTracks(subject),
      ...(subject.exams?.length ? [subject.exams.map(e => e.toUpperCase()).join('/')] : [])
    ];
    if (!subject.courses?.length && subject.styles?.length) {
      metaBits[0] = styleLabel(subject.styles[0]);
    }

    const card = document.createElement('div');
    card.className = 'subject-card reveal' + (isSelected ? ' selected' : '');
    card.style.setProperty('--reveal-delay', `${Math.min(i, 8) * 40}ms`);
    card.innerHTML = `
      <div class="subject-card-top">
        <div class="subject-card-id">
          <div class="subject-icon-box">${subject.icon}</div>
          <div>
            <div class="subject-name">${subject.label}</div>
            <div class="subject-meta">${metaBits.join(' · ')}</div>
          </div>
        </div>
        <button type="button" class="btn-pick-subject${isSelected ? ' active' : ''}" aria-pressed="${isSelected}">
          ${isSelected ? 'Selecionada' : '+ Incluir'}
        </button>
      </div>

      <div class="subject-progress">
        <div class="subject-progress-row">
          <span>${total} questões</span>
          <span>${seenCapped}/${total} vistas</span>
        </div>
        <div class="progress-track">
          <div class="progress-fill" style="width:${pct}%"></div>
        </div>
      </div>

      <button type="button" class="btn-practice-now">Praticar agora →</button>
    `;

    card.querySelector('.btn-pick-subject').addEventListener('click', (e) => {
      e.stopPropagation();
      if (selectedSubjects.has(subject.id)) selectedSubjects.delete(subject.id);
      else selectedSubjects.add(subject.id);
      updateBuilderUI();
      renderSubjectGrid();
    });

    card.querySelector('.btn-practice-now').addEventListener('click', () => startPractice(subject));
    grid.appendChild(card);
    observeReveal(card);
  });
}

function renderHistory() {
  const history = loadHistory();
  const doneStat = document.getElementById('stat-done');
  doneStat.textContent = history.length;

  if (history.length === 0) return;

  const list = document.getElementById('history-list');
  list.innerHTML = '';

  history.forEach((item) => {
    const pct = item.score.percentage;
    const mode = item.config?.timed ? 'Prova' : 'Treino';
    const date = new Date(item.date).toLocaleDateString('pt-BR', {
      day: '2-digit', month: '2-digit', year: 'numeric'
    });

    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'history-card fade-in';
    card.innerHTML = `
      <div class="history-card-header">
        <span class="history-mode">${mode}</span>
        <span class="history-date">${date}</span>
      </div>
      <div class="history-score">${pct}%</div>
      <div class="history-detail">${item.score.correct} de ${item.score.total} questões corretas</div>
      <div class="history-open-hint">Revisar questões →</div>
    `;
    card.addEventListener('click', () => {
      saveResult({ ...item, _fromHistory: true });
      window.location.href = '/resultado';
    });
    list.appendChild(card);
  });
}

init();
