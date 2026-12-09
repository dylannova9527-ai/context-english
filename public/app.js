const app = {
  state: null,
  health: null,
  view: 'today',
  mode: 'diagnostic',
  busy: false,
  reviewFlipped: false,
  selectedSheet: 0,
  listening: false
};

const viewTitles = {
  today: '今天的训练',
  coach: '示例教练 教练',
  phrases: '语块复习',
  progress: '学习进度',
  sheets: '阶段速查表'
};

const modeLabels = {
  diagnostic: '首次诊断',
  daily: '每日训练',
  'weekly-test': '周测',
  feynman: '费曼讲解'
};

const categoryLabels = { work: '工作', travel: '旅游', daily: '日常' };

function escapeHtml(value = '') {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function formatDate(date = new Date()) {
  return new Intl.DateTimeFormat('zh-CN', {
    month: 'long', day: 'numeric', weekday: 'long'
  }).format(date);
}

function shortTime(iso) {
  if (!iso) return '';
  return new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
}

async function api(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) }
  });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || '请求失败。');
  return body;
}

function toast(message) {
  const element = document.querySelector('#toast');
  element.textContent = message;
  element.classList.add('is-visible');
  window.clearTimeout(toast.timer);
  toast.timer = window.setTimeout(() => element.classList.remove('is-visible'), 2400);
}

function refreshIcons() {
  if (window.lucide) window.lucide.createIcons({ attrs: { 'stroke-width': 1.8 } });
}

function dueCards() {
  const today = new Date().toISOString().slice(0, 10);
  return app.state.phraseCards.filter((card) => card.dueAt <= today);
}

function lastAssessment() {
  return [...app.state.sessions].reverse().find((session) => session.assessment)?.assessment || null;
}

function stageLabel(stage) {
  return { baseline: '基线与启动', survival: '生存沟通', work: '创意工作', integrated: '综合实战' }[stage] || stage;
}

function focusTape() {
  const mix = app.state.profile.focusMix;
  return `
    <div class="focus-tape" aria-label="学习内容比例"><span></span><span></span><span></span></div>
    <div class="focus-legend">
      <span><i></i>工作 ${mix.work}%</span><span><i></i>旅游 ${mix.travel}%</span><span><i></i>日常 ${mix.daily}%</span>
    </div>`;
}

function todayView() {
  const state = app.state;
  const due = dueCards();
  const baseline = state.profile.stage === 'baseline';
  const minutes = state.profile.dailyMinutes;
  const weak = state.weakPoints.slice(0, 3);
  const assessment = lastAssessment();
  const steps = baseline
    ? [
        ['01', '无提示输出', '从 90 秒自我介绍开始', minutes === 12 ? '6 min' : '10 min'],
        ['02', '旅行角色扮演', '完成请求、确认与问题处理', minutes === 12 ? '3 min' : '8 min'],
        ['03', '创意项目表达', '用一句核心创意解释真实项目', minutes === 12 ? '3 min' : '8 min'],
        ['04', '只修主要问题', '阅读示例答案', minutes === 12 ? '—' : '4 min']
      ]
    : [
        ['01', '到期复习', `${due.length} 个语块等待主动回忆`, minutes === 12 ? '3 min' : '5 min'],
        ['02', '场景输入', '先听主旨，再看文本', minutes === 12 ? '—' : '8 min'],
        ['03', '示例教练 角色扮演', '一次只处理一个真实任务', minutes === 12 ? '6 min' : '10 min'],
        ['04', '弱项修复', '只纠正最重要的问题', minutes === 12 ? '3 min' : '7 min']
      ];

  return `
    <div class="view-inner">
      ${focusTape()}
      <div class="today-grid">
        <section class="today-main">
          <p class="section-label">Week ${state.profile.week} · ${stageLabel(state.profile.stage)}</p>
          <h2 class="session-title">${baseline ? '先测出你真正会用的英语' : '完成一个真实沟通任务'}</h2>
          <p class="session-lead">${baseline
            ? '不做单词量猜测，也不先贴等级标签。用一个简短的书面问题开始练习。'
            : '今天不追求学得多，只让一个高频场景从“看得懂”变成“无提示能完成”。'}</p>
          <div class="session-flow">
            ${steps.map((step) => `
              <div class="flow-step"><span>${step[0]}</span><div><strong>${step[1]}</strong><small>${step[2]}</small></div><b>${step[3]}</b></div>
            `).join('')}
          </div>
          <div class="button-row">
            <button class="primary-button" data-action="start-session"><i data-lucide="play"></i>${baseline ? '开始首次诊断' : `开始 ${minutes} 分钟训练`}</button>
            ${due.length ? '<button class="secondary-button" data-view="phrases"><i data-lucide="layers-3"></i>先复习语块</button>' : ''}
          </div>
        </section>
        <aside class="today-rail">
          <div class="rail-block">
            <h3 class="rail-title">本周记录</h3>
            <div class="metric-pair">
              <div><strong>${state.stats.weeklySessions}</strong><small>已完成训练</small></div>
              <div><strong>${due.length}</strong><small>到期语块</small></div>
            </div>
          </div>
          <div class="rail-block">
            <h3 class="rail-title">当前弱项</h3>
            ${weak.length ? `<ul class="weak-list">${weak.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>` : '<p class="empty-note">完成首次诊断后，示例教练 只保留最值得优先修复的弱项。</p>'}
          </div>
          <div class="rail-block">
            <h3 class="rail-title">最近结果</h3>
            <p class="empty-note">${assessment ? `${assessment.total}/100 · ${assessment.taskLevel}<br>任务完成 ${assessment.taskCompletion}/40` : '还没有测试成绩。第一次诊断不会急着评分。'}</p>
          </div>
        </aside>
      </div>
    </div>`;
}

function messageHtml(message) {
  const corrections = message.corrections?.length
    ? `<div class="corrections">${message.corrections.map((item) => `<div class="correction"><strong>${escapeHtml(item.better)}</strong><br>${escapeHtml(item.reason)}</div>`).join('')}</div>`
    : '';
  return `<article class="message ${message.role}">
    <span class="message-meta">${message.role === 'assistant' ? `示例教练 · ${modeLabels[message.mode] || '教练'}` : `You · ${shortTime(message.createdAt)}`}</span>
    <p>${escapeHtml(message.text)}</p>${corrections}
  </article>`;
}

function coachView() {
  const state = app.state;
  const messages = state.chat.messages;
  const assessment = lastAssessment();
  return `
    <div class="coach-layout">
      <section class="chat-workspace">
        <div class="mode-bar">
          <div class="mode-tabs" role="tablist">
            ${Object.entries(modeLabels).map(([key, label]) => `<button class="${app.mode === key ? 'is-active' : ''}" data-mode="${key}" role="tab">${label}</button>`).join('')}
          </div>
          <button class="text-button" data-action="archive-chat">结束并归档对话</button>
        </div>
        <div class="messages" id="messages">
          ${messages.length ? messages.map(messageHtml).join('') : `
            <article class="message assistant">
              <span class="message-meta">示例教练 · 英语教练</span>
              <p>${app.mode === 'diagnostic'
                ? '我们先建立真实起点。我会一次只给一个任务，不会先告诉你答案。点击下方按钮开始。'
                : '选择一个模式，然后直接告诉我你今天想练的场景。'}</p>
              <div class="button-row" style="margin-top:14px"><button class="secondary-button" data-action="start-session"><i data-lucide="play"></i>${app.mode === 'diagnostic' ? '开始首次诊断' : '开始这次训练'}</button></div>
            </article>`}
          ${app.busy ? '<article class="message assistant"><span class="message-meta">示例教练 正在准备下一题</span><span class="typing"><i></i><i></i><i></i></span></article>' : ''}
        </div>
        <form class="composer" id="composer">
          <div class="composer-box">
            <textarea id="messageInput" rows="1" placeholder="用英文回答…" ${app.busy ? 'disabled' : ''}></textarea>
            <button class="primary-button" type="submit" ${app.busy ? 'disabled' : ''}><i data-lucide="send"></i><span>发送</span></button>
          </div>
        </form>
      </section>
      <aside class="coach-rail">
        <p class="section-label">Live context</p>
        <h3 class="rail-title">教练看到的学习状态</h3>
        <div class="status-line"><span>阶段</span><strong>${stageLabel(state.profile.stage)}</strong></div>
        <div class="status-line"><span>训练模式</span><strong>${modeLabels[app.mode]}</strong></div>
        <div class="status-line"><span>到期语块</span><strong>${dueCards().length}</strong></div>
        <div class="status-line"><span>累计训练</span><strong>${state.stats.minutesPracticed} 分钟</strong></div>
        <div class="status-line"><span>最近等级</span><strong>${assessment?.taskLevel || '待诊断'}</strong></div>
        <div class="rail-block">
          <h3 class="rail-title">纠错原则</h3>
          <p class="empty-note">优先处理影响任务、妨碍理解和反复出现的问题。每轮最多三项。</p>
        </div>
      </aside>
    </div>`;
}

function phrasesView() {
  const due = dueCards();
  const card = due[0];
  const upcoming = app.state.phraseCards
    .filter((item) => !card || item.id !== card.id)
    .sort((a, b) => a.dueAt.localeCompare(b.dueAt))
    .slice(0, 12);
  return `
    <div class="view-inner">
      <div class="phrase-layout">
        <section>
          <p class="section-label">Active recall · ${due.length} due</p>
          ${card ? `<div class="review-card">
            <span class="tag ${card.category}">${categoryLabels[card.category]}</span>
            ${app.reviewFlipped
              ? `<div class="review-answer"><strong>${escapeHtml(card.answer)}</strong><p>${escapeHtml(card.example)}</p></div>
                 <div class="rating-row"><button data-rating="again">没想起</button><button data-rating="hard">勉强想起</button><button data-rating="good">自然说出</button></div>`
              : `<p class="review-prompt">${escapeHtml(card.prompt)}</p><button class="primary-button" data-action="flip-card"><i data-lucide="rotate-cw"></i>显示答案</button>`}
          </div>` : `<div class="review-card"><p class="review-prompt">今天的到期语块已经完成。</p><button class="secondary-button" data-view="coach"><i data-lucide="messages-square"></i>去真实场景里使用</button></div>`}
        </section>
        <section>
          <p class="section-label">Phrase bank · ${app.state.phraseCards.length}</p>
          <h2 class="panel-heading">接下来复习</h2>
          <div class="phrase-list">
            ${upcoming.map((item) => `<div class="phrase-item">
              <span class="tag ${item.category}">${categoryLabels[item.category]}</span>
              <div><strong>${escapeHtml(item.answer)}</strong><small>${escapeHtml(item.prompt)}</small></div>
              <time>${item.dueAt}</time>
            </div>`).join('') || '<p class="empty-note">此演示只包含示例语块。</p>'}
          </div>
        </section>
      </div>
    </div>`;
}

function progressView() {
  const names = {
    selfIntroduction: '90 秒自我介绍',
    travelRoleplay: '旅游角色扮演',
    projectIntroduction: '创意项目介绍',
    workEmail: '工作邮件',
    listeningRetell: '听力复述'
  };
  const width = { L0: 4, L1: 34, L2: 67, L3: 100 };
  const assessment = lastAssessment();
  return `
    <div class="view-inner">
      ${focusTape()}
      <div class="progress-grid">
        <section class="progress-panel">
          <p class="section-label">Task mastery</p>
          <h2 class="panel-heading">真实任务掌握度</h2>
          ${Object.entries(app.state.taskLevels).map(([key, level]) => `<div class="task-row">
            <span>${names[key] || key}</span><div class="level-track"><span style="width:${width[level]}%"></span></div><b>${level}</b>
          </div>`).join('')}
          <p class="empty-note" style="margin-top:18px">L0 不会 · L1 有提示完成 · L2 无提示完成 · L3 新场景灵活运用</p>
        </section>
        <section class="progress-panel">
          <p class="section-label">Evidence</p>
          <h2 class="panel-heading">可验证记录</h2>
          <div class="stat-stack">
            <div class="stat-block"><strong>${app.state.stats.sessionsCompleted}</strong><small>完成的训练</small></div>
            <div class="stat-block"><strong>${app.state.stats.minutesPracticed}</strong><small>累计训练分钟</small></div>
            <div class="stat-block"><strong>${app.state.stats.phrasesMastered}</strong><small>进入长期复习的语块</small></div>
            <div class="stat-block"><strong>${assessment?.total ?? '—'}</strong><small>最近测试分数</small></div>
          </div>
        </section>
      </div>
    </div>`;
}

function sheetsView() {
  const sheets = app.state.cheatSheets;
  const selected = sheets[app.selectedSheet];
  return `
    <div class="view-inner">
      <div class="button-row" style="margin-bottom:22px">
        <button class="primary-button" data-action="generate-sheet" ${app.busy ? 'disabled' : ''}><i data-lucide="file-plus-2"></i>${app.busy ? '示例教练 正在整理' : '生成本周速查表'}</button>
        <span class="empty-note">只根据已完成训练、常用语块和当前弱项生成</span>
      </div>
      <div class="sheet-layout">
        <aside class="sheet-index">
          ${sheets.map((sheet, index) => `<button class="${index === app.selectedSheet ? 'is-active' : ''}" data-sheet="${index}">第 ${sheet.week} 周<br><small>${new Date(sheet.createdAt).toLocaleDateString('zh-CN')}</small></button>`).join('') || '<p class="empty-note">还没有速查表</p>'}
        </aside>
        <section class="sheet-paper">
          ${selected ? `<pre>${escapeHtml(selected.content)}</pre>` : `<div class="sheet-empty"><div><i data-lucide="notebook-tabs"></i><p>完成一轮训练后，让 示例教练 把成果压缩成一页。</p></div></div>`}
        </section>
      </div>
    </div>`;
}

function render() {
  if (!app.state) return;
  document.querySelector('#viewTitle').textContent = viewTitles[app.view];
  document.querySelector('#dateLabel').textContent = `${formatDate()} · Week ${app.state.profile.week}`;
  document.querySelector('#dueBadge').textContent = dueCards().length;
  document.querySelectorAll('[data-view]').forEach((button) => button.classList.toggle('is-active', button.dataset.view === app.view));
  document.querySelectorAll('[data-minutes]').forEach((button) => button.classList.toggle('is-active', Number(button.dataset.minutes) === app.state.profile.dailyMinutes));

  const views = { today: todayView, coach: coachView, phrases: phrasesView, progress: progressView, sheets: sheetsView };
  document.querySelector('#view').innerHTML = views[app.view]();
  renderConnection();
  refreshIcons();
  if (app.view === 'coach') {
    const messages = document.querySelector('#messages');
    messages?.scrollTo({ top: messages.scrollHeight, behavior: 'smooth' });
  }
}

function renderConnection() {
  if (!app.health) return;
  const dot = document.querySelector('#connectionDot');
  const label = document.querySelector('#connectionLabel');
  dot.classList.toggle('is-online', app.health.coach.available);
  dot.classList.toggle('is-offline', !app.health.coach.available);
  label.textContent = app.health.coach.available ? '离线演示' : '演示不可用';
}

async function load() {
  const [state, health] = await Promise.all([api('/api/state'), api('/api/health')]);
  app.state = state;
  app.health = health;
  app.mode = state.chat.lastMode || (state.profile.stage === 'baseline' ? 'diagnostic' : 'daily');
  render();
}

function navigate(view) {
  app.view = view;
  render();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

async function setMinutes(minutes) {
  app.state = await api('/api/preferences', { method: 'PUT', body: JSON.stringify({ dailyMinutes: minutes }) });
  render();
}

async function sendCoachMessage(message) {
  if (!message || app.busy) return;
  if (!app.health?.coach.available) {
    toast('无法连接本地演示服务。');
    return;
  }
  app.busy = true;
  app.state.chat.messages.push({ role: 'user', text: message, mode: app.mode, createdAt: new Date().toISOString() });
  render();
  try {
    const response = await api('/api/coach', {
      method: 'POST',
      body: JSON.stringify({ message, mode: app.mode, minutes: app.state.profile.dailyMinutes })
    });
    app.state = response.state;
  } catch (error) {
    toast(error.message);
    app.state = await api('/api/state');
  } finally {
    app.busy = false;
    render();
  }
}

function startSession() {
  app.view = 'coach';
  if (app.state.profile.stage === 'baseline') app.mode = 'diagnostic';
  render();
  const prompts = {
    diagnostic: '开始首次诊断。请从第一项开始，一次只给我一个任务。',
    daily: `开始今天的 ${app.state.profile.dailyMinutes} 分钟训练。先检查到期语块，再给我一个真实场景。`,
    'weekly-test': '开始本周盲测。第一次作答前不要给提示。',
    feynman: '开始费曼训练。请先让我选择一个最近容易混淆的表达。'
  };
  sendCoachMessage(prompts[app.mode]);
}

async function reviewCard(rating) {
  const card = dueCards()[0];
  if (!card) return;
  const response = await api('/api/phrases/review', {
    method: 'POST', body: JSON.stringify({ cardId: card.id, rating })
  });
  Object.assign(app.state.stats, response.stats);
  const index = app.state.phraseCards.findIndex((item) => item.id === card.id);
  app.state.phraseCards[index] = response.card;
  app.reviewFlipped = false;
  render();
}

async function generateSheet() {
  if (app.busy) return;
  app.busy = true;
  render();
  try {
    const response = await api('/api/cheatsheet', { method: 'POST', body: '{}' });
    app.state = response.state;
    app.selectedSheet = 0;
    toast('本周速查表已生成。');
  } catch (error) {
    toast(error.message);
  } finally {
    app.busy = false;
    render();
  }
}


document.addEventListener('click', async (event) => {
  const viewButton = event.target.closest('[data-view]');
  if (viewButton) {
    navigate(viewButton.dataset.view);
    return;
  }
  const minutesButton = event.target.closest('[data-minutes]');
  if (minutesButton) {
    await setMinutes(Number(minutesButton.dataset.minutes));
    return;
  }
  const modeButton = event.target.closest('[data-mode]');
  if (modeButton) {
    app.mode = modeButton.dataset.mode;
    app.state.chat.lastMode = app.mode;
    render();
    return;
  }
  const ratingButton = event.target.closest('[data-rating]');
  if (ratingButton) {
    await reviewCard(ratingButton.dataset.rating);
    return;
  }
  const sheetButton = event.target.closest('[data-sheet]');
  if (sheetButton) {
    app.selectedSheet = Number(sheetButton.dataset.sheet);
    render();
    return;
  }
  const action = event.target.closest('[data-action]')?.dataset.action;
  if (action === 'start-session') startSession();
  if (action === 'flip-card') { app.reviewFlipped = true; render(); }
  if (action === 'generate-sheet') generateSheet();
  if (action === 'archive-chat') {
    if (!window.confirm('结束当前对话并归档学习记录？')) return;
    app.state = await api('/api/chat/archive', { method: 'POST', body: '{}' });
    render();
  }
});

document.addEventListener('submit', (event) => {
  if (event.target.id !== 'composer') return;
  event.preventDefault();
  const input = document.querySelector('#messageInput');
  const message = input.value.trim();
  if (message) sendCoachMessage(message);
});

document.addEventListener('keydown', (event) => {
  if (event.target.id === 'messageInput' && event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    event.target.form.requestSubmit();
  }
});

document.querySelector('#refreshButton').addEventListener('click', async () => {
  await load();
  toast('学习记录已刷新。');
});

load().catch((error) => {
  document.querySelector('#view').innerHTML = `<div class="view-inner"><div class="progress-panel"><h2>应用没有启动完整</h2><p>${escapeHtml(error.message)}</p></div></div>`;
});
