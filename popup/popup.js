const $ = id => document.getElementById(id);

async function busy(button, task) {
  button.disabled = true;
  button.setAttribute('aria-busy', 'true');
  try {
    return await task();
  } finally {
    button.disabled = false;
    button.removeAttribute('aria-busy');
  }
}

async function activeSiteTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab?.url?.startsWith('https://takeuforward.org/') ? tab : null;
}

function when(iso) {
  if (!iso) return 'Nothing synced yet.';
  const mins = Math.round((Date.now() - Date.parse(iso)) / 60000);
  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
  if (mins < 1) return 'Last synced just now.';
  if (mins < 60) return `Last synced ${rtf.format(-mins, 'minute')}.`;
  if (mins < 1440) return `Last synced ${rtf.format(-Math.round(mins / 60), 'hour')}.`;
  return `Last synced on ${new Date(iso).toLocaleDateString()}.`;
}

function repoLine(s) {
  const line = $('repoLine');
  if (!s.configured) {
    line.textContent = 'Not connected to GitHub.';
    return;
  }
  const a = Object.assign(document.createElement('a'), {
    href: `https://github.com/${s.repo}`, target: '_blank', rel: 'noopener', textContent: s.repo, translate: false,
  });
  line.replaceChildren(a, ` \u00b7 ${s.branch}`);
}

async function render() {
  const [s, tab] = await Promise.all([chrome.runtime.sendMessage({ type: 'status' }), activeSiteTab()]);
  repoLine(s);
  $('connected').hidden = !s.configured;
  $('disconnected').hidden = s.configured;
  $('onSite').hidden = !tab;
  $('offSite').hidden = Boolean(tab);
  $('synced').textContent = s.synced;
  $('queued').textContent = s.queued;
  $('lastSync').textContent = when(s.lastSync);
  $('error').hidden = !s.lastError;
  $('error').textContent = s.lastError ? s.lastError.message : '';
  $('retryRow').hidden = !s.queued && !s.lastError;
  $('retry').textContent = s.queued ? `Retry ${s.queued} waiting` : 'Retry upload';
}

// Fallback if the tab still has no live content script (e.g. it was opened while the extension reloaded).
async function toTab(type) {
  const tab = await activeSiteTab();
  if (!tab) throw new Error('Open a takeUforward problem in this tab first.');
  try {
    return await chrome.tabs.sendMessage(tab.id, { type });
  } catch (e) {
    if (!/Receiving end does not exist|Could not establish connection/i.test(e.message)) throw e;
    const r = await chrome.runtime.sendMessage({ type: 'inject', tabId: tab.id });
    if (!r?.ok) throw new Error(r?.error || 'Could not start GreenTick in this tab.');
    return chrome.tabs.sendMessage(tab.id, { type });
  }
}

$('syncCurrent').addEventListener('click', e => busy(e.currentTarget, async () => {
  $('message').textContent = 'Looking for your accepted submission…';
  try {
    const r = await toTab('sync-current');
    $('message').textContent = r.ok ? (r.queued ? `Added “${r.title}” to the upload queue.` : `“${r.title}” is already on GitHub.`) : r.error;
  } catch (e) {
    $('message').textContent = e.message;
  }
  render();
}));

$('retry').addEventListener('click', e => busy(e.currentTarget, async () => {
  $('message').textContent = 'Uploading…';
  const r = await chrome.runtime.sendMessage({ type: 'flush' });
  $('message').textContent = r.ok ? 'Upload finished.' : r.error;
  render();
}));

chrome.storage.onChanged.addListener(render);
render();
