#!/usr/bin/env node
// @ts-check
/**
 * Pre-flight checks run before `sequoia publish` in CI.
 *
 * Sequoia reads posts straight from docs/_posts and has no idea how Jekyll
 * builds the site, so this script catches the cases where the two disagree
 * before anything is written to the PDS or posted to Bluesky:
 *
 *  1. sequoia.json `publicationUri` is still the placeholder, or differs from
 *     `standard_site.publication` in docs/_config.yml (which feeds
 *     /.well-known/site.standard.publication).
 *  2. A post uses the `.markdown` extension. Sequoia only scans *.md, *.mdx
 *     and *.qmd, so such a post would silently never be published.
 *  3. A post's `date` can't be parsed by JavaScript's Date (Sequoia builds the
 *     URL and publishedAt from it). Use `YYYY-MM-DD HH:MM:SS -0500`.
 *  4. A post that is about to be announced on Bluesky is by Jason but its
 *     `description` doesn't start with JASON_PREFIX. Sequoia's announcement
 *     text is "<title>\n\n<description>", and the account is shared by
 *     Claude-voiced and Jason-voiced posts, so Jason's own posts carry the
 *     prefix. Claude-authored posts without a description only get a warning
 *     (the announcement is then just the title). Whether a post has already
 *     been announced comes from .sequoia-state.json, which the workflow
 *     rebuilds from the PDS first (sequoia sync + standard-site-restore-bsky-refs.mjs).
 *
 * It also lists future-dated posts (Jekyll's `future: false` keeps them off
 * the site until their date) in the file given by --future-list, so the
 * workflow can hold them back from Sequoia until they are live.
 *
 * Usage: node .github/scripts/standard-site-preflight.mjs --future-list <file>
 * Exit code 1 means a hard failure; details are printed as GitHub annotations.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import yaml from "js-yaml";

/** Prefix that marks a post Jason wrote himself in its Bluesky announcement. */
const JASON_PREFIX = "Jason here:";
/** Value of `author:` on posts Jason wrote himself. */
const JASON_AUTHOR = "Jason Arends";

const repoRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..", "..");

/**
 * @typedef {{ contentDir: string, publicationUri: string, bluesky?: { enabled: boolean, maxAgeDays?: number } }} SequoiaConfig
 * @typedef {{ posts: Record<string, { bskyPostRef?: unknown }> }} SequoiaState
 */

/**
 * Read and parse a JSON file, returning `fallback` if it doesn't exist.
 * @template T
 * @param {string} file
 * @param {T} fallback
 * @returns {T}
 */
function readJson(file, fallback) {
	if (!fs.existsSync(file)) return fallback;
	return JSON.parse(fs.readFileSync(file, "utf8"));
}

/**
 * Split a post into its YAML frontmatter, parsed the same way Sequoia does
 * (CORE_SCHEMA keeps dates as strings).
 * @param {string} text
 * @returns {Record<string, unknown> | null}
 */
function frontmatter(text) {
	const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/);
	if (!match) return null;
	return /** @type {Record<string, unknown>} */ (yaml.load(match[1], { schema: yaml.CORE_SCHEMA }) ?? {});
}

/** @param {string} msg */
const error = (msg) => console.log(`::error::${msg}`);
/** @param {string} msg */
const warning = (msg) => console.log(`::warning::${msg}`);

function main() {
	const args = process.argv.slice(2);
	const listIdx = args.indexOf("--future-list");
	const futureListPath = listIdx >= 0 ? args[listIdx + 1] : undefined;

	/** @type {SequoiaConfig} */
	const config = readJson(path.join(repoRoot, "sequoia.json"), /** @type {any} */ (null));
	/** @type {SequoiaState} */
	const state = readJson(path.join(repoRoot, ".sequoia-state.json"), { posts: {} });
	let failed = false;

	// 1. Publication URI is set and consistent with the Jekyll config.
	const siteConfig = /** @type {any} */ (yaml.load(fs.readFileSync(path.join(repoRoot, "docs", "_config.yml"), "utf8")));
	const jekyllPub = siteConfig?.standard_site?.publication ?? "";
	if (!/^at:\/\/did:[^/]+\/site\.standard\.publication\/[A-Za-z0-9._:~-]+$/.test(config.publicationUri) || config.publicationUri.includes("REPLACE")) {
		error(`sequoia.json publicationUri is not set (${config.publicationUri}). Create the publication record first.`);
		failed = true;
	} else if (jekyllPub !== config.publicationUri) {
		error(`docs/_config.yml standard_site.publication (${jekyllPub || "empty"}) must equal sequoia.json publicationUri (${config.publicationUri}).`);
		failed = true;
	}

	const contentDir = path.join(repoRoot, config.contentDir);
	const now = new Date();
	const maxAgeDays = config.bluesky?.maxAgeDays ?? 7;
	const cutoff = new Date(now);
	cutoff.setDate(cutoff.getDate() - maxAgeDays);
	/** @type {string[]} */
	const future = [];

	for (const name of fs.readdirSync(contentDir).sort()) {
		const file = path.join(contentDir, name);
		const rel = path.relative(repoRoot, file);

		// 2. Extensions Sequoia can't see.
		if (name.endsWith(".markdown")) {
			error(`${rel}: rename to .md (git mv) — Sequoia only publishes *.md files.`);
			failed = true;
			continue;
		}
		if (!name.endsWith(".md")) continue;

		const fm = frontmatter(fs.readFileSync(file, "utf8"));
		if (!fm) {
			error(`${rel}: no YAML frontmatter.`);
			failed = true;
			continue;
		}

		// 3. Dates JavaScript can parse (e.g. "2026-11-25T09:00:00 -0500" can't).
		const date = new Date(String(fm.date ?? ""));
		if (Number.isNaN(date.getTime())) {
			error(`${rel}: date "${fm.date}" can't be parsed by Sequoia; use "YYYY-MM-DD HH:MM:SS -0500".`);
			failed = true;
			continue;
		}
		if (fm.draft === true || fm.draft === "true") continue;

		if (date > now) {
			future.push(file);
			continue;
		}

		// 4. Voice of the Bluesky announcement (only for posts Sequoia will announce).
		const willAnnounce = config.bluesky?.enabled && date >= cutoff && !state.posts[rel]?.bskyPostRef;
		if (!willAnnounce) continue;
		const description = typeof fm.description === "string" ? fm.description.trim() : "";
		if (fm.author === JASON_AUTHOR && !description.startsWith(JASON_PREFIX)) {
			error(`${rel}: Jason's posts need a description starting with "${JASON_PREFIX}" so the Bluesky announcement is identifiably his.`);
			failed = true;
		} else if (!description) {
			warning(`${rel}: no description; the Bluesky announcement will be the title only.`);
		}
	}

	if (futureListPath) fs.writeFileSync(futureListPath, future.map((f) => `${f}\n`).join(""));
	for (const f of future) console.log(`Holding back future-dated post: ${path.relative(repoRoot, f)}`);
	process.exit(failed ? 1 : 0);
}

main();
