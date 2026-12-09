import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { once } from 'node:events';

test('offline practice flow works on a fresh profile', { timeout: 12000 }, async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'context-english-test-'));
  const stateFile = path.join(dir, 'state.json');
  const child = spawn(process.execPath, ['server.js'], {
    env: { ...process.env, PORT: '0', COACH_STATE_PATH: stateFile },
    stdio: ['ignore', 'pipe', 'inherit'],
    windowsHide: true
  });
  try {
    const [chunk] = await once(child.stdout, 'data');
    const base = chunk.toString().match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
    assert.ok(base);
    const call = (route, data, method = 'POST') => data === undefined
      ? fetch(base + route)
      : fetch(base + route, {method, headers: {'Content-Type':'application/json'}, body: JSON.stringify(data)});
    const json = async (...args) => {
      const response = await call(...args);
      assert.equal(response.status, 200);
      return response.json();
    };
    assert.match(await (await call('/')).text(), /Context English/);
    assert.equal((await call('/app.js')).status, 200);
    assert.equal((await call('/styles.css')).status, 200);
    assert.equal((await call('/README.md')).status, 404);
    assert.equal((await json('/api/health')).coach.mode, 'scripted');
    let state = await json('/api/state');
    assert.equal(state.profile.name, 'Learner');
    assert.equal(state.phraseCards.length, 2);
    const pref = await json('/api/preferences', {dailyMinutes:30}, 'PUT');
    assert.equal(pref.profile.dailyMinutes, 30);
    const practice = await json('/api/coach', {message:'Sample', mode:'daily', minutes:12});
    assert.match(practice.result.reply, /what time should we meet/);
    assert.equal(practice.state.chat.messages.length, 2);
    const review = await json('/api/phrases/review', {cardId:'demo-work', rating:'good'});
    assert.equal(review.card.reviews, 1);
    const sheet = await json('/api/cheatsheet', {});
    assert.match(sheet.sheet.content, /Just to confirm/);
    const archive = await json('/api/chat/archive', {});
    assert.equal(archive.chat.messages.length, 0);
    state = JSON.parse(await readFile(stateFile, 'utf8'));
    assert.equal(state.sessions.at(-1).mode, 'chat-archive');
  } finally {
    if (child.exitCode === null) {
      const done = once(child, 'exit');
      child.kill();
      await done;
    }
    // Delete only the directory created by mkdtemp, which holds this test's state file.
    await rm(stateFile, { force: true });
    await import('node:fs/promises').then(({ rmdir }) => rmdir(dir));
  }
});