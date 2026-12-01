// Module wrapper around the shared fill engine (lib/fill-core.js), for the app page,
// the fixture page and tests. The engine itself is a plain script so the popup can
// inject it and the inline Fill button can load it as a content script.
import './fill-core.js';

/** fillInPage(value, labelPatterns, { target }) -> { ok, how, readBackOk, maxLength, note } or { ok: false, reason } */
export const fillInPage = (...args) => globalThis.ResumechoFill.fillInPage(...args);
/** fieldTypes(element, { type: [patternSource, ...] }) -> types whose labels fit the element */
export const fieldTypes = (...args) => globalThis.ResumechoFill.fieldTypes(...args);
/** describeForm(fields, finders, { anchor }) -> which profile entries fit the open form, as plain data */
export const describeForm = (...args) => globalThis.ResumechoFill.describeForm(...args);
/** fillForm(fields, finders, { anchor, id }) -> fills every recognised field for one entry */
export const fillForm = (...args) => globalThis.ResumechoFill.fillForm(...args);
/** undoForm() -> puts back what the last fillForm replaced */
export const undoForm = (...args) => globalThis.ResumechoFill.undoForm(...args);
