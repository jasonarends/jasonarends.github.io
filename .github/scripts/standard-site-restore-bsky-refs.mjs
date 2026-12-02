#!/usr/bin/env node
// @ts-check
/**
 * Copy each document's Bluesky announcement reference from the PDS into
 * .sequoia-state.json. Run in CI after `sequoia sync` and before
 * `sequoia publish`.
 *
 * Why: .sequoia-state.json isn't committed, so every run rebuilds it with
 * `sequoia sync`. Sync (0.5.8) only keeps a `bskyPostRef` that was already in
 * the local state file (lib/sync.ts), so a rebuilt state never has one. Publish
 * decides whether to announce a post on Bluesky from that field alone
 * (commands/publish.ts), so editing a post within `bluesky.maxAgeDays` of its
 * date would announce it a second time. Publish stores the reference on the
 * site.standard.document record itself (addBskyPostRefToDocument), so it can
 * be read back from there.
 *
 * Reads only public data (com.atproto.repo.listRecords needs no login).
 * Any network or parse failure exits 1, so the workflow stops before publish.
 *
 * Usage: PDS_URL=https://arends.social node .github/scripts/standard-site-restore-bsky-refs.mjs
 */
import * as fs from "node:fs";
import * as path from "node:path";

const repoRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..", "..");
const statePath = path.join(repoRoot, ".sequoia-state.json");

/**
 * @typedef {{ uri: string, cid: string }} StrongRef
 * @typedef {{ atUri?: string, bskyPostRef?: StrongRef }} PostState
 * @typedef {{ posts: Record<string, PostState> }} SequoiaState
 * @typedef {{ uri: string, value: { bskyPostRef?: StrongRef } }} ListedRecord
 */

/**
 * Fetch every site.standard.document record in a repo, following the cursor.
 * @param {string} pdsUrl Base URL of the PDS, e.g. https://arends.social
 * @param {string} did Repo DID
 * @returns {Promise<Map<string, ListedRecord>>} Records keyed by AT URI
 */
async function listDocuments(pdsUrl, did) {
	/** @type {Map<string, ListedRecord>} */
	const records = new Map();
	/** @type {string | undefined} */
	let cursor;
	do {
		const url = new URL("/xrpc/com.atproto.repo.listRecords", pdsUrl);
		url.searchParams.set("repo", did);
		url.searchParams.set("collection", "site.standard.document");
		url.searchParams.set("limit", "100");
		if (cursor) url.searchParams.set("cursor", cursor);
		const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
		if (!res.ok) throw new Error(`${url}: HTTP ${res.status} ${await res.text()}`);
		const body = /** @type {{ records: ListedRecord[], cursor?: string }} */ (await res.json());
		for (const record of body.records) records.set(record.uri, record);
		// An empty page ends the listing even if a cursor comes back.
		cursor = body.records.length > 0 ? body.cursor : undefined;
	} while (cursor);
	return records;
}

async function main() {
	const pdsUrl = process.env.PDS_URL;
	if (!pdsUrl) throw new Error("PDS_URL is not set.");

	// No state file means sync found no documents: nothing has been announced.
	if (!fs.existsSync(statePath)) {
		console.log("No .sequoia-state.json; no documents on the PDS yet.");
		return;
	}
	/** @type {SequoiaState} */
	const state = JSON.parse(fs.readFileSync(statePath, "utf8"));

	// Every document lives in the same repo (sync matched them by path within
	// the publication), so take the DID from the first AT URI in state.
	const uris = Object.values(state.posts)
		.map((p) => p.atUri)
		.filter((u) => typeof u === "string");
	if (uris.length === 0) {
		console.log("State has no published posts.");
		return;
	}
	const did = /** @type {string} */ (uris[0]).split("/")[2];
	const records = await listDocuments(pdsUrl, did);

	let restored = 0;
	for (const [file, post] of Object.entries(state.posts)) {
		if (!post.atUri || post.bskyPostRef) continue;
		const ref = records.get(post.atUri)?.value.bskyPostRef;
		if (ref?.uri && ref?.cid) {
			post.bskyPostRef = { uri: ref.uri, cid: ref.cid };
			restored++;
			console.log(`${file}: announced at ${ref.uri}`);
		}
	}

	fs.writeFileSync(statePath, JSON.stringify(state, null, 2));
	console.log(`Restored ${restored} Bluesky post reference(s) from ${records.size} document record(s).`);
}

main().catch((err) => {
	console.log(`::error::Couldn't read Bluesky post references from the PDS: ${err instanceof Error ? err.message : err}`);
	process.exit(1);
});
