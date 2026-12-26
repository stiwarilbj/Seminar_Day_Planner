/**
 * Keeps a copy of the site's own files, so the planner opens without a connection and a new
 * release can never break a tab that is already open. It never sees or stores planner data.
 *
 * vite-plugins.ts fills in the two placeholders when the site is built.
 */

const FILES = "__FILES__";
const PREFIX = "seminar-day-planner-";
const CACHE = `${PREFIX}__VERSION__`;
/** The files are the same for everyone, so a "Vary" header from the host must not hide them. */
const LOOKUP = { cacheName: CACHE, ignoreVary: true };

async function saveFiles() {
  const cache = await caches.open(CACHE);
  await cache.addAll(FILES.map((file) => new Request(file, { cache: "reload" })));
}

/** Runs once every tab of the previous release is closed. */
async function removeOldReleases() {
  const names = await caches.keys();
  const old = names.filter((name) => name.startsWith(PREFIX) && name !== CACHE);
  await Promise.all(old.map((name) => caches.delete(name)));
  await self.clients.claim();
}

/** Prefer the newest page, and fall back to the saved one without a connection. */
async function openPage(request) {
  try {
    return await fetch(request);
  } catch (error) {
    const saved = await caches.match("index.html", LOOKUP);
    if (saved) return saved;
    throw error;
  }
}

/** Every other file has its version in its name, so a saved copy is always right. */
async function openFile(request) {
  return (await caches.match(request, LOOKUP)) ?? fetch(request);
}

self.addEventListener("install", (event) => event.waitUntil(saveFiles()));
self.addEventListener("activate", (event) => event.waitUntil(removeOldReleases()));
self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || !request.url.startsWith(self.registration.scope)) return;
  event.respondWith(request.mode === "navigate" ? openPage(request) : openFile(request));
});
