// HTML (as takeUforward sends problem statements) -> GitHub Markdown. Runs in the content script (needs DOMParser).
globalThis.TufHubMarkdown = (() => {
  const SKIP = new Set(['SCRIPT', 'STYLE', 'BUTTON', 'svg']);

  function fence(code, lang = '') {
    const longest = Math.max(2, ...(code.match(/`+/g) || []).map(s => s.length));
    const ticks = '`'.repeat(longest + 1);
    return `${ticks}${lang}\n${code.replace(/\n+$/, '')}\n${ticks}`;
  }

  function wrap(mark, inner) {
    const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(inner);
    return m[2] ? `${m[1]}${mark}${m[2]}${mark}${m[3]}` : inner;
  }

  const safeUrl = u => (/^https?:\/\//i.test(u || '') ? u : null);

  function htmlToMarkdown(html) {
    if (!html) return '';
    const doc = new DOMParser().parseFromString(String(html), 'text/html');
    const blocks = [];
    const keep = text => `\u0000${blocks.push(text) - 1}\u0000`;

    function children(node, ctx) {
      return [...node.childNodes].map(n => walk(n, ctx)).join('');
    }

    function walk(node, ctx) {
      if (node.nodeType === Node.TEXT_NODE) {
        return node.data.replace(/[ \t\r\f\v]+/g, ' ').replace(/<(?=[A-Za-z/!?])/g, '&lt;');
      }
      if (node.nodeType !== Node.ELEMENT_NODE || SKIP.has(node.tagName)) return '';
      const tag = node.tagName;
      switch (tag) {
        case 'BR': return '\u0001';
        case 'HR': return '\n\n---\n\n';
        case 'P': case 'DIV': case 'SECTION': case 'ARTICLE': case 'BLOCKQUOTE':
          return `\n\n${children(node, ctx)}\n\n`;
        case 'H1': case 'H2': case 'H3': case 'H4': case 'H5': case 'H6':
          return `\n\n${'#'.repeat(Math.min(6, Number(tag[1]) + 2))} ${children(node, ctx).trim()}\n\n`;
        case 'STRONG': case 'B': return wrap('**', children(node, ctx));
        case 'EM': case 'I': return wrap('*', children(node, ctx));
        case 'SUP': case 'SUB': return `<${tag.toLowerCase()}>${children(node, ctx).trim()}</${tag.toLowerCase()}>`;
        case 'CODE': return '`' + node.textContent.replace(/`/g, '\u02cb') + '`';
        case 'PRE': return `\n\n${keep(fence(node.textContent))}\n\n`;
        case 'A': {
          const text = children(node, ctx).trim();
          const href = safeUrl(node.getAttribute('href'));
          return href && text ? `[${text}](${href})` : text;
        }
        case 'IMG': {
          const src = safeUrl(node.getAttribute('src'));
          return src ? `![${(node.getAttribute('alt') || '').replace(/[[\]]/g, '')}](${src})` : '';
        }
        case 'IFRAME': case 'VIDEO': case 'SOURCE': {
          const src = safeUrl(node.getAttribute('src'));
          return src ? `\n\n[Video](${src})\n\n` : children(node, ctx);
        }
        case 'UL': case 'OL': {
          const items = [...node.children].filter(c => c.tagName === 'LI');
          return `\n\n${items.map((li, i) => `${tag === 'OL' ? `${i + 1}.` : '-'} ${children(li, ctx).trim().replace(/\n+/g, '\n  ')}`).join('\n')}\n\n`;
        }
        case 'TABLE': {
          const t = node.cloneNode(true);
          t.querySelectorAll('[style],[class],[id]').forEach(e => { e.removeAttribute('style'); e.removeAttribute('class'); e.removeAttribute('id'); });
          return `\n\n${keep(t.outerHTML)}\n\n`;
        }
        default: return children(node, ctx);
      }
    }

    return walk(doc.body, {})
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n[ \t]+/g, '\n')
      .replace(/\u0001(\s*\u0001)+\s*/g, '\n\n')
      .replace(/\u0001\s*/g, m => (m.includes('\n\n') ? '\n\n' : '  \n'))
      .replace(/\n{3,}/g, '\n\n')
      .replace(/\u0000(\d+)\u0000/g, (_, i) => blocks[Number(i)])
      .trim();
  }

  return { htmlToMarkdown, fence };
})();
