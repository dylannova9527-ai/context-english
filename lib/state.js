import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const STATE_PATH = process.env.COACH_STATE_PATH
  ? path.resolve(process.env.COACH_STATE_PATH)
  : path.join(ROOT, 'data', 'state.json');
const DATA_DIR = path.dirname(STATE_PATH);
const DEFAULT_PATH = path.join(ROOT, 'config', 'default-state.json');

export function localDate(date = new Date()) {
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 10);
}

function addDays(dateString, days) {
  const date = new Date(`${dateString}T12:00:00`);
  date.setDate(date.getDate() + days);
  return localDate(date);
}

async function ensureStateFile() {
  await mkdir(DATA_DIR, { recursive: true });
  try {
    await readFile(STATE_PATH, 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    const seed = JSON.parse(await readFile(DEFAULT_PATH, 'utf8'));
    const today = localDate();
    seed.phraseCards = seed.phraseCards.map((card) => ({ ...card, dueAt: today }));
    await saveState(seed);
  }
}

export async function loadState() {
  await ensureStateFile();
  return JSON.parse(await readFile(STATE_PATH, 'utf8'));
}

export async function saveState(state) {
  await mkdir(DATA_DIR, { recursive: true });
  const tempPath = path.join(DATA_DIR, `state.${process.pid}.${Date.now()}.tmp`);
  await writeFile(tempPath, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
  await rename(tempPath, STATE_PATH);
  return state;
}

export function dueCards(state, today = localDate()) {
  return state.phraseCards.filter((card) => card.dueAt <= today);
}

export function reviewPhrase(state, cardId, rating, today = localDate()) {
  const card = state.phraseCards.find((item) => item.id === cardId);
  if (!card) throw new Error('找不到这张语块卡。');

  const previous = Number(card.interval || 0);
  const intervals = {
    again: 1,
    hard: previous === 0 ? 2 : Math.max(2, Math.ceil(previous * 1.5)),
    good: previous === 0 ? 3 : Math.max(3, Math.ceil(previous * 2.3))
  };
  if (!Object.hasOwn(intervals, rating)) throw new Error('无效的复习结果。');

  card.interval = Math.min(intervals[rating], 60);
  card.dueAt = addDays(today, card.interval);
  card.reviews = Number(card.reviews || 0) + 1;
  card.lastRating = rating;
  card.lastReviewedAt = today;
  card.mastery = card.interval >= 14 ? 'mastered' : 'learning';

  state.stats.phrasesMastered = state.phraseCards.filter((item) => item.mastery === 'mastered').length;
  return card;
}

function phraseId(answer) {
  return `codex-${crypto.createHash('sha1').update(answer.toLowerCase()).digest('hex').slice(0, 10)}`;
}

export function appendUserMessage(state, text, mode) {
  state.chat.messages.push({
    id: crypto.randomUUID(),
    role: 'user',
    text,
    mode,
    createdAt: new Date().toISOString()
  });
  state.chat.messages = state.chat.messages.slice(-80);
  state.chat.lastMode = mode;
}

export function applyCoachResult(state, result, threadId, requestedMinutes = 30) {
  if (threadId) state.chat.threadId = threadId;
  state.chat.lastMode = result.mode;
  state.chat.messages.push({
    id: crypto.randomUUID(),
    role: 'assistant',
    text: result.reply,
    mode: result.mode,
    corrections: result.corrections,
    assessment: result.assessment,
    createdAt: new Date().toISOString()
  });
  state.chat.messages = state.chat.messages.slice(-80);

  const known = new Set(state.phraseCards.map((card) => card.answer.trim().toLowerCase()));
  for (const phrase of result.phraseCards) {
    const key = phrase.answer.trim().toLowerCase();
    if (!key || known.has(key)) continue;
    state.phraseCards.push({
      id: phraseId(phrase.answer),
      ...phrase,
      source: 'practice',
      dueAt: localDate(),
      interval: 0,
      reviews: 0,
      mastery: 'learning'
    });
    known.add(key);
  }

  const mergedWeakPoints = [...result.weakPoints, ...state.weakPoints]
    .map((item) => item.trim())
    .filter(Boolean);
  state.weakPoints = [...new Set(mergedWeakPoints)].slice(0, 5);

  if (result.assessment && result.assessedTask && result.assessedTask in state.taskLevels) {
    state.taskLevels[result.assessedTask] = result.assessment.taskLevel;
  }
  if (result.profileUpdate) {
    state.profile.stage = result.profileUpdate.stage;
    state.profile.route = result.profileUpdate.route;
  }

  if (result.sessionComplete) {
    const today = localDate();
    state.sessions.push({
      id: crypto.randomUUID(),
      date: today,
      mode: result.mode,
      minutes: requestedMinutes,
      assessment: result.assessment,
      weakPoints: result.weakPoints
    });
    state.stats.sessionsCompleted += 1;
    state.stats.minutesPracticed += requestedMinutes;
    state.stats.lastPracticeDate = today;
    state.stats.weeklySessions += 1;
  }

  return state;
}

export function updatePreferences(state, input) {
  if ([12, 30].includes(input.dailyMinutes)) state.profile.dailyMinutes = input.dailyMinutes;
  if (typeof input.name === 'string' && input.name.trim()) state.profile.name = input.name.trim().slice(0, 40);
  return state;
}

export function archiveConversation(state) {
  if (state.chat.messages.length) {
    state.sessions.push({
      id: crypto.randomUUID(),
      date: localDate(),
      mode: 'chat-archive',
      messages: state.chat.messages,
      threadId: state.chat.threadId
    });
  }
  state.chat = { threadId: null, messages: [], lastMode: 'diagnostic' };
  return state;
}

export function buildCheatSheet(state) {
  const mastered = state.phraseCards
    .filter((card) => card.mastery === 'mastered' || card.reviews > 0)
    .sort((a, b) => b.reviews - a.reviews)
    .slice(0, 12);
  const latestAssessment = [...state.sessions].reverse().find((session) => session.assessment)?.assessment;
  const lines = [
    `# 第 ${state.profile.week} 周英语速查表`,
    '',
    `生成日期：${localDate()}`,
    `当前阶段：${state.profile.stage}`,
    latestAssessment ? `最近成绩：${latestAssessment.total}/100 (${latestAssessment.taskLevel})` : '最近成绩：尚未完成测试',
    '',
    '## 最常用语块',
    ...(mastered.length ? mastered.map((card) => `- ${card.answer} — ${card.prompt}`) : ['- 完成首次训练后生成']),
    '',
    '## 当前弱项',
    ...(state.weakPoints.length ? state.weakPoints.slice(0, 3).map((item) => `- ${item}`) : ['- 尚未完成诊断']),
    '',
    '## 下一步',
    state.chat.messages.length ? '- 继续当前示例练习' : '- 开始首次诊断'
  ];
  return lines.join('\n');
}

export { ROOT, STATE_PATH };
