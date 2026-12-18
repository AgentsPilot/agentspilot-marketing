// @ts-check
/**
 * The check and the renderer for the legal documents.
 *
 * This is the only module that imports `marked`. It is pure: no file system,
 * no environment, no network. Two callers hand it text and registry values:
 *
 *   lib/marketing/legal-loader.ts       during the build (throws on a problem)
 *   scripts/marketing/verify-legal.js   from the command line (prints, exits 1)
 *
 * so the build and the command-line check cannot disagree about what passes.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHY IT IS `.mjs` AND PLAIN JAVASCRIPT
 *
 * A Node script has to load this file as it is, with no build step, and
 * `marked` ships as an ES module only. The package has no `"type"` field, so
 * the extension is what tells Node this file is an ES module. The types are
 * JSDoc, checked by `tsc` through the `@ts-check` line above.
 *
 * It cannot carry `import 'server-only'` for the same reason: the script could
 * not load it. The loader carries the marker, and the loader is this module's
 * only importer in the app.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHAT THE RENDERER MAY WRITE
 *
 * `marked` escapes text but does not sanitise. The guard therefore runs first
 * and rejects raw HTML through the renderer's own parse; the page uses the
 * rendered HTML only when the guard found nothing.
 *
 * The three overrides below write fixed markup, ids from `legalAnchorId()`
 * (only lower-case letters, digits and hyphens), a registry path (the third
 * override, preview only) and the output of `marked`'s own parser methods.
 * Token text is never concatenated into the HTML directly.
 *
 * A document that has passed the guard renders with no class name. The
 * overrides write none, and the one default output that carries one (a code
 * block with an info string) is refused by the guard, rule `block`. All
 * styling is done by the page shell with selectors on its own wrapper, so
 * nothing here depends on what Tailwind scans.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * THE PREVIEW PROFILE (temporary: removed with the draft preview)
 *
 * `checkLegalDocuments()` and `renderLegalDocument()` take an optional
 * `profile`. Absent, they behave as described above. `'preview'` is for a
 * `pending` document shown as a marked draft, and changes exactly this:
 *
 *   rule 1   every pending document needs a non-empty file; a published
 *            document's file is ignored
 *   rule 2   dates are not checked (a pending document has none)
 *   rule 3   the bracket scan is not run. Refused instead, from the parse: an
 *            image, a link definition, a link that is not an inline link, an
 *            angle-bracket link or a bare address, and a task-list item
 *   rule 5   also refuses a target holding a square bracket; allows a bare
 *            address on the site's domain that is not a confirmed mailbox,
 *            because the renderer writes it as text
 *   rule 6   "published" also covers a pending document with a file
 *   rule 7   not applied
 *
 * and the renderer writes a link to the site origin plus a registry path as
 * that path. Any other profile value throws. The module still reads no
 * environment: the caller decides whether the preview is on.
 *
 * @module lib/marketing/legal-markdown
 */

import { Marked } from 'marked';

/**
 * @typedef {object} LegalRegistryEntry
 * @property {string} status
 * @property {string} path
 * @property {string | null} lastUpdated
 * @property {string | null} effectiveDate
 */

/**
 * @typedef {object} LegalProblem
 * @property {string} file Repo-relative path, with the document id for a registry problem.
 * @property {number | null} line 1-based; `null` when the problem is not in a document's text.
 * @property {string} rule `'1'` to `'10'`, `'anchor'`, `'block'` or `'parse'`.
 * @property {string} summary A fixed phrase. Never document text.
 */

/**
 * @typedef {object} LegalContentsEntry
 * @property {string} id
 * @property {string} label Plain text. Rendered as text, never as HTML.
 */

/**
 * @typedef {object} LegalCheckInput
 * @property {Record<string, LegalRegistryEntry>} documents The registry, keyed by document id.
 * @property {Record<string, string | null | undefined>} files Each document's text; `null` when it has no file.
 * @property {readonly string[]} confirmedMailboxes
 * @property {string} siteOrigin
 * @property {readonly string[]} [otherFiles] Names found in the documents directory that are not `<id>.md`.
 * @property {boolean} [skipDateRule] Skip rule 2's date checks (the pre-publication check, before dates are set).
 * @property {string} [contentDir] Repo-relative directory, used in messages only.
 * @property {string} [registryFile] Repo-relative path, used in messages only.
 * @property {LegalProfile} [profile] Absent: the strict check. See "THE PREVIEW PROFILE".
 */

/**
 * @typedef {'preview'} LegalProfile
 */

/**
 * @typedef {object} LegalRenderOptions
 * @property {string} [file] Used in the error message only.
 * @property {LegalProfile} [profile] Absent: links render as written.
 * @property {Record<string, LegalRegistryEntry>} [documents] Required with a profile.
 * @property {string} [siteOrigin] Required with a profile.
 * @property {readonly string[]} [confirmedMailboxes] Required with a profile.
 */

/**
 * The registry values the link rules read.
 *
 * @typedef {object} SiteFacts
 * @property {string} origin As the registry writes it, e.g. `https://example.com`.
 * @property {string} host Lower case, no scheme.
 * @property {Set<string>} paths Every registry path.
 * @property {Set<string>} mailboxes Confirmed mailboxes, lower case.
 */

/**
 * What the preview renderer writes for one link, in place of the default.
 *
 * @typedef {{ path: string } | { asText: true }} LinkRewrite
 */

/**
 * @typedef {object} HeadingFact
 * @property {number} depth
 * @property {string} label
 * @property {string} id Empty when the heading gets no anchor.
 * @property {number} line
 */

/**
 * @typedef {object} LinkFact
 * @property {string} href
 * @property {string} raw
 * @property {string} text The link's text as the parser holds it.
 * @property {number} offset Position in the source, or -1 when it could not be located.
 * @property {number} line
 */

/**
 * @typedef {object} ListFact
 * @property {number} line
 * @property {{ raw: string, line: number }[]} items
 */

/**
 * @typedef {object} BlockFact
 * @property {number} line The block's first line.
 * @property {number} endLine The block's last line.
 * @property {string} text The block's visible text.
 */

/**
 * @typedef {object} DocumentFacts
 * @property {import('marked').Token[]} tokens
 * @property {HeadingFact[]} headings
 * @property {LinkFact[]} links
 * @property {number[]} htmlLines
 * @property {ListFact[]} orderedLists
 * @property {BlockFact[]} blocks One per top-level block, in document order.
 * @property {{ line: number, summary: string }[]} refusedBlocks Code blocks and block quotes, at any depth.
 * @property {{ line: number, summary: string }[]} previewRefusals Images, link definitions and task-list items. Read by the preview profile only.
 * @property {number} definitionCount Link definitions the parser collected, located or not.
 */

/**
 * Heading token → anchor id. Keyed by token, so it holds nothing between documents.
 *
 * @type {WeakMap<object, string>}
 */
const headingIds = new WeakMap();

/**
 * Table token → id of the nearest preceding anchored heading.
 *
 * @type {WeakMap<object, string>}
 */
const tableLabels = new WeakMap();

/**
 * Link token → what to write instead of the default link. Filled only when a
 * document is rendered with the preview profile, so with no profile the
 * override below returns `false` for every link.
 *
 * @type {WeakMap<object, LinkRewrite>}
 */
const linkRewrites = new WeakMap();

/** @type {import('marked').RendererObject} */
const legalRenderer = {
  heading(token) {
    const id = headingIds.get(token);
    const level = Math.min(Math.max(Math.trunc(token.depth), 1), 6);
    const idAttribute = id ? ` id="${id}"` : '';
    return `<h${level}${idAttribute}>${this.parser.parseInline(token.tokens)}</h${level}>\n`;
  },

  /*
   * Each table is its own named, keyboard-reachable scrolling region, so a
   * wide table scrolls inside itself and the page does not. Column alignment
   * markers are ignored on purpose.
   */
  table(token) {
    const labelledBy = tableLabels.get(token);
    const naming = labelledBy ? `aria-labelledby="${labelledBy}"` : 'aria-label="Table"';
    const head = token.header
      .map(cell => `<th scope="col">${this.parser.parseInline(cell.tokens)}</th>`)
      .join('');
    const body = token.rows
      .map(row => {
        const cells = row.map(cell => `<td>${this.parser.parseInline(cell.tokens)}</td>`).join('');
        return `<tr>${cells}</tr>\n`;
      })
      .join('');
    return (
      `<div data-legal-table role="region" tabindex="0" ${naming}>\n` +
      `<table>\n<thead>\n<tr>${head}</tr>\n</thead>\n<tbody>\n${body}</tbody>\n</table>\n` +
      `</div>\n`
    );
  },

  /*
   * Preview only (removed with the draft preview). `false` hands the link back
   * to `marked`'s default output, which is every link when no profile is given.
   * The path is the registry's own value, never text from the document. A link
   * title is not carried onto a rewritten link.
   */
  link(token) {
    const rewrite = linkRewrites.get(token);
    if (!rewrite) return false;
    const inner = this.parser.parseInline(token.tokens);
    return 'path' in rewrite ? `<a href="${rewrite.path}">${inner}</a>` : inner;
  },
};

/*
 * A private instance. The shared global `marked` is not configured, because
 * repeated configuration of it accumulates.
 */
const legalMarked = new Marked({ gfm: true, breaks: false, renderer: legalRenderer });

// ── Anchors ─────────────────────────────────────────────────────────────────

/**
 * The anchor id for a heading, from its plain text.
 *
 *   "9. ..."       section-9
 *   "2.1 ..."      section-2-1
 *   "Annex 3: ..." annex-3
 *   anything else  a slug of the text
 *
 * Returns only lower-case letters, digits and hyphens. It can return an empty
 * string (a heading with no letter or digit); the guard fails on that rather
 * than let an empty `id` render.
 *
 * @param {string} label
 * @returns {string}
 */
export function legalAnchorId(label) {
  const text = label.trim();

  const numbered = /^(\d+(?:\.\d+)*)\.?(?=\s|$)/.exec(text);
  if (numbered) return `section-${numbered[1].split('.').join('-')}`;

  const annex = /^annex\s+(\d+)(?!\d)/i.exec(text);
  if (annex) return `annex-${annex[1]}`;

  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** @type {Record<string, string>} */
const NAMED_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  // The characters an address is built from, so a named reference cannot
  // hide one from the pattern rules.
  commat: '@',
  sol: '/',
  period: '.',
  colon: ':',
  lowbar: '_',
  percnt: '%',
  plus: '+',
};

/**
 * @param {string} text
 * @returns {string}
 */
function decodeEntities(text) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, body) => {
    const key = String(body).toLowerCase();
    if (key.startsWith('#')) {
      const code = key.startsWith('#x') ? parseInt(key.slice(2), 16) : parseInt(key.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    return NAMED_ENTITIES[key] ?? whole;
  });
}

/**
 * The visible text of inline tokens: no markup, no entity.
 *
 * @param {import('marked').Token[]} tokens
 * @returns {string}
 */
function plainText(tokens) {
  let out = '';
  for (const token of tokens) {
    const children = childTokens(token);
    if (children.length > 0) {
      out += plainText(children);
    } else if (token.type === 'br') {
      out += ' ';
    } else if (token.type === 'html') {
      // Raw HTML fails the guard; it never contributes to a label.
    } else if ('text' in token && typeof token.text === 'string') {
      // Only a text token can hold a character reference; code is literal.
      out += token.type === 'text' ? decodeEntities(token.text) : token.text;
    }
  }
  return out;
}

/**
 * @param {import('marked').Token} token
 * @returns {import('marked').Token[]}
 */
function childTokens(token) {
  return 'tokens' in token && Array.isArray(token.tokens) ? token.tokens : [];
}

/**
 * The visible text of one block: what the reader sees, with emphasis joined
 * and escapes and character references resolved. List items, table cells and
 * the blocks inside an item are separated by a space, so two of them cannot
 * join into one word.
 *
 * @param {import('marked').Token} token
 * @returns {string}
 */
function blockText(token) {
  if (token.type === 'list') {
    return token.items.map((/** @type {import('marked').Token} */ item) => blockText(item)).join(' ');
  }
  if (token.type === 'table') {
    /** @type {string[]} */
    const cells = [];
    for (const row of [token.header, ...token.rows]) {
      for (const cell of row) cells.push(plainText(cell.tokens));
    }
    return cells.join(' ');
  }
  if (token.type === 'list_item' || token.type === 'blockquote') {
    return childTokens(token).map(blockText).join(' ');
  }
  return plainText([token]);
}

// ── Text as the check expects it ────────────────────────────────────────────

/**
 * A file's text as the guard and the renderer expect it: no byte-order mark,
 * `\n` line endings. The one implementation; the loader and the command-line
 * check both call it.
 *
 * The mark is written as an escape on purpose. The character itself cannot be
 * seen in an editor or a diff, and a tool that strips it would leave a pattern
 * that matches nothing.
 *
 * @param {string} text
 * @returns {string}
 */
export function normaliseLegalText(text) {
  return text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
}

// ── One pass over a document ────────────────────────────────────────────────

/**
 * @param {import('marked').Token} token
 * @returns {boolean}
 */
function hasChildren(token) {
  if (token.type === 'list' || token.type === 'table') return true;
  return childTokens(token).length > 0;
}

/**
 * Lexes a document once and records what the guard and the renderer need:
 * headings with their ids, links, raw HTML, ordered lists, code blocks and
 * block quotes, a line number for each, and each top-level block's visible
 * text.
 *
 * LINE NUMBERS. The `raw` of the top-level tokens, in order, is the source, so
 * each block's first line is known exactly. Inside a block, a token is located
 * by searching for its `raw` from the last located position, never past the
 * end of the block. Because that search always starts at or before the token's
 * true position, a miss can only fall back to the nearest earlier position in
 * the same block; it cannot drift into a later one.
 *
 * @param {string} source Normalised text: `\n` line endings, no byte-order mark.
 * @param {SiteFacts} [rewriteFor] Given by the preview renderer only: record a rewrite for each link that needs one.
 * @returns {DocumentFacts}
 */
function readDocument(source, rewriteFor) {
  const tokens = legalMarked.lexer(source);

  /** @type {number[]} */
  const lineStarts = [0];
  for (let i = 0; i < source.length; i += 1) {
    if (source[i] === '\n') lineStarts.push(i + 1);
  }
  /** @param {number} offset */
  const lineAt = offset => {
    let low = 0;
    let high = lineStarts.length - 1;
    while (low < high) {
      const mid = Math.ceil((low + high) / 2);
      if (lineStarts[mid] <= offset) low = mid;
      else high = mid - 1;
    }
    return low + 1;
  };

  /** @type {DocumentFacts} */
  const facts = {
    tokens,
    headings: [],
    links: [],
    htmlLines: [],
    orderedLists: [],
    blocks: [],
    refusedBlocks: [],
    previewRefusals: [],
    definitionCount: Object.keys(tokens.links ?? {}).length,
  };

  /** @type {Map<object, { raw: string, line: number }>} */
  const orderedItems = new Map();

  let lastAnchor = '';
  let blockCursor = 0;

  for (const top of tokens) {
    const found = source.indexOf(top.raw, blockCursor);
    const blockStart = found >= 0 ? found : blockCursor;
    const blockEnd = Math.min(source.length, blockStart + top.raw.length);
    let cursor = blockStart;

    legalMarked.walkTokens([top], token => {
      let offset = -1;
      if (token === top) {
        offset = blockStart;
      } else if (token.raw) {
        const at = source.indexOf(token.raw, cursor);
        if (at >= 0 && at + token.raw.length <= blockEnd) offset = at;
      }
      if (offset >= 0) cursor = hasChildren(token) ? offset : offset + token.raw.length;
      const line = lineAt(offset >= 0 ? offset : cursor);

      if (token.type === 'heading') {
        const label = plainText(token.tokens ?? []).replace(/\s+/g, ' ').trim();
        const depth = Number(token.depth);
        const id = depth === 2 || depth === 3 ? legalAnchorId(label) : '';
        if (id) {
          headingIds.set(token, id);
          lastAnchor = id;
        }
        facts.headings.push({ depth, label, id, line });
      } else if (token.type === 'table') {
        if (lastAnchor) tableLabels.set(token, lastAnchor);
      } else if (token.type === 'link') {
        const link = { href: String(token.href ?? ''), raw: token.raw, text: String(token.text ?? ''), offset, line };
        facts.links.push(link);
        if (rewriteFor) {
          const rewrite = previewLinkRewrite(link, rewriteFor);
          if (rewrite) linkRewrites.set(token, rewrite);
        }
      } else if (token.type === 'image') {
        facts.previewRefusals.push({ line, summary: 'image' });
      } else if (token.type === 'def') {
        facts.previewRefusals.push({ line, summary: 'link definition' });
      } else if (token.type === 'html') {
        facts.htmlLines.push(line);
      } else if (token.type === 'code') {
        // A block of code, fenced or indented. Inline code is `codespan`.
        facts.refusedBlocks.push({ line, summary: 'code block' });
      } else if (token.type === 'blockquote') {
        facts.refusedBlocks.push({ line, summary: 'block quote' });
      } else if (token.type === 'list' && token.ordered) {
        // Items start on the list's line and are corrected as each is visited.
        const items = token.items.map((/** @type {{ raw: string }} */ item) => {
          const entry = { raw: item.raw, line };
          orderedItems.set(item, entry);
          return entry;
        });
        facts.orderedLists.push({ line, items });
      } else if (token.type === 'list_item') {
        const entry = orderedItems.get(token);
        if (entry) entry.line = line;
        if (token.task) facts.previewRefusals.push({ line, summary: 'task-list item' });
      }
    });

    facts.blocks.push({
      line: lineAt(blockStart),
      endLine: lineAt(Math.max(blockStart, blockEnd - 1)),
      text: blockText(top),
    });

    blockCursor = blockEnd;
  }

  return facts;
}

// ── The guard ───────────────────────────────────────────────────────────────

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isIsoDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  // The round trip rejects a date the calendar does not have (30 February).
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/**
 * @param {string} text
 * @returns {string}
 */
function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * @param {string} siteOrigin
 * @returns {string} The host, lower case, with no scheme.
 */
function hostOf(siteOrigin) {
  return siteOrigin.replace(/^https?:\/\//i, '').replace(/\/.*$/, '').toLowerCase();
}

/**
 * Rule 5. A link may point at the site origin (alone, or with a registry
 * path), at another `https://` address, or at a confirmed mailbox.
 *
 * @param {string} href
 * @param {{ host: string, paths: Set<string>, mailboxes: Set<string> }} site
 * @returns {boolean}
 */
function isAllowedLinkTarget(href, site) {
  if (/^mailto:/i.test(href)) return site.mailboxes.has(href.slice('mailto:'.length).toLowerCase());
  if (!href.startsWith('https://')) return false;

  const rest = href.slice('https://'.length);
  const end = rest.search(/[/?#]/);
  const authority = (end < 0 ? rest : rest.slice(0, end)).toLowerCase();
  const tail = end < 0 ? '' : rest.slice(end);

  if (authority === '' || /[@:\s]/.test(authority)) return false;
  if (authority === `www.${site.host}`) return false;
  if (authority === site.host) return tail === '' || tail === '/' || site.paths.has(tail);
  return true;
}

// ── The preview profile's link tests (removed with the draft preview) ───────
// One implementation each. The guard and the renderer both call them, so what
// the guard allowed is exactly what the renderer rewrites.

/**
 * @param {string | undefined} profile
 * @returns {boolean} Whether the preview profile was asked for.
 * @throws on any value other than `undefined` and `'preview'`: an unknown
 *   profile must never fall back to either behaviour.
 */
function isPreviewProfile(profile) {
  if (profile === undefined) return false;
  if (profile === 'preview') return true;
  throw new Error('Legal documents: unknown profile');
}

/**
 * @param {string} siteOrigin
 * @param {Record<string, LegalRegistryEntry>} documents
 * @param {readonly string[]} confirmedMailboxes
 * @returns {SiteFacts}
 */
function siteFacts(siteOrigin, documents, confirmedMailboxes) {
  return {
    origin: siteOrigin,
    host: hostOf(siteOrigin),
    paths: new Set(Object.keys(documents).map(id => documents[id].path)),
    mailboxes: new Set(confirmedMailboxes.map(address => address.toLowerCase())),
  };
}

/**
 * The three ways a link may be written in a preview file. An allow-list: a
 * shape that is not one of these (a reference-style link, or one nobody has
 * thought of) is refused.
 *
 * @param {LinkFact} link
 * @returns {boolean}
 */
function isAcceptedLinkShape(link) {
  const isInline = link.raw.startsWith('[') && link.raw.endsWith(')');
  const isAngleBracket = link.raw.startsWith('<');
  const isBare = link.raw === link.text;
  return isInline || isAngleBracket || isBare;
}

/**
 * A bare address (typed with no link syntax) on the site's domain or a
 * subdomain of it, that is not a confirmed mailbox. The parser links it by
 * itself; the preview shows it as text. A written `mailto:` link and the
 * angle-bracket form are deliberate links and are never this.
 *
 * @param {LinkFact} link
 * @param {SiteFacts} site
 * @returns {boolean}
 */
function isBareUnconfirmedSiteAddress(link, site) {
  if (link.raw !== link.text || link.href !== `mailto:${link.raw}`) return false;
  const address = link.raw.toLowerCase();
  const onSite = new RegExp(`^[a-z0-9._%+-]+@(?:[a-z0-9-]+\\.)*${escapeRegExp(site.host)}$`);
  return onSite.test(address) && !site.mailboxes.has(address);
}

/**
 * The registry path a link target points at, when the target is exactly the
 * site origin plus that path; otherwise an empty string. The value returned is
 * the registry's own, and only when it is letters, digits and hyphens.
 *
 * @param {string} href
 * @param {SiteFacts} site
 * @returns {string}
 */
function registryPathOfTarget(href, site) {
  const origin = `https://${site.host}`;
  if (site.origin.toLowerCase() !== origin) return '';
  // The host compares without case, as rule 5 compares it.
  if (!href.startsWith('https://') || href.slice(0, origin.length).toLowerCase() !== origin) return '';
  const path = href.slice(origin.length);
  return site.paths.has(path) && /^\/[a-z0-9-]+$/.test(path) ? path : '';
}

/**
 * @param {LinkFact} link
 * @param {SiteFacts} site
 * @returns {LinkRewrite | null} `null`: the link renders as written.
 */
function previewLinkRewrite(link, site) {
  const path = registryPathOfTarget(link.href, site);
  if (path) return { path };
  if (isBareUnconfirmedSiteAddress(link, site)) return { asText: true };
  return null;
}

/**
 * Rules 3 to 10, the anchor rule and the block rule, on one document's text.
 *
 * @param {string} source Normalised text: see `normaliseLegalText()`.
 * @param {string} file
 * @param {SiteFacts & { publishedPaths: Set<string> }} site
 * @param {boolean} [isPreview] The preview profile: see the module header.
 * @returns {LegalProblem[]}
 */
function checkDocumentText(source, file, site, isPreview = false) {
  /** @type {LegalProblem[]} */
  const problems = [];
  /** @param {number | null} line @param {string} rule @param {string} summary */
  const add = (line, rule, summary) => {
    // One report per line and rule: an HTML element is two tokens on one line.
    const isRepeat = problems.some(p => p.line === line && p.rule === rule && p.summary === summary);
    if (!isRepeat) problems.push({ file, line, rule, summary });
  };

  /** @type {DocumentFacts} */
  let facts;
  try {
    facts = readDocument(source);
  } catch {
    // The parser's own message is dropped: it could carry document text.
    add(null, 'parse', 'document could not be parsed');
    return problems;
  }

  const lines = source.split('\n');

  if (isPreview) {
    // Rule 3 in preview: square brackets are allowed as text, so the scan is
    // not run. What it also caught is refused here, from the parse.
    for (const refusal of facts.previewRefusals) add(refusal.line, '3', refusal.summary);
    for (const link of facts.links) {
      if (!isAcceptedLinkShape(link)) add(link.line, '3', 'link is not an inline link or a bare address');
    }
    // A second net: the parser removes a definition from the page, so one it
    // collected without leaving a token to locate is still refused.
    if (facts.definitionCount > 0 && !facts.previewRefusals.some(r => r.summary === 'link definition')) {
      add(null, '3', 'link definition');
    }
  } else {
    // Rule 3: blank out every inline link, then no square bracket may be left.
    const chars = source.split('');
    for (const link of facts.links) {
      const isInline = /^\[[^[\]]*\]\([^[\]]*\)$/.test(link.raw);
      if (!isInline || link.offset < 0) continue;
      for (let i = link.offset; i < link.offset + link.raw.length; i += 1) {
        if (chars[i] !== '\n') chars[i] = ' ';
      }
    }
    chars
      .join('')
      .split('\n')
      .forEach((text, index) => {
        if (/[[\]]/.test(text)) add(index + 1, '3', 'square bracket outside an inline link');
      });
  }

  // Rule 5: link targets, autolinks included. A character reference inside a
  // target is refused outright: the browser resolves it, so the address the
  // reader reaches is not the one checked here. In preview a square bracket in
  // a target is refused the same way (the bracket scan is off there), and one
  // thing is excused: a bare unconfirmed address, which renders as text. The
  // excuse covers only the allow-list test, never the two refusals before it.
  for (const link of facts.links) {
    const hasReference = /&(?:#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/i.test(link.href);
    const hasBracket = isPreview && /[[\]]/.test(link.href);
    const isExcused = isPreview && isBareUnconfirmedSiteAddress(link, site);
    if (hasReference || hasBracket || (!isAllowedLinkTarget(link.href, site) && !isExcused)) {
      add(link.line, '5', 'link target is not allowed');
    }
  }

  // Rules 4, 6 and 7 are patterns. They read the source line by line, which
  // gives the exact line, and then each block's visible text (below).
  const host = escapeRegExp(site.host);
  const hostEnd = '(?![A-Za-z0-9-])(?!\\.[A-Za-z0-9])';
  const siteAddress = new RegExp(
    `(?<![A-Za-z0-9.@-])(?:https?://)?(?:www\\.)?${host}${hostEnd}(/[^\\s<>"'\`]*)`,
    'gi'
  );
  const siteMailbox = new RegExp(`[A-Za-z0-9._%+-]+@(?:[A-Za-z0-9-]+\\.)*${host}${hostEnd}`, 'gi');

  /**
   * @param {string} text
   * @param {(rule: string, summary: string) => void} found
   */
  const scanPatterns = (text, found) => {
    if (/\bDRAFT\b/.test(text)) found('4', 'reserved upper-case word');

    // `Array.from`: the project's compile target cannot loop over an iterator.
    for (const match of Array.from(text.matchAll(siteAddress))) {
      const path = match[1].replace(/#.*$/, '').replace(/[.,;:!?)\]*_]+$/, '');
      if (path === '' || path === '/') continue;
      if (!site.paths.has(path)) found('6', 'site address is not a registry path');
      else if (!site.publishedPaths.has(path)) {
        found(
          '6',
          isPreview
            ? 'site address points at a document that has no preview file'
            : 'site address points at a document that is not published'
        );
      }
    }

    // Rule 7 is not applied in preview: rule 5 and the renderer keep an
    // unconfirmed address from becoming a link.
    if (isPreview) return;

    for (const match of Array.from(text.matchAll(siteMailbox))) {
      if (!site.mailboxes.has(match[0].toLowerCase())) found('7', 'address is not a confirmed mailbox');
    }
  };

  lines.forEach((text, index) => {
    const line = index + 1;

    scanPatterns(text, (rule, summary) => add(line, rule, summary));

    // The date-line half of rule 8.
    if (/^[\s>*_#-]*(?:last\s+updated|effective(?:\s+date)?)[\s*_]*:/i.test(text)) {
      add(line, '8', 'date line in the document');
    }
  });

  /*
   * Rules 4, 6 and 7 again, on what the reader sees. A character escape or a
   * character reference in the source, or emphasis in the middle of a word,
   * hides a match from the line scan and still renders it. The second pass
   * reads each top-level block's visible text and reports at the block's first
   * line, and only a rule the line scan has not already reported inside that
   * block, so one finding is never reported twice.
   */
  for (const block of facts.blocks) {
    const lineScanRules = new Set(
      problems
        .filter(p => p.line !== null && p.line >= block.line && p.line <= block.endLine)
        .map(p => p.rule)
    );
    scanPatterns(block.text, (rule, summary) => {
      if (!lineScanRules.has(rule)) add(block.line, rule, summary);
    });
  }

  // Rule 8 (headings) and the anchor rule.
  /** @type {Set<string>} */
  const seenIds = new Set();
  for (const heading of facts.headings) {
    if (heading.depth === 1) {
      add(heading.line, '8', 'level-1 heading');
    } else if (heading.depth === 2 || heading.depth === 3) {
      if (!heading.id) add(heading.line, 'anchor', 'heading has no anchor text');
      else if (seenIds.has(heading.id)) add(heading.line, 'anchor', 'duplicate heading anchor');
      else seenIds.add(heading.id);
    }
  }

  // Rule 9: raw HTML, by the renderer's own parse.
  for (const line of facts.htmlLines) add(line, '9', 'raw HTML');

  // Code blocks and block quotes: the page has no style for either, so they
  // are refused rather than rendered unstyled. Inline code is unaffected.
  for (const block of facts.refusedBlocks) add(block.line, 'block', block.summary);

  // Rule 10: an ordered list's numbers run consecutively from its first.
  for (const list of facts.orderedLists) {
    const numbers = list.items.map(item => Number(/^\s*(\d+)/.exec(item.raw)?.[1]));
    const wrong = numbers.findIndex((number, index) => number !== numbers[0] + index);
    if (wrong >= 0) add(list.items[wrong].line, '10', 'ordered list numbers are not consecutive');
  }

  return problems.sort((a, b) => (a.line ?? 0) - (b.line ?? 0));
}

/**
 * The guard. Checks the registry and every document, and returns the problems.
 *
 * @param {LegalCheckInput} input
 * @returns {LegalProblem[]} An empty array when everything passes.
 */
export function checkLegalDocuments({
  documents,
  files,
  confirmedMailboxes,
  siteOrigin,
  otherFiles = [],
  skipDateRule = false,
  profile,
  contentDir = profile === 'preview' ? 'content/legal-preview' : 'content/legal',
  registryFile = 'lib/marketing/legal-registry.json',
}) {
  const isPreview = isPreviewProfile(profile);

  /** @type {LegalProblem[]} */
  const problems = [];
  const ids = Object.keys(documents);

  /** @param {string} id */
  const hasPreviewText = id => documents[id].status === 'pending' && (files[id] ?? '').trim() !== '';
  const site = {
    ...siteFacts(siteOrigin, documents, confirmedMailboxes),
    // Rule 6's set. In preview a pending document with a file counts too.
    publishedPaths: new Set(
      ids
        .filter(id => documents[id].status === 'published' || (isPreview && hasPreviewText(id)))
        .map(id => documents[id].path)
    ),
  };

  // Rule 1, last part: a file under any other name walks around the registry.
  for (const name of otherFiles) {
    problems.push({
      file: `${contentDir}/${name}`,
      line: null,
      rule: '1',
      summary: 'file name is not a registry document',
    });
  }

  for (const id of ids) {
    const doc = documents[id];
    const file = `${contentDir}/${id}.md`;
    const registry = `${registryFile} (${id})`;
    const text = files[id] ?? null;

    if (doc.status !== 'pending' && doc.status !== 'published') {
      problems.push({ file: registry, line: null, rule: '2', summary: 'status is not recognised' });
      continue;
    }

    if (isPreview) {
      // The preview is for pending documents only: a published document is
      // read from the strict directory, and a file for it here is ignored.
      if (doc.status === 'published') continue;
      if (text === null) {
        problems.push({ file, line: null, rule: '1', summary: 'pending document has no preview file' });
      } else if (text.trim() === '') {
        problems.push({ file, line: null, rule: '1', summary: 'preview file is empty' });
      } else {
        problems.push(...checkDocumentText(text, file, site, true));
      }
      continue;
    }

    if (doc.status === 'pending') {
      if (text !== null) problems.push({ file, line: null, rule: '1', summary: 'pending document has a file' });
      continue;
    }

    if (!skipDateRule) {
      if (!isIsoDate(doc.lastUpdated)) {
        problems.push({ file: registry, line: null, rule: '2', summary: 'lastUpdated is missing or not a date' });
      }
      if (doc.effectiveDate !== null && !isIsoDate(doc.effectiveDate)) {
        problems.push({ file: registry, line: null, rule: '2', summary: 'effectiveDate is not a date' });
      }
    }

    if (text === null) {
      problems.push({ file, line: null, rule: '1', summary: 'published document has no file' });
    } else if (text.trim() === '') {
      problems.push({ file, line: null, rule: '1', summary: "published document's file is empty" });
    } else {
      problems.push(...checkDocumentText(text, file, site));
    }
  }

  return problems;
}

/**
 * The message the build log and the command-line check print. It names files,
 * lines and rules, and never quotes a document.
 *
 * @param {LegalProblem[]} problems
 * @returns {string}
 */
export function formatLegalProblems(problems) {
  const count = `${problems.length} ${problems.length === 1 ? 'problem' : 'problems'}`;
  const rows = problems.map(problem => {
    const where = problem.line === null ? problem.file : `${problem.file}:${problem.line}`;
    return `  ${where}  rule ${problem.rule}  ${problem.summary}`;
  });
  return `Legal documents failed verification: ${count}\n\n${rows.join('\n')}\n`;
}

// ── The renderer ────────────────────────────────────────────────────────────

/**
 * Renders a document that has already passed the guard.
 *
 * With `profile: 'preview'` (and the registry values, which are then required)
 * two kinds of link are written differently: see `previewLinkRewrite()`.
 *
 * @param {string} source Normalised text: `\n` line endings, no byte-order mark.
 * @param {LegalRenderOptions} [options]
 * @returns {{ html: string, contents: LegalContentsEntry[] }}
 */
export function renderLegalDocument(
  source,
  { file = 'legal document', profile, documents, siteOrigin, confirmedMailboxes } = {}
) {
  try {
    /** @type {SiteFacts | undefined} */
    let rewriteFor;
    if (isPreviewProfile(profile)) {
      if (!documents || !siteOrigin || !confirmedMailboxes) throw new Error('registry values missing');
      rewriteFor = siteFacts(siteOrigin, documents, confirmedMailboxes);
    }
    const facts = readDocument(source, rewriteFor);
    const html = legalMarked.parser(facts.tokens);
    const contents = facts.headings
      .filter(heading => heading.depth === 2 && heading.id !== '')
      .map(heading => ({ id: heading.id, label: heading.label }));
    return { html, contents };
  } catch {
    // Re-thrown without the cause: a parser error can quote the text it failed
    // on, and this message ends up in a build log.
    throw new Error(`Legal document could not be rendered: ${file}`);
  }
}
