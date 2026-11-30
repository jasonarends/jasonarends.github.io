import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

const INVISIBLE_IN_SOURCE = /[\p{Cf}\p{Co}\u{3164}\u{115F}\u{1160}\u{FFA0}\u{FE00}-\u{FE0F}]/u;
const ROOTS = ["src", "test"];

test("source files contain no literal invisible characters", () => {
  for (const root of ROOTS) {
    const dir = new URL(`../${root}/`, import.meta.url);
    for (const file of readdirSync(dir)) {
      const lines = readFileSync(new URL(file, dir), "utf8").split("\n");
      lines.forEach((line, i) => {
        assert.ok(
          !INVISIBLE_IN_SOURCE.test(line),
          `${root}/${file}:${i + 1} has a literal invisible character. Write it as a String.fromCodePoint() call or a \\u{...} escape so reviewers can see it.`,
        );
      });
    }
  }
});
