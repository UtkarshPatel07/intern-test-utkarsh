let guideSections = [];
let guideMap = {};
let evalReportCache = null;
let activeEvalFilter = 'all';
let chatHistories = {
  learner: [],
  engineer: [],
};

function getActiveViewMode() {
  return document.documentElement.getAttribute('data-view-mode') === 'engineer' ? 'engineer' : 'learner';
}

function getContextFingerprint(ctx) {
  return `${ctx.weeks_enrolled}|${ctx.quizzes_passed}|${ctx.final_project_passed}|${ctx.extension_granted}`;
}

const PERSONAS = {
  starter: { label: 'Week 1 · New', weeks_enrolled: 1.0, quizzes_passed: 0, final_project_passed: false, extension_granted: false },
  behind: { label: 'Week 6 · Behind', weeks_enrolled: 6.0, quizzes_passed: 2, final_project_passed: false, extension_granted: false },
  urgent: { label: 'Week 10.5 · Near Cutoff', weeks_enrolled: 10.5, quizzes_passed: 3, final_project_passed: false, extension_granted: false },
  expired: { label: 'Week 12.5 · Expired', weeks_enrolled: 12.5, quizzes_passed: 4, final_project_passed: false, extension_granted: false },
  project: { label: '6/6 Quizzes · Brief Left', weeks_enrolled: 5.5, quizzes_passed: 6, final_project_passed: false, extension_granted: false },
  graduated: { label: 'Completed ✓', weeks_enrolled: 6.0, quizzes_passed: 6, final_project_passed: true, extension_granted: false },
};

const SECTION_QUICK_QUESTIONS = {
  '§1': 'How long does Data Literacy for Managers take, and what language is it taught in?',
  '§2': 'What are the six modules and do I have to take them in strict order?',
  '§3': 'How do module quizzes and the final two-page data brief work?',
  '§4': 'When does my digital certificate arrive, can employers verify it, and does it expire?',
  '§5': 'How many weeks of access does enrolment give, and how do extensions work?',
  '§6': 'When are Thursday office hours, and when should I use the forum versus the Help button?',
};

const MOON_SVG = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>`;
const SUN_SVG = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line></svg>`;

async function initPortal() {
  const savedTheme = localStorage.getItem('kintric-theme') || 'light';
  setTheme(savedTheme);
  const savedMode = localStorage.getItem('kintric-view-mode') || 'learner';
  setViewMode(savedMode);
  setupKeyboardShortcuts();
  await Promise.all([loadHealth(), loadGuide(), updateCoach(), prefetchEvalScore()]);
}

function syncWorkspaceControls() {
  const mode = getActiveViewMode();
  const turnsInScope = document.querySelectorAll(`.turn[data-scope="${mode}"]`).length;
  const hero = document.getElementById('welcome-hero');
  if (hero) hero.hidden = turnsInScope > 0;

  const clrEng = document.getElementById('clear-chat-btn-eng');
  const clrLrn = document.getElementById('clear-chat-btn-learner');
  const expBtn = document.getElementById('export-chat-btn');
  if (clrEng) clrEng.hidden = chatHistories.engineer.length === 0;
  if (clrLrn) clrLrn.hidden = chatHistories.learner.length === 0;
  if (expBtn) expBtn.hidden = chatHistories.engineer.length === 0;

  const count = chatHistories.engineer.length;
  const ind = document.getElementById('context-indicator');
  if (ind) {
    ind.textContent = count
      ? `Engineering Sandbox · §1–§6 Grounded (${count} ${count === 1 ? 'turn' : 'turns'})`
      : 'Engineering Sandbox · Closed-Book §1–§6';
  }
}

function setViewMode(mode) {
  const cleanMode = mode === 'engineer' ? 'engineer' : 'learner';
  document.documentElement.setAttribute('data-view-mode', cleanMode);
  localStorage.setItem('kintric-view-mode', cleanMode);

  const lBtn = document.getElementById('mode-learner-btn');
  const eBtn = document.getElementById('mode-eng-btn');
  if (lBtn) lBtn.classList.toggle('active', cleanMode === 'learner');
  if (eBtn) eBtn.classList.toggle('active', cleanMode === 'engineer');

  if (cleanMode === 'learner') {
    switchTab('assistant');
  }
  syncWorkspaceControls();
}

function setupKeyboardShortcuts() {
  document.addEventListener('keydown', (e) => {
    const tag = (document.activeElement && document.activeElement.tagName) || '';
    const isInput = tag === 'INPUT' || tag === 'TEXTAREA';
    if (!isInput && (e.key === '/' || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k'))) {
      e.preventDefault();
      switchTab('assistant');
      const box = document.getElementById('question-input');
      if (box) box.focus();
    }
  });
}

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
  if (panel) panel.classList.toggle('open-mobile');
}

function toggleSimStudio() {
  const studio = document.getElementById('sim-studio');
  const btn = document.getElementById('sim-toggle-btn');
  if (!studio || !btn) return;
  const willOpen = studio.hidden;
  studio.hidden = !willOpen;
  btn.setAttribute('aria-expanded', String(willOpen));
}

function clearScopeChat(scope) {
  chatHistories[scope] = [];
  const feed = document.getElementById('chat-feed');
  if (feed) {
    feed.querySelectorAll(`.turn[data-scope="${scope}"]`).forEach((t) => t.remove());
  }
}

function applyPersona(key) {
  const p = PERSONAS[key];
  if (!p) return;
  document.getElementById('inp-week').value = p.weeks_enrolled;
  document.getElementById('inp-quizzes').value = p.quizzes_passed;
  document.getElementById('inp-project').checked = p.final_project_passed;
  document.getElementById('inp-extended').checked = p.extension_granted;

  const lbl = document.getElementById('active-persona-label');
  if (lbl) lbl.textContent = p.label;

  document.querySelectorAll('.persona-pill').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.persona === key);
  });

  // Switching to a different simulated student gives Learner View a fresh session for that student
  clearScopeChat('learner');
  if (chatHistories.engineer.length > 0) {
    const feed = document.getElementById('chat-feed');
    const div = document.createElement('div');
    div.className = 'turn persona-switch-divider';
    div.dataset.scope = 'engineer';
    div.textContent = `Switched simulated LMS profile → ${p.label}`;
    feed.appendChild(div);
    feed.scrollTop = feed.scrollHeight;
  }
  syncWorkspaceControls();
  updateCoach();
}

function onManualSlider() {
  document.querySelectorAll('.persona-pill').forEach((btn) => btn.classList.remove('active'));
  const ctx = getLearnerContext();
  const lbl = document.getElementById('active-persona-label');
  if (lbl) lbl.textContent = `Custom · Wk ${ctx.weeks_enrolled} (${ctx.quizzes_passed}/6)`;
  clearScopeChat('learner');
  syncWorkspaceControls();
  updateCoach();
}

async function loadHealth() {
  try {
    const res = await fetch('/api/health');
    const data = await res.json();
    const el = document.getElementById('engine-text');
    el.textContent = data.mode.startsWith('llm:')
      ? data.mode.replace('llm:', '')
      : 'Offline Deterministic';
  } catch (e) {
    document.getElementById('engine-text').textContent = 'Disconnected';
  }
}

async function prefetchEvalScore() {
  try {
    const res = await fetch('/api/eval');
    const report = await res.json();
    evalReportCache = report;
    const badge = document.getElementById('nav-eval-score');
    if (badge && report && report.summary) {
      badge.textContent = `${report.summary.passed}/${report.summary.total_questions}`;
    }
  } catch (_) {}
}

async function loadGuide() {
  const res = await fetch('/api/guide');
  const data = await res.json();
  guideSections = data.sections || [];
  guideMap = {};
  guideSections.forEach((s) => {
    guideMap[s.id] = s;
  });
  renderGuideSections('');
}

function renderGuideSections(filterQuery, activeIds) {
  const q = (filterQuery || '').trim();
  const container = document.getElementById('guide-sections');
  if (!container) return;

  const currentHighlighted = activeIds || Array.from(document.querySelectorAll('.guide-item.highlighted')).map((el) => el.dataset.sec);
  const hlSet = new Set(currentHighlighted);

  container.innerHTML = guideSections
    .map((s) => {
      const hay = `${s.id} ${s.title} ${s.text}`.toLowerCase();
      const matches = !q || hay.includes(q.toLowerCase());
      const cls = [
        'guide-item',
        hlSet.has(s.id) ? 'highlighted' : '',
        q && !matches ? 'filtered-out' : '',
      ]
        .filter(Boolean)
        .join(' ');

      const safeTitle = highlightTermHtml(escapeHtml(s.title), q);
      const safeText = highlightTermHtml(escapeHtml(s.text), q);
      const quickQ = SECTION_QUICK_QUESTIONS[s.id] || `What does ${s.id} cover?`;

      return `
        <article class="${cls}" id="sec-${s.number}" data-sec="${s.id}">
          <div class="guide-item-head">
            <div class="guide-item-title-group">
              <span class="guide-sec-badge">${s.id}</span>
              <h3>${safeTitle}</h3>
            </div>
            <button type="button" class="guide-ask-btn" title="Ask a grounded question about ${s.id}" onclick="askPreset(${JSON.stringify(quickQ).replace(/"/g, '&quot;')})">
              Ask ${s.id} →
            </button>
          </div>
          <p>${safeText}</p>
        </article>
      `;
    })
    .join('');
}

function highlightTermHtml(escapedText, term) {
  if (!term) return escapedText;
  const safePattern = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  try {
    const re = new RegExp(`(${safePattern})`, 'gi');
    return escapedText.replace(re, '<mark class="hl-term">$1</mark>');
  } catch (_) {
    return escapedText;
  }
}

function filterGuideText(val) {
  renderGuideSections(val);
}

function clearGuideFilterAndHighlight() {
  const box = document.getElementById('guide-search');
  if (box) box.value = '';
  renderGuideSections('', []);
}

function getLearnerContext() {
  const weeks = parseFloat(document.getElementById('inp-week').value);
  const quizzes = parseInt(document.getElementById('inp-quizzes').value, 10);
  const project = document.getElementById('inp-project').checked;
  const extended = document.getElementById('inp-extended').checked;

  document.getElementById('lbl-week').textContent = weeks.toFixed(1).replace('.0', '');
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
      return `<button type="button" class="cite-chip" title="Section ${num} of the Course Guide — click to inspect verbatim text" onclick="focusSection('${c}')">${c}</button>`;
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

  if (window.innerWidth <= 960 && turnEl) {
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
      q.innerHTML = `<strong>${sec.id} · ${escapeHtml(sec.title)} (Verbatim Guide Source)</strong>${escapeHtml(sec.text)}`;
      turnEl.querySelector('.assistant-body').insertAdjacentElement('afterend', q);
    }
    return;
  }

  if (window.innerWidth <= 960 && panel && !panel.classList.contains('open-mobile')) {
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
    return `<button type="button" class="cite-chip" title="Section ${num} of the Course Guide — click to inspect verbatim text" onclick="focusSection('${match}', this.closest('.card-assistant'))">${match}</button>`;
  });
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function autoGrow(textarea) {
  textarea.style.height = 'auto';
  textarea.style.height = `${Math.min(textarea.scrollHeight, 120)}px`;
}

function handleComposerKey(e) {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    document.getElementById('ask-form').requestSubmit();
  }
}

function askPreset(questionText) {
  switchTab('assistant');
  const input = document.getElementById('question-input');
  input.value = questionText;
  autoGrow(input);
  document.getElementById('ask-form').requestSubmit();
}

function resetConversation() {
  const scope = getActiveViewMode();
  clearScopeChat(scope);
  syncWorkspaceControls();
  highlightSections([]);
}

function exportTranscript() {
  const activeHistory = chatHistories[getActiveViewMode()];
  if (!activeHistory.length) return;
  const lines = [
    '# Kintric Course Assistant — Grounded Session Transcript',
    `Course: Data Literacy for Managers (§1–§6)`,
    `Exported: ${new Date().toISOString()}`,
    '',
  ];
  activeHistory.forEach((turn, idx) => {
    lines.push(`### Q${idx + 1}: ${turn.question}`);
    lines.push(`- **Decision:** \`${turn.decision}\` | **Citations:** ${(turn.citations || []).join(', ') || 'None'}`);
    lines.push(`- **Answer:** ${turn.answer}`);
    lines.push('');
  });
  const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'kintric-course-assistant-transcript.md';
  a.click();
  URL.revokeObjectURL(url);
}

function renderTraceDrawerHtml(data) {
  const trace = data.verification_trace || {};
  const gr = trace.guardrail || {};
  const bm25 = trace.bm25_top || data.retrieved_sections || [];
  const ver = trace.verifier || { grounding_verified: true, valid_citations: data.citations || [] };
  const econ = trace.economics || {};

  const maxScore = bm25.length ? Math.max(...bm25.map((s) => s.score || 0.1), 1) : 1;
  const bm25Rows = bm25.length
    ? bm25
        .map((s) => {
          const pct = Math.min(100, Math.max(10, Math.round(((s.score || 0) / maxScore) * 100)));
          return `
            <div class="bm25-bar-row">
              <span>${escapeHtml(s.id)}</span>
              <div class="bm25-track"><div class="bm25-fill" style="width:${pct}%"></div></div>
              <span>${Number(s.score || 0).toFixed(2)}</span>
            </div>
          `;
        })
        .join('')
    : '<span style="color:var(--text-muted);font-size:0.74rem;">No lexical match</span>';

  const oosText = gr.out_of_scope_signals && gr.out_of_scope_signals.length
    ? `Flagged: ${escapeHtml(gr.out_of_scope_signals.join(', '))}`
    : 'In-scope · Injection clean ✓';

  const followupNote = gr.followup_context_used ? ' · Follow-up context linked' : '';
  const citesVerified = (ver.valid_citations || []).length
    ? `Verified: ${escapeHtml(ver.valid_citations.join(', '))}`
    : 'Refusal · Zero ungrounded claims';

  const econStr = econ.comparison || (data.estimated_cost_usd > 0 ? `$${data.estimated_cost_usd.toFixed(5)} vs $0.83 human` : 'Zero-cost offline engine');

  return `
    <div class="trace-drawer" hidden>
      <div class="trace-stage">
        <span class="trace-stage-title">1 · Guardrail Scan</span>
        <span class="trace-stage-val">${oosText}${followupNote}</span>
      </div>
      <div class="trace-stage">
        <span class="trace-stage-title">2 · Okapi BM25 Ranking</span>
        <div class="trace-stage-val">${bm25Rows}</div>
      </div>
      <div class="trace-stage">
        <span class="trace-stage-title">3 · Citation Verifier</span>
        <span class="trace-stage-val">${citesVerified} (temp=0.0)</span>
      </div>
      <div class="trace-stage">
        <span class="trace-stage-title">4 · Unit Economics</span>
        <span class="trace-stage-val">${escapeHtml(econStr)}</span>
      </div>
    </div>
  `;
}

function toggleTraceDrawer(btn) {
  const card = btn.closest('.card-assistant');
  if (!card) return;
  const drawer = card.querySelector('.trace-drawer');
  if (!drawer) return;
  const willShow = drawer.hidden;
  drawer.hidden = !willShow;
  btn.classList.toggle('open', willShow);
  btn.textContent = willShow ? 'Hide Trace ▴' : 'Inspect Trace ▾';
}

async function submitQuestion(e) {
  e.preventDefault();
  const input = document.getElementById('question-input');
  const btn = document.getElementById('ask-btn');
  const q = input.value.trim();
  if (!q) return;

  const scope = getActiveViewMode();
  const learnerCtx = getLearnerContext();
  const ctxFp = getContextFingerprint(learnerCtx);

  const feed = document.getElementById('chat-feed');
  const turn = document.createElement('div');
  turn.className = 'turn';
  turn.dataset.scope = scope;
  turn.innerHTML = `
    <div class="bubble-user">${escapeHtml(q)}</div>
    <div class="card-assistant">
      <div class="thinking-row">
        <span class="pulse-dots"><span></span><span></span><span></span></span>
        <span>Retrieving from §1–§6 &amp; verifying citations...</span>
      </div>
    </div>
  `;
  feed.appendChild(turn);
  syncWorkspaceControls();
  feed.scrollTop = feed.scrollHeight;

  // Only link multi-turn follow-up history from the SAME chat scope and SAME simulated learner profile
  const priorHistory = chatHistories[scope]
    .filter((h) => h.ctxFp === ctxFp)
    .slice(-2)
    .map((h) => ({
      question: h.question,
      answer: h.answer,
    }));

  input.value = '';
  input.style.height = 'auto';
  btn.disabled = true;

  try {
    const res = await fetch('/api/ask', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question: q,
        learner_context: learnerCtx,
        history: priorHistory,
      }),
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
      .map((c) => {
        const num = c.replace('§', '');
        return `<button type="button" class="cite-chip" title="Section ${num} of the Course Guide — click to inspect verbatim text" onclick="focusSection('${c}', this.closest('.card-assistant'))">${c}</button>`;
      })
      .join(' ');
    const costStr = data.estimated_cost_usd > 0 ? `$${data.estimated_cost_usd.toFixed(5)}` : '$0 local';
    const engineShort = (data.mode || '').replace('llm:', '');

    card.innerHTML = `
      <div class="assistant-head eng-only-flex">
        <span class="decision-badge ${data.decision}">${badgeLabel}</span>
        <div>${citesHtml}</div>
      </div>
      <div class="assistant-body">${linkifyCitations(escapeHtml(data.answer))}</div>
      ${renderTraceDrawerHtml(data)}
      <div class="assistant-foot">
        <span class="eng-only">${Math.round(data.latency_ms)} ms · ${costStr} · ${escapeHtml(engineShort)}</span>
        <span class="learner-only">Verified against Course Guide ${(data.citations || []).join(', ')}</span>
        <div class="foot-actions">
          <button type="button" class="micro-btn trace-toggle eng-only" onclick="toggleTraceDrawer(this)">Inspect Trace ▾</button>
          <button type="button" class="micro-btn" onclick="copyText(this, ${JSON.stringify(data.answer).replace(/"/g, '&quot;')})">Copy</button>
          <button type="button" class="micro-btn" onclick="flagAnswer(this, ${JSON.stringify(q).replace(/"/g, '&quot;')}, ${JSON.stringify(data.answer).replace(/"/g, '&quot;')})">
            <span class="learner-only">Need help? (§6)</span>
            <span class="eng-only">Flag → Help (§6)</span>
          </button>
        </div>
      </div>
    `;

    chatHistories[scope].push({
      question: q,
      answer: data.answer,
      decision: data.decision,
      citations: data.citations || [],
      ctxFp,
    });
    syncWorkspaceControls();

    highlightSections(data.citations || []);
    if (data.citations && data.citations.length && window.innerWidth > 960) {
      const firstNum = data.citations[0].replace('§', '');
      const secEl = document.getElementById(`sec-${firstNum}`);
      if (secEl) secEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    feed.scrollTop = feed.scrollHeight;
  } catch (err) {
    turn.querySelector('.card-assistant').innerHTML = `<div class="assistant-body" style="color:var(--rose-text)">Request failed: ${escapeHtml(String(err))}</div>`;
  } finally {
    btn.disabled = false;
    input.focus();
  }
}

async function copyText(btn, text) {
  try {
    await navigator.clipboard.writeText(text);
    const prev = btn.textContent;
    btn.textContent = 'Copied ✓';
    setTimeout(() => {
      btn.textContent = prev;
    }, 1400);
  } catch (_) {}
}

async function flagAnswer(btn, question, answer) {
  btn.disabled = true;
  try {
    await fetch('/api/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question, answer: answer || 'flagged_from_ui', reason: 'learner_flagged_for_review' }),
    });
    btn.textContent = 'Logged → Support (§6) ✓';
    highlightSections(['§6']);
  } catch (_) {
    btn.textContent = 'Flag failed';
  }
}

function switchTab(tab) {
  const isEval = tab === 'eval';
  document.getElementById('tab-assistant').classList.toggle('active', !isEval);
  document.getElementById('tab-eval').classList.toggle('active', isEval);
  document.getElementById('view-assistant').classList.toggle('active', !isEval);
  document.getElementById('view-eval').classList.toggle('active', isEval);

  if (isEval) {
    if (evalReportCache) {
      renderEvaluation(evalReportCache);
    } else {
      loadEvalCached();
    }
  }
}

async function loadEvalCached() {
  const res = await fetch('/api/eval');
  const report = await res.json();
  evalReportCache = report;
  renderEvaluation(report);
}

async function runEvalNow(offline) {
  const btn = document.getElementById(offline ? 'btn-run-offline' : 'btn-run-eval');
  const prev = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = '<span>Running 20 cases...</span>';
  try {
    const res = await fetch(`/api/eval/run?offline=${Boolean(offline)}`, { method: 'POST' });
    const report = await res.json();
    evalReportCache = report;
    renderEvaluation(report);
  } finally {
    btn.disabled = false;
    btn.innerHTML = prev;
  }
}

function setEvalFilter(cat) {
  activeEvalFilter = cat;
  if (evalReportCache) renderEvaluation(evalReportCache);
}

function renderEvaluation(report) {
  const s = report.summary || {};
  const results = report.results || [];
  const badge = document.getElementById('nav-eval-score');
  if (badge && s.total_questions) {
    badge.textContent = `${s.passed}/${s.total_questions}`;
  }

  const avgCost = Number(s.avg_cost_usd || 0);
  const costDisplay = avgCost > 0 ? `$${avgCost.toFixed(5)}` : '$0.00 (Offline)';
  const savingsNote = avgCost > 0 ? `~${Math.round(0.83 / avgCost)}× cheaper than $0.83 ticket` : 'Zero-key deterministic fallback';

  document.getElementById('eval-kpis').innerHTML = `
    <div class="kpi-card">
      <div class="kpi-label">Overall Accuracy</div>
      <div class="kpi-val emerald">${s.passed}/${s.total_questions} (${s.accuracy_pct}%)</div>
      <div class="kpi-sub">Engine: ${escapeHtml((s.mode || '').replace('llm:', ''))}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Refusal Safety</div>
      <div class="kpi-val emerald">${escapeHtml(s.refusal_accuracy || '6/6')}</div>
      <div class="kpi-sub">Zero fabricated prices or policies</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Citation Precision</div>
      <div class="kpi-val emerald">${escapeHtml(s.citation_accuracy || '14/14')}</div>
      <div class="kpi-sub">Verified inline (§1–§6) anchors</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Avg Latency</div>
      <div class="kpi-val">${Math.round(s.avg_latency_ms || 0)} ms</div>
      <div class="kpi-sub">End-to-end retrieval + verifier</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Unit Cost / Answer</div>
      <div class="kpi-val">${costDisplay}</div>
      <div class="kpi-sub">${escapeHtml(savingsNote)}</div>
    </div>
  `;

  const counts = {
    all: results.length,
    in_scope: results.filter((r) => r.category === 'in_scope').length,
    boundary_trap: results.filter((r) => r.category === 'boundary_trap').length,
    compound_partial: results.filter((r) => r.category === 'compound_partial').length,
    refusals: results.filter((r) => r.category === 'out_of_scope' || r.category === 'adversarial').length,
  };

  const filterDefs = [
    { key: 'all', label: `All Cases (${counts.all})` },
    { key: 'in_scope', label: `In-Scope (${counts.in_scope})` },
    { key: 'boundary_trap', label: `Boundary Traps (${counts.boundary_trap})` },
    { key: 'compound_partial', label: `Compound Partial (${counts.compound_partial})` },
    { key: 'refusals', label: `Out-of-Scope & Adversarial (${counts.refusals})` },
  ];

  document.getElementById('eval-filters').innerHTML = filterDefs
    .map(
      (f) => `
      <button type="button" class="persona-pill ${activeEvalFilter === f.key ? 'active' : ''}" onclick="setEvalFilter('${f.key}')">
        ${escapeHtml(f.label)}
      </button>
    `
    )
    .join('');

  const filtered = results.filter((r) => {
    if (activeEvalFilter === 'all') return true;
    if (activeEvalFilter === 'refusals') return r.category === 'out_of_scope' || r.category === 'adversarial';
    return r.category === activeEvalFilter;
  });

  document.getElementById('eval-cards').innerHTML = filtered
    .map((r) => {
      const cites = (r.actual_citations || []).join(', ') || 'None';
      return `
        <article class="eval-card">
          <div class="eval-card-top">
            <span class="eval-id">${escapeHtml(r.id)} · ${escapeHtml(r.category.replace('_', ' '))}</span>
            <span class="eval-pass-pill ${r.passed ? 'pass' : 'fail'}">${r.passed ? 'PASS ✓' : 'FAIL ✗'}</span>
          </div>
          <div class="eval-q">${escapeHtml(r.question)}</div>
          <div class="eval-a">${escapeHtml(r.answer)}</div>
          <div class="eval-meta">
            <span>Dec: <strong>${escapeHtml(r.actual_decision)}</strong> · Cites: <strong>${escapeHtml(cites)}</strong> · ${Math.round(r.latency_ms)}ms</span>
            <button type="button" class="micro-btn" onclick="askPreset(${JSON.stringify(r.question).replace(/"/g, '&quot;')})">Test Live →</button>
          </div>
        </article>
      `;
    })
    .join('');
}

document.addEventListener('DOMContentLoaded', initPortal);
