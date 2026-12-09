import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  appendUserMessage,
  applyCoachResult,
  archiveConversation,
  buildCheatSheet,
  dueCards,
  loadState,
  reviewPhrase,
  saveState,
  updatePreferences
} from './lib/state.js';


const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(ROOT, 'public');
const PORT = Number(process.env.PORT || 4317);

const mime = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2'
};

function json(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(body));
}

async function bodyJson(request) {
  let raw = '';
  for await (const chunk of request) {
    raw += chunk;
    if (raw.length > 1_000_000) throw new Error('请求内容过大。');
  }
  return raw ? JSON.parse(raw) : {};
}

async function api(request, response, url) {
  if (request.method === 'GET' && url.pathname === '/api/health') {
    const state = await loadState();
    json(response, 200, { ok: true, coach: { available: true, mode: 'scripted' }, dueCount: dueCards(state).length, version: '0.1.0' });
    return true;
  }

  if (request.method === 'GET' && url.pathname === '/api/state') {
    json(response, 200, await loadState());
    return true;
  }

  if (request.method === 'PUT' && url.pathname === '/api/preferences') {
    const state = await loadState();
    const updated = updatePreferences(state, await bodyJson(request));
    await saveState(updated);
    json(response, 200, updated);
    return true;
  }

  if (request.method === 'POST' && url.pathname === '/api/phrases/review') {
    const input = await bodyJson(request);
    const state = await loadState();
    const card = reviewPhrase(state, input.cardId, input.rating);
    await saveState(state);
    json(response, 200, { card, dueCount: dueCards(state).length, stats: state.stats });
    return true;
  }

  if (request.method === 'POST' && url.pathname === '/api/coach') {
    const input = await bodyJson(request);
    const message = String(input.message || '').trim();
    const mode = ['diagnostic', 'daily', 'weekly-test', 'feynman'].includes(input.mode) ? input.mode : 'daily';
    const minutes = [12, 30].includes(Number(input.minutes)) ? Number(input.minutes) : 30;
    if (!message) {
      json(response, 400, { error: '请输入内容。' });
      return true;
    }
    if (message.length > 4000) {
      json(response, 400, { error: '单条消息请控制在 4000 字以内。' });
      return true;
    }

    const state = await loadState();
    appendUserMessage(state, message, mode);
    await saveState(state);
    const examples = {
      diagnostic: '练习：用一句英文介绍自己。示例：Hi, I’m Alex. I enjoy taking photos.',
      daily: '练习：用一句英文确认会议时间。示例：Just to confirm, what time should we meet?',
      'weekly-test': '练习：试着用英文询问车站的位置。示例：Could you tell me where the station is?',
      feynman: '练习：用简单英文解释你熟悉的一项工作。示例：I draw sketches to show my ideas.'
    };
    const threadId = null;
    const result = { mode, reply: examples[mode], corrections: [], phraseCards: [], weakPoints: [], sessionComplete: false };
    applyCoachResult(state, result, threadId, minutes);
    await saveState(state);
    json(response, 200, { result, threadId, state });
    return true;
  }

  if (request.method === 'POST' && url.pathname === '/api/chat/archive') {
    const state = await loadState();
    archiveConversation(state);
    await saveState(state);
    json(response, 200, state);
    return true;
  }

  if (request.method === 'POST' && url.pathname === '/api/cheatsheet') {
    const state = await loadState();
    const content = buildCheatSheet(state);
    const sheet = { id: `week-${state.profile.week}-${Date.now()}`, week: state.profile.week, createdAt: new Date().toISOString(), content };
    state.cheatSheets.unshift(sheet);
    await saveState(state);
    json(response, 200, { sheet, state });
    return true;
  }

  return false;
}

async function staticFile(request, response, url) {
  const routes = new Map([['/', 'index.html'], ['/app.js', 'app.js'], ['/styles.css', 'styles.css']]);
  const relative = routes.get(url.pathname);
  if (!relative) {
    json(response, 404, { error: 'Not found.' });
    return;
  }
  const target = path.join(PUBLIC_DIR, relative);
  try {
    const content = await readFile(target);
    response.writeHead(200, {
      'Content-Type': mime[path.extname(target)] || 'application/octet-stream',
      'Cache-Control': 'no-cache'
    });
    response.end(content);
  } catch (error) {
    if (error.code === 'ENOENT') {
      json(response, 404, { error: '页面不存在。' });
      return;
    }
    throw error;
  }
}

const server = http.createServer(async (request, response) => {
  const origin = 'http://127.0.0.1:' + server.address().port;
  if (request.headers.host !== new URL(origin).host ||
      (request.headers.origin && request.headers.origin !== origin)) {
    json(response, 403, { error: 'Use the local URL shown in the console.' });
    return;
  }
  if (!request.url?.startsWith('/') || request.url.startsWith('//')) {
    json(response, 400, { error: 'Invalid request URL.' });
    return;
  }
  const url = new URL(request.url, origin);
  try {
    if (url.pathname.startsWith('/api/')) {
      const handled = await api(request, response, url);
      if (!handled) json(response, 404, { error: '接口不存在。' });
      return;
    }
    await staticFile(request, response, url);
  } catch (error) {
    console.error(error);
    json(response, 500, { error: error.message || '服务器出错。' });
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Context English running at http://127.0.0.1:${server.address().port}`);
});
