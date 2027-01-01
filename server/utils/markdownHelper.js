// server/utils/markdownHelper.js
import MarkdownIt from 'markdown-it';
import { streetViewEmbedPlugin } from '../../lib/streetViewEmbed.js';
import { tableSortOptOutPlugin } from '../../lib/tableSortOptOut.js';

/**
 * Instancia de Markdown-It.
 * - html: false (por seguridad, evita HTML crudo)
 * - linkify: true (URLs -> <a>)
 * - breaks: false (respeta párrafos)
 */
const md = new MarkdownIt({
  html: false,
  linkify: true,
  breaks: false
})
  .use(streetViewEmbedPlugin)
  .use(tableSortOptOutPlugin);

/** ---------- Helpers de HTML post-render ---------- */

/**
 * Envuelve <table> en contenedores scroll para overflow horizontal.
 * Mantiene tu comportamiento existente.
 * @param {string} html
 * @returns {string}
 */
function wrapTables(html) {
  return html
    .replace(
      /<table([^>]*)>/g,
      '<div class="table-scroll-container"><div class="table-scroll-wrapper"><table$1>'
    )
    .replace(/<\/table>/g, '</table></div></div>');
}

/** ---------- Core de render, compartido por full/preview ---------- */

/**
 * Renderiza Markdown a HTML. Si mode === 'preview', recorta de forma "token-aware"
 * para no romper estructuras (tablas, listas, párrafos, etc.).
 *
 * @param {string} content
 * @param {{ mode?: 'full'|'preview', previewOpts?: PreviewOptions }} [opts]
 * @returns {string}
 */
function renderCore(content, {
  mode = 'full',
  previewOpts = {},
  emptyHtml,
  allowStreetViewEmbeds = true
} = {}) {
  const cleaned = content ? content.replace(/\u200B/g, '').trim() : '';

  const defaultEmptyHtml = '<p><em>(No content yet)</em></p>';
  const empty = (emptyHtml != null) ? emptyHtml : defaultEmptyHtml;

  if (mode === 'full') {
    const html = cleaned
      ? md.render(cleaned, { allowStreetViewEmbeds })
      : empty;
    return wrapTables(html);
  }

  // mode === 'preview' → siempre objeto:
  if (!cleaned) return { html: empty, truncated: false };

  // mode === 'preview'
  const tokens = md.parse(cleaned, {});
  let { html, truncated } = renderPreviewFromTokens(tokens, previewOpts, md);
  html = wrapTables(html);
  return { html, truncated };
}

/** ---------- Preview "token-aware" ---------- */

/**
 * @typedef {Object} PreviewOptions
 * @property {number} [maxChars=1400]              - Límite aprox. de caracteres visibles.
 * @property {boolean} [includeWholeTables=true]   - Si el corte cae dentro de una tabla, extiende hasta </table>.
 * @property {boolean} [includeWholeFences=true]   - Si el corte cae dentro de un code fence, extiende hasta su cierre.
 * @property {boolean} [allowImages=false]         - Si false, el texto de imágenes no cuenta y las <img> pueden omitirse.
 * @property {string}  [ellipsis='…']              - Indicador de truncamiento al final.
 */

/**
 * Recorre tokens de markdown-it, cuenta texto visible y corta en límites de bloque.
 * Conserva estructura válida y cierra tablas/listas/bloques si aplica.
 *
 * @param {import('markdown-it/lib/token')[]} tokens
 * @param {PreviewOptions} opts
 * @param {MarkdownIt} mdInstance
 * @returns {string} HTML
 */
function renderPreviewFromTokens(tokens, opts, mdInstance) {
  const {
    maxChars = 1400,
    includeWholeTables = true,
    includeWholeFences = true,
    allowImages = false,
    ellipsis = '…'
  } = opts || {};

  // Pila para rastrear en qué bloque estamos (p.ej., 'table_open', 'list_item_open', etc.)
  const stack = [];
  let charCount = 0;
  let endIdx = tokens.length - 1; // por defecto, todo
  let truncated = false;

  const pushIfOpen = (tok) => {
    if (tok.type.endsWith('_open')) stack.push(tok.type);
  };
  const popIfClose = (tok) => {
    if (tok.type.endsWith('_close') && stack.length) stack.pop();
  };

  const isInside = (typeOpen) => stack.includes(typeOpen);

  const countInlineVisible = (inlineTok) => {
    if (!inlineTok.children || inlineTok.children.length === 0) {
      return inlineTok.content ? inlineTok.content.length : 0;
    }
    // Cuenta solo texto visible. Si allowImages=false, ignora 'image'
    let n = 0;
    for (const ch of inlineTok.children) {
      if (ch.type === 'image' && !allowImages) continue;
      if (ch.content) n += ch.content.length;
    }
    return n;
  };

  // Recorremos tokens sumando caracteres visibles y encontramos punto de corte
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];

    if (tok.type.endsWith('_open')) pushIfOpen(tok);

    if (tok.type === 'inline') {
      charCount += countInlineVisible(tok);
    } else if (tok.type === 'code_block' || tok.type === 'fence') {
      // Los code blocks muestran su contenido íntegro; cuenta su longitud.
      charCount += (tok.content || '').length;
    }

    if (charCount >= maxChars) {
      truncated = true;
      endIdx = i;

      // Si caímos dentro de tabla y queremos incluirla completa, avanza a table_close
      if (includeWholeTables && isInside('table_open')) {
        for (let j = i + 1; j < tokens.length; j++) {
          if (tokens[j].type === 'table_close') {
            endIdx = j;
            break;
          }
        }
      }
      // Si caímos dentro de un fence/code_block y queremos incluirlo completo, avanza a su *_close
      else if (
        includeWholeFences &&
        (tok.type === 'fence' || tok.type === 'code_block')
      ) {
        endIdx = i; // el bloque de código completo ya quedó incluido
      } // (Opcional) si el corte cayó justo ANTES y lo siguiente es fence, inclúyelo entero:
      else if (
        includeWholeFences &&
        (tokens[i + 1]?.type === 'fence' || tokens[i + 1]?.type === 'code_block')
      ) {
        endIdx = i + 1; // nos “estiramos” para cubrir el fence entero
      } else if (stack.length) {
        // En otros casos, intentamos cerrar el bloque actual:
        // buscamos el primer *_close correspondiente al tope de la pila
        const top = stack[stack.length - 1]; // e.g., 'paragraph_open'
        const expectedClose = top.replace('_open', '_close');
        for (let j = i; j < tokens.length; j++) {
          if (tokens[j].type === expectedClose) {
            endIdx = j;
            break;
          }
        }
      }

      break;
    }

    if (tok.type.endsWith('_close')) popIfClose(tok);
  }

  const slice = tokens.slice(0, endIdx + 1);

  // Si no queremos que aparezcan imágenes en el preview, podemos filtrar tokens <image>
  // de forma no destructiva (opcional; si prefieres conservar <img> pero no contarlas,
  // comenta este bloque).
  if (!allowImages) {
    for (const t of slice) {
      if (t.type === 'inline' && Array.isArray(t.children)) {
        t.children = t.children.filter((ch) => ch.type !== 'image');
      }
    }
  }

  let html = mdInstance.renderer.render(
    slice,
    mdInstance.options,
    { allowStreetViewEmbeds: false }
  );
  if (truncated && ellipsis) {
    html += `<p class="preview-ellipsis">${ellipsis}</p>`;
  }
  return { html, truncated };
}

/** ---------- API Pública ---------- */

/**
 * Render FULL (completo).
 * @param {string} content
 * @returns {string}
 */
export function renderMarkdownFull(content, opts = {}) {
  const { emptyHtml, allowStreetViewEmbeds = true } = opts;
  return renderCore(content, {
    mode: 'full',
    emptyHtml,
    allowStreetViewEmbeds
  });
}

/**
 * Render PREVIEW (recortado, sin romper HTML).
 * @param {string} content
 * @param {PreviewOptions} [opts]
 * @returns {string}
 */
export function renderMarkdownPreview(content, opts) {
  return renderCore(content, { mode: 'preview', previewOpts: opts });
}

/**
 * Alias histórico para compatibilidad: antes se llamaba renderMarkdownContent.
 * Equivale a renderMarkdownFull.
 * @param {string} content
 * @returns {string}
 */
export function renderMarkdownContent(content, opts) {
  return renderMarkdownFull(content, opts);
}

/**
 * Extracts readable text from Markdown without passing rendered HTML into
 * metadata attributes. This intentionally ignores image URLs while retaining
 * their alt text.
 *
 * @param {string} content
 * @returns {string}
 */
export function markdownToPlainText(content) {
  const cleaned = content ? String(content).replace(/\u200B/g, '').trim() : '';
  if (!cleaned) return '';

  const tokens = md.parse(cleaned, { allowStreetViewEmbeds: false });
  const parts = [];

  for (const token of tokens) {
    if (token.type === 'inline' && Array.isArray(token.children)) {
      for (const child of token.children) {
        if (['text', 'code_inline', 'image'].includes(child.type) && child.content) {
          parts.push(child.content);
        } else if (['softbreak', 'hardbreak'].includes(child.type)) {
          parts.push(' ');
        }
      }
    } else if (['fence', 'code_block'].includes(token.type) && token.content) {
      parts.push(token.content);
    }
  }

  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

// Keep TeX intact before Markdown can consume its escapes or emphasis markers.
// Only the compact room excerpt asks for these tokens. The site's MathJax
// configuration accepts both dollar and backslash delimiters.
const mathOpeners = ['$$', '$', '\\[', '\\(', '\\\\[', '\\\\('];
md.inline.ruler.before('escape', 'room_math', (state, silent) => {
  if (!state.env.roomExcerpt) return false;
  const { src, pos, posMax } = state;
  if (src[pos] !== '\\' && src[pos] !== '$') return false;
  const open = mathOpeners.find(marker => src.startsWith(marker, pos));
  if (!open) return false;
  const close = open.replace('(', ')').replace('[', ']');
  const start = pos + open.length;
  let end = src.indexOf(close, start);
  if (open === '$') {
    // Keep prices, escaped dollar signs and unmatched currency in the prose.
    while (end >= 0 && src[end - 1] === '\\') end = src.indexOf('$', end + 1);
    if (end < 0 || end >= posMax) {
      if (!state.env.clipped || /[\s\d]/.test(src[start])) return false;
    } else {
      if (src.slice(start, end).includes('`')) return false;
      if (/\s/.test(src[end - 1]) && !/\s/.test(src[start])) return false;
      if (/\d/.test(src[start]) && /\d/.test(src[end + 1])) return false;
    }
  }
  const complete = end >= 0 && end + close.length <= posMax;
  if (!silent) {
    const token = state.push('room_math', '', 0);
    if (complete) {
      // Some posts double the delimiters and spacing escapes to survive
      // Markdown. We bypass its escape rule here, so undo that extra slash
      // only for spacing punctuation. TeX also uses \\ for actual row breaks.
      const body = src.slice(start, end).replace(/(?<!\\)\\\\(?=[,;:!])/g, '\\');
      token.content = open.slice(-2) + body + close.slice(-2);
    }
  }
  state.pos = complete ? end + close.length : posMax;
  return true;
});

// Preserve spacing within a paragraph, including punctuation against a formula.
// Code examples and currency stay in the plain text spans ignored by MathJax.
function* excerptSegments(tokens) {
  let text = '';
  for (const token of tokens) {
    if (token.type === 'inline') {
      for (const part of token.children) {
        if (part.type === 'room_math') {
          if (text) yield { math: false, text: text.replace(/\s+/g, ' ') };
          text = '';
          yield { math: true, text: part.content };
        } else if (['text', 'code_inline', 'image'].includes(part.type)) {
          text += part.content;
        } else if (['softbreak', 'hardbreak'].includes(part.type)) {
          text += ' ';
        }
      }
      text += ' ';
    } else if (['fence', 'code_block'].includes(token.type)) {
      text += token.content + ' ';
    }
  }
  if (text.trim()) yield { math: false, text: text.replace(/\s+/g, ' ').trimEnd() };
}

export function roomExcerpt(content, limit) {
  const source = (content || '').slice(0, 4096);
  let truncated = source.length < (content?.length || 0);
  const tokens = md.parse(source.replace(/\u200B/g, ''), {
    roomExcerpt: true, clipped: truncated, allowStreetViewEmbeds: false
  });
  const excerptParts = [];
  let remaining = limit;

  // Finish a formula crossing the cutoff within a small allowance. Otherwise
  // stop before it, including when the source itself was clipped.
  for (const { math, text } of excerptSegments(tokens)) {
    const chars = Array.from(text);
    if (remaining <= 0 || (math && (!text || chars.length > remaining + 160))) {
      truncated = true;
      break;
    }
    excerptParts.push({ math, text: math ? text : chars.slice(0, remaining).join('') });
    remaining -= chars.length;
    if (!math && remaining < 0) {
      truncated = true;
      break;
    }
  }
  const last = excerptParts.at(-1);
  if (truncated && last && !last.math) last.text = last.text.trimEnd() + '…';
  return { excerptParts, truncated };
}
