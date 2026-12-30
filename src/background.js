import { renewToken } from './auth.js';
import { GITHUB_CLIENT_ID } from './config.js';
import { GitHub } from './github.js';
import { commitMessage, indexEntry, rootReadme, solutionFiles } from './paths.js';

const BATCH = 25;
const MAX_CODE = 200_000;
// Bump when the files written per problem change, so a re-sync rewrites older problems once.
const FORMAT = 1;
let flushing = null;
let renewing = null;
const RENEW_EARLY = 5 * 60 * 1000;
let remoteIndexMerged = false;

const get = keys => chrome.storage.local.get(keys);
const set = values => chrome.storage.local.set(values);

async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

const shortText = (v, max = 500) => typeof v === 'string' && v.length <= max;

function validItem(i) {
  const accepted = i?.accepted ?? [];
  return i && typeof i.key === 'string' && /^\d{1,10}$/.test(i.key)
    && typeof i.code === 'string' && i.code.length > 0 && i.code.length <= MAX_CODE
    && shortText(i.title) && /^[a-z0-9-]{1,120}$/.test(i.slug || '')
    && typeof i.statement === 'string' && i.statement.length <= MAX_CODE
    && Array.isArray(i.topics) && i.topics.length <= 30 && i.topics.every(t => shortText(t, 100))
    && Array.isArray(accepted) && accepted.length <= 10
    && accepted.every(a => typeof a?.code === 'string' && a.code.length <= MAX_CODE);
}

const itemHash = item => sha256([FORMAT, item.code, ...(item.accepted || []).map(a => a.code)].join('\u0000'));

async function enqueue(items, tabId) {
  let { queue = [], synced = {} } = await get(['queue', 'synced']);
  let added = 0;
  for (const item of items.filter(validItem)) {
    const hash = await itemHash(item);
    if (synced[item.key]?.hash === hash) continue;
    if (queue.some(q => q.item.key === item.key && q.hash === hash)) continue;
    queue = queue.filter(q => q.item.key !== item.key);
    queue.push({ item, hash, tabId: tabId ?? null });
    added++;
  }
  await set({ queue });
  await badge();
  return added;
}

// A refresh token is single-use, so only one renewal may run at a time.
function freshConfig(force = false) {
  if (!renewing) {
    renewing = (async () => {
      const { config: c } = await get('config');
      if (c?.auth !== 'oauth' || !c.refreshToken) return c;
      if (!force && (!c.expiresAt || c.expiresAt - Date.now() > RENEW_EARLY)) return c;
      const next = { ...c, ...(await renewToken(GITHUB_CLIENT_ID, c.refreshToken)) };
      await set({ config: next });
      return next;
    })().finally(() => { renewing = null; });
  }
  return renewing;
}

async function config() {
  const c = await freshConfig();
  if (!c?.token || !c?.owner || !c?.repo) throw new Error('Sign in with GitHub and choose a repository in GreenTick settings.');
  return new GitHub(c);
}

async function mergeRemoteIndex(gh) {
  if (remoteIndexMerged) return;
  const text = await gh.readText('index.json');
  if (text) {
    const remote = JSON.parse(text);
    const { index = {} } = await get('index');
    await set({ index: { ...remote, ...index } });
  }
  remoteIndexMerged = true;
}

function notify(tabId, msg) {
  if (tabId != null) chrome.tabs.sendMessage(tabId, msg).catch(() => {});
}

async function flushOnce() {
  const { queue: pending = [] } = await get('queue');
  if (!pending.length) return;
  const gh = await config();
  await mergeRemoteIndex(gh);
  for (;;) {
    const { queue = [], synced = {}, index = {} } = await get(['queue', 'synced', 'index']);
    if (!queue.length) break;
    const batch = queue.slice(0, BATCH);
    const items = batch.map(b => b.item);
    const nextIndex = { ...index };
    for (const item of items) nextIndex[item.key] = indexEntry(item);
    const files = items.flatMap(solutionFiles);
    files.push({ path: 'README.md', content: rootReadme(nextIndex, chrome.runtime.getManifest().homepage_url) });
    files.push({ path: 'index.json', content: `${JSON.stringify(nextIndex, null, 2)}\n` });
    const updated = new Set(items.filter(i => synced[i.key]).map(i => i.key));
    await gh.commitFiles(files, commitMessage(items, { updated }), { authorDate: items.length === 1 ? items[0].acceptedAt : undefined });

    const now = new Date().toISOString();
    for (const b of batch) synced[b.item.key] = { hash: b.hash, dir: nextIndex[b.item.key].dir, at: now, v: FORMAT };
    const { queue: latest = [] } = await get('queue');
    const done = new Set(batch.map(b => `${b.item.key}:${b.hash}`));
    await set({
      queue: latest.filter(q => !done.has(`${q.item.key}:${q.hash}`)),
      synced,
      index: nextIndex,
      lastSync: now,
      lastError: null,
    });
    for (const b of batch) notify(b.tabId, { type: 'synced', title: b.item.title });
  }
}

// GitHub can reject a token before its stated expiry; renew once and try again.
async function flushRenewing() {
  try {
    await flushOnce();
  } catch (e) {
    const { config: c } = await get('config');
    if (e.status !== 401 || c?.auth !== 'oauth' || !c.refreshToken) throw e;
    await freshConfig(true);
    await flushOnce();
  }
}

function flush() {
  if (!flushing) {
    flushing = flushRenewing()
      .catch(async e => {
        await set({ lastError: { message: e.message, at: new Date().toISOString() } });
        const { queue = [] } = await get('queue');
        for (const tabId of new Set(queue.map(q => q.tabId))) notify(tabId, { type: 'sync-error', error: e.message });
      })
      .finally(async () => {
        flushing = null;
        await badge();
      });
  }
  return flushing;
}

async function badge() {
  const { queue = [], lastError } = await get(['queue', 'lastError']);
  const text = lastError ? '!' : queue.length ? String(queue.length) : '';
  await chrome.action.setBadgeBackgroundColor({ color: lastError ? '#cf222e' : '#1f883d' });
  await chrome.action.setBadgeText({ text });
}

async function status() {
  const { config: c, queue = [], synced = {}, lastError = null, lastSync = null } =
    await get(['config', 'queue', 'synced', 'lastError', 'lastSync']);
  return {
    configured: Boolean(c?.token && c?.owner && c?.repo),
    repo: c?.owner && c?.repo ? `${c.owner}/${c.repo}` : null,
    branch: c?.branch || 'main',
    synced: Object.keys(synced).length,
    queued: queue.length,
    lastError,
    lastSync,
  };
}

async function handle(msg, sender) {
  switch (msg?.type) {
    case 'enqueue': {
      const queued = await enqueue(Array.isArray(msg.items) ? msg.items : [], sender.tab?.id);
      flush();
      return { ok: true, queued };
    }
    case 'inject':
      await injectInto(msg.tabId);
      return { ok: true };
    case 'status':
      return { ok: true, ...(await status()) };
    case 'flush':
      await set({ lastError: null });
      await flush();
      return { ok: true, ...(await status()) };
    default:
      return { ok: false, error: 'Unknown message' };
  }
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.id !== chrome.runtime.id) return false;
  handle(msg, sender).then(reply, e => reply({ ok: false, error: e.message }));
  return true;
});

// Open takeUforward tabs keep the old (disconnected) content script after an install or update.
async function injectIntoOpenTabs() {
  const tabs = await chrome.tabs.query({ url: 'https://takeuforward.org/*' });
  await Promise.all(tabs.map(tab => injectInto(tab.id).catch(() => {})));
}

function injectInto(tabId) {
  return chrome.scripting.executeScript({ target: { tabId }, files: ['src/markdown.js', 'src/content.js'] });
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create('flush', { periodInMinutes: 5 });
  injectIntoOpenTabs();
  flush();
});
chrome.runtime.onStartup.addListener(() => chrome.alarms.create('flush', { periodInMinutes: 5 }));
chrome.alarms.onAlarm.addListener(a => {
  if (a.name === 'flush') flush();
});

chrome.storage.onChanged.addListener(changes => {
  if (changes.config) remoteIndexMerged = false;
});
