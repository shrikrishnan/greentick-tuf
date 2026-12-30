// Isolated-world content script: reads takeUforward's API with your session and hands accepted
// solutions to the service worker. Code is always re-read from the server, never taken from page messages.
(() => {
  // A copy left in the page after the extension was reloaded has no runtime; the new copy takes over.
  if (!globalThis.chrome?.runtime?.id) return;
  // The service worker re-injects this file after an update; skip if a live copy already runs here.
  if (globalThis.__tufHubAlive?.()) return;
  const alive = () => Boolean(globalThis.chrome?.runtime?.id) && globalThis.__tufHubAlive === alive;
  globalThis.__tufHubAlive = alive;

  const API = 'https://backend-go.takeuforward.org/api';
  const SLUG = /^[a-z0-9-]{1,120}$/;
  const SUBMISSION_ID = /^[A-Za-z0-9_-]{1,64}$/;
  const MAX_ACCEPTED = 10;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const { htmlToMarkdown } = globalThis.TufHubMarkdown;
  const isAccepted = s => String(s?.status || '').toLowerCase() === 'accepted';

  async function getJson(path, params = {}) {
    const url = new URL(API + path);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
    const r = await fetch(url, { credentials: 'include', headers: { accept: 'application/json' } });
    if (!r.ok) {
      const e = new Error(`takeUforward ${r.status} for ${url.pathname}`);
      e.status = r.status;
      throw e;
    }
    return r.json();
  }

  const problem = slug => getJson(`/v3/plus/problem/${encodeURIComponent(slug)}`).then(r => r.data);

  // The problem endpoint hides difficulty for free accounts; the catalog search has it.
  async function catalogEntry(p) {
    try {
      const r = await getJson(`/v2/syllabus/problems/${encodeURIComponent(p.problem_type || 'dsa')}`, { search: p.problem_name, page: 1, limit: 20 });
      return (r.data?.problems || []).find(x => x.problem_slug === p.problem_slug) || null;
    } catch {
      return null;
    }
  }

  async function submissions(problemId) {
    const all = [];
    for (let page = 1; page <= 20; page++) {
      const r = await getJson('/v2/plus/judge/submissions', { problem_id: problemId, page });
      all.push(...(r.data?.submissions || []));
      if (page >= (r.data?.total_pages ?? 1)) break;
    }
    return all;
  }

  const codeOf = id => getJson('/v2/plus/judge/submissions/code', { submission_id: id }).then(r => String(r.data?.code || ''));

  function statementOf(p) {
    const parts = [htmlToMarkdown(p.problem_statement)];
    (p.examples || []).forEach((e, i) => {
      const text = htmlToMarkdown(e?.content);
      if (text) parts.push(`### Example ${i + 1}\n\n${text}`);
    });
    const constraints = htmlToMarkdown(p.constraints);
    if (constraints) parts.push(`### Constraints\n\n${constraints}`);
    return parts.filter(Boolean).join('\n\n');
  }

  // `preferId` = the submission that just got its verdict; otherwise the newest accepted one.
  async function buildItem(slug, preferId = null) {
    const p = await problem(slug);
    if (!p?.problem_id) throw new Error('Problem not found on takeUforward.');
    const subs = await submissions(p.problem_id);
    const accepted = subs.filter(isAccepted).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
    if (!accepted.length) throw new Error('No accepted submission for this problem yet.');
    const main = accepted.find(s => s.submission_id === preferId) || accepted[0];
    const kept = [main, ...accepted.filter(s => s !== main)].slice(0, MAX_ACCEPTED);
    const codes = [];
    for (const s of kept) codes.push(await codeOf(s.submission_id));
    if (!codes[0].trim()) throw new Error('takeUforward returned no code for the accepted submission.');
    const entry = await catalogEntry(p);
    const type = p.problem_type || 'dsa';
    const topics = (p.topic_tags || []).map(t => t?.name).filter(Boolean);
    return {
      key: String(p.problem_id),
      problemId: Number(p.problem_id),
      slug: p.problem_slug,
      title: p.problem_name,
      number: p.display_number ?? entry?.display_number ?? null,
      type,
      difficulty: entry?.difficulty || (/^(Basic|Core|Pro)$/.test(p.difficulty) ? p.difficulty : ''),
      topics: topics.length ? topics : entry?.topics || [],
      statement: statementOf(p),
      language: main.language,
      code: codes[0],
      acceptedAt: main.created_at,
      runtime: main.time || null,
      memory: main.memory || null,
      submissionId: main.submission_id,
      attempts: subs.length,
      acceptedCount: accepted.length,
      accepted: kept.length > 1 ? kept.map((s, i) => ({
        id: s.submission_id,
        language: s.language,
        code: codes[i],
        acceptedAt: s.created_at,
        runtime: s.time || null,
        memory: s.memory || null,
      })).sort((a, b) => Date.parse(a.acceptedAt) - Date.parse(b.acceptedAt)) : [],
      url: `https://takeuforward.org/practice/${encodeURIComponent(type)}/${encodeURIComponent(p.problem_slug)}`,
    };
  }

  // An outdated copy stops silently; the re-injected copy takes over.
  class Stale extends Error {}

  function send(msg) {
    if (!alive()) return Promise.reject(new Stale('stale'));
    return chrome.runtime.sendMessage(msg);
  }

  function toast(text, ok = true) {
    const el = document.createElement('div');
    el.setAttribute('role', ok ? 'status' : 'alert');
    Object.assign(el.style, {
      position: 'fixed', right: '20px', bottom: '20px', zIndex: 2147483647, padding: '10px 14px',
      borderRadius: '8px', font: '13px/1.4 system-ui, sans-serif', color: '#fff',
      background: ok ? '#1f883d' : '#cf222e', boxShadow: '0 4px 14px rgba(0,0,0,.25)',
    });
    (document.body || document.documentElement).appendChild(el);
    // Text after insertion so screen readers announce the live region.
    requestAnimationFrame(() => { el.textContent = text; });
    setTimeout(() => el.remove(), 5000);
  }

  // Live sync: the page hook saw a final verdict. Re-check it on the server before pushing.
  const handled = new Set();
  async function onVerdict({ slug, submissionId }) {
    const key = `${slug}:${submissionId}`;
    if (handled.has(key)) return;
    handled.add(key);
    try {
      let item = null;
      for (let i = 0; i < 5 && alive(); i++) {
        await sleep(1500 * (i + 1));
        try {
          item = await buildItem(slug, submissionId);
          if (item.submissionId === submissionId) break;
        } catch (e) {
          if (i === 4) throw e;
        }
      }
      if (!item || item.submissionId !== submissionId) return;
      const r = await send({ type: 'enqueue', items: [item] });
      if (!r?.ok) toast(`GreenTick: ${r?.error || 'not synced'}`, false);
      else if (r.queued) toast('GreenTick: accepted, syncing to GitHub…');
    } catch (e) {
      handled.delete(key);
      if (!(e instanceof Stale)) toast(`GreenTick: ${e.message}`, false);
    }
  }

  window.addEventListener('message', e => {
    if (e.source !== window || e.origin !== location.origin || !alive()) return;
    const d = e.data;
    if (d?.source !== 'greentick' || d.type !== 'verdict') return;
    if (!SLUG.test(d.slug || '') || !SUBMISSION_ID.test(d.submissionId || '')) return;
    if (String(d.status).toLowerCase() !== 'accepted') return;
    onVerdict(d);
  });

  // Problem pages end in the problem slug, e.g. /practice/dsa/two-sum.
  function currentSlug() {
    const last = location.pathname.split('/').filter(Boolean).pop() || '';
    return SLUG.test(last) ? last : null;
  }

  // "Sync this problem" from the popup.
  async function syncCurrent() {
    const slug = currentSlug();
    if (!slug) throw new Error('Open a takeUforward problem page first.');
    let item;
    try {
      item = await buildItem(slug);
    } catch (e) {
      if (e.status === 404) throw new Error('Open a takeUforward problem page first.');
      throw e;
    }
    const r = await send({ type: 'enqueue', items: [item] });
    if (!r?.ok) throw new Error(r?.error || 'Not queued');
    return { queued: r.queued, title: item.title };
  }

  chrome.runtime.onMessage?.addListener((msg, _sender, reply) => {
    if (msg?.type === 'synced') {
      toast(`GreenTick: "${msg.title}" pushed to GitHub`);
    } else if (msg?.type === 'sync-error') {
      toast(`GreenTick: ${msg.error}`, false);
    } else if (msg?.type === 'sync-current') {
      syncCurrent().then(r => reply({ ok: true, ...r }), e => reply({ ok: false, error: e.message }));
      return true;
    }
    return false;
  });
})();
