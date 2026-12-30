import { pollForToken, startDeviceFlow } from '../src/auth.js';
import { GITHUB_CLIENT_ID, GITHUB_SCOPE } from '../src/config.js';
import { GitHub } from '../src/github.js';

const $ = id => document.getElementById(id);
const NAME = /^[A-Za-z0-9_.-]+$/;
const BRANCH = /^[A-Za-z0-9_./-]+$/;
let device = null;
let abort = null;
let editingRepo = false;
const INTRO = 'Saves your accepted takeUforward solutions to a GitHub repository.';

const load = async () => (await chrome.storage.local.get('config')).config || {};
const say = text => { $('result').textContent = text; };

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

// A different repository starts with an empty sync history.
async function save(config) {
  const old = await load();
  const moved = old.owner !== config.owner || old.repo !== config.repo;
  if (moved) await chrome.storage.local.remove(['synced', 'index']);
  await chrome.storage.local.set({ config, lastError: null });
}

function connectedText(r) {
  return r.private ? ' It is private.' : ' It is public.';
}

async function render() {
  const c = await load();
  const oauth = c.auth === 'oauth' && c.token;
  const hasRepo = Boolean(c.owner && c.repo);
  $('oauth').hidden = !GITHUB_CLIENT_ID;
  $('signedOut').hidden = Boolean(oauth);
  $('signedIn').hidden = !oauth;
  $('repoSection').hidden = !oauth;
  $('login').textContent = c.login ? `@${c.login}` : '';
  if (c.login) $('avatar').src = `https://github.com/${encodeURIComponent(c.login)}.png?size=80`;
  if (GITHUB_CLIENT_ID) $('revoke').href = `https://github.com/settings/connections/applications/${GITHUB_CLIENT_ID}`;
  if (c.repo) $('repoName').value = c.repo;
  $('repoView').hidden = !hasRepo || editingRepo;
  $('repoForm').hidden = hasRepo && !editingRepo;
  $('cancelRepo').hidden = !hasRepo;
  if (hasRepo) {
    $('repoLink').href = `https://github.com/${c.owner}/${c.repo}`;
    $('repoLink').textContent = `${c.owner}/${c.repo}`;
    const visibility = c.private === true ? 'Private' : c.private === false ? 'Public' : '';
    $('repoMeta').textContent = [visibility, `branch ${c.branch || 'main'}`].filter(Boolean).join(' · ');
  }
  $('status').textContent = c.auth === 'pat' && c.token && hasRepo
    ? `Using a personal access token for ${c.owner}/${c.repo} (${c.branch || 'main'}).`
    : INTRO;
  if (c.auth !== 'oauth' && c.token) {
    $('token').value = c.token;
    $('owner').value = c.owner || '';
    $('repo').value = c.repo || '';
    $('branch').value = c.branch || 'main';
  }
  $('advanced').open = !GITHUB_CLIENT_ID || (c.auth !== 'oauth' && Boolean(c.token));
}

$('changeRepo').addEventListener('click', async () => {
  editingRepo = true;
  await render();
  $('repoName').focus();
});

$('cancelRepo').addEventListener('click', async () => {
  editingRepo = false;
  await render();
  $('changeRepo').focus();
});

$('signIn').addEventListener('click', async () => {
  say('');
  try {
    device = await startDeviceFlow(GITHUB_CLIENT_ID, GITHUB_SCOPE);
    $('userCode').textContent = device.user_code;
    $('deviceHint').textContent = 'Waiting for you to approve on GitHub…';
    $('device').hidden = false;
    $('signIn').hidden = true;
    abort = new AbortController();
    const tokens = await pollForToken(GITHUB_CLIENT_ID, device, abort.signal);
    const login = await new GitHub({ token: tokens.token }).login();
    const old = await load();
    const keep = old.owner === login && old.repo ? { repo: old.repo, branch: old.branch || 'main' } : { repo: '', branch: 'main' };
    await save({ auth: 'oauth', ...tokens, login, owner: login, ...keep });
    say(keep.repo ? `Signed in as @${login}. Still syncing to ${login}/${keep.repo}.` : `Signed in as @${login}. Now choose your solutions repository.`);
  } catch (e) {
    say(e.message);
  } finally {
    device = null;
    $('device').hidden = true;
    $('signIn').hidden = false;
    render();
  }
});

$('openGitHub').addEventListener('click', async () => {
  if (!device) return;
  let copied = true;
  try {
    await navigator.clipboard.writeText(device.user_code);
  } catch {
    copied = false;
  }
  $('deviceHint').textContent = copied
    ? 'Code copied. Paste it on GitHub and approve; this page updates by itself.'
    : 'Could not copy. Type the code on GitHub and approve; this page updates by itself.';
  chrome.tabs.create({ url: device.verification_uri });
});

$('cancel').addEventListener('click', () => abort?.abort());

$('signOut').addEventListener('click', () => {
  $('signOutDialog').returnValue = '';
  $('signOutDialog').showModal();
});

$('signOutDialog').addEventListener('close', async () => {
  if ($('signOutDialog').returnValue !== 'confirm') return;
  await chrome.storage.local.remove('config');
  say('Signed out. To remove the app completely, also revoke it on GitHub.');
  render();
});

$('repoForm').addEventListener('submit', async e => {
  e.preventDefault();
  const c = await load();
  const repo = $('repoName').value.trim();
  if (!NAME.test(repo)) return say('The repository name contains invalid characters.');
  say('Checking repository…');
  await busy(e.submitter, async () => {
    try {
      const gh = new GitHub({ token: c.token, owner: c.login, repo });
      const r = await gh.ensureRepo({ isPrivate: $('private').checked });
      await save({ ...c, owner: c.login, repo, branch: r.defaultBranch || 'main', private: r.private });
      editingRepo = false;
      say(`${r.created ? 'Created' : 'Connected'} ${r.fullName}.${connectedText(r)}`);
    } catch (err) {
      say(`Not saved: ${err.message}`);
    }
  });
  render();
});

$('patForm').addEventListener('submit', async e => {
  e.preventDefault();
  const next = {
    auth: 'pat',
    token: $('token').value.trim(),
    owner: $('owner').value.trim(),
    repo: $('repo').value.trim(),
    branch: $('branch').value.trim() || 'main',
  };
  if (!NAME.test(next.owner) || !NAME.test(next.repo) || !BRANCH.test(next.branch) || next.branch.includes('..')) {
    return say('Owner, repository or branch contains invalid characters.');
  }
  say('Testing…');
  await busy(e.submitter, async () => {
    try {
      const r = await new GitHub(next).checkAccess();
      await save({ ...next, private: r.private });
      say(`Token works. Syncing to ${r.fullName}.${connectedText(r)}`);
    } catch (err) {
      say(`Not saved: ${err.message}`);
    }
  });
  render();
});

render();

const meta = document.querySelector('meta[name="color-scheme"]');
const systemDark = matchMedia('(prefers-color-scheme: dark)');
const showSystem = () => { $('systemNow').textContent = `(currently ${systemDark.matches ? 'dark' : 'light'})`; };
const showTheme = () => { document.querySelector(`input[name="theme"][value="${meta.content}"]`).checked = true; };
systemDark.addEventListener('change', showSystem);
addEventListener('storage', e => { if (e.key === 'color-scheme') showTheme(); });
document.querySelectorAll('input[name="theme"]').forEach(input => input.addEventListener('change', () => {
  meta.content = input.value;
  try {
    if (input.value === 'light dark') localStorage.removeItem('color-scheme');
    else localStorage.setItem('color-scheme', input.value);
  } catch {}
}));
showSystem();
showTheme();
