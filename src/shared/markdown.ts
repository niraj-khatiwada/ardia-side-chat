import { Marked, Renderer, type Tokens } from "marked";

export const COPY_SVG = `<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><rect x="5.5" y="5.5" width="7.5" height="8" rx="1.5" stroke="currentColor" stroke-width="1.3"/><path d="M3.5 10.5H3A1.5 1.5 0 0 1 1.5 9V3A1.5 1.5 0 0 1 3 1.5h6A1.5 1.5 0 0 1 10.5 3v.5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>`;
export const CHECK_SVG = `<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3.5 8.5L6.5 11.5L12.5 4.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

export function escapeHtml(str: string): string {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function isSafeUrl(href: string | null | undefined): boolean {
  if (!href) return false;
  const trimmed = href.trim();
  return /^(https?:\/\/|mailto:|#|\/)/i.test(trimmed);
}

const baseRenderer = new Renderer();
const mdParser = new Marked({ gfm: true, breaks: true });

mdParser.use({
  renderer: {
    html({ text }: Tokens.HTML | Tokens.Tag): string {
      return escapeHtml(text);
    },

    code({ text, lang }: Tokens.Code): string {
      const cleanLang = (lang || "").trim().split(/\s+/)[0] || "";
      const langTag = cleanLang ? `<span class="code-lang">${escapeHtml(cleanLang)}</span>` : "";
      return `<div class="code-block-wrap">${langTag}<button type="button" class="code-copy-btn" title="Copy code">${COPY_SVG}</button><pre><code>${escapeHtml(text)}</code></pre></div>`;
    },

    table(token: Tokens.Table): string {
      return `<div class="md-table-wrap">${baseRenderer.table.call(this, token)}</div>`;
    },

    link(token: Tokens.Link): string {
      const label = this.parser.parseInline(token.tokens);
      if (!isSafeUrl(token.href)) return label;
      const titleAttr = token.title ? ` title="${escapeHtml(token.title)}"` : "";
      return `<a href="${escapeHtml(token.href)}"${titleAttr} target="_blank" rel="noreferrer">${label}</a>`;
    },

    image({ href, title, text }: Tokens.Image): string {
      if (!href || !/^https?:\/\//i.test(href.trim())) {
        return escapeHtml(text || "");
      }
      const titleAttr = title ? ` title="${escapeHtml(title)}"` : "";
      return `<img src="${escapeHtml(href)}" alt="${escapeHtml(text || "")}"${titleAttr} class="md-inline-img" loading="lazy" />`;
    },
  },
});

export function renderMarkdown(md: string): string {
  const input = String(md || "");
  if (!input) return "";
  return String(mdParser.parse(input));
}
