// Runs in the page (MAIN world) before takeUforward's scripts, so the site uses the wrapped fetch/XHR.
// The site polls GET .../plus/judge/check-submit?submission_id=&slug= until the verdict is final.
(() => {
  const CHECK_SUBMIT = /\/api\/v\d+\/plus\/judge\/check-submit(?:\?|$)/;

  function report(url, body) {
    let res = body;
    if (typeof body === 'string') {
      try { res = JSON.parse(body); } catch { return; }
    }
    const d = res?.data;
    if (!d?.completed) return;
    let params;
    try { params = new URL(url, location.href).searchParams; } catch { return; }
    window.postMessage({
      source: 'greentick',
      type: 'verdict',
      status: String(d.status || ''),
      submissionId: params.get('submission_id') || d.submission_id || null,
      slug: params.get('slug') || null,
      at: Date.now(),
    }, location.origin);
  }

  const originalFetch = window.fetch;
  window.fetch = function (input, init) {
    const url = typeof input === 'string' ? input : input?.url || String(input);
    const promise = originalFetch.apply(this, arguments);
    if (CHECK_SUBMIT.test(url)) {
      promise.then(r => r.clone().text()).then(t => report(url, t)).catch(() => {});
    }
    return promise;
  };

  const open = XMLHttpRequest.prototype.open;
  const send = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (method, url) {
    this.__tufUrl = String(url);
    return open.apply(this, arguments);
  };
  XMLHttpRequest.prototype.send = function () {
    if (CHECK_SUBMIT.test(this.__tufUrl || '')) {
      this.addEventListener('load', () => {
        try {
          const text = this.responseType === '' || this.responseType === 'text';
          report(this.__tufUrl, text ? this.responseText : this.response);
        } catch { /* ignore */ }
      });
    }
    return send.apply(this, arguments);
  };
})();
