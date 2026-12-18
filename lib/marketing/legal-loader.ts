/**
 * Reads, checks and renders the legal documents during the build.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * THIS IS THE ONLY GATE
 *
 * The site has no CI and `next.config.mjs` lets type and lint errors through,
 * so the one thing that can stop a bad document from shipping is an exception
 * thrown while a legal page is prerendered. `loadLegalDocument()` is where it
 * is thrown.
 *
 * Every legal page calls it, and each call checks **all** the documents, not
 * only its own. A problem in one document therefore fails every legal page.
 * The check also runs while every document is pending: a file that exists for
 * a pending document is itself a failure, so text and status can only arrive
 * together.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * SERVER ONLY, BUILD TIME ONLY
 *
 * `import 'server-only'` makes importing this module from a client component a
 * build error, so neither the file system code nor the Markdown renderer can
 * reach a browser bundle. Each legal page also exports `dynamic = 'error'`, so
 * this never runs for a request in production: the pages are static files.
 *
 * The rules themselves live in `legal-markdown.mjs`, which the command-line
 * check (`npm run verify:legal`) calls too. This module only reads the files
 * and throws.
 *
 * @module lib/marketing/legal-loader
 */

import 'server-only';

import fs from 'node:fs';
import path from 'node:path';

import {
  confirmedMailboxes,
  legalDocumentIds,
  legalDocuments,
  legalSiteOrigin,
  type LegalDocumentId,
} from '@/lib/marketing/legal';
import {
  checkLegalDocuments,
  formatLegalProblems,
  normaliseLegalText,
  renderLegalDocument,
} from '@/lib/marketing/legal-markdown.mjs';

/** Where a published document's text lives, relative to the repo root. */
const CONTENT_DIR = 'content/legal';

export interface LegalContentsEntry {
  id: string;
  /** Plain text. Render it as text, never as HTML. */
  label: string;
}

export type LoadedLegalDocument =
  | { status: 'pending' }
  | { status: 'published'; html: string; contents: LegalContentsEntry[] };

/**
 * Reads `<id>.md` for every registry id. The file name comes from the id and
 * nothing else. A missing directory or file is "no file", not an error; any
 * other entry in the directory is returned by name, for the check to refuse.
 */
function readDocumentFiles(): {
  files: Record<LegalDocumentId, string | null>;
  otherFiles: string[];
} {
  const files = Object.fromEntries(legalDocumentIds.map(id => [id, null])) as Record<
    LegalDocumentId,
    string | null
  >;
  const otherFiles: string[] = [];

  // Written out as literals, and kept in step with CONTENT_DIR by hand: the
  // build's file tracer can follow a literal path and includes only this
  // directory. A computed path makes it include the whole project folder,
  // build cache and all, in each legal page's server bundle.
  const dir = path.join(process.cwd(), 'content', 'legal');
  if (!fs.existsSync(dir)) return { files, otherFiles };

  const idByFileName = new Map(legalDocumentIds.map(id => [`${id}.md`, id]));
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const id = entry.isFile() ? idByFileName.get(entry.name) : undefined;
    // Normalised by the check's own function, the one the command line uses.
    if (id) files[id] = normaliseLegalText(fs.readFileSync(path.join(dir, entry.name), 'utf8'));
    else otherFiles.push(entry.name);
  }
  otherFiles.sort();

  return { files, otherFiles };
}

function loadAll(): Record<LegalDocumentId, LoadedLegalDocument> {
  const { files, otherFiles } = readDocumentFiles();

  const problems = checkLegalDocuments({
    documents: legalDocuments,
    files,
    otherFiles,
    confirmedMailboxes,
    siteOrigin: legalSiteOrigin,
    contentDir: CONTENT_DIR,
  });
  if (problems.length > 0) {
    // The message names files, lines and rules. It never quotes a document.
    throw new Error(formatLegalProblems(problems));
  }

  // Rendering happens only after the check found nothing.
  return Object.fromEntries(
    legalDocumentIds.map((id): [LegalDocumentId, LoadedLegalDocument] => {
      const text = files[id];
      if (legalDocuments[id].status !== 'published' || text === null) return [id, { status: 'pending' }];
      const { html, contents } = renderLegalDocument(text, { file: `${CONTENT_DIR}/${id}.md` });
      return [id, { status: 'published', html, contents }];
    })
  ) as Record<LegalDocumentId, LoadedLegalDocument>;
}

/*
 * Memoised for the life of the build process. A failure is not cached: every
 * legal page that asks gets the same exception.
 */
let loaded: Record<LegalDocumentId, LoadedLegalDocument> | undefined;

/**
 * The document to render for a legal page.
 *
 * @throws when any document or the registry fails the check.
 */
export function loadLegalDocument(id: LegalDocumentId): LoadedLegalDocument {
  loaded ??= loadAll();
  return loaded[id];
}
