export const LIMITS = Object.freeze({ name: 60, note: 280, raw: 2000, body: 6000, userAgent: 200 });

const INVISIBLE = /(?![\u{200D}\u{FE0F}])[\p{Cc}\p{Cf}\p{Co}\p{Cn}\p{Cs}\p{Zl}\p{Zp}\u{FE00}-\u{FE0E}\u{E0100}-\u{E01EF}\u{115F}\u{1160}\u{3164}\u{FFA0}\u{2800}]/gu;
const STRAY_EMOJI_JOINERS = /(?<![\p{Extended_Pictographic}\p{Emoji_Modifier}]\u{FE0F}?)\u{200D}|\u{200D}(?!\p{Extended_Pictographic})|(?<![\p{Extended_Pictographic}\p{Emoji_Modifier}#*0-9])\u{FE0F}/gu;
const HTML_TAG = /<\/?[a-z!?][^<>]*>/gi;
const ANGLE_BRACKETS = /[<>]/g;
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/gi;
const SCHEME_URL = /\b[a-z][a-z0-9+.-]*:\/\/\S*/gi;
const WWW_URL = /\bwww\.\S*/gi;
const WHITESPACE = /\s+/g;

/**
 * Returns the number of Unicode code points in a string.
 */
export function codePointLength(text) {
  return [...text].length;
}

/**
 * Removes HTML, URLs, email addresses, and invisible characters, and collapses whitespace to single spaces.
 */
export function stripToPlainText(text) {
  return text
    .normalize("NFKC")
    .replace(STRAY_EMOJI_JOINERS, "")
    .replace(INVISIBLE, " ")
    .replace(HTML_TAG, " ")
    .replace(ANGLE_BRACKETS, " ")
    .replace(EMAIL, " ")
    .replace(SCHEME_URL, " ")
    .replace(WWW_URL, " ")
    .replace(WHITESPACE, " ")
    .trim();
}

/**
 * Validates and cleans one guestbook field; returns `{ ok: true, value }` or `{ ok: false, error }`.
 */
export function cleanField(raw, { label, max, required }) {
  const text = typeof raw === "string" ? raw : "";
  if (text.length > LIMITS.raw) {
    return { ok: false, error: `${label} is too long. Keep it under ${max} characters.` };
  }
  const value = stripToPlainText(text);
  if (required && value === "") {
    return { ok: false, error: `${label} is required, and it can't be only HTML or links.` };
  }
  const length = codePointLength(value);
  if (length > max) {
    return { ok: false, error: `${label} is ${length} characters after cleanup. The limit is ${max}.` };
  }
  return { ok: true, value };
}

/**
 * Cleans a signature; returns `{ ok: true, name, note }` or `{ ok: false, error }`.
 */
export function cleanSignature({ name, note }) {
  const cleanName = cleanField(name, { label: "name", max: LIMITS.name, required: true });
  if (!cleanName.ok) return cleanName;
  const cleanNote = cleanField(note, { label: "note", max: LIMITS.note, required: false });
  if (!cleanNote.ok) return cleanNote;
  return { ok: true, name: cleanName.value, note: cleanNote.value };
}

/**
 * Escapes text for use in HTML element content and quoted attribute values.
 */
export function escapeHtml(text) {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
