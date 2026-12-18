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
 * ─────────────────────────────────────────────────────────────────────────────
 * THE DRAFT PREVIEW (temporary: removed when the documents are published)
 *
 * When the build asks for the preview (`legal-preview.ts`), a `pending`
 * document is rendered from `content/legal-preview/<id>.md` as a marked draft.
 * Two locks, both of which must agree:
 *
 *   1. the setting has the exact value, and
 *   2. the site being built is on the allow-list below (`PREVIEW_SITES`).
 *
 * The second lock is here, before any preview file is read, and it fails the
 * build. With the setting off none of this runs and the preview directory is
 * never looked at.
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
import { isLegalPreviewEnabled } from '@/lib/marketing/legal-preview';
import {
  checkLegalDocuments,
  formatLegalProblems,
  normaliseLegalText,
  renderLegalDocument,
} from '@/lib/marketing/legal-markdown.mjs';

/** Where a published document's text lives, relative to the repo root. */
const CONTENT_DIR = 'content/legal';

/** Where a draft's text lives. Used in messages; the path itself is written as literals where it is read. */
const PREVIEW_DIR = 'content/legal-preview';

/**
 * The sites that may show the draft preview, by the value the host gives the
 * build in `VERCEL_PROJECT_PRODUCTION_URL`: the staging site, and a local
 * build that sets the value by hand.
 *
 * An allow-list on purpose. It fails closed: a site that is not named here,
 * and a build that has no value at all, cannot show a draft. A test for "not
 * the production site" would pass in both of those cases.
 */
const PREVIEW_SITES: readonly string[] = ['agentspilot-marketing.vercel.app', 'localhost'];

export interface LegalContentsEntry {
  id: string;
  /** Plain text. Render it as text, never as HTML. */
  label: string;
}

export type LoadedLegalDocument =
  | { status: 'pending' }
  | { status: 'published'; html: string; contents: LegalContentsEntry[] }
  /** A `pending` document shown as a marked draft. Only when the preview is on. */
  | { status: 'preview'; html: string; contents: LegalContentsEntry[] };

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

/**
 * The second lock. Throws unless the site being built is on the allow-list.
 * An exact comparison: no trimming, no letter-case folding, no "ends with".
 * A missing value throws. The message names the setting and the site value,
 * and no document.
 */
function assertPreviewSite(): void {
  const site = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (site !== undefined && PREVIEW_SITES.includes(site)) return;
  throw new Error(
    'Legal preview refused: NEXT_PUBLIC_LEGAL_PREVIEW is on, but this site is not a preview site ' +
      `(VERCEL_PROJECT_PRODUCTION_URL: ${site === undefined || site === '' ? 'not set' : site}).`
  );
}

/**
 * `readDocumentFiles()` for the preview directory. A copy rather than a shared
 * helper that takes the directory: the path has to be a literal in the same
 * function that reads it (see the note in `readDocumentFiles()`), and the copy
 * leaves that function untouched. Called only when the preview is on.
 */
function readPreviewFiles(): {
  files: Record<LegalDocumentId, string | null>;
  otherFiles: string[];
} {
  const files = Object.fromEntries(legalDocumentIds.map(id => [id, null])) as Record<
    LegalDocumentId,
    string | null
  >;
  const otherFiles: string[] = [];

  // Literals, kept in step with PREVIEW_DIR by hand.
  const dir = path.join(process.cwd(), 'content', 'legal-preview');
  if (!fs.existsSync(dir)) return { files, otherFiles };

  const idByFileName = new Map(legalDocumentIds.map(id => [`${id}.md`, id]));
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const id = entry.isFile() ? idByFileName.get(entry.name) : undefined;
    if (id) files[id] = normaliseLegalText(fs.readFileSync(path.join(dir, entry.name), 'utf8'));
    else otherFiles.push(entry.name);
  }
  otherFiles.sort();

  return { files, otherFiles };
}

/**
 * The drafts, for every `pending` document. A `published` document is never
 * here: it is read from `content/legal/` whatever the setting says.
 *
 * @throws when the site may not show a preview, or a preview file fails the check.
 */
function loadPreview(): Partial<Record<LegalDocumentId, LoadedLegalDocument>> {
  // Before any preview file is read.
  assertPreviewSite();

  const { files, otherFiles } = readPreviewFiles();
  const registry = { documents: legalDocuments, confirmedMailboxes, siteOrigin: legalSiteOrigin };

  const problems = checkLegalDocuments({
    ...registry,
    files,
    otherFiles,
    contentDir: PREVIEW_DIR,
    profile: 'preview',
  });
  if (problems.length > 0) throw new Error(formatLegalProblems(problems));

  const drafts: Partial<Record<LegalDocumentId, LoadedLegalDocument>> = {};
  for (const id of legalDocumentIds) {
    const text = files[id];
    if (legalDocuments[id].status !== 'pending' || text === null) continue;
    const { html, contents } = renderLegalDocument(text, {
      ...registry,
      file: `${PREVIEW_DIR}/${id}.md`,
      profile: 'preview',
    });
    drafts[id] = { status: 'preview', html, contents };
  }
  return drafts;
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

  // Only when the preview is on. Off, the preview directory is never looked at.
  const drafts = isLegalPreviewEnabled ? loadPreview() : {};

  // Rendering happens only after the check found nothing.
  return Object.fromEntries(
    legalDocumentIds.map((id): [LegalDocumentId, LoadedLegalDocument] => {
      const text = files[id];
      if (legalDocuments[id].status !== 'published' || text === null) {
        return [id, drafts[id] ?? { status: 'pending' }];
      }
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
