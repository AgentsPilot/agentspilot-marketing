/**
 * Check the legal documents the way the build does, without running a build.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHAT THIS IS FOR
 *
 * The site has no CI. The only thing that stops a bad document from shipping
 * is an exception thrown while a legal page is prerendered, and that exception
 * comes from `checkLegalDocuments()` in `lib/marketing/legal-markdown.mjs`.
 *
 * This script calls the same function, so "it passed here" and "the build will
 * pass" are one statement, not two implementations that can drift.
 *
 *   npm run verify:legal                    the registry and content/legal/
 *   npm run verify:legal -- --dir <path>    files kept somewhere else
 *   npm run verify:legal -- --self-test     prove each rule can fail
 *
 * and, while the draft preview exists (temporary, removed with it):
 *
 *   npm run verify:legal -- --preview                 content/legal-preview/
 *   npm run verify:legal -- --dir <path> --preview    the same check, elsewhere
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * THE --preview CHECK
 *
 * Exactly the call the build makes when the preview is on, and nothing else:
 * the real registry, the preview profile, so every `pending` document must
 * have its file in the directory. A directory that is missing is every file
 * missing. It checks text only. Whether a site may show the preview is the
 * build's decision, and this script reads no setting.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * THE --dir CHECK
 *
 * For checking files before they are added to the site. A document whose file
 * (`<id>.md`) is in the directory is treated as published; one whose file is
 * absent is treated as pending. So a link from a present document to an absent
 * one fails, which is the question that matters on the day. The registry dates
 * are not set at that point, so the date rule is skipped, and the output says
 * so. A file under any other name fails: a misspelt name must not be skipped
 * in silence.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHAT IT PRINTS
 *
 * File, line, rule and a fixed phrase. Never a document's text.
 *
 * CommonJS like its siblings. The check itself is an ES module (its one
 * dependency ships no other form), so it is loaded with `import()`, by a
 * relative specifier: Node refuses an absolute Windows path there.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const registry = require('../../lib/marketing/legal-registry.json');

const CONTENT_DIR = 'content/legal';
const PREVIEW_DIR = 'content/legal-preview';

/**
 * Reads `<id>.md` for each id from a directory. A missing directory is "no
 * files". Anything else in the directory is returned by name. The text is
 * normalised by the check's own function, the one the build uses.
 */
function readDocuments(legal, dir, ids) {
  const files = Object.fromEntries(ids.map(id => [id, null]));
  const otherFiles = [];
  if (!fs.existsSync(dir)) return { files, otherFiles, exists: false };

  const wanted = new Map(ids.map(id => [`${id}.md`, id]));
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const id = entry.isFile() ? wanted.get(entry.name) : undefined;
    if (id) files[id] = legal.normaliseLegalText(fs.readFileSync(path.join(dir, entry.name), 'utf8'));
    else otherFiles.push(entry.name);
  }
  return { files, otherFiles, exists: true };
}

function report(label, problems, legal) {
  if (problems.length > 0) {
    console.error(`\n${label} FAILED\n`);
    console.error(legal.formatLegalProblems(problems));
    return 1;
  }
  return 0;
}

// ── Default: the registry and content/legal/ ────────────────────────────────

function runDefault(legal) {
  const ids = Object.keys(registry.documents);
  const { files, otherFiles } = readDocuments(legal, path.join(ROOT, CONTENT_DIR), ids);

  for (const id of ids) console.log(`  ${id}: ${registry.documents[id].status}`);

  const problems = legal.checkLegalDocuments({
    documents: registry.documents,
    files,
    otherFiles,
    confirmedMailboxes: registry.confirmedMailboxes,
    siteOrigin: registry.siteOrigin,
  });

  const failed = report('verify:legal', problems, legal);
  if (!failed) console.log('verify:legal passed — the registry and the documents agree');
  return failed;
}

// ── --dir: files kept outside the site ──────────────────────────────────────

function runDirectory(legal, dirArgument) {
  const dir = path.resolve(dirArgument);
  const shown = dirArgument.replace(/\\/g, '/').replace(/\/+$/, '');
  const ids = Object.keys(registry.documents);
  const { files, otherFiles, exists } = readDocuments(legal, dir, ids);

  if (!exists) {
    console.error(`\nverify:legal FAILED\n\n  ${shown}  directory not found\n`);
    return 1;
  }
  const present = ids.filter(id => files[id] !== null);
  if (present.length === 0 && otherFiles.length === 0) {
    console.error(`\nverify:legal FAILED\n\n  ${shown}  no document file found (expected ${ids.map(id => `${id}.md`).join(', ')})\n`);
    return 1;
  }

  // A file that is present is published; one that is absent is pending.
  const documents = Object.fromEntries(
    ids.map(id => [id, { ...registry.documents[id], status: files[id] !== null ? 'published' : 'pending' }])
  );
  for (const id of ids) console.log(`  ${id}: ${files[id] !== null ? 'file present, checked as published' : 'no file, treated as pending'}`);
  console.log('  not applied here: the registry dates (rule 2) and "a pending document has a file" (rule 1)');

  const problems = legal.checkLegalDocuments({
    documents,
    files,
    otherFiles,
    confirmedMailboxes: registry.confirmedMailboxes,
    siteOrigin: registry.siteOrigin,
    skipDateRule: true,
    contentDir: shown,
  });
  if (present.length === 0) {
    problems.push({ file: shown, line: null, rule: '1', summary: 'no document file found' });
  }

  const failed = report('verify:legal', problems, legal);
  if (failed) return failed;

  // The check passed, so each file is also put through the renderer once.
  for (const id of present) {
    const { html, contents } = legal.renderLegalDocument(files[id], { file: `${shown}/${id}.md` });
    const tables = (html.match(/<div data-legal-table /g) || []).length;
    console.log(`  ${id}: renders — ${contents.length} contents entries, ${tables} tables`);
  }
  console.log(`verify:legal passed — ${present.length} of ${ids.length} documents checked in ${shown}`);
  return 0;
}

// ── --preview: the draft files, as the build checks them ────────────────────

function runPreview(legal, dirArgument) {
  const dir = dirArgument === null ? path.join(ROOT, PREVIEW_DIR) : path.resolve(dirArgument);
  const shown = dirArgument === null ? PREVIEW_DIR : dirArgument.replace(/\\/g, '/').replace(/\/+$/, '');
  const ids = Object.keys(registry.documents);
  // A missing directory is "no files": the check reports each one, as the build does.
  const { files, otherFiles } = readDocuments(legal, dir, ids);
  const site = {
    documents: registry.documents,
    confirmedMailboxes: registry.confirmedMailboxes,
    siteOrigin: registry.siteOrigin,
    profile: 'preview',
  };

  for (const id of ids) console.log(`  ${id}: ${registry.documents[id].status}`);

  const problems = legal.checkLegalDocuments({ ...site, files, otherFiles, contentDir: shown });
  const failed = report('verify:legal --preview', problems, legal);
  if (failed) return failed;

  // The check passed, so each draft is also put through the renderer once.
  const drafts = ids.filter(id => registry.documents[id].status === 'pending');
  for (const id of drafts) {
    const { html, contents } = legal.renderLegalDocument(files[id], { ...site, file: `${shown}/${id}.md` });
    const tables = (html.match(/<div data-legal-table /g) || []).length;
    console.log(`  ${id}: renders as a draft — ${contents.length} contents entries, ${tables} tables`);
  }
  console.log(`verify:legal --preview passed — ${drafts.length} of ${ids.length} documents checked in ${shown}`);
  return 0;
}

// ── --self-test: every rule fails on a bad input ────────────────────────────

function runSelfTest(legal) {
  let passed = 0;
  let failed = 0;
  const say = (ok, name, detail) => {
    if (ok) passed += 1;
    else failed += 1;
    console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `  (${detail})`}`);
  };

  /*
   * A registry made up for the test: the real ids and paths, with states that
   * do not depend on what the committed registry says today. Only `dpa` is
   * published, so a link to any other document is a link to a pending one.
   */
  const documents = () => ({
    privacy: { path: '/privacy', status: 'pending', lastUpdated: null, effectiveDate: null },
    terms: { path: '/terms', status: 'pending', lastUpdated: null, effectiveDate: null },
    dpa: { path: '/dpa', status: 'published', lastUpdated: '2026-01-01', effectiveDate: null },
    subprocessors: { path: '/subprocessors', status: 'pending', lastUpdated: null, effectiveDate: null },
  });
  const SITE = { confirmedMailboxes: ['support@agentspilot.ai'], siteOrigin: 'https://agentspilot.ai' };

  // Six lines. A bad case adds its text after a blank line, so at line 8.
  const BASE = [
    '## Sample heading',
    '',
    '1. One.',
    '2. Two.',
    '',
    'Sample text with [a link](https://agentspilot.ai/dpa) and support@agentspilot.ai.',
    '',
  ].join('\n');
  const withLine = extra => `${BASE}\n${extra}\n`;

  const check = ({ text = BASE, docs = {}, files = {}, ...rest }) => {
    const all = documents();
    for (const id of Object.keys(docs)) Object.assign(all[id], docs[id]);
    return legal.checkLegalDocuments({
      documents: all,
      files: { privacy: null, terms: null, subprocessors: null, dpa: text, ...files },
      ...SITE,
      ...rest,
    });
  };

  const shape = problems => problems.map(p => `${p.rule}@${p.line === null ? '-' : p.line}`).join(' ');
  /** `expected` is a list like ['3@8']: rule 3 at line 8. `-` is "no line". */
  const matches = (problems, expected) => shape(problems) === expected.join(' ');
  const expectProblems = (name, problems, expected) =>
    say(matches(problems, expected), name, `expected ${expected.join(' ') || 'no problem'}, got ${shape(problems) || 'no problem'}`);

  // 1. The comparison itself can fail, and the clean inputs are clean.
  say(!matches([{ rule: '3', line: 8 }], ['4@8']) && !matches([], ['3@8']) && !matches([{ rule: '3', line: 8 }], []),
    'the comparison rejects a wrong rule, a missing problem and an unexpected one');

  const cleanBase = check({});
  expectProblems('clean: the small base text has no problem', cleanBase, []);
  if (cleanBase.length > 0) {
    console.log('\n  The clean base text reports a problem, so no other case can be trusted.');
  }

  const fixture = legal.normaliseLegalText(fs.readFileSync(path.join(__dirname, 'fixtures', 'legal-sample.md'), 'utf8'));
  expectProblems('clean: the sample fixture, published and dated, has no problem', check({ text: fixture }), []);

  // 2. The fixture renders with the expected structure.
  const { html, contents } = legal.renderLegalDocument(fixture);
  const count = pattern => (html.match(pattern) || []).length;
  const renderChecks = [
    ['slug id on an unnumbered section', html.includes('<h2 id="sample-overview">')],
    ['section-N id', html.includes('<h2 id="section-1">')],
    ['section-N-N id on a subsection', html.includes('<h3 id="section-1-1">')],
    ['slug id on an unnumbered subsection', html.includes('<h3 id="a-subsection-with-no-number">')],
    ['annex-N id', html.includes('<h2 id="annex-1">')],
    ['six contents entries, level-2 headings only', contents.length === 6 && contents.every(e => !e.id.startsWith('section-1-'))],
    ['contents ids in document order', contents.map(e => e.id).join(' ') === 'sample-overview section-1 section-2 section-3 section-4 annex-1'],
    ['a list that starts above 1 keeps its number', html.includes('<ol start="3">')],
    ['eleven items in the long list', /<ol>\n(?:<li>[\s\S]*?<\/li>\n){11}<\/ol>/.test(html)],
    ['nested bullets and a continuation paragraph inside an item', /<li><p>[^<]*<\/p>\n<ul>\n(?:<li>[^<]*<\/li>\n)+<\/ul>\n<p>[^<]*<\/p>\n<\/li>/.test(html)],
    ['three table regions', count(/<div data-legal-table role="region" tabindex="0" aria-labelledby="/g) === 3 && count(/<table>/g) === 3],
    ['each table is named by the heading above it', ['section-4', 'section-4-1', 'section-4-2'].every(id => html.includes(`aria-labelledby="${id}"`))],
    ['header cells carry scope', count(/<th scope="col">/g) === 9 && count(/<th>/g) === 0],
    ['inline code', html.includes('<code>inline code</code>')],
    ['rules between sections', count(/<hr>/g) === 5],
    ['an in-site link, an outside link and the mailbox link', html.includes('<a href="https://agentspilot.ai/dpa">') && html.includes('<a href="https://example.com/">') && html.includes('<a href="mailto:support@agentspilot.ai">')],
    ['no class, style or script in the output', !/\sclass=|\sstyle=|<script/i.test(html)],
    ['no level-1 heading in the output', !/<h1[\s>]/.test(html)],
  ];
  for (const [name, ok] of renderChecks) say(ok, `render: ${name}`);

  const labelled = legal.renderLegalDocument("## Tom & Jerry's **bold** `code` &amp; text\n\nSample.\n");
  say(labelled.contents.length === 1 && labelled.contents[0].label === "Tom & Jerry's bold code & text" && labelled.contents[0].id === 'tom-jerry-s-bold-code-text',
    'render: a contents label is the visible text, with no entity and no markup', JSON.stringify(labelled.contents));
  say(legal.renderLegalDocument('| A | B |\n|---|---|\n| a | b |\n').html.includes('<div data-legal-table role="region" tabindex="0" aria-label="Table">'),
    'render: a table before any heading is named "Table"');

  // A file saved with a byte-order mark and `\r\n` endings is the same text.
  const unmarked = legal.normaliseLegalText(`\uFEFF${BASE.replace(/\n/g, '\r\n')}`);
  say(unmarked === BASE && check({ text: unmarked }).length === 0 && legal.renderLegalDocument(unmarked).html.startsWith('<h2 id="sample-heading">'),
    'normalise: a leading byte-order mark and \\r\\n endings leave no problem, and the first heading keeps its id');

  // A failure inside the renderer is re-thrown naming the file and nothing else.
  let renderError = null;
  try {
    legal.renderLegalDocument(undefined, { file: 'content/legal/x.md' });
  } catch (error) {
    renderError = error;
  }
  say(renderError instanceof Error && renderError.message === 'Legal document could not be rendered: content/legal/x.md' && !('cause' in renderError) && renderError.cause === undefined,
    'render: a renderer failure is re-thrown with a neutral message and no cause');

  // 3. Each rule fails on one bad input, at the expected line.
  const bad = [
    ['rule 1: a published document with no file', check({ files: { dpa: null } }), ['1@-']],
    ['rule 1: a published document with an empty file', check({ text: '  \n\n' }), ['1@-']],
    ['rule 1: a pending document with a file', check({ files: { terms: BASE } }), ['1@-']],
    ['rule 1: a file whose name is not a registry document', check({ otherFiles: ['notes.md'] }), ['1@-']],
    ['rule 2: no lastUpdated', check({ docs: { dpa: { lastUpdated: null } } }), ['2@-']],
    ['rule 2: a date the calendar does not have', check({ docs: { dpa: { lastUpdated: '2026-02-30' } } }), ['2@-']],
    ['rule 2: a date in another form', check({ docs: { dpa: { lastUpdated: '01/02/2026' } } }), ['2@-']],
    ['rule 2: an effectiveDate that is not a date', check({ docs: { dpa: { effectiveDate: 'soon' } } }), ['2@-']],
    ['rule 2: a status that is not recognised', check({ docs: { terms: { status: 'live' } } }), ['2@-']],
    ['rule 3: a square bracket in a sentence', check({ text: withLine('Sample text with a [bracket] in it.') }), ['3@8']],
    ['rule 3: an image', check({ text: withLine('![sample](https://example.com/a.png)') }), ['3@8']],
    ['rule 3: a task-list box', check({ text: withLine('- [ ] sample item') }), ['3@8']],
    ['rule 3: an escaped bracket', check({ text: withLine('Sample \\[text\\] here.') }), ['3@8']],
    ['rule 3: a bracket inside code', check({ text: withLine('Sample `a[0]` here.') }), ['3@8']],
    ['rule 3: a bracket inside link text', check({ text: withLine('[a [b] c](https://example.com/)') }), ['3@8']],
    ['rule 3: a reference-style link', check({ text: withLine('[sample][ref]\n\n[ref]: https://example.com/') }), ['3@8', '3@10']],
    ['rule 4: the reserved word', check({ text: withLine('This is a DRAFT line.') }), ['4@8']],
    ['rule 5: a relative path', check({ text: withLine('[sample](/dpa)') }), ['5@8']],
    ['rule 5: a repository-style path', check({ text: withLine('[sample](../docs/sample.md)') }), ['5@8']],
    ['rule 5: http', check({ text: withLine('[sample](http://example.com/)') }), ['5@8']],
    ['rule 5: a mailto that is not a confirmed mailbox', check({ text: withLine('[sample](mailto:someone@example.com)') }), ['5@8']],
    ['rule 5: a fragment alone', check({ text: withLine('[sample](#section-1)') }), ['5@8']],
    ['rule 5: a registry path with a fragment', check({ text: withLine('[sample](https://agentspilot.ai/dpa#section-1)') }), ['5@8']],
    ['rule 5: the www form of the site', check({ text: withLine('[sample](https://www.agentspilot.ai/dpa)') }), ['5@8']],
    ['rule 5: an address on another domain, which the renderer links by itself', check({ text: withLine('Write to someone@example.com today.') }), ['5@8']],
    ['rule 6: a site path that is not in the registry', check({ text: withLine('See agentspilot.ai/unknown for more.') }), ['6@8']],
    ['rule 6: a site path whose document is pending', check({ text: withLine('See agentspilot.ai/terms for more.') }), ['6@8']],
    ['rules 5 and 6: the same, written as a full address', check({ text: withLine('See https://agentspilot.ai/unknown for more.') }), ['5@8', '6@8']],
    ['rule 7: an unconfirmed mailbox, in code', check({ text: withLine('Sample `nobody@agentspilot.ai` here.') }), ['7@8']],
    ['rules 5 and 7: an unconfirmed mailbox, in a sentence', check({ text: withLine('Write to nobody@agentspilot.ai today.') }), ['5@8', '7@8']],
    ['rule 7: an unconfirmed mailbox on a subdomain', check({ text: withLine('Sample `nobody@mail.agentspilot.ai` here.') }), ['7@8']],
    ['rule 8: a level-1 heading', check({ text: withLine('# Sample title') }), ['8@8']],
    ['rule 8: a level-1 heading, underlined form', check({ text: withLine('Sample title\n============') }), ['8@8']],
    ['rule 8: a "Last updated" line in bold', check({ text: withLine('**Last updated:** some day') }), ['8@8']],
    ['rule 8: a "LAST UPDATED" line in upper case', check({ text: withLine('LAST UPDATED: some day') }), ['8@8']],
    ['rule 8: an "Effective date" line', check({ text: withLine('**Effective date**: some day') }), ['8@8']],
    ['rule 9: an inline HTML element', check({ text: withLine('Sample <span>text</span> here.') }), ['9@8']],
    ['rule 9: an HTML block', check({ text: withLine('<div>\nsample\n</div>') }), ['9@8']],
    ['rule 9: an HTML comment', check({ text: withLine('<!-- sample -->') }), ['9@8']],
    // What the reader sees, not only what the source line holds.
    ['rule 7: an unconfirmed mailbox behind a backslash escape', check({ text: withLine('Write to nobody\\@agentspilot.ai today.') }), ['7@8']],
    ['rule 7: an unconfirmed mailbox behind a character reference', check({ text: withLine('Write to nobody&#64;agentspilot.ai today.') }), ['7@8']],
    ['rule 6: an unknown site path behind a backslash escape', check({ text: withLine('See agentspilot.ai\\/unknown for more.') }), ['6@8']],
    ['rule 6: an unknown site path behind a character reference', check({ text: withLine('See agentspilot.ai&#47;unknown for more.') }), ['6@8']],
    ['rule 4: the reserved word behind a character reference', check({ text: withLine('This is a D&#82;AFT line.') }), ['4@8']],
    ['rule 4: the reserved word split by emphasis', check({ text: withLine('This is a DR**AFT** line.') }), ['4@8']],
    ['rule 4: on the second line of a block, reported once, at its own line', check({ text: withLine('Sample first line\nand a DRAFT second line.') }), ['4@9']],
    ['rule 7: an unconfirmed mailbox behind a named reference', check({ text: withLine('Write to nobody&commat;agentspilot.ai today.') }), ['7@8']],
    ['rule 6: an unknown site path behind a named reference', check({ text: withLine('See agentspilot.ai&sol;unknown for more.') }), ['6@8']],
    ['rule 6: the site host behind a named reference', check({ text: withLine('See agentspilot&period;ai/unknown for more.') }), ['6@8']],
    ['rule 5: a character reference in a link path', check({ text: withLine('[sample](https://agentspilot.ai&#47;unknown)') }), ['5@8']],
    ['rule 5: a character reference in a link host', check({ text: withLine('[sample](https://www&#46;agentspilot.ai/dpa)') }), ['5@8']],
    ['block: a fenced code block', check({ text: withLine('```\nsample\n```') }), ['block@8']],
    ['block: a paragraph indented four spaces', check({ text: withLine('    Sample indented text.') }), ['block@8']],
    ['block: a block quote', check({ text: withLine('> Sample quoted text.') }), ['block@8']],
    ['rule 10: the same number on every item', check({ text: withLine('1. Sample.\n1. Sample.\n1. Sample.') }), ['10@9']],
    ['rule 10: a skipped number', check({ text: withLine('1. Sample.\n2. Sample.\n4. Sample.') }), ['10@10']],
    ['rule 10: a wrong number in a nested list', check({ text: withLine('1. Sample.\n   1. Nested.\n   3. Nested.\n2. Sample.') }), ['10@10']],
    ['anchor: two headings with the same id', check({ text: withLine('## Sample heading') }), ['anchor@8']],
    ['anchor: two numbered headings with the same number', check({ text: withLine('## 4. Sample\n\n### 4. Sample') }), ['anchor@10']],
    ['anchor: a heading with no letter or digit', check({ text: withLine('## ???') }), ['anchor@8']],
  ];
  for (const [name, problems, expected] of bad) expectProblems(name, problems, expected);

  // Rule 6 has two causes that land on the same rule and line; tell them apart.
  const summaryOf = extra => check({ text: withLine(extra) }).map(p => p.summary).join(' | ');
  say(summaryOf('See agentspilot.ai/unknown for more.') === 'site address is not a registry path',
    'rule 6: an unknown path is reported as not a registry path');
  say(summaryOf('See agentspilot.ai/terms for more.') === 'site address points at a document that is not published',
    'rule 6: a pending document is reported as not published');

  // 4. Inputs that must pass.
  const fine = [
    ['the reserved word in mixed case and inside a longer word', 'A Draft, a draft, DRAFTING and REDRAFT are fine.'],
    ['an upper-case paragraph', '**THIS WHOLE SAMPLE PARAGRAPH IS IN UPPER CASE.**'],
    ['an address on another domain, in code', 'Sample `someone@example.com` here.'],
    ['an address on another domain, behind a backslash escape', 'Write to someone\\@example.com today.'],
    ['another subdomain of the site, with a path', 'See https://app.agentspilot.ai/sample for more.'],
    ['the bare host as text', 'See agentspilot.ai for more.'],
    ['the origin as a link, with and without the slash', '[home](https://agentspilot.ai) and https://agentspilot.ai/ too.'],
    ['a registry path of a published document, as text and at the end of a sentence', 'See agentspilot.ai/dpa and https://agentspilot.ai/dpa.'],
    ['a number followed by a full stop in a sentence', 'It was sample 2026. Then more sample text.'],
    ['a list numbered 3, 4, 5', 'Sample.\n\n3. Sample.\n4. Sample.\n5. Sample.'],
    ['the confirmed mailbox in another letter case', 'Write to Support@AgentsPilot.ai today.'],
    ['the word "effective" in a sentence', 'It is effective from some day: a sample.'],
    ['a level-4 heading that repeats, which gets no anchor', '#### Sample heading\n\n#### Sample heading'],
  ];
  for (const [name, extra] of fine) expectProblems(`passes: ${name}`, check({ text: withLine(extra) }), []);

  expectProblems('passes: no lastUpdated when the date rule is skipped', check({ docs: { dpa: { lastUpdated: null } }, skipDateRule: true }), []);

  // 5. The message names the file, the line and the rule, and nothing else.
  const message = legal.formatLegalProblems(check({ text: withLine('Sample text with a [bracket] in it.'), docs: { dpa: { lastUpdated: null } } }));
  say(message.includes('Legal documents failed verification: 2 problems') &&
      message.includes('  content/legal/dpa.md:8  rule 3  square bracket outside an inline link') &&
      message.includes('  lib/marketing/legal-registry.json (dpa)  rule 2  lastUpdated is missing or not a date') &&
      !message.includes('bracket]'),
    'the message names file, line and rule, and quotes no document text');

  // 6. The preview profile (temporary, removed with the draft preview). Its
  // own registry: all four documents pending, a file for each.
  const previewSite = {
    ...SITE,
    documents: Object.fromEntries(Object.entries(documents()).map(([id, doc]) => [id, { ...doc, status: 'pending', lastUpdated: null }])),
    profile: 'preview',
  };
  const checkPreview = ({ text = BASE, files = {}, ...rest }) =>
    legal.checkLegalDocuments({ ...previewSite, files: { privacy: BASE, terms: BASE, subprocessors: BASE, dpa: text, ...files }, ...rest });

  const bracketed = 'The sample name is [made-up name] here.\n\n1. [made-up value] starts this item.\n2. Two.';
  const previewCases = [
    ['passes: bracketed text in a sentence and at the start of a numbered item', checkPreview({ text: withLine(bracketed) }), []],
    ['passes: a bare unconfirmed address in brackets', checkPreview({ text: withLine('Write to [nobody@agentspilot.ai] today.') }), []],
    ['passes: an in-site link to a document that has a preview file', checkPreview({}), []],
    ['rule 3: an image', checkPreview({ text: withLine('![sample](https://example.com/a.png)') }), ['3@8']],
    ['rule 3: a link definition', checkPreview({ text: withLine('[ref]: https://example.com/') }), ['3@8']],
    ['rule 3: a reference-style link with its definition', checkPreview({ text: withLine('[sample][ref]\n\n[ref]: https://example.com/') }), ['3@8', '3@10']],
    ['rule 3: a task-list item', checkPreview({ text: withLine('- [ ] sample item') }), ['3@8']],
    ['rule 5: a written mailto link to an unconfirmed mailbox', checkPreview({ text: withLine('[sample](mailto:nobody@agentspilot.ai)') }), ['5@8']],
    ['rule 5: the same address in angle brackets', checkPreview({ text: withLine('Write to <nobody@agentspilot.ai> today.') }), ['5@8']],
    ['rule 5: an outside address directly followed by a closing bracket', checkPreview({ text: withLine('See [https://example.com/sample] here.') }), ['5@8']],
    ['rules 1 and 6: a site path to a document with no preview file', checkPreview({ text: withLine('See agentspilot.ai/terms for more.'), files: { terms: null } }), ['1@-', '6@8']],
    ['rule 1: a file whose name is not a registry document', checkPreview({ otherFiles: ['notes.md'] }), ['1@-']],
    ['rule 1: a missing preview file', checkPreview({ files: { subprocessors: null } }), ['1@-']],
    ['rule 1: an empty preview file', checkPreview({ files: { subprocessors: '  \n\n' } }), ['1@-']],
    ['still fails, rule 9: raw HTML', checkPreview({ text: withLine('Sample <span>text</span> here.') }), ['9@8']],
    ['still fails, rule 5: http', checkPreview({ text: withLine('[sample](http://example.com/)') }), ['5@8']],
    ['still fails, rule 4: the reserved word', checkPreview({ text: withLine('This is a DRAFT line.') }), ['4@8']],
  ];
  for (const [name, problems, expected] of previewCases) expectProblems(`preview: ${name}`, problems, expected);

  // The strict check is untouched: the first text above, with no profile.
  expectProblems('strict: the bracketed text that passes in preview still fails rule 3', check({ text: withLine(bracketed) }), ['3@8', '3@10']);

  // Rendering. The same text with and without the profile.
  const linked = 'See [the sample page](https://agentspilot.ai/terms) and https://agentspilot.ai/dpa too.\n\nWrite to [nobody@agentspilot.ai] or support@agentspilot.ai.\n';
  const draft = legal.renderLegalDocument(linked, previewSite).html;
  const strict = legal.renderLegalDocument(linked).html;
  say(draft.includes('<a href="/terms">the sample page</a>') && draft.includes('<a href="/dpa">https://agentspilot.ai/dpa</a>') && !draft.includes('href="https://agentspilot.ai'),
    'preview render: an in-site link and a full site address have the path as target, and the same visible text');
  say(draft.includes('Write to [nobody@agentspilot.ai] or <a href="mailto:support@agentspilot.ai">support@agentspilot.ai</a>.') && !draft.includes('mailto:nobody'),
    'preview render: the unconfirmed bare address is text, and the confirmed mailbox is still a link');
  say(strict.includes('<a href="https://agentspilot.ai/terms">the sample page</a>') && strict.includes('<a href="https://agentspilot.ai/dpa">https://agentspilot.ai/dpa</a>') && strict.includes('<a href="mailto:nobody@agentspilot.ai">nobody@agentspilot.ai</a>'),
    'strict render: with no profile the same text keeps the full addresses and the mailto link');

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed > 0) {
    console.error('\nverify:legal --self-test FAILED\n');
    return 1;
  }
  console.log('verify:legal --self-test passed — every rule fails on its bad input and passes on the clean sample');
  return 0;
}

// ── Entry ───────────────────────────────────────────────────────────────────

async function main() {
  const args = process.argv.slice(2);
  const legal = await import('../../lib/marketing/legal-markdown.mjs');

  if (args.length === 0) return runDefault(legal);
  if (args.length === 1 && args[0] === '--self-test') return runSelfTest(legal);
  if (args.length === 2 && args[0] === '--dir') return runDirectory(legal, args[1]);
  // One fixed order for the preview check. Any other list is the usage line.
  if (args.length === 1 && args[0] === '--preview') return runPreview(legal, null);
  if (args.length === 3 && args[0] === '--dir' && args[2] === '--preview') return runPreview(legal, args[1]);

  console.error('Usage: verify-legal.js [--dir <path> | --self-test | --preview | --dir <path> --preview]');
  return 1;
}

main().then(
  code => process.exit(code),
  error => {
    // Only the error's kind is printed: a message from the parser can quote a
    // document, and this output may be pasted somewhere public.
    const kind = (error && (error.code || error.name)) || 'unknown error';
    console.error(`\nverify:legal FAILED\n\n  the check could not run (${kind})\n`);
    process.exit(1);
  }
);
