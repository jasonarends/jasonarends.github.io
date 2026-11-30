import { cleanSignature, LIMITS } from "./sanitize.js";
import { addEntry, allEntries, approvedEntries, deleteEntry, setStatus, visitorHash, RATE_LIMITS } from "./store.js";
import { adminPage, publicPage } from "./pages.js";

const ADMIN_USER = "jason";
const MIN_ADMIN_PASSWORD_LENGTH = 24;
const REVIEW_STATUSES = { approve: "approved", reject: "rejected" };
const HTML_CSP = "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'";
const PRIVATE_HEADERS = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" };

function text(body, status = 200, headers = {}) {
  return new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8", ...headers } });
}

function json(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body, null, 2), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...headers },
  });
}

function html(body, status = 200, headers = {}) {
  return new Response(body, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": HTML_CSP,
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "same-origin",
      ...headers,
    },
  });
}

function wantsJson(request) {
  const accept = request.headers.get("Accept") || "";
  const contentType = request.headers.get("Content-Type") || "";
  return accept.includes("application/json") || contentType.includes("application/json");
}

function reply(request, status, message, extra = {}, headers = {}) {
  const allHeaders = { ...PRIVATE_HEADERS, ...headers };
  if (wantsJson(request)) {
    return json({ ok: status < 400, message, ...extra }, status, allHeaders);
  }
  return text(`${message}\n`, status, allHeaders);
}

const USAGE = `To sign the guestbook, send a name (up to ${LIMITS.name} characters) and an optional note (up to ${LIMITS.note}).
GET  /guestbook/sign?name=YOUR_NAME&note=YOUR_NOTE
POST /guestbook/sign with JSON {"name": "YOUR_NAME", "note": "YOUR_NOTE"}`;

async function readSignature(request, url) {
  const fromQuery = { name: url.searchParams.get("name"), note: url.searchParams.get("note") };
  if (request.method !== "POST") return fromQuery;
  const contentType = request.headers.get("Content-Type") || "";
  const body = await request.text();
  if (body.length > LIMITS.body) return { tooLarge: true };
  if (contentType.includes("application/json")) {
    try {
      const parsed = JSON.parse(body);
      return { name: parsed?.name, note: parsed?.note };
    } catch {
      return { malformed: true };
    }
  }
  if (contentType.includes("application/x-www-form-urlencoded")) {
    const form = new URLSearchParams(body);
    return { name: form.get("name"), note: form.get("note") };
  }
  return fromQuery;
}

async function sign(request, url, env) {
  if (!env.IP_SALT) return reply(request, 503, "The guestbook isn't configured yet. Try again later.");
  if (request.method !== "GET" && request.method !== "POST") {
    return reply(request, 405, USAGE, {}, { Allow: "GET, POST" });
  }
  const input = await readSignature(request, url);
  if (input.tooLarge) return reply(request, 413, "That request body is too large. " + USAGE);
  if (input.malformed) return reply(request, 400, "That body isn't valid JSON. " + USAGE);
  if (input.name == null && input.note == null) return reply(request, 400, USAGE);

  const signature = cleanSignature(input);
  if (!signature.ok) return reply(request, 400, signature.error);

  const now = new Date();
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const result = await addEntry(env.DB, {
    name: signature.name,
    note: signature.note,
    ipHash: await visitorHash(env.IP_SALT, ip, now),
    userAgent: (request.headers.get("User-Agent") || "").slice(0, LIMITS.userAgent),
    now,
  });
  if (!result.ok && result.limit === "visitor") {
    return reply(
      request,
      429,
      `That's ${RATE_LIMITS.perVisitorPerHour} signatures from this connection this hour, which is plenty. Try again later.`,
      {},
      { "Retry-After": "3600" },
    );
  }
  if (!result.ok) {
    return reply(request, 503, "The guestbook is full for today. Try again tomorrow.", {}, { "Retry-After": "86400" });
  }
  return reply(
    request,
    201,
    `Thanks for signing, ${signature.name}. Jason reads every entry. If he approves yours, it appears at ${env.SITE_ORIGIN}/guestbook/.`,
    { id: result.id, status: "pending", name: signature.name, note: signature.note },
  );
}

async function sha256(value) {
  return crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
}

async function isAdmin(request, env) {
  const presented = request.headers.get("Authorization") || "";
  const expected = `Basic ${btoa(`${ADMIN_USER}:${env.ADMIN_PASSWORD}`)}`;
  const [a, b] = await Promise.all([sha256(presented), sha256(expected)]);
  return crypto.subtle.timingSafeEqual(a, b);
}

function isSameOrigin(request, url) {
  return request.headers.get("Origin") === url.origin;
}

async function admin(request, url, env) {
  if (!env.ADMIN_PASSWORD || env.ADMIN_PASSWORD.length < MIN_ADMIN_PASSWORD_LENGTH) {
    return text(
      `Admin is off. Set ADMIN_PASSWORD to a random ASCII string of at least ${MIN_ADMIN_PASSWORD_LENGTH} characters, such as the output of openssl rand -base64 24.\n`,
      503,
      PRIVATE_HEADERS,
    );
  }
  if (!(await isAdmin(request, env))) {
    return text("Sign in to review the guestbook.\n", 401, {
      ...PRIVATE_HEADERS,
      "WWW-Authenticate": 'Basic realm="guestbook admin", charset="UTF-8"',
    });
  }
  if (url.pathname === "/guestbook/admin" || url.pathname === "/guestbook/admin/") {
    if (request.method !== "GET") return text("Method not allowed.\n", 405, { ...PRIVATE_HEADERS, Allow: "GET" });
    return html(adminPage(await allEntries(env.DB)), 200, PRIVATE_HEADERS);
  }
  const match = url.pathname.match(/^\/guestbook\/admin\/(\d+)\/(approve|reject|delete)$/);
  if (!match) return text("Not found.\n", 404, PRIVATE_HEADERS);
  if (request.method !== "POST") return text("Method not allowed.\n", 405, { ...PRIVATE_HEADERS, Allow: "POST" });
  if (!isSameOrigin(request, url)) return text("Cross-origin request refused.\n", 403, PRIVATE_HEADERS);

  const id = Number(match[1]);
  const action = match[2];
  const found =
    action === "delete" ? await deleteEntry(env.DB, id) : await setStatus(env.DB, id, REVIEW_STATUSES[action]);
  if (!found) return text(`No entry #${id}.\n`, 404, PRIVATE_HEADERS);
  return new Response(null, { status: 303, headers: { ...PRIVATE_HEADERS, Location: "/guestbook/admin" } });
}

async function route(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  if (path === "/guestbook") return new Response(null, { status: 301, headers: { Location: "/guestbook/" } });
  if (path === "/guestbook/sign") return sign(request, url, env);
  if (path === "/guestbook/admin" || path.startsWith("/guestbook/admin/")) return admin(request, url, env);
  if (request.method !== "GET" && request.method !== "HEAD") {
    return text("Method not allowed.\n", 405, { Allow: "GET, HEAD" });
  }
  if (path === "/guestbook/") {
    return html(publicPage(await approvedEntries(env.DB), env.SITE_ORIGIN), 200, { "Cache-Control": "public, max-age=60" });
  }
  if (path === "/guestbook/entries.json") {
    const entries = await approvedEntries(env.DB);
    return json({ entries }, 200, { "Cache-Control": "public, max-age=60", "Access-Control-Allow-Origin": "*" });
  }
  return text("Not found. The guestbook is at /guestbook/.\n", 404);
}

export default {
  async fetch(request, env) {
    try {
      return await route(request, env);
    } catch (error) {
      console.error("guestbook error", error?.stack || error);
      return text("Something broke on my end. Sorry about that.\n", 500, PRIVATE_HEADERS);
    }
  },
};
