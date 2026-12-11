let guideSections = [];
let evalLoaded = false;

async function initPortal() {
  await Promise.all([loadHealth(), loadGuide(), updateCoach()]);
}

async function loadHealth() {
  try {
    const res = await fetch('/api/health');
    const data = await res.json();
    const badge = document.getElementById('engine-badge');
    badge.textContent = data.mode.startsWith('llm:')
      ? `Live Model · ${data.mode.replace('llm:', '')}`
      : 'Offline Retrieval Guard Mode';
  } catch (e) {
    document.getElementById('engine-badge').textContent = 'API Offline';
  }
}

async function loadGuide() {
  const res = await fetch('/api/guide');
  const data = await res.json();
  guideSections = data.sections || [];
  const container = document.getElementById('guide-sections');
  container.innerHTML = guideSections
    .map(
      (s) => `
      <div class="guide-sec" id="sec-${s.number}" data-sec="${s.id}">
        <div class="guide-sec-head">
          <span class="guide-sec-id">${s.id} · ${escapeHtml(s.title)}</span>
        </div>
        <p>${escapeHtml(s.text)}</p>
      </div>`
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
  banner.className = `coach-banner ${nudge.severity}`;
  document.getElementById('coach-headline').textContent = nudge.headline;
  document.getElementById('coach-message').innerHTML = linkifyCitations(escapeHtml(nudge.message));
  document.getElementById('coach-citations').innerHTML = (nudge.citations || [])
    .map((c) => `<button type="button" class="cite-pill" onclick="focusSection('${c}')">${c}</button>`)
    .join('');
}

function highlightSections(ids) {
  const active = new Set(ids || []);
  document.querySelectorAll('.guide-sec').forEach((el) => {
    if (active.has(el.dataset.sec)) {
      el.classList.add('highlighted');
    } else {
      el.classList.remove('highlighted');
    }
  });
}

function focusSection(secId) {
  highlightSections([secId]);
  const num = secId.replace('§', '');
  const el = document.getElementById(`sec-${num}`);
  if (el) {
    el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
}

function linkifyCitations(safeHtml) {
  return safeHtml.replace(/§([1-6])/g, (match) => {
    return `<button type="button" class="cite-pill" onclick="focusSection('${match}')">${match}</button>`;
  });
}

function askPreset(q) {
  document.getElementById('question-input').value = q;
  document.getElementById('ask-form').requestSubmit();
}

async function submitQuestion(e) {
  e.preventDefault();
  const input = document.getElementById('question-input');
  const btn = document.getElementById('ask-btn');
  const q = input.value.trim();
  if (!q) return;

  const feed = document.getElementById('chat-feed');
  const empty = feed.querySelector('.empty-chat');
  if (empty) empty.remove();

  const pair = document.createElement('div');
  pair.className = 'msg-pair';
  pair.innerHTML = `
    <div class="msg-user">${escapeHtml(q)}</div>
    <div class="msg-bot"><div class="msg-text" style="color:#94a3b8">Checking official course guide (§1–§6)...</div></div>
  `;
  feed.appendChild(pair);
  feed.scrollTop = feed.scrollHeight;

  input.value = '';
  btn.disabled = true;

  try {
    const res = await fetch('/api/ask', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: q, learner_context: getLearnerContext() }),
    });
    const data = await res.json();
    const botBox = pair.querySelector('.msg-bot');

    const labelMap = {
      answer: 'Grounded Answer',
      partial: 'Partial · Out-of-Scope Noted',
      decline: 'Declined · Outside Course Guide',
    };
    const pillLabel = labelMap[data.decision] || data.decision;
    const citesHtml = (data.citations || [])
      .map((c) => `<button type="button" class="cite-pill" onclick="focusSection('${c}')">${c}</button>`)
      .join(' ');

    const costStr = data.estimated_cost_usd > 0 ? `$${data.estimated_cost_usd.toFixed(5)}` : '$0 (local)';
    botBox.innerHTML = `
      <div class="msg-bot-top">
        <span class="decision-pill ${data.decision}">${pillLabel}</span>
        <div>${citesHtml}</div>
      </div>
      <div class="msg-text">${linkifyCitations(escapeHtml(data.answer))}</div>
      <div class="msg-meta">
        <span>${Math.round(data.latency_ms)} ms · ${costStr} · ${escapeHtml(data.mode)}</span>
        <button type="button" class="flag-btn" onclick="flagAnswer(this, ${JSON.stringify(q).replace(/"/g, '&quot;')})">
          Report issue → Help (§6)
        </button>
      </div>
    `;

    highlightSections(data.citations || []);
    feed.scrollTop = feed.scrollHeight;
  } catch (err) {
    pair.querySelector('.msg-bot').innerHTML = `<div class="msg-text" style="color:#fda4af">Request failed: ${escapeHtml(String(err))}</div>`;
  } finally {
    btn.disabled = false;
    input.focus();
  }
}

async function flagAnswer(btnEl, questionText) {
  btnEl.disabled = true;
  await fetch('/api/feedback', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question: questionText, answer: 'flagged_in_ui', reason: 'learner_flagged' }),
  });
  btnEl.textContent = 'Logged for review ✓';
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
  btn.textContent = 'Running 16 test cases...';
  try {
    const res = await fetch(`/api/eval/run?offline=${offline}`, { method: 'POST' });
    const report = await res.json();
    renderEvaluation(report);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Re-run Live Evaluation';
  }
}

function renderEvaluation(report) {
  const s = report.summary;
  document.getElementById('eval-kpis').innerHTML = `
    <div class="kpi-card">
      <div class="kpi-label">Overall Accuracy</div>
      <div class="kpi-val">${s.passed}/${s.total_questions} (${s.accuracy_pct}%)</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Out-of-Scope Refusals</div>
      <div class="kpi-val">${s.refusal_accuracy}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Section Citations</div>
      <div class="kpi-val">${s.citation_accuracy}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Avg Latency &amp; Cost</div>
      <div class="kpi-val">${Math.round(s.avg_latency_ms)}ms · $${Number(s.avg_cost_usd).toFixed(4)}</div>
    </div>
  `;

  document.getElementById('eval-tbody').innerHTML = (report.results || [])
    .map(
      (r) => `
      <tr>
        <td><strong>${escapeHtml(r.id)}</strong></td>
        <td><code>${escapeHtml(r.category)}</code></td>
        <td><span class="${r.passed ? 'badge-pass' : 'badge-fail'}">${r.passed ? 'PASS' : 'FAIL'}</span></td>
        <td><span class="decision-pill ${r.actual_decision}">${escapeHtml(r.actual_decision)}</span></td>
        <td>${(r.actual_citations || []).join(', ') || '—'}</td>
        <td>
          <div class="eval-q">${escapeHtml(r.question)}</div>
          <div class="eval-a">${escapeHtml(r.answer)}</div>
        </td>
      </tr>`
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
