/**
 * The setting that asks for the draft preview of the legal pages.
 *
 * TEMPORARY. This module, and everything that imports it, is removed when the
 * documents are published.
 *
 * "On" means the build was given `NEXT_PUBLIC_LEGAL_PREVIEW` with exactly the
 * value below. Anything else is off: absent, empty, another letter case, a
 * value with a space around it. There is no trimming on purpose, so a
 * half-typed value cannot turn the preview on.
 *
 * Being on is only a request. `legal-loader.ts` decides whether the site being
 * built may show a preview, and fails the build when it may not.
 *
 * `NEXT_PUBLIC_` because the footer is a client component. When the variable
 * is set for the build, Next inlines its value, and only when it is written
 * out in full, as below. When it is absent nothing is inlined: the server
 * reads it as this module loads, and the browser sees no value, which is off.
 * The two agree because a deployment runs with the environment it was built
 * with, and the legal pages are prerendered.
 *
 * No import, so it is cheap to read from the shared layout. A constant, not a
 * function, and not named `use…`: it is not a React hook.
 *
 * @module lib/marketing/legal-preview
 */

/** The one value that requests the preview. */
const LEGAL_PREVIEW_ON_VALUE = 'staging-drafts';

export const isLegalPreviewEnabled = process.env.NEXT_PUBLIC_LEGAL_PREVIEW === LEGAL_PREVIEW_ON_VALUE;
