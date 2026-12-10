/* Note to Note shared MusicBrainz service. Loaded by DataviewJS modules. */
globalThis.NoteToNoteMusicBrainz = globalThis.NoteToNoteMusicBrainz?.version === "1.0.0" &&
  globalThis.NoteToNoteMusicBrainz.distribution === "public" &&
  typeof globalThis.NoteToNoteMusicBrainz.searchRecordingDurations === "function"
  ? globalThis.NoteToNoteMusicBrainz : (() => {
  const API = "https://musicbrainz.org/ws/2/";
  const CAA = "https://coverartarchive.org/";
  const UA = "NoteToNote/1.0 (Obsidian DataviewJS; https://github.com/heitormiguelviana/note-to-note)";
  const CACHE_KEY = "ntn-musicbrainz-cache-v1";
  const RATE_KEY = "ntn-musicbrainz-last-request-v1";
  const CACHE_TTL = 30 * 24 * 60 * 60 * 1000;
  const NO_COVER_TTL = 15 * 60 * 1000;
  const memory = new Map();
  let pending = Promise.resolve();
  let retryAt = 0;
  const MAX_RETRY_WAIT = 10000;

  function text(value) {
    if (value == null) return "";
    if (typeof value === "string") return value.trim();
    if (typeof value === "number") return String(value);
    if (typeof value === "object") return String(value.name || value["#text"] || value.title || "").trim();
    return "";
  }
  function norm(value) {
    return text(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
      .replace(/&/g, "and").replace(/['"`´’]/g, "").replace(/[()[\]{}]/g, " ")
      .replace(/[^\p{L}\p{N}]+/gu, " ").replace(/\s+/g, " ").trim();
  }
  function artists(entity) {
    const credits = entity?.['artist-credit'] || entity?.artistCredit || [];
    return credits.flatMap(x => x && typeof x === "object" ? [text(x.name || x.artist?.name)] : [text(x)]).filter(Boolean);
  }
  function creditNames(value) {
    if (Array.isArray(value)) return value.map(text).filter(Boolean);
    return text(value).split(/\s*,\s*|\s*;\s*|\s+(?:feat\.?|ft\.?|featuring|with)\s+/i).map(text).filter(Boolean);
  }
  function cacheRead(key) {
    const cached = memory.get(key);
    if (cached?.expires > Date.now()) return cached.value;
    memory.delete(key);
    try {
      const all = JSON.parse(localStorage.getItem(CACHE_KEY) || "{}");
      const item = all[key];
      if (item && item.expires > Date.now()) { memory.set(key, item); return item.value; }
    } catch (_) {}
    return null;
  }
  function cacheWrite(key, value, ttl = CACHE_TTL) {
    const item = {expires: Date.now() + ttl, value};
    memory.set(key, item);
    if (memory.size > 300) memory.delete(memory.keys().next().value);
    try {
      const all = JSON.parse(localStorage.getItem(CACHE_KEY) || "{}");
      for (const [k, v] of Object.entries(all)) if (!v || v.expires <= Date.now()) delete all[k];
      all[key] = item;
      const keys = Object.keys(all);
      for (const stale of keys.slice(0, Math.max(0, keys.length - 300))) delete all[stale];
      localStorage.setItem(CACHE_KEY, JSON.stringify(all));
    } catch (_) { /* A cache write must never break the consuming module. */ }
  }
  const totals = {
    httpCalls:0, httpMs:0, queueMs:0, limiterMs:0, retryMs:0,
    sharedJoins:0, sharedMs:0, serviceCacheHits:0, cooldownSkipped:0
  };
  const now = () => globalThis.performance?.now() ?? Date.now();
  const cancelled = () => Object.assign(new Error("Consulta MusicBrainz cancelada."), {name:"AbortError"});
  function record(metrics, key, value = 1) {
    totals[key] += value;
    if (metrics) metrics[key] = (metrics[key] || 0) + value;
  }
  function throttled(task) {
    const run = pending.then(task);
    pending = run.catch(() => {});
    return run;
  }
  function delay(ms, signal) {
    return new Promise((resolve, reject) => {
      if (signal.aborted) { reject(cancelled()); return; }
      const timer = setTimeout(() => {
        signal.removeEventListener("abort", abort);
        resolve();
      }, ms);
      function abort() { clearTimeout(timer); reject(cancelled()); }
      signal.addEventListener("abort",abort,{once:true});
    });
  }
  let lastRequest = 0;
  async function waitForRequest(earliest, signal, metrics) {
    while (true) {
      if (signal.aborted) throw cancelled();
      let last = lastRequest;
      try { last = Math.max(last, Number(localStorage.getItem(RATE_KEY)) || 0); } catch (_) {}
      const rateAt = last + 1000;
      const wait = Math.max(earliest, rateAt) - Date.now();
      if (wait <= 0) break;
      const key = earliest > rateAt ? "retryMs" : "limiterMs";
      const start = now();
      try { await delay(wait,signal); }
      finally { record(metrics,key,now()-start); }
    }
  }
  function retryDelay(headers) {
    const key = Object.keys(headers || {}).find(name => name.toLowerCase() === "retry-after");
    const value = String(headers?.get?.("retry-after") ?? (key ? headers[key] : "")).trim();
    if (/^\d+(?:\.\d+)?$/.test(value)) return Number(value) * 1000;
    const date = value && Date.parse(value);
    return Number.isFinite(date) ? Math.max(0, date - Date.now()) : 2000;
  }
  async function requestData(url, options, entry) {
    const signal = entry.controller.signal;
    const {cache = true, refresh = false, validate = value => !!value, cacheKey = url,
      cacheResult = () => true, metrics, retry = true, maxCooldownMs = MAX_RETRY_WAIT} = options;
    if (signal.aborted) throw cancelled();
    if (cache && !refresh) {
      const saved = cacheRead(cacheKey);
      if (saved) { record(metrics,"serviceCacheHits"); return saved; }
    }
    const http = typeof requestUrl === "function" ? requestUrl : globalThis.window?.requestUrl;
    if (typeof http !== "function") throw new Error("requestUrl do Obsidian indisponível.");
    const queued = now();
    const data = await throttled(async () => {
      record(metrics,"queueMs",now()-queued);
      const musicBrainz = url.startsWith(API);
      for (let attempt = 0; attempt < 2; attempt++) {
        if (signal.aborted) throw cancelled();
        const wait = musicBrainz ? retryAt - Date.now() : 0;
        if (wait > (attempt ? MAX_RETRY_WAIT : maxCooldownMs)) {
          record(metrics,"cooldownSkipped");
          if (metrics) metrics.retryAfterMsMax = Math.max(metrics.retryAfterMsMax || 0,wait);
          throw Object.assign(new Error("MusicBrainz em pausa após limite de requisições ou indisponibilidade."),
            {retryAfterMs:wait,deferred:true});
        }
        await waitForRequest(musicBrainz ? retryAt : 0,signal,metrics);
        if (signal.aborted) throw cancelled();
        lastRequest = Date.now();
        try { localStorage.setItem(RATE_KEY, String(lastRequest)); } catch (_) {}
        const start = now();
        let response;
        entry.sent = true;
        record(metrics,"httpCalls");
        try {
          response = await http({url, method:"GET", headers:{"User-Agent":UA, Accept:"application/json"}, throw:false});
        } catch (error) {
          if (musicBrainz) retryAt = Math.max(retryAt,Date.now()+2000);
          throw Object.assign(new Error(error?.message || "Falha de rede."),{network:true});
        } finally { record(metrics,"httpMs",now()-start); }
        const status = Number(response.status || 200);
        if (metrics) {
          metrics.httpStatuses ||= {};
          metrics.httpStatuses[status] = (metrics.httpStatuses[status] || 0)+1;
        }
        if (status < 200 || status >= 300) {
          const error = Object.assign(new Error(`MusicBrainz/Cover Art Archive HTTP ${status}`), {status});
          if (musicBrainz && (status === 429 || status === 408 || status >= 500)) {
            error.retryAfterMs = Math.max(1000, retryDelay(response.headers));
            retryAt = Math.max(retryAt,Date.now()+error.retryAfterMs);
            if (metrics) metrics.retryAfterMsMax = Math.max(metrics.retryAfterMsMax || 0,error.retryAfterMs);
            if (retry && !attempt && (status === 429 || status === 503) && error.retryAfterMs <= MAX_RETRY_WAIT) {
              if ([...entry.interests].every(interest => interest.signal?.aborted)) throw cancelled();
              entry.sent = false;
              continue;
            }
          }
          throw error;
        }
        let json;
        try { json = response.json || JSON.parse(response.text); }
        catch (_) { throw new Error("Resposta JSON inválida do MusicBrainz/Cover Art Archive."); }
        if (!validate(json)) throw new Error("Resposta incompleta ou inválida do MusicBrainz/Cover Art Archive.");
        return json;
      }
    });
    if (cache && cacheResult(data)) cacheWrite(cacheKey,data);
    return data;
  }
  const inFlight = new Map();
  function request(url, options = {}) {
    const {signal,metrics} = options;
    if (signal?.aborted) return Promise.reject(cancelled());
    const key = options.cacheKey ?? url;
    let entry = inFlight.get(key);
    const shared = Boolean(entry);
    if (!entry) {
      const controller = new AbortController();
      entry = {controller,interests:new Set()};
      entry.task = requestData(url,options,entry).finally(() => {
        if (inFlight.get(key) === entry) inFlight.delete(key);
      });
      inFlight.set(key,entry);
    }
    const interest = {signal};
    entry.interests.add(interest);
    const joinedAt = now();
    if (shared) record(metrics,"sharedJoins");
    return new Promise((resolve,reject) => {
      let detached = false;
      function release() {
        signal?.removeEventListener("abort",abort);
        if (shared) record(metrics,"sharedMs",now()-joinedAt);
        entry.interests.delete(interest);
      }
      function abort() {
        if (entry.sent) return;
        detached = true;
        release();
        if ([...entry.interests].every(item => item.signal?.aborted)) {
          entry.controller.abort();
          if (inFlight.get(key) === entry) inFlight.delete(key);
        }
        reject(cancelled());
      }
      signal?.addEventListener("abort",abort,{once:true});
      entry.task.then(
        value => { if (!detached) { release(); resolve(value); } },
        error => { if (!detached) { release(); reject(error); } }
      );
    });
  }
  function fieldTerm(field, value) { return `${field}:"${String(value).replace(/["\\]/g, "\\$&")}"`; }
  function queryUrl(entity, terms, limit = 10) {
    const url = new URL(API + entity);
    url.searchParams.set("query", terms);
    url.searchParams.set("fmt", "json");
    url.searchParams.set("limit", String(limit));
    return url.toString();
  }
  async function search(entity, terms, limit, key) {
    const url = queryUrl(entity, terms, limit);
    const data = await request(url, {validate: value => Array.isArray(value[key])});
    return data[key];
  }
  const searchArtists = (name, limit = 10) => search("artist", fieldTerm("artist", name), limit, "artists");
  const searchReleases = (title, artist = "", limit = 10) => search("release", `${fieldTerm("release", title)}${creditNames(artist)[0] ? ` AND ${fieldTerm("artist", creditNames(artist)[0])}` : ""}`, limit, "releases");
  const searchReleaseGroups = (title, artist = "", limit = 10) => search("release-group", `${fieldTerm("releasegroup", title)}${creditNames(artist)[0] ? ` AND ${fieldTerm("artist", creditNames(artist)[0])}` : ""}`, limit, "release-groups");
  const searchRecordings = (title, artist = "", limit = 10) => search("recording", `${fieldTerm("recording", title)}${artist ? ` AND ${fieldTerm("artist", artist)}` : ""}`, limit, "recordings");
  function lookupUrl(type, mbid, inc) {
    const url = new URL(`${API}${encodeURIComponent(type)}/${encodeURIComponent(mbid)}`);
    url.searchParams.set("fmt", "json");
    if (inc) url.searchParams.set("inc", inc);
    return url.toString();
  }
  async function lookup(type, mbid, inc = "", options) {
    if (!/^[\da-f-]{36}$/i.test(text(mbid))) throw new Error("MBID inválido.");
    return request(lookupUrl(type,mbid,inc), {...options,
      validate: value => text(value.id).toLowerCase() === text(mbid).toLowerCase()});
  }
  const lookupArtist = id => lookup("artist", id, "aliases+artist-rels+recording-rels+release-rels+release-group-rels+url-rels+genres+tags");
  const lookupRelease = (id, {tracklistOnly = false} = {}) => {
    const inc = "artists+artist-credits+release-groups+recordings";
    return lookup("release", id, tracklistOnly ? inc : inc + "+genres+tags");
  };
  const lookupReleaseGroup = id => lookup("release-group", id, "artists+artist-credits+releases+genres+tags");
  const RECORDING_INCLUDES = "artists+artist-credits+releases+release-groups+genres+tags";
  const lookupRecording = (id,{signal,metrics,retry,maxCooldownMs} = {}) =>
    lookup("recording",id,RECORDING_INCLUDES,{signal,metrics,retry,maxCooldownMs});
  function identifyAlbum(entity) {
    const isGroup = !!entity && !entity['release-group'] && (!!entity['primary-type'] || !!entity['first-release-date']);
    const release = isGroup ? null : (entity?.['release'] || entity);
    const group = entity?.['release-group'] || release?.['release-group'] || (isGroup ? entity : null);
    return {
      releaseMbid: text(release?.id),
      releaseGroupMbid: text(group?.id),
      coverArtReleaseMbid: text(release?.id),
      title: text(release?.title || group?.title),
      artists: artists(release).length ? artists(release) : artists(group),
      confirmed: !!(release?.id || group?.id)
    };
  }
  function matchRelease(candidates, title, credit) {
    const targetTitle = norm(title), targetArtists = creditNames(credit).map(norm).filter(Boolean);
    const scored = candidates.map(item => {
      const exactTitle = norm(item.title) === targetTitle;
      const itemArtists = artists(item).map(norm);
      const artistOverlap = targetArtists[0] && targetArtists[0] === itemArtists[0];
      const score = (exactTitle ? 2 : 0) + (artistOverlap ? 1 : 0);
      return {entity: item, score, match: score === 3 ? "confirmed" : score === 2 ? "probable" : "ambiguous"};
    }).sort((a,b) => b.score-a.score);
    if (!scored.length) return {match:"ambiguous", entity:null, candidates:[]};
    const tied = scored.filter(x => x.score === scored[0].score);
    if (tied.length > 1) return {match:"ambiguous", entity:null, candidates:scored};
    return {match:scored[0].match, entity:scored[0].entity, candidates:scored};
  }
  async function resolveRelease({releaseMbid, releaseGroupMbid, title, artists: credit = []}) {
    if (releaseMbid) return {match:"confirmed", entity:await lookupRelease(releaseMbid), ...{source:"release-mbid"}};
    if (releaseGroupMbid) return {match:"confirmed", entity:await lookupReleaseGroup(releaseGroupMbid), source:"release-group-mbid"};
    const candidates = await searchReleases(title, credit, 10);
    const releases = matchRelease(candidates, title, credit);
    if (releases.match === "confirmed") return {...releases, source:"release-search"};
    const groups = await searchReleaseGroups(title, credit, 10);
    return {...matchRelease(groups, title, credit), source:"release-group-search"};
  }
  async function resolveListen({recordingMbid, releaseMbid, releaseGroupMbid, track, artist, album}) {
    let recording = null;
    if (!releaseMbid && !releaseGroupMbid && recordingMbid) {
      try {
        recording = await lookupRecording(recordingMbid);
      } catch (error) {
        if (!album) throw error;
      }
    } else if (!releaseMbid && !releaseGroupMbid && !album && track && artist) {
      const candidates = await searchRecordings(track, artist, 8);
      const result = matchRelease(candidates, track, artist);
      if (result.match === "confirmed") recording = result.entity;
    }
    let release = releaseMbid || releaseGroupMbid
      ? await resolveRelease({releaseMbid, releaseGroupMbid})
      : null;
    if (!release && recording) {
      const available = recording.releases || [];
      const exact = album ? available.filter(item => norm(item.title) === norm(album)) : [];
      const choices = album ? exact : available;
      if (choices.length === 1) {
        const first = choices[0];
        const group = first?.['release-group'];
        if (first?.id) release = {match:"confirmed", entity:await lookupRelease(first.id), source:"recording-release"};
        else if (group?.id) release = {match:"confirmed", entity:await lookupReleaseGroup(group.id), source:"recording-release-group"};
      }
    }
    if (!release && album) release = await resolveRelease({title:album, artists:artist});
    return {recording, release, album:release?.entity ? identifyAlbum(release.entity) : null};
  }
  async function coverArt(mbid, kind = "release") {
    const unavailable = {available:false, front:null, images:[]};
    if (!mbid) return unavailable;
    if (!/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(text(mbid))) {
      throw new Error(`MBID de ${kind === "release-group" ? "grupo de lançamento" : "lançamento"} inválido para consulta ao Cover Art Archive.`);
    }
    const entity = kind === "release-group" ? "release-group" : "release";
    const url = CAA + entity + "/" + encodeURIComponent(mbid);
    const cached = cacheRead(url);
    if (cached) return cached;
    try {
      const data = await request(url, {cache:false, validate:value => Array.isArray(value.images)});
      const images = data.images.map(image => ({
        front:image.front === true,
        approved:image.approved !== false,
        image:image.image || "",
        thumbnails:image.thumbnails || {}
      }));
      const front = images.find(image => image.front && image.approved) || null;
      const result = {available:!!front, front, images};
      cacheWrite(url, result, front ? CACHE_TTL : NO_COVER_TTL);
      return result;
    } catch (error) {
      if (!/HTTP 404/.test(error.message)) throw error;
      cacheWrite(url, unavailable, NO_COVER_TTL);
      return unavailable;
    }
  }
  // Discovery and recording durations use the same public service and queue.
  const MBID = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;
  function validMbid(value) { return MBID.test(text(value)) ? text(value).toLowerCase() : ""; }
  const durationMbid = value => typeof value === "string" ? validMbid(value) : "";
  const recordingLength = value => Number.isInteger(value) && value > 0 && value <= 2073600000;

  function batchDurations(rows, ids) {
    const wanted = new Set(ids), seen = new Set(), durations = new Map();
    const result = {durations,unexpected:0,duplicates:0,invalidDurations:0};
    for (const row of rows) {
      const id = durationMbid(row?.id);
      if (!wanted.has(id)) { result.unexpected++; continue; }
      if (seen.has(id)) { durations.delete(id); result.duplicates++; continue; }
      seen.add(id);
      if (!recordingLength(row.length)) { result.invalidDurations++; continue; }
      durations.set(id,row.length);
    }
    return result;
  }
  async function searchRecordingDurations(values,{signal,metrics,retry,maxCooldownMs} = {}) {
    if (!Array.isArray(values)) throw new TypeError("Informe uma lista de MBIDs de gravação.");
    const normalized = values.map(durationMbid);
    const ids = [...new Set(normalized.filter(Boolean))].sort();
    if (ids.length > 10) throw new RangeError("Use até 10 MBIDs de gravação por lote.");
    if (signal?.aborted) throw cancelled();
    const invalidMbids = normalized.filter(id => !id).length;
    if (!ids.length) return {...batchDurations([],ids),invalidMbids};
    const url = queryUrl("recording",ids.map(id => "rid:"+id).join(" OR "),ids.length);
    const data = await request(url,{
      signal,metrics,retry,maxCooldownMs,cacheKey:"duration-search:"+url,
      validate:value => Array.isArray(value?.recordings),
      cacheResult:value => {
        const result = batchDurations(value.recordings,ids);
        return result.durations.size === ids.length && !result.unexpected;
      }
    });
    return {...batchDurations(data.recordings,ids),invalidMbids};
  }
  function getCachedRecordingDurations(values) {
    const durations = new Map();
    let stored;
    try { stored = JSON.parse(localStorage.getItem(CACHE_KEY) || "{}"); } catch (_) {}
    for (const value of values) {
      const id = durationMbid(value);
      if (!id || durations.has(id)) continue;
      const key = lookupUrl("recording",id,RECORDING_INCLUDES);
      const entry = memory.get(key), saved = stored?.[key];
      const recording = entry?.expires > Date.now() ? entry.value :
        saved?.expires > Date.now() ? saved.value : null;
      if (durationMbid(recording?.id) === id && recordingLength(recording.length)) durations.set(id,recording.length);
    }
    return durations;
  }
  const getRequestMetrics = () => ({...totals});
  function boundedLimit(value, fallback = 20) {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? Math.min(100, Math.max(1, Math.floor(n))) : fallback;
  }
  function entityTags(entity) {
    const found = new Map();
    for (const item of [...(Array.isArray(entity?.genres) ? entity.genres : []), ...(Array.isArray(entity?.tags) ? entity.tags : [])]) {
      const name = text(item), key = norm(name), count = Number(item?.count ?? 1);
      if (!key || !Number.isFinite(count) || count <= 0) continue;
      if (!found.has(key) || found.get(key).count < count) found.set(key, {name, count});
    }
    return [...found.values()].sort((a,b) => b.count-a.count || a.name.localeCompare(b.name));
  }
  function artistCreditIds(entity) {
    const credits = entity?.['artist-credit'] || entity?.artistCredit || [];
    return [...new Set(credits.map(c => validMbid(c?.artist?.id)).filter(Boolean))];
  }
  async function searchTags(query, limit = 15) {
    const q = text(query);
    if (!q) return [];
    return search("tag", fieldTerm("tagwords", q), boundedLimit(limit,15), "tags");
  }
  async function searchByTags(entity, tags, {operator = "OR", limit = 25, albumsOnly = false} = {}) {
    const keys = {artist:"artists", "release-group":"release-groups", recording:"recordings"};
    if (!Object.hasOwn(keys,entity)) throw new Error("Entidade de descoberta inválida.");
    if (!["AND","OR"].includes(operator)) throw new Error("Operador de tags inválido.");
    const names = [...new Set((Array.isArray(tags) ? tags : [tags]).map(text).filter(Boolean))].slice(0, 8);
    if (!names.length) return [];
    const terms = "(" + names.map(t => fieldTerm("tag",t)).join(" " + operator + " ") + ")" +
      (entity === "release-group" && albumsOnly ? " AND (primarytype:Album OR primarytype:EP)" : "");
    return search(entity,terms,boundedLimit(limit,25),keys[entity]);
  }
  async function artistReleaseGroups(artistMbid, {limit = 25, albumsOnly = true} = {}) {
    const id = validMbid(artistMbid);
    if (!id) throw new Error("MBID de artista inválido.");
    const terms = fieldTerm("arid",id) + (albumsOnly ? " AND (primarytype:Album OR primarytype:EP)" : "");
    return search("release-group",terms,boundedLimit(limit,25),"release-groups");
  }
  async function artistRecordings(artistMbid, {limit = 25} = {}) {
    const id = validMbid(artistMbid);
    if (!id) throw new Error("MBID de artista inválido.");
    return search("recording",fieldTerm("arid",id),boundedLimit(limit,25),"recordings");
  }
  async function resolveArtistIdentity({name, artistMbid} = {}) {
    const id = validMbid(artistMbid);
    if (artistMbid && !id) throw new Error("MBID de artista inválido.");
    if (id) return {match:"confirmed",entity:await lookupArtist(id),source:"artist-mbid"};
    if (!norm(name)) return {match:"ambiguous",entity:null,candidates:[]};
    const all = await searchArtists(name,20);
    const exact = all.filter(a => validMbid(a.id) && norm(a.name) === norm(name));
    const unique = [...new Map(exact.map(a=>[a.id,a])).values()];
    if (unique.length !== 1) return {match:"ambiguous",entity:null,candidates:unique.length ? unique : all};
    return {match:"confirmed",entity:unique[0],source:"artist-search"};
  }
  async function resolveRecordingIdentity({title, artist, recordingMbid} = {}) {
    const id = validMbid(recordingMbid);
    if (recordingMbid && !id) throw new Error("MBID de gravação inválido.");
    if (id) return {match:"confirmed",entity:await lookupRecording(id),source:"recording-mbid"};
    if (!norm(title) || !norm(artist)) return {match:"ambiguous",entity:null,candidates:[]};
    const candidates = await searchRecordings(title,artist,20);
    const match = matchRelease(candidates,title,artist);
    return {...match,entity:match.match === "confirmed" ? match.entity : null,source:"recording-search"};
  }
  return {version:"1.0.0", distribution:"public", supportsTracklistOnly:true, searchRecordingDurations, getCachedRecordingDurations,
    getRequestMetrics, validMbid, entityTags, artistCreditIds, searchTags, searchByTags,
    artistReleaseGroups, artistRecordings, resolveArtistIdentity, resolveRecordingIdentity, searchArtists, searchReleases, searchReleaseGroups, searchRecordings,
    lookupArtist, lookupRelease, lookupReleaseGroup, lookupRecording, identifyAlbum, matchRelease,
    resolveRelease, resolveListen, coverArt, normalizeName:norm, artistCredits:artists};
})();
