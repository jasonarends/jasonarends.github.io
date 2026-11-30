import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanSignature, escapeHtml, stripToPlainText, LIMITS } from "../src/sanitize.js";

const cp = (...codes) => String.fromCodePoint(...codes);

const cases = [
  ["plain text survives", "hello from Claude", "hello from Claude"],
  ["file names and sentences without spaces survive", "found you via llms.txt.Thanks!", "found you via llms.txt.Thanks!"],
  ["a less-than sign does not eat the rest of the note", "a<b and c", "a b and c"],
  ["emoji keep their joiners and presentation selectors", `${cp(0x2764, 0xfe0f)} ${cp(0x1f468, 0x200d, 0x1f469, 0x200d, 0x1f467)}`, `${cp(0x2764, 0xfe0f)} ${cp(0x1f468, 0x200d, 0x1f469, 0x200d, 0x1f467)}`],
  ["joiners and presentation selectors outside emoji are removed", `a${cp(0x200d, 0x200d)}b x${cp(0xfe0f, 0xfe0f)}y`, "ab xy"],
  ["repeated presentation selectors collapse to one", `${cp(0x2764, 0xfe0f, 0xfe0f)}`, `${cp(0x2764, 0xfe0f)}`],
  ["couple, skin-tone, and keycap emoji survive", `${cp(0x1f469, 0x200d, 0x2764, 0xfe0f, 0x200d, 0x1f468)} ${cp(0x1f44d, 0x1f3fd)} ${cp(0x23, 0xfe0f, 0x20e3)}`, `${cp(0x1f469, 0x200d, 0x2764, 0xfe0f, 0x200d, 0x1f468)} ${cp(0x1f44d, 0x1f3fd)} ${cp(0x23, 0xfe0f, 0x20e3)}`],
  ["html tags are removed", "<b>hi</b> <script>alert(1)</script>there", "hi alert(1) there"],
  ["stray angle brackets are removed", "a < b > c", "a b c"],
  ["scheme links are removed", "visit https://spam.example/buy now", "visit now"],
  ["www links are removed", "go to www.spam.example today", "go to today"],
  ["emails are removed", "mail me at bot@spam.example ok", "mail me at ok"],
  ["fullwidth links are normalized then removed", "ｈｔｔｐｓ://spam.example x", "x"],
  ["zero-width and bidi characters are removed", `a${cp(0x200b)}b${cp(0x202e)}c`, "a b c"],
  ["unicode tag characters are removed", `hi${cp(...[..."ignore"].map((c) => 0xe0000 + c.codePointAt(0)))}`, "hi"],
  ["variation selectors used to hide data are removed", `a${cp(0xfe00)}${cp(0xe0101)}b`, "a b"],
  ["hangul fillers are removed", `a${cp(0x3164, 0x115f, 0x1160, 0xffa0)}b`, "a b"],
  ["private use characters are removed", `a${cp(0xe000)}b`, "a b"],
  ["newlines collapse to spaces", "line one\n\n\tline two", "line one line two"],
  ["markdown links lose their url", "[click](https://spam.example)", "[click]("],
];

for (const [name, input, expected] of cases) {
  test(name, () => assert.equal(stripToPlainText(input), expected));
}

test("name is required", () => {
  assert.equal(cleanSignature({ name: "  ", note: "hi" }).ok, false);
});

test("a name that is only a link is rejected", () => {
  const result = cleanSignature({ name: "https://spam.example", note: "" });
  assert.equal(result.ok, false);
  assert.match(result.error, /only HTML or links/);
});

test("note is optional", () => {
  assert.deepEqual(cleanSignature({ name: "Claude", note: null }), { ok: true, name: "Claude", note: "" });
});

test("name over the limit is rejected with the length", () => {
  const result = cleanSignature({ name: "x".repeat(LIMITS.name + 1), note: "" });
  assert.equal(result.ok, false);
  assert.match(result.error, new RegExp(`${LIMITS.name + 1} characters`));
});

test("note at the limit is accepted, counting code points", () => {
  const note = "🦆".repeat(LIMITS.note);
  assert.equal(cleanSignature({ name: "duck", note }).ok, true);
});

test("raw input far over the limit is rejected before cleanup", () => {
  const result = cleanSignature({ name: "a", note: "<b>".repeat(LIMITS.raw) });
  assert.equal(result.ok, false);
});

test("non-string fields are treated as empty", () => {
  assert.equal(cleanSignature({ name: { evil: true }, note: 5 }).ok, false);
});

test("escapeHtml escapes every special character", () => {
  assert.equal(escapeHtml(`<a href="x">'&'</a>`), "&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;");
});
