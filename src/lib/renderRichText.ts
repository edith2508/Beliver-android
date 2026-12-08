import DOMPurify from 'dompurify';
import katex from 'katex';
import mermaid from 'mermaid';
import { normalizeMermaidSource } from './mermaidHelpers';

export function sanitizeNoteHtml(dirtyHtml: string): string {
  return DOMPurify.sanitize(dirtyHtml || '', {
    ALLOWED_TAGS: [
      'h1', 'h2', 'h3', 'h4', 'p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'strike',
      'sub', 'sup', 'mark', 'font', 'ul', 'ol', 'li', 'blockquote', 'code', 'pre',
      'table', 'thead', 'tbody', 'tr', 'th', 'td', 'div', 'span', 'a', 'hr',
      'input', 'details', 'summary', 'img', 'label', 'button', 'audio', 'source',
      'figure', 'figcaption',
      'math', 'semantics', 'mrow', 'mi', 'mn', 'mo', 'ms', 'mtext', 'mspace',
      'mfrac', 'msup', 'msub', 'msubsup', 'msqrt', 'mroot', 'mover', 'munder',
      'munderover', 'mtable', 'mtr', 'mtd', 'annotation',
    ],
    ALLOWED_ATTR: [
      'class', 'href', 'target', 'rel', 'type', 'checked', 'open', 'controls', 'style',
      'color', 'align', 'contenteditable', 'aria-hidden', 'xmlns', 'encoding',
      'data-mermaid-src', 'data-rendered', 'data-katex-latex', 'data-katex-display',
      'data-math-block', 'data-study-stamp',
      'data-block-accent', 'data-callout-kind', 'data-callout-title', 'data-callout-color',
      'data-toggle-color', 'data-after-block', 'data-a4-embed', 'data-voice-memo',
      'data-sketch-embed', 'data-yt-seek', 'data-yt-tab-id', 'data-yt-url',
      'title', 'src', 'alt', 'width', 'height',
    ],
    ALLOWED_URI_REGEXP:
      /^(?:(?:https?|mailto):|data:image\/(?:png|jpeg|jpg|webp|gif);base64,|data:audio\/(?:webm|ogg|mp4|mpeg|wav);base64,)/i,
    ADD_URI_SAFE_ATTR: [
      'type', 'checked', 'open', 'controls', 'color', 'align',
      'target', 'rel', 'width', 'height', 'contenteditable',
    ],
  });
}

export function extractPlainTextFromSanitizedHtml(cleanHtml: string): string {
  if (!cleanHtml) return '';
  if (typeof document === 'undefined') {
    return cleanHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }
  const el = document.createElement('div');
  el.innerHTML = cleanHtml;
  el.querySelectorAll('.mermaid, [data-mermaid-src]').forEach((m) => {
    m.textContent = '[Diagram]';
  });
  return (el.textContent || el.innerText || '').replace(/\s+/g, ' ').trim();
}

export function extractPlainTextFromHtml(html: string): string {
  if (!html) return '';
  if (typeof document === 'undefined') {
    return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }
  return extractPlainTextFromSanitizedHtml(sanitizeNoteHtml(html));
}

export function extractReadablePreviewText(html: string): string {
  if (!html) return '';
  const withBreaks = html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(h[1-6]|p|li|div|tr|blockquote|details|summary)>/gi, '\n</$1>');
  if (typeof document === 'undefined') {
    return withBreaks
      .replace(/<[^>]+>/g, ' ')
      .replace(/[ \t]+/g, ' ')
      .replace(/ *\n */g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }
  const el = document.createElement('div');
  el.innerHTML = sanitizeNoteHtml(withBreaks);
  el.querySelectorAll('.mermaid, [data-mermaid-src]').forEach((m) => {
    m.textContent = '[Diagram]';
  });
  return (el.textContent || el.innerText || '')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function escapeAttrValue(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function renderInlineMathString(text: string): string {
  if (!text) return '';
  let out = text.replace(/\$\$([\s\S]+?)\$\$/g, (_m, expr) => {
    const trimmed = expr.trim();
    try {
      const rendered = katex.renderToString(trimmed, { displayMode: true, throwOnError: false });
      return `<span class="katex-wrapper" data-katex-display="true" data-katex-latex="${escapeAttrValue(trimmed)}" contenteditable="false">${rendered}</span>`;
    } catch {
      return expr;
    }
  });
  out = out.replace(/(?<!\$)\$([^$\n]+?)\$(?!\$)/g, (_m, expr) => {
    const trimmed = expr.trim();
    try {
      const rendered = katex.renderToString(trimmed, { displayMode: false, throwOnError: false });
      return `<span class="katex-wrapper" data-katex-display="false" data-katex-latex="${escapeAttrValue(trimmed)}" contenteditable="false">${rendered}</span>`;
    } catch {
      return expr;
    }
  });
  return out;
}

export function cleanupOrphanedMermaidErrors(renderIdPrefix = 'beliver-mmd-') {
  if (typeof document === 'undefined') return;
  document.querySelectorAll(`[id^="d${renderIdPrefix}"], [id^="${renderIdPrefix}"]`).forEach((el) => {
    if (!el.closest('.note-editor-surface') && !el.closest('.mermaid-wrap')) {
      el.remove();
    }
  });
}

export function renderMathAndDiagramsInElement(container: HTMLElement | null, isDark: boolean) {
  if (!container) return;

  try {
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
    const nodesToProcess: Text[] = [];
    let node: Node | null = walker.nextNode();
    while (node) {
      const parentTag = node.parentElement?.tagName;
      if (
        parentTag !== 'CODE' &&
        parentTag !== 'PRE' &&
        parentTag !== 'SCRIPT' &&
        !node.parentElement?.closest('.katex') &&
        !node.parentElement?.closest('[data-katex-latex]') &&
        !node.parentElement?.closest('[data-mermaid-src]') &&
        node.nodeValue &&
        node.nodeValue.includes('$')
      ) {
        nodesToProcess.push(node as Text);
      }
      node = walker.nextNode();
    }

    for (const textNode of nodesToProcess) {
      const raw = textNode.nodeValue || '';
      const rendered = renderInlineMathString(raw);
      if (rendered !== raw) {
        const span = document.createElement('span');
        span.innerHTML = sanitizeNoteHtml(rendered);
        textNode.parentNode?.replaceChild(span, textNode);
      }
    }
  } catch (err) {
    console.warn('Inline math rendering skipped safely:', err);
  }

  const mermaidBlocks = Array.from(
    container.querySelectorAll<HTMLElement>('.mermaid, [data-mermaid-src]')
  );
  if (mermaidBlocks.length > 0) {
    void (async () => {
      try {
        mermaid.initialize({
          startOnLoad: false,
          theme: isDark ? 'dark' : 'default',
          securityLevel: 'strict',
          suppressErrorRendering: true,
        });
      } catch {
        // ignore repeated init
      }

      for (let idx = 0; idx < mermaidBlocks.length; idx += 1) {
        const block = mermaidBlocks[idx];
        const rawSrc = (block.getAttribute('data-mermaid-src') || block.textContent || '').trim();
        if (!rawSrc) continue;
        if (block.getAttribute('data-rendered') === 'true' && block.querySelector('svg')) {
          block.setAttribute('contenteditable', 'false');
          continue;
        }

        const normalizedSrc = normalizeMermaidSource(rawSrc);
        block.setAttribute('data-mermaid-src', normalizedSrc);
        block.setAttribute('contenteditable', 'false');

        const renderId = `beliver-mmd-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`;
        try {
          await mermaid.parse(normalizedSrc);
          const { svg } = await mermaid.render(renderId, normalizedSrc);
          cleanupOrphanedMermaidErrors('beliver-mmd-');
          block.innerHTML = svg;
          block.classList.add('mermaid-wrap');
          block.setAttribute('data-rendered', 'true');
          block.removeAttribute('data-mermaid-error');
        } catch (err) {
          cleanupOrphanedMermaidErrors('beliver-mmd-');
          const msg = err instanceof Error ? err.message : String(err);
          block.setAttribute('data-rendered', 'false');
          block.setAttribute('data-mermaid-error', msg);
          block.innerHTML = `<div class="p-3 rounded-lg border border-amber-300 bg-amber-50/70 dark:bg-amber-950/30 text-xs text-slate-700 dark:text-slate-200"><div class="font-bold text-amber-700 dark:text-amber-300 mb-1">Diagram needs a quick fix — click to edit in Visual Studio</div><pre class="text-[11px] font-mono whitespace-pre-wrap opacity-85">${normalizedSrc.replace(/[<>]/g, (ch) => (ch === '<' ? '&lt;' : '&gt;'))}</pre></div>`;
        }
      }
    })();
  }
}
