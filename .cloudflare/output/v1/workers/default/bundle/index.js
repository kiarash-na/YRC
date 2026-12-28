// tools/move/src/tables.ts
/** How Supabase names the types in its description of the tables. */
var FORMATS = {
	id: ["uuid"],
	text: ["text"],
	int: [
		"integer",
		"bigint",
		"int32",
		"int64"
	],
	number: ["numeric"],
	flag: ["boolean"],
	time: ["timestamp with time zone"],
	day: ["date"],
	clock: ["time without time zone"],
	json: ["jsonb"],
	list: ["text[]"]
};
var table = (name, key, columns, refs = {}, secretKey) => ({
	name,
	key: key.split(","),
	columns,
	refs,
	...secretKey && { secretKey }
});
var TABLES = [
	table("profiles", "id", {
		id: "id",
		strava_athlete_id: "int",
		first_name: "text",
		last_name: "text",
		avatar_url: "text",
		city: "text",
		country: "text",
		created_at: "time",
		updated_at: "time",
		leaderboard_opt_out: "flag"
	}, { id: "user" }),
	table("score_actions", "key", {
		key: "text",
		points: "int",
		description: "text",
		is_active: "flag",
		updated_at: "time"
	}),
	table("admins", "id", {
		id: "id",
		email: "text",
		strava_athlete_id: "int",
		created_at: "time"
	}),
	table("events", "id", {
		id: "id",
		slug: "text",
		title: "text",
		excerpt: "text",
		cover: "text",
		event_date: "day",
		end_date: "day",
		location: "text",
		city: "text",
		category: "text",
		registration_url: "text",
		body: "text",
		created_at: "time",
		updated_at: "time",
		is_past: "flag",
		recurrence: "text",
		start_time: "clock",
		duration_minutes: "int",
		meeting_point: "text",
		finish_point: "text",
		distance_km: "number",
		elevation_gain_m: "int",
		route_notes: "text",
		what_to_bring: "text",
		coach_tips: "text",
		route_gpx_path: "text",
		route_line: "json",
		overview: "text",
		gallery: "json",
		series_slug: "text",
		capacity: "int"
	}),
	table("event_checkin_tokens", "id", {
		id: "id",
		event_id: "id",
		token: "id",
		is_active: "flag",
		created_at: "time"
	}, { event_id: "events" }),
	table("event_registrations", "id", {
		id: "id",
		event_id: "id",
		profile_id: "id",
		created_at: "time",
		status: "text",
		added_by: "id",
		promoted_at: "time",
		promotion_notified_at: "time",
		reminder_sent_at: "time",
		via_strava: "flag"
	}, {
		event_id: "events",
		profile_id: "profiles",
		added_by: "user"
	}),
	table("event_attendance", "id", {
		id: "id",
		event_id: "id",
		profile_id: "id",
		checked_in_at: "time",
		checked_in_by: "id"
	}, {
		event_id: "events",
		profile_id: "profiles",
		checked_in_by: "user"
	}),
	table("event_messages", "id", {
		id: "id",
		event_id: "id",
		kind: "text",
		subject: "text",
		body: "text",
		audience: "text",
		recipients: "int",
		sent_by: "id",
		created_at: "time"
	}, {
		event_id: "events",
		sent_by: "user"
	}),
	table("event_rsvps", "id", {
		id: "id",
		event_id: "id",
		email: "text",
		first_name: "text",
		newsletter_opt_in: "flag",
		created_at: "time"
	}, { event_id: "events" }),
	table("score_entries", "id", {
		id: "id",
		profile_id: "id",
		action_key: "text",
		points: "int",
		event_id: "id",
		created_at: "time",
		note: "text",
		created_by: "id"
	}, {
		profile_id: "profiles",
		action_key: "score_actions",
		event_id: "events",
		created_by: "user"
	}),
	table("posts", "id", {
		id: "id",
		slug: "text",
		title: "text",
		excerpt: "text",
		cover: "text",
		date: "day",
		author: "text",
		tags: "list",
		highlights: "list",
		body: "text",
		created_at: "time",
		updated_at: "time",
		status: "text",
		event_id: "id"
	}, { event_id: "events" }),
	table("content_blocks", "key", {
		key: "text",
		items: "json",
		updated_at: "time"
	}),
	table("site_media", "key", {
		key: "text",
		items: "json",
		updated_at: "time",
		updated_by: "id"
	}, { updated_by: "user" }),
	table("newsletter_subscribers", "id", {
		id: "id",
		email: "text",
		first_name: "text",
		source: "text",
		created_at: "time"
	}),
	table("mail_settings", "inbox", {
		inbox: "text",
		notify_email: "text",
		updated_at: "time",
		updated_by: "id",
		signature: "text"
	}, { updated_by: "user" }, true),
	table("mail_notifications", "email_id", {
		email_id: "text",
		inbox: "text",
		created_at: "time"
	}),
	table("studio_designs", "id", {
		id: "id",
		template: "text",
		format: "text",
		title: "text",
		spec: "json",
		image_path: "text",
		event_id: "id",
		caption: "text",
		instagram_media_id: "text",
		posted_at: "time",
		created_at: "time",
		created_by: "id"
	}, {
		event_id: "events",
		created_by: "user"
	}),
	table("instagram_connection", "id", {
		id: "flag",
		ig_user_id: "text",
		username: "text",
		access_token: "text",
		token_expires_at: "time",
		connected_at: "time",
		connected_by: "id",
		refreshed_at: "time"
	}, { connected_by: "user" }),
	table("strava_tokens", "profile_id", {
		profile_id: "id",
		access_token: "text",
		refresh_token: "text",
		expires_at: "time",
		scope: "text",
		updated_at: "time"
	}, { profile_id: "profiles" }),
	table("strava_join_sync", "profile_id", {
		profile_id: "id",
		enabled_at: "time",
		checked_at: "time",
		error: "text"
	}, { profile_id: "profiles" }),
	table("strava_event_joins", "profile_id,event_id", {
		profile_id: "id",
		event_id: "id",
		seen_at: "time"
	}, {
		profile_id: "profiles",
		event_id: "events"
	})
];
/** Kept in the archive, never loaded or compared: our migration makes this row itself, and it holds only a lock. */
var SWEEP_STATE = table("strava_join_sync_state", "id", {
	id: "flag",
	running_until: "time",
	last_run_at: "time",
	last_checked: "int",
	last_changes: "int",
	last_error: "text",
	read_usage: "text",
	read_usage_at: "time"
});
var OLD_TABLES = [...TABLES, SWEEP_STATE];
var OLD_VIEWS = [
	"profile_scores",
	"community_score_total",
	"event_attendance_counts",
	"event_participant_counts"
];
/** The logins of the old side as rows of our `user` table. */
var USER = table("user", "id", {
	id: "id",
	name: "text",
	email: "text",
	emailVerified: "int",
	image: "text",
	createdAt: "text",
	updatedAt: "text",
	created_at: "time",
	email_confirmed_at: "time",
	last_sign_in_at: "time",
	banned_until: "time",
	email_verify_sent_at: "json"
});
/** One row per profile with an athlete number. Made from `profiles`, never from the logins. */
var ACCOUNT = table("account", "userId", {
	id: "id",
	accountId: "text",
	providerId: "text",
	userId: "id",
	createdAt: "text",
	updatedAt: "text"
});
var LOAD_ORDER = [USER, ...TABLES];
/** What `empty` empties, children first. Never the migrations, the switches or the row of the sweep. */
var EMPTY_ORDER = [
	"mail_outbox",
	"rateLimit",
	"verification",
	"session",
	"account",
	...[...LOAD_ORDER].reverse().map((t) => t.name)
];
/** Something the person running the program has to look at. The text never holds contents of the database. */
var Stop = class extends Error {};
var wrong = (kind) => {
	throw new Stop(`a value that is no ${kind}`);
};
/** UTC with six decimals. Refuses what would lose a decimal instead of rounding it. */
function toTime(value) {
	const match = /^(\d{4}-\d\d-\d\d)[T ](\d\d:\d\d:\d\d)(?:\.(\d{1,9}))?(?:Z|\+00(?::?00)?)$/.exec(String(value));
	if (!match || /[1-9]/.test((match[3] ?? "").slice(6))) return wrong("UTC time");
	return `${match[1]}T${match[2]}.${(match[3] ?? "").slice(0, 6).padEnd(6, "0")}Z`;
}
/** The form of Better Auth's own columns. */
var toShortTime = (value) => toTime(value).replace(/\d{3}Z$/, "Z");
function convert(kind, value) {
	if (value === null || value === void 0) return null;
	switch (kind) {
		case "id": return typeof value === "string" && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value) ? value : wrong("id");
		case "text": return typeof value === "string" ? value : wrong("text");
		case "int": return Number.isSafeInteger(value) ? value : wrong("whole number");
		case "number": return typeof value === "number" && Number.isFinite(value) ? value : wrong("number");
		case "flag": return typeof value === "boolean" ? Number(value) : wrong("yes or no");
		case "time": return toTime(value);
		case "day": return typeof value === "string" && /^\d{4}-\d\d-\d\d$/.test(value) ? value : wrong("day");
		case "clock": return typeof value === "string" && /^\d\d:\d\d:\d\d$/.test(value) ? value : wrong("clock time");
		case "json": return JSON.stringify(value);
		case "list": return Array.isArray(value) && value.every((item) => typeof item === "string") ? JSON.stringify(value) : wrong("list of texts");
	}
}
var keyOf = (table, row) => table.key.map((column) => row[column]).join("/");
function toRow(table, old) {
	const unknown = Object.keys(old).filter((column) => !(column in table.columns));
	const missing = Object.keys(table.columns).filter((column) => !(column in old));
	if (unknown.length || missing.length) throw new Stop(`${table.name}: columns we don't know (${unknown}) or that are missing (${missing})`);
	const row = {};
	for (const [column, kind] of Object.entries(table.columns)) try {
		row[column] = convert(kind, old[column]);
	} catch (error) {
		if (error instanceof Stop) throw new Stop(`${table.name}.${column}: ${error.message}`);
		throw error;
	}
	return row;
}
function toUser(login) {
	const id = convert("id", login.id);
	const time = (value) => value ? toTime(value) : null;
	try {
		return {
			id,
			name: "",
			email: login.email ? login.email.toLowerCase() : null,
			emailVerified: login.email_confirmed_at ? 1 : 0,
			image: null,
			createdAt: toShortTime(login.created_at),
			updatedAt: toShortTime(login.updated_at ?? login.created_at),
			created_at: toTime(login.created_at),
			email_confirmed_at: time(login.email_confirmed_at),
			last_sign_in_at: time(login.last_sign_in_at),
			banned_until: time(login.banned_until),
			email_verify_sent_at: convert("json", login.app_metadata?.email_verify_sent_at)
		};
	} catch (error) {
		if (error instanceof Stop) throw new Stop(`user ${id}: ${error.message}`);
		throw error;
	}
}
var toAccounts = (profiles) => profiles.filter((profile) => profile.strava_athlete_id !== null).map((profile) => ({
	id: profile.id,
	accountId: String(profile.strava_athlete_id),
	providerId: "strava",
	userId: profile.id,
	createdAt: toShortTime(profile.created_at),
	updatedAt: toShortTime(profile.created_at)
}));
/** Objects are equal whatever the order of their names. */
function canonical(value) {
	if (Array.isArray(value)) return value.map(canonical);
	if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : 1).map(([key, item]) => [key, canonical(item)]));
	return value;
}
function same(kind, a, b) {
	if (a === b) return true;
	if (kind !== "json" || typeof a !== "string" || typeof b !== "string") return false;
	try {
		return JSON.stringify(canonical(JSON.parse(a))) === JSON.stringify(canonical(JSON.parse(b)));
	} catch {
		return false;
	}
}
/** The names of the columns that differ. */
var differing = (table, a, b) => Object.entries(table.columns).filter(([column, kind]) => !same(kind, a[column] ?? null, b[column] ?? null)).map(([column]) => column);
// tools/move/src/supabase.ts
/** Reading the old side. Nothing here can change anything there: see `allowed`. */
var BUCKET = "event-routes";
var PAGE = 1e3;
/**
* The only calls that leave this Worker: reading a table we know, the logins,
* the names of the buckets and the files of one. The one POST lists files and changes nothing.
* No `/rpc/`: a function of the database could write, even when it is read.
*/
function allowed(method, address, base) {
	const own = new URL(base);
	if (own.hostname === "api.supabase.com" || address.origin !== own.origin || address.username || address.password) return false;
	if (own.protocol !== "https:" && own.hostname !== "127.0.0.1") return false;
	const path = address.pathname;
	if (/%2e|%2f|%5c|\\/i.test(path)) return false;
	if (method === "POST") return path === `/storage/v1/object/list/${BUCKET}`;
	if (method !== "GET") return false;
	return path === "/rest/v1/" || OLD_TABLES.some((table) => path === `/rest/v1/${table.name}`) || path === "/auth/v1/admin/users" || path === "/storage/v1/bucket" || path.startsWith(`/storage/v1/object/event-routes/`) && !path.endsWith("/");
}
var pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/** One reading call, tried again when the connection breaks, also in the middle of the answer. */
async function call(source, method, path, { headers = {}, body, wait = 200 } = {}) {
	const address = new URL(path, source.SUPABASE_URL);
	if (!allowed(method, address, source.SUPABASE_URL)) throw new Stop(`refused: ${method} ${address.pathname}`);
	let last = "";
	for (let attempt = 0; attempt < 5; attempt++) {
		if (attempt) await pause(wait * 2 ** attempt);
		try {
			const response = await fetch(address, {
				method,
				redirect: "manual",
				headers: {
					apikey: source.SUPABASE_SECRET_KEY,
					authorization: `Bearer ${source.SUPABASE_SECRET_KEY}`,
					...body !== void 0 && { "content-type": "application/json" },
					...headers
				},
				...body !== void 0 && { body: JSON.stringify(body) }
			});
			const bytes = new Uint8Array(await response.arrayBuffer());
			if (response.ok) return {
				headers: response.headers,
				bytes
			};
			last = String(response.status);
			if (response.status < 500 && response.status !== 429 && response.status !== 401) break;
		} catch {
			last = "the connection broke";
		}
	}
	throw new Stop(`the old side didn't answer ${address.pathname.split("/").slice(0, 5).join("/")}: ${last}`);
}
var read = (answer) => JSON.parse(new TextDecoder().decode(answer.bytes));
/** What Supabase says about its tables, next to what we know. */
async function describe(source) {
	const answer = await call(source, "GET", "/rest/v1/");
	const { definitions = {} } = read(answer);
	const problems = [];
	const tables = {};
	for (const [name, { properties = {} }] of Object.entries(definitions)) {
		if (OLD_VIEWS.includes(name)) continue;
		tables[name] = Object.fromEntries(Object.entries(properties).map(([column, { format = "?" }]) => [column, format]));
		const known = OLD_TABLES.find((table) => table.name === name);
		if (!known) {
			problems.push(`unknown table ${name}`);
			continue;
		}
		for (const [column, format] of Object.entries(tables[name])) {
			const kind = known.columns[column];
			if (!kind) problems.push(`unknown column ${name}.${column}`);
			else if (!FORMATS[kind].includes(format)) problems.push(`${name}.${column} is ${format}, not ${FORMATS[kind].join(" or ")}`);
		}
		for (const column of Object.keys(known.columns)) if (!(column in tables[name])) problems.push(`missing column ${name}.${column}`);
	}
	for (const table of OLD_TABLES) if (!(table.name in tables)) problems.push(`missing table ${table.name}`);
	return {
		tables,
		problems,
		raw: answer.bytes
	};
}
async function countRows(source, table) {
	const { headers } = await call(source, "GET", `/rest/v1/${table.name}?select=${table.key[0]}&limit=1`, { headers: { prefer: "count=exact" } });
	const total = Number(/\/(\d+)$/.exec(headers.get("content-range") ?? "")?.[1] ?? NaN);
	if (!Number.isInteger(total)) throw new Stop(`${table.name}: no number of rows`);
	return total;
}
/** The next page starts after the last key, so rows that come or go meanwhile move nothing. */
function after(table, last) {
	if (!last) return "";
	const [a, b] = table.key;
	const value = (column) => encodeURIComponent(String(last[column]));
	return b ? `&or=(${a}.gt.${value(a)},and(${a}.eq.${value(a)},${b}.gt.${value(b)}))` : `&${a}=gt.${value(a)}`;
}
/** All pages of a table; read again when the number of rows changed meanwhile. */
async function readTable(source, table) {
	for (let attempt = 0; attempt < 4; attempt++) {
		const pages = [];
		let last;
		for (;;) {
			const order = table.key.map((column) => `${column}.asc`).join(",");
			const answer = await call(source, "GET", `/rest/v1/${table.name}?select=*&order=${order}&limit=${PAGE}${after(table, last)}`);
			const rows = read(answer);
			if (rows.length === 0) break;
			pages.push({
				bytes: answer.bytes,
				rows
			});
			last = rows.at(-1);
		}
		const seen = new Set(pages.flatMap((page) => page.rows.map((row) => table.key.map((column) => row[column]).join("/"))));
		if (seen.size === pages.reduce((sum, page) => sum + page.rows.length, 0) && seen.size === await countRows(source, table)) return pages;
	}
	throw new Stop(`${table.name}: rows kept changing while they were read. Try again.`);
}
async function readLogins(source) {
	for (let attempt = 0; attempt < 4; attempt++) {
		const pages = [];
		let total = NaN;
		for (let page = 1;; page++) {
			const answer = await call(source, "GET", `/auth/v1/admin/users?page=${page}&per_page=${PAGE}`);
			total = Number(answer.headers.get("x-total-count") ?? NaN);
			const { users } = read(answer);
			if (users.length === 0) break;
			pages.push({
				bytes: answer.bytes,
				rows: users
			});
		}
		if (!Number.isInteger(total)) throw new Stop("logins: no number of logins");
		const ids = pages.flatMap((page) => page.rows.map((login) => login.id));
		if (new Set(ids).size === ids.length && ids.length === total) return pages;
	}
	throw new Stop("logins kept changing while they were read. Try again.");
}
/** The names of all buckets, to look at. Only one is copied. */
var listBuckets = async (source) => read(await call(source, "GET", "/storage/v1/bucket")).map((bucket) => bucket.name).sort();
/** The list comes in numbered parts, which shift when a file comes or goes: read until two readings are the same. */
async function listFiles(source) {
	let last = "";
	for (let attempt = 0; attempt < 5; attempt++) {
		const files = await listFolder(source, "");
		const text = JSON.stringify(files);
		if (text === last && new Set(files.map((file) => file.path)).size === files.length) return files;
		last = text;
	}
	throw new Stop("the list of files kept changing while it was read. Try again.");
}
async function listFolder(source, folder) {
	const files = [];
	for (let offset = 0;;) {
		const entries = read(await call(source, "POST", `/storage/v1/object/list/${BUCKET}`, { body: {
			prefix: folder,
			limit: 100,
			offset,
			sortBy: {
				column: "name",
				order: "asc"
			}
		} }));
		if (entries.length === 0) return files;
		offset += entries.length;
		for (const entry of entries) {
			const path = folder ? `${folder}/${entry.name}` : entry.name;
			if (entry.id === null) files.push(...await listFolder(source, path));
			else files.push({
				path,
				type: entry.metadata?.mimetype ?? "application/gpx+xml"
			});
		}
	}
}
var readFile = async (source, path) => (await call(source, "GET", `/storage/v1/object/${BUCKET}/${path.split("/").map(encodeURIComponent).join("/")}`)).bytes;
// tools/move/src/archive.ts
async function sha256(bytes) {
	return [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
async function inGroups(items, work) {
	const results = [];
	for (let i = 0; i < items.length; i += 5) results.push(...await Promise.all(items.slice(i, i + 5).map(work)));
	return results;
}
async function mustBeKnown(source) {
	const schema = await describe(source);
	if (schema.problems.length) throw new Stop(`the old database isn't the one we know: ${schema.problems.join("; ")}`);
	return schema;
}
var rowsOf = (table, old) => old.map((row) => table === USER ? toUser(row) : toRow(table, row));
/**
* Reads everything. Rows that point somewhere are read before the rows they
* point to, so a sign-up meanwhile never leaves a row without its member.
*/
async function readOldSide(source, keep = async () => {}, withFiles = true) {
	const { raw } = await mustBeKnown(source);
	await keep("schema.json", raw);
	const tables = {};
	for (const table of [
		SWEEP_STATE,
		...[...TABLES].reverse(),
		USER
	]) {
		const pages = table === USER ? await readLogins(source) : await readTable(source, table);
		tables[table.name] = pages.flatMap((page) => rowsOf(table, page.rows));
		for (const [i, page] of pages.entries()) await keep(`tables/${table.name}/${String(i).padStart(4, "0")}.json`, page.bytes);
	}
	return {
		tables,
		files: await inGroups(withFiles ? await listFiles(source) : [], async ({ path, type }) => {
			const bytes = await readFile(source, path);
			await keep(`files/${path}`, bytes);
			return {
				path,
				type,
				size: bytes.length,
				sha256: await sha256(bytes)
			};
		})
	};
}
/** Rows that point to a row, or to a file, that isn't there. */
function brokenReferences({ tables, files }) {
	const ids = Object.fromEntries(LOAD_ORDER.map((table) => [table.name, new Set((tables[table.name] ?? []).map((row) => keyOf(table, row)))]));
	const broken = LOAD_ORDER.flatMap((table) => (tables[table.name] ?? []).flatMap((row) => Object.entries(table.refs).filter(([column, target]) => row[column] !== null && !ids[target].has(String(row[column]))).map(([column]) => `${table.name}.${column} of ${keyOf(table, row)}`)));
	const paths = new Set(files.map((file) => file.path));
	for (const event of tables.events ?? []) if (event.route_gpx_path !== null && !paths.has(String(event.route_gpx_path))) broken.push(`events.route_gpx_path of ${event.id}`);
	return broken;
}
/** Keeps the answers of the old side byte by byte. The list of contents comes last: without it an archive doesn't count. */
async function makeArchive(env, now = /* @__PURE__ */ new Date()) {
	const stamp = now.toISOString().replace(/[:.]/g, "-");
	const parts = {};
	const snapshot = await readOldSide(env, async (name, bytes) => {
		parts[name] = await sha256(bytes);
		await env.ARCHIVE.put(`${stamp}/${name}`, bytes, { sha256: parts[name] });
	});
	const manifest = {
		stamp,
		tables: Object.fromEntries([USER, ...OLD_TABLES].map(({ name }) => [name, {
			rows: snapshot.tables[name].length,
			parts: Object.keys(parts).filter((part) => part.startsWith(`tables/${name}/`)).sort().map((part) => ({
				key: `${stamp}/${part}`,
				sha256: parts[part]
			}))
		}])),
		files: snapshot.files.map((file) => ({
			...file,
			key: `${stamp}/files/${file.path}`
		}))
	};
	await env.ARCHIVE.put(`manifests/${stamp}.json`, JSON.stringify(manifest));
	const { snapshot: kept } = await openArchive(env, stamp);
	return {
		stamp,
		tables: Object.fromEntries(await Promise.all(Object.entries(manifest.tables).map(async ([name, { rows, parts: list }]) => [name, {
			rows,
			sha256: await sha256(new TextEncoder().encode(list.map((part) => part.sha256).join("\n")))
		}]))),
		files: manifest.files.map(({ path, size, sha256: sum }) => ({
			path,
			size,
			sha256: sum
		})),
		broken_references: brokenReferences(kept)
	};
}
async function readPart(env, key, expected) {
	const object = await env.ARCHIVE.get(key);
	if (!object) throw new Stop(`the archive lacks ${key}`);
	const bytes = await object.arrayBuffer();
	if (await sha256(bytes) !== expected) throw new Stop(`the archive is damaged: ${key}`);
	return bytes;
}
async function openArchive(env, stamp) {
	let name = stamp && `manifests/${stamp}.json`;
	if (!name) {
		let cursor;
		do {
			const list = await env.ARCHIVE.list({
				prefix: "manifests/",
				cursor
			});
			name = list.objects.at(-1)?.key ?? name;
			cursor = list.truncated ? list.cursor : void 0;
		} while (cursor);
	}
	const object = name && await env.ARCHIVE.get(name);
	if (!object) throw new Stop("there is no such archive");
	const manifest = await object.json();
	const snapshot = {
		tables: {},
		files: manifest.files.map(({ path, type, size, sha256: sum }) => ({
			path,
			type,
			size,
			sha256: sum
		}))
	};
	for (const table of LOAD_ORDER) {
		const { rows, parts } = manifest.tables[table.name];
		const list = [];
		for (const part of parts) {
			const page = JSON.parse(new TextDecoder().decode(await readPart(env, part.key, part.sha256)));
			list.push(...rowsOf(table, table === USER ? page.users : page));
		}
		if (list.length !== rows) throw new Stop(`the archive is damaged: ${table.name}`);
		snapshot.tables[table.name] = list;
	}
	return {
		stamp: manifest.stamp,
		snapshot,
		file: async (path) => {
			const info = manifest.files.find((entry) => entry.path === path);
			return readPart(env, info.key, info.sha256);
		}
	};
}
// tools/move/src/new-side.ts
/** The row `live`, on or off, or any switch that is on: then the site works with its data. */
var LIVE = `SELECT key FROM site_switches WHERE key = 'live' OR is_on = 1`;
async function mustNotBeLive(env) {
	const keys = (await env.DB.prepare(LIVE).all()).results.map((row) => row.key);
	if (keys.includes("live")) throw new Stop("the site is live: this command doesn't run any more");
	if (keys.length) throw new Stop(`switched on: ${keys.sort().join(", ")}. This command only runs while everything is off.`);
}
function insertRow(env, table, row) {
	const columns = Object.keys(table.columns);
	return env.DB.prepare(`INSERT INTO "${table.name}" (${columns.map((column) => `"${column}"`).join(", ")}) VALUES (${columns.map((_, i) => `?${i + 1}`).join(", ")})`).bind(...columns.map((column) => row[column] ?? null));
}
/** The rule a write broke. Other messages could hold contents, so they stay out. */
var ruleOf = (error) => /(UNIQUE|CHECK|NOT NULL|FOREIGN KEY) constraint failed(?:: (?!SQLITE_)[^\n]*?(?=: SQLITE_|$))?|cannot store \w+ value in \w+ column [\w.]+|Maximum of 3 admins allowed|string or blob too big/.exec(String(error?.message))?.[0] ?? "an unexpected error";
async function insertAll(env, table, rows) {
	for (let i = 0; i < rows.length;) {
		let end = i;
		for (let size = 0; end < rows.length && end - i < 50 && (end === i || size < 1e6); end++) size += JSON.stringify(rows[end]).length;
		const part = rows.slice(i, end);
		try {
			await env.DB.batch(part.map((row) => insertRow(env, table, row)));
		} catch {
			for (const row of part) await insertRow(env, table, row).run().catch((error) => {
				throw new Stop(`${table.name} ${labelOf(table, row)}: ${ruleOf(error)}. Run "empty", then "load" again.`);
			});
		}
		i = end;
	}
}
var labelOf = (table, row) => table.secretKey ? "(one row)" : keyOf(table, row);
async function listNew(env) {
	const objects = [];
	let cursor;
	do {
		const list = await env.FILES.list({
			cursor,
			include: ["httpMetadata"]
		});
		objects.push(...list.objects);
		cursor = list.truncated ? list.cursor : void 0;
	} while (cursor);
	return objects;
}
async function load(env, stamp) {
	if (!stamp) throw new Stop("say which archive: {\"stamp\"} from the answer of \"archive\"");
	await mustNotBeLive(env);
	const filled = [];
	for (const name of EMPTY_ORDER) {
		if (name === "rateLimit") continue;
		if (await env.DB.prepare(`SELECT 1 FROM "${name}" LIMIT 1`).first()) filled.push(name);
	}
	if ((await env.FILES.list({ limit: 1 })).objects.length) filled.push("files");
	if (filled.length) throw new Stop(`not empty: ${filled.join(", ")}`);
	const archive = await openArchive(env, stamp);
	const { tables, files } = archive.snapshot;
	const broken = brokenReferences(archive.snapshot).filter((line) => !line.startsWith("events.route_gpx_path"));
	if (broken.length) throw new Stop(`broken references in the archive: ${broken.slice(0, 20).join("; ")}`);
	await env.ARCHIVE.put("loaded.json", JSON.stringify({ stamp: archive.stamp }));
	const loaded = {};
	for (const table of LOAD_ORDER) {
		await insertAll(env, table, tables[table.name]);
		loaded[table.name] = tables[table.name].length;
		if (table.name === "profiles") {
			const accounts = toAccounts(tables.profiles);
			await insertAll(env, ACCOUNT, accounts);
			loaded.account = accounts.length;
		}
	}
	await inGroups(files, async (file) => env.FILES.put(file.path, await archive.file(file.path), {
		sha256: file.sha256,
		httpMetadata: { contentType: file.type }
	}));
	return {
		stamp: archive.stamp,
		rows: loaded,
		files: files.length
	};
}
/** Which archive the new side was filled from. */
async function loadedStamp(env) {
	return (await (await env.ARCHIVE.get("loaded.json"))?.json())?.stamp ?? null;
}
async function empty(env) {
	await mustNotBeLive(env);
	const results = await env.DB.batch(EMPTY_ORDER.map((name) => env.DB.prepare(`DELETE FROM "${name}" WHERE NOT EXISTS (${LIVE})`)));
	await mustNotBeLive(env);
	await env.ARCHIVE.delete("loaded.json");
	const files = await listNew(env);
	for (let i = 0; i < files.length; i += 1e3) await env.FILES.delete(files.slice(i, i + 1e3).map((file) => file.key));
	return {
		rows: Object.fromEntries(EMPTY_ORDER.map((name, i) => [name, results[i].meta.changes])),
		files: files.length
	};
}
async function readRows(env, table) {
	const rows = [];
	for (let last = 0;;) {
		const { results } = await env.DB.prepare(`SELECT rowid AS "_row", * FROM "${table.name}" WHERE rowid > ?1 ORDER BY rowid LIMIT 200`).bind(last).all();
		if (results.length === 0) return rows;
		last = results.at(-1)._row;
		rows.push(...results);
	}
}
async function readNewSide(env) {
	const tables = {};
	for (const table of [...LOAD_ORDER, ACCOUNT]) tables[table.name] = await readRows(env, table);
	return {
		tables,
		files: await inGroups(await listNew(env), async (object) => {
			const bytes = await (await env.FILES.get(object.key)).arrayBuffer();
			return {
				path: object.key,
				type: object.httpMetadata?.contentType ?? "",
				size: bytes.byteLength,
				sha256: await sha256(bytes)
			};
		})
	};
}
// tools/move/src/compare.ts
/** Answers name rows, never contents. A key that is an address becomes a fingerprint, which `carry` takes as well. */
async function nameOf(table, row) {
	const key = keyOf(table, row);
	return table.secretKey ? `sha256:${(await sha256(new TextEncoder().encode(key))).slice(0, 16)}` : key;
}
async function compareTable(table, old, now) {
	const left = new Map(now.map((row) => [keyOf(table, row), row]));
	const result = {
		old: old.length,
		new: now.length,
		missing: [],
		different: [],
		extra: []
	};
	for (const row of old) {
		const key = keyOf(table, row);
		const other = left.get(key);
		left.delete(key);
		if (!other) {
			result.missing.push(await nameOf(table, row));
			continue;
		}
		const columns = differing(table, row, other);
		if (columns.length) result.different.push({
			id: await nameOf(table, row),
			columns
		});
	}
	for (const row of left.values()) result.extra.push(await nameOf(table, row));
	return result;
}
function compareFiles(old, now) {
	const left = new Map(now.map((file) => [file.path, file]));
	const result = {
		old: old.length,
		new: now.length,
		missing: [],
		different: [],
		extra: []
	};
	for (const file of old) {
		const other = left.get(file.path);
		left.delete(file.path);
		if (!other) result.missing.push(file.path);
		else {
			const columns = [
				"size",
				"sha256",
				"type"
			].filter((name) => file[name] !== other[name]);
			if (columns.length) result.different.push({
				id: file.path,
				columns
			});
		}
	}
	result.extra.push(...left.keys());
	return result;
}
var clean = (d) => d.missing.length + d.different.length + d.extra.length === 0;
/** Sums and orders, worked out from the rows of each side on its own. */
function facts({ tables }) {
	const points = /* @__PURE__ */ new Map();
	for (const entry of tables.score_entries) points.set(String(entry.profile_id), (points.get(String(entry.profile_id)) ?? 0) + Number(entry.points));
	const waitlists = /* @__PURE__ */ new Map();
	const waiting = tables.event_registrations.filter((row) => row.status === "waitlisted").sort((a, b) => `${a.created_at}${a.id}` < `${b.created_at}${b.id}` ? -1 : 1);
	for (const row of waiting) waitlists.set(String(row.event_id), `${waitlists.get(String(row.event_id)) ?? ""}${row.profile_id},`);
	return {
		points,
		waitlists,
		codes: new Map(tables.event_checkin_tokens.map((row) => [String(row.token), String(row.event_id)])),
		total: [...points.values()].reduce((sum, n) => sum + n, 0)
	};
}
var unequal = (a, b) => [.../* @__PURE__ */ new Set([...a.keys(), ...b.keys()])].filter((key) => a.get(key) !== b.get(key));
/** The new side against an archive, field by field. */
async function compare(env, stamp) {
	const { stamp: used, snapshot: old } = await openArchive(env, stamp);
	const now = await readNewSide(env);
	const tables = {};
	for (const table of LOAD_ORDER) tables[table.name] = await compareTable(table, old.tables[table.name], now.tables[table.name]);
	tables.account = await compareTable({
		...ACCOUNT,
		columns: {
			accountId: "text",
			providerId: "text",
			userId: "id"
		}
	}, toAccounts(old.tables.profiles), now.tables.account);
	const files = compareFiles(old.files, now.files);
	const [a, b] = [facts(old), facts(now)];
	const numbers = new Map(now.tables.profiles.filter((row) => row.strava_athlete_id !== null).map((row) => [String(row.id), String(row.strava_athlete_id)]));
	const accounts = new Map(now.tables.account.map((row) => [String(row.userId), String(row.accountId)]));
	const checks = {
		points: {
			old: a.total,
			new: b.total,
			members_that_differ: unequal(a.points, b.points)
		},
		waitlists_that_differ: unequal(a.waitlists, b.waitlists),
		codes_of_another_event: unequal(a.codes, b.codes).length,
		strava: {
			profiles_with_number: numbers.size,
			accounts: now.tables.account.length,
			members_that_differ: unequal(numbers, accounts)
		},
		broken_references: brokenReferences(now),
		already_broken_on_the_old_side: brokenReferences(old),
		foreign_keys: (await env.DB.prepare(`SELECT "table" FROM pragma_foreign_key_check`).all()).results.map((row) => row.table)
	};
	const newlyBroken = checks.broken_references.filter((line) => !checks.already_broken_on_the_old_side.includes(line));
	return {
		stamp: used,
		equal: [...Object.values(tables), files].every(clean) && a.total === b.total && checks.points.members_that_differ.length + checks.waitlists_that_differ.length + checks.codes_of_another_event === 0 && numbers.size === accounts.size && accounts.size === now.tables.account.length && checks.strava.members_that_differ.length + newlyBroken.length + checks.foreign_keys.length === 0,
		tables,
		files,
		checks
	};
}
/** Weekly dates the old database opened by itself, and their QR codes. The new side opens its own. */
function madeByItself(before, now) {
	const known = new Set(before.tables.events.map((event) => event.id));
	const series = new Set(before.tables.events.map((event) => event.series_slug).filter(Boolean));
	const events = new Set(now.tables.events.filter((event) => !known.has(event.id) && event.recurrence === "weekly" && series.has(event.series_slug)).map((event) => String(event.id)));
	return {
		events,
		codes: new Set(now.tables.event_checkin_tokens.filter((code) => events.has(String(code.event_id))).map((code) => String(code.id)))
	};
}
/** A key the old side renewed after the move, while the new side still has the one it was given. */
function newerKey(old, current, given, table) {
	return Boolean(old && current && given && String(old.updated_at) > String(current.updated_at) && differing(table, current, given).length === 0);
}
var TOKENS = LOAD_ORDER.find((table) => table.name === "strava_tokens");
async function givenKeys(env) {
	const stamp = await loadedStamp(env);
	return stamp ? (await openArchive(env, stamp)).snapshot.tables.strava_tokens : [];
}
/** The old side now against the archive the new side was filled from, or a named one: what came after it. */
async function changes(env, stamp) {
	const { stamp: used, snapshot: before } = await openArchive(env, stamp ?? await loadedStamp(env) ?? void 0);
	const now = await readOldSide(env);
	const self = madeByItself(before, now);
	const tables = {};
	for (const table of LOAD_ORDER) {
		const result = await compareTable(table, before.tables[table.name], now.tables[table.name]);
		const own = table.name === "events" ? self.events : table.name === "event_checkin_tokens" ? self.codes : /* @__PURE__ */ new Set();
		const added = result.extra.filter((id) => !own.has(id));
		if (added.length + result.different.length + result.missing.length) tables[table.name] = {
			added,
			changed: result.different,
			removed: result.missing
		};
	}
	const files = compareFiles(before.files, now.files);
	const [current, given] = [await readRows(env, TOKENS), await givenKeys(env)];
	const byId = (rows, id) => rows.find((row) => row.profile_id === id);
	return {
		stamp: used,
		unchanged: Object.keys(tables).length === 0 && clean(files) && self.events.size === 0,
		tables,
		files: {
			added: files.extra,
			changed: files.different,
			removed: files.missing
		},
		made_by_itself: {
			events: [...self.events],
			event_checkin_tokens: [...self.codes]
		},
		newer_strava_keys: now.tables.strava_tokens.filter((row) => newerKey(row, byId(current, row.profile_id), byId(given, row.profile_id), TOKENS)).map((row) => row.profile_id)
	};
}
/**
* Brings one row that is missing. A row that is there and differs stays,
* whatever the old side says; one that was loaded and is gone was deleted here.
*/
async function carry(env, { table: name, id, take_over = false }) {
	if (!name || !id) throw new Stop("say which table and which id");
	const table = LOAD_ORDER.find((entry) => entry.name === name);
	if (!table && name !== "files") throw new Stop("this table isn't carried");
	const { snapshot: before } = await openArchive(env, await loadedStamp(env) ?? void 0);
	if (!table) {
		const file = (await listFiles(env)).find((entry) => entry.path === id);
		if (!file) throw new Stop("the old side has no such file");
		const bytes = await readFile(env, id);
		const sum = await sha256(bytes);
		const there = await env.FILES.get(id);
		if (there) return { result: await sha256(await there.arrayBuffer()) === sum ? "same" : "differs" };
		if (before.files.some((entry) => entry.path === id)) return { result: "was here and is gone" };
		await env.FILES.put(id, bytes, {
			sha256: sum,
			httpMetadata: { contentType: file.type }
		});
		return { result: "carried" };
	}
	const old = await readOldSide(env, void 0, false);
	const find = async (rows) => {
		for (const row of rows) if (await nameOf(table, row) === id) return row;
	};
	const row = await find(old.tables[name]);
	if (!row) throw new Stop("the old side has no such row");
	const self = madeByItself(before, old);
	if (self.events.has(id) || self.codes.has(id)) return { result: "made by itself, not carried" };
	const current = await find(await readRows(env, table));
	try {
		if (!current) {
			if (await find(before.tables[name])) return { result: "was here and is gone" };
			const accounts = name === "profiles" ? toAccounts([row]) : [];
			await env.DB.batch([insertRow(env, table, row), ...accounts.map((account) => insertRow(env, ACCOUNT, account))]);
			return { result: "carried" };
		}
		const columns = differing(table, row, current);
		if (columns.length === 0) return { result: "same" };
		if (name !== "strava_tokens" || !newerKey(row, current, await find(before.tables.strava_tokens), table)) return {
			result: "differs",
			columns
		};
		if (!take_over) return {
			result: "newer on the old side",
			columns
		};
		const [gone] = await env.DB.batch([env.DB.prepare(`DELETE FROM strava_tokens WHERE profile_id = ?1 AND refresh_token = ?2 AND updated_at = ?3`).bind(id, current.refresh_token, current.updated_at), env.DB.prepare(`INSERT INTO strava_tokens (profile_id, access_token, refresh_token, expires_at, scope, updated_at)
         SELECT ?1, ?2, ?3, ?4, ?5, ?6 WHERE NOT EXISTS (SELECT 1 FROM strava_tokens WHERE profile_id = ?1)`).bind(id, row.access_token, row.refresh_token, row.expires_at, row.scope, row.updated_at)]);
		return {
			result: gone.meta.changes ? "taken over" : "differs",
			columns
		};
	} catch (error) {
		throw new Stop(`${name}: ${ruleOf(error)}`);
	}
}
// tools/move/src/index.ts
async function schema(env) {
	const { tables, problems } = await describe(env);
	const rows = {};
	for (const table of OLD_TABLES) if (table.name in tables) rows[table.name] = await countRows(env, table);
	const logins = (await readLogins(env)).flatMap((page) => page.rows);
	const those = (test) => logins.filter(test).map((login) => login.id);
	return {
		problems,
		tables: Object.fromEntries(Object.entries(tables).map(([name, columns]) => [name, {
			rows: rows[name] ?? null,
			columns
		}])),
		logins: logins.length,
		logins_to_look_at: {
			without_address: those((login) => !login.email),
			deleted: those((login) => login.deleted_at),
			anonymous: those((login) => login.is_anonymous),
			with_phone: those((login) => login.phone),
			with_factors: those((login) => login.factors?.length)
		},
		buckets: await listBuckets(env),
		files: (await listFiles(env)).length
	};
}
var COMMANDS = {
	schema,
	archive: (env) => makeArchive(env),
	load: (env, { stamp }) => load(env, stamp),
	compare: (env, { stamp }) => compare(env, stamp),
	changes: (env, { stamp }) => changes(env, stamp),
	carry,
	empty
};
async function mayRun(request, env) {
	if (!env.MOVE_TOKEN || env.MOVE_TOKEN.length < 32) return false;
	const digest = (text) => crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
	const [a, b] = await Promise.all([digest(request.headers.get("x-move-token") ?? ""), digest(env.MOVE_TOKEN)]);
	const [x, y] = [new Uint8Array(a), new Uint8Array(b)];
	return x.reduce((sum, byte, i) => sum | byte ^ y[i], 0) === 0;
}
// \0virtual:cloudflare/worker-entry
var worker_entry_default = { async fetch(request, env) {
	const name = new URL(request.url).pathname.slice(1);
	const command = Object.hasOwn(COMMANDS, name) ? COMMANDS[name] : void 0;
	if (!command || request.method !== "POST" || !await mayRun(request, env)) return new Response("Not found", { status: 404 });
	const headers = { "cache-control": "no-store" };
	try {
		const text = await request.text();
		return Response.json(await command(env, text ? JSON.parse(text) : {}), { headers });
	} catch (error) {
		if (error instanceof Stop) return Response.json({ stopped: error.message }, {
			status: 409,
			headers
		});
		return Response.json({
			stopped: "an unexpected error",
			kind: error?.name
		}, {
			status: 500,
			headers
		});
	}
} };
export { worker_entry_default as default };

//# sourceMappingURL=index.js.map