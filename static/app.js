let guideMap = {};
let evalLoaded = false;

const PERSONAS = {
  starter: { weeks_enrolled: 1.0, quizzes_passed: 0, final_project_passed: false, extension_granted: false },
  behind: { weeks_enrolled: 6.0, quizzes_passed: 2, final_project_passed: false, extension_granted: false },
  urgent: { weeks_enrolled: 10.5, quizzes_passed: 3, final_project_passed: false, extension_granted: false },
  expired: { weeks_enrolled: 12.5, quizzes_passed: 4, final_project_passed: false, extension_granted: false },
  project: { weeks_enrolled: 5.5, quizzes_passed: 6, final_project_passed: false, extension_granted: false },
  graduated: { weeks_enrolled: 6.0, quizzes_passed: 6, final_project_passed: true, extension_granted: false },
};

async function initPortal() {
  const savedTheme = localStorage.getItem('kintric-theme') || 'light';
  setTheme(savedTheme);
  await Promise.all([loadHealth(), loadGuide(), updateCoach()]);
}

const MOON_SVG = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>`;
const SUN_SVG = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line></svg>`;

function setTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem('kintric-theme', theme);
  const icon = document.getElementById('theme-icon');
  if (icon) icon.innerHTML = theme === 'dark' ? SUN_SVG : MOON_SVG;
}

function toggleTheme() {
  const cur = document.documentElement.getAttribute('data-theme') || 'light';
  setTheme(cur === 'dark' ? 'light' : 'dark');
}

function toggleMobileGuide() {
  const panel = document.getElementById('guide-panel');
  panel.classList.toggle('open-mobile');
}

function toggleFineTune() {
  const drawer = document.getElementById('fine-tune-drawer');
  drawer.hidden = !drawer.hidden;
}

function applyPersona(key) {
  const p = PERSONAS[key];
  if (!p) return;
  document.getElementById('inp-week').value = p.weeks_enrolled;
  document.getElementById('inp-quizzes').value = p.quizzes_passed;
  document.getElementById('inp-project').checked = p.final_project_passed;
  document.getElementById('inp-extended').checked = p.extension_granted;

  document.querySelectorAll('.persona-pill').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.persona === key);
  });
  updateCoach();
}

function onManualSlider() {
  document.querySelectorAll('.persona-pill').forEach((btn) => btn.classList.remove('active'));
  updateCoach();
}

async function loadHealth() {
  try {
    const res = await fetch('/api/health');
    const data = await res.json();
    const el = document.getElementById('engine-text');
    el.textContent = data.mode.startsWith('llm:')
      ? data.mode.replace('llm:', '')
      : 'Offline Guarded Mode';
  } catch (e) {
    document.getElementById('engine-text').textContent = 'Disconnected';
  }
}

async function loadGuide() {
  const res = await fetch('/api/guide');
  const data = await res.json();
  const sections = data.sections || [];
  guideMap = {};
  sections.forEach((s) => {
    guideMap[s.id] = s;
  });

  document.getElementById('guide-sections').innerHTML = sections
    .map(
      (s) => `
      <article class="guide-item" id="sec-${s.number}" data-sec="${s.id}">
        <div class="guide-item-title">
          <span>${escapeHtml(s.title)}</span>
          <span class="guide-sec-tag">${s.id}</span>
        </div>
        <p>${escapeHtml(s.text)}</p>
      </article>`
    )
    .join('');
}

function getLearnerContext() {
  const weeks = parseFloat(document.getElementById('inp-week').value);
  const quizzes = parseInt(document.getElementById('inp-quizzes').value, 10);
  const project = document.getElementById('inp-project').checked;
  const extended = document.getElementById('inp-extended').checked;
  document.getElementById('lbl-week').textContent = weeks;
  document.getElementById('lbl-quizzes').textContent = quizzes;
  document.getElementById('lbl-max-weeks').textContent = extended ? '16' : '12';
  return {
    weeks_enrolled: weeks,
    quizzes_passed: quizzes,
    final_project_passed: project,
    extension_granted: extended,
  };
}

async function updateCoach() {
  const ctx = getLearnerContext();
  const res = await fetch('/api/coach', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(ctx),
  });
  const nudge = await res.json();
  const banner = document.getElementById('coach-banner');
  banner.className = `coach-callout ${nudge.severity}`;
  document.getElementById('coach-headline').textContent = nudge.headline;
  document.getElementById('coach-message').innerHTML = linkifyCitations(escapeHtml(nudge.message));
  document.getElementById('coach-citations').innerHTML = (nudge.citations || [])
    .map((c) => {
      const num = c.replace('§', '');
      return `<button type="button" class="cite-chip" title="Section ${num} of the Course Guide — click to verify verbatim text" onclick="focusSection('${c}')">${c}</button>`;
    })
    .join('');
}

function highlightSections(ids) {
  const active = new Set(ids || []);
  document.querySelectorAll('.guide-item').forEach((el) => {
    el.classList.toggle('highlighted', active.has(el.dataset.sec));
  });
}

function focusSection(secId, turnEl) {
  highlightSections([secId]);
  const panel = document.getElementById('guide-panel');
  if (window.innerWidth <= 920 && turnEl) {
    // In narrow side-pane viewports, show an instant inline verbatim quote drawer right under the answer
    const existing = turnEl.querySelector('.inline-quote');
    const sec = guideMap[secId];
    if (existing && existing.dataset.sec === secId) {
      existing.remove();
      return;
    }
    if (existing) existing.remove();
    if (sec) {
      const q = document.createElement('div');
      q.className = 'inline-quote';
      q.dataset.sec = secId;
      q.innerHTML = `<strong>${sec.id} · ${escapeHtml(sec.title)} (Verbatim Source)</strong>${escapeHtml(sec.text)}`;
      turnEl.querySelector('.assistant-body').insertAdjacentElement('afterend', q);
    }
    return;
  }

  if (window.innerWidth <= 920 && panel && !panel.classList.contains('open-mobile')) {
    panel.classList.add('open-mobile');
  }

  const num = secId.replace('§', '');
  const el = document.getElementById(`sec-${num}`);
  if (el && panel) {
    el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
}

function linkifyCitations(safeHtml) {
  return safeHtml.replace(/§([1-6])/g, (match, num) => {
    return `<button type="button" class="cite-chip" title="Section ${num} of the Course Guide — click to verify verbatim text" onclick="focusSection('${match}', this.closest('.card-assistant'))">${match}</button>`;
  });
}

function autoGrow(el) {
  el.style.height = 'auto';
  el.style.height = Math.min(el.scrollHeight, 130) + 'px';
}

function handleComposerKey(e) {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    document.getElementById('ask-form').requestSubmit();
  }
}

function askPreset(q) {
  const input = document.getElementById('question-input');
  input.value = q;
  autoGrow(input);
  document.getElementById('ask-form').requestSubmit();
}

function resetConversation() {
  const feed = document.getElementById('chat-feed');
  location.reload();
}

async function submitQuestion(e) {
  e.preventDefault();
  const input = document.getElementById('question-input');
  const btn = document.getElementById('ask-btn');
  const q = input.value.trim();
  if (!q) return;

  const hero = document.getElementById('welcome-hero');
  if (hero) hero.remove();
  document.getElementById('clear-chat-btn').hidden = false;

  const feed = document.getElementById('chat-feed');
  const turn = document.createElement('div');
  turn.className = 'turn';
  turn.innerHTML = `
    <div class="bubble-user">${escapeHtml(q)}</div>
    <div class="card-assistant">
      <div class="thinking-row">
        <span class="pulse-dot"></span>
        <span>Checking official course guide (§1–§6)...</span>
      </div>
    </div>
  `;
  feed.appendChild(turn);
  feed.scrollTop = feed.scrollHeight;

  input.value = '';
  input.style.height = 'auto';
  btn.disabled = true;

  try {
    const res = await fetch('/api/ask', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: q, learner_context: getLearnerContext() }),
    });
    const data = await res.json();
    const card = turn.querySelector('.card-assistant');

    const labelMap = {
      answer: 'Grounded Answer',
      partial: 'Partial · Out-of-Scope Noted',
      decline: 'Declined · Not in Course Guide',
    };
    const badgeLabel = labelMap[data.decision] || data.decision;
    const citesHtml = (data.citations || [])
      .map((c) => `<button type="button" class="cite-chip" onclick="focusSection('${c}', this.closest('.card-assistant'))">${c}</button>`)
      .join(' ');
    const costStr = data.estimated_cost_usd > 0 ? `$${data.estimated_cost_usd.toFixed(5)}` : '$0 local';

    card.innerHTML = `
      <div class="assistant-head">
        <span class="decision-badge ${data.decision}">${badgeLabel}</span>
        <div>${citesHtml}</div>
      </div>
      <div class="assistant-body">${linkifyCitations(escapeHtml(data.answer))}</div>
      <div class="assistant-foot">
        <span>${Math.round(data.latency_ms)} ms · ${costStr}</span>
        <div class="foot-actions">
          <button type="button" class="micro-btn" onclick="copyText(this, ${JSON.stringify(data.answer).replace(/"/g, '&quot;')})">Copy</button>
          <button type="button" class="micro-btn" onclick="flagAnswer(this, ${JSON.stringify(q).replace(/"/g, '&quot;')})">Flag → Help (§6)</button>
        </div>
      </div>
    `;

    highlightSections(data.citations || []);
    feed.scrollTop = feed.scrollHeight;
  } catch (err) {
    turn.querySelector('.card-assistant').innerHTML = `<div class="assistant-body" style="color:var(--rose-text)">Request failed: ${escapeHtml(String(err))}</div>`;
  } finally {
    btn.disabled = false;
    input.focus();
  }
}

async function copyText(btnEl, text) {
  try {
    await navigator.clipboard.writeText(text);
    const prev = btnEl.textContent;
    btnEl.textContent = 'Copied ✓';
    setTimeout(() => { btnEl.textContent = prev; }, 1400);
  } catch (_) {}
}

async function flagAnswer(btnEl, questionText) {
  btnEl.disabled = true;
  await fetch('/api/feedback', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question: questionText, answer: 'flagged_in_ui', reason: 'learner_flagged' }),
  });
  btnEl.textContent = 'Logged ✓';
}

function switchTab(tab) {
  document.getElementById('tab-assistant').classList.toggle('active', tab === 'assistant');
  document.getElementById('tab-eval').classList.toggle('active', tab === 'eval');
  document.getElementById('view-assistant').classList.toggle('active', tab === 'assistant');
  document.getElementById('view-eval').classList.toggle('active', tab === 'eval');
  if (tab === 'eval' && !evalLoaded) {
    loadEvaluation();
  }
}

async function loadEvaluation() {
  const res = await fetch('/api/eval');
  const report = await res.json();
  renderEvaluation(report);
  evalLoaded = true;
}

async function runEvalNow(offline) {
  const btn = document.getElementById('btn-run-eval');
  btn.disabled = true;
  btn.textContent = 'Running 16 cases...';
  try {
    const res = await fetch(`/api/eval/run?offline=${offline}`, { method: 'POST' });
    const report = await res.json();
    renderEvaluation(report);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Re-run Live Suite';
  }
}

function renderEvaluation(report) {
  const s = report.summary;
  document.getElementById('eval-kpis').innerHTML = `
    <div class="kpi-box">
      <div class="kpi-name">Overall Score</div>
      <div class="kpi-num">${s.passed}/${s.total_questions} (${s.accuracy_pct}%)</div>
    </div>
    <div class="kpi-box">
      <div class="kpi-name">Refusal Accuracy</div>
      <div class="kpi-num">${s.refusal_accuracy}</div>
    </div>
    <div class="kpi-box">
      <div class="kpi-name">Citation Accuracy</div>
      <div class="kpi-num">${s.citation_accuracy}</div>
    </div>
    <div class="kpi-box">
      <div class="kpi-name">Avg Latency · Cost</div>
      <div class="kpi-num">${Math.round(s.avg_latency_ms)}ms · $${Number(s.avg_cost_usd).toFixed(4)}</div>
    </div>
  `;

  document.getElementById('eval-cards').innerHTML = (report.results || [])
    .map(
      (r) => `
      <article class="eval-card">
        <div class="eval-card-top">
          <span class="eval-id">${escapeHtml(r.id)} · <code>${escapeHtml(r.category)}</code></span>
          <span class="${r.passed ? 'eval-pass' : 'eval-fail'}">${r.passed ? 'PASS' : 'FAIL'} · ${(r.actual_citations || []).join(',') || 'refused'}</span>
        </div>
        <div class="eval-q">${escapeHtml(r.question)}</div>
        <div class="eval-a">${escapeHtml(r.answer)}</div>
      </article>`
    )
    .join('');
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

window.addEventListener('DOMContentLoaded', initPortal);
