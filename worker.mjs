const GAME = 'https://api.brokenarrowgame.tech';
const REPORTS = 'https://s3.brokenarrowgame.tech';
const SEARCH = 'https://bot.batrace.top';
const PAGE_ORIGIN = 'https://zawinzala.github.io';
const cooldowns = new Map();
const idPattern = '[1-9][0-9]{0,19}';
const playerRoute = new RegExp(`^/api/players/(${idPattern})(/recent)?$`);
const matchRoute = new RegExp(`^/api/matches/(${idPattern})(/unit-values)?$`);

function route(url) {
    const player = playerRoute.exec(url.pathname);
    const match = matchRoute.exec(url.pathname);
    if (player && !url.search && Number(player[1]) <= 2147483647) {
        return { source: GAME, target: `${GAME}/user/${player[1]}${player[2] ? '/last_fights' : ''}`,
            kind: player[2] ? 'recent' : 'player', ttl: 60 };
    }
    if (match && !url.search) {
        if (match[2]) return { source: GAME, target: `${GAME}/replay/${match[1]}/meta`,
            kind: 'unit-values', id: match[1], ttl: 86400 };
        return { source: REPORTS, target: `${REPORTS}/fights/fight_${match[1]}.json`, kind: 'report', ttl: 86400 };
    }
    const query = url.searchParams.get('q')?.trim();
    if (url.pathname === '/api/search' && query && query.length <= 100 && [...url.searchParams].length === 1) {
        const params = new URLSearchParams({ q: query, limit: '20' });
        return { source: SEARCH, target: `${SEARCH}/api/players/search?${params}`, kind: 'search', ttl: 60 };
    }
}

function retrySeconds(header) {
    if (!header) return 30;
    const seconds = /^\d+$/.test(header) ? Number(header) : Math.ceil((Date.parse(header) - Date.now()) / 1000);
    return Math.max(30, Number.isSafeInteger(seconds) ? seconds : 30);
}

function isObject(value) {
    return value && typeof value === 'object' && !Array.isArray(value);
}

function valid(data, kind) {
    if (kind === 'recent') return Array.isArray(data) && data.every(id => typeof id === 'string');
    if (!isObject(data)) return false;
    if (kind === 'report') return isObject(data.Data) && Object.values(data.Data).some(isObject);
    if (kind === 'unit-values') return isObject(data.Units) && Array.isArray(data.UnitInfos) && Array.isArray(data.UnitDeaths);
    if (kind === 'search') return Array.isArray(data.players);
    return typeof data.name === 'string' && data.name.trim();
}

export async function handleRequest(request, env = {}, context = {}, fetchUpstream = fetch) {
    const origin = request.headers.get('Origin');
    const url = new URL(request.url);
    const origins = [PAGE_ORIGIN, url.origin, ...(env.ALLOWED_ORIGINS || '').split(',').map(value => value.trim())];
    if (origin && !origins.includes(origin)) return Response.json({ error: 'forbidden' }, { status: 403 });
    const withCors = response => {
        const headers = new Headers(response.headers);
        headers.set('Vary', 'Origin');
        if (origin) headers.set('Access-Control-Allow-Origin', origin);
        headers.set('Access-Control-Expose-Headers', 'Retry-After');
        return new Response(response.body, { status: response.status, headers });
    };
    const error = (code, status, retryAfter) => withCors(Response.json({ error: code }, {
        status, headers: { 'Cache-Control': 'no-store', ...(retryAfter ? { 'Retry-After': String(retryAfter) } : {}) }
    }));
    if (request.method === 'OPTIONS') {
        return withCors(new Response(null, { status: 204, headers: { 'Access-Control-Allow-Methods': 'GET, OPTIONS' } }));
    }
    if (request.method !== 'GET') return error('method', 405);
    const endpoint = route(url);
    if (!endpoint) return error('invalid', 400);
    const cache = globalThis.caches?.default;
    const key = new Request(url.toString());
    const cached = await cache?.match(key).catch(() => undefined);
    if (cached) return withCors(cached);
    const remaining = Math.ceil(((cooldowns.get(endpoint.source) ?? 0) - Date.now()) / 1000);
    if (remaining > 0) return error('rate_limited', 429, remaining);

    const signal = AbortSignal.timeout(['report', 'unit-values'].includes(endpoint.kind) ? 15000 : 8000);
    try {
        const upstream = await fetchUpstream(endpoint.target, {
            signal, redirect: 'manual', headers: { Accept: 'application/json', 'X-Client': 'Broken-Arrow-Maggot',
                'User-Agent': 'Broken-Arrow-Maggot (+https://zawinzala.github.io/Broken-Arrow-Maggot/)' }
        });
        if (upstream.status === 429) {
            const wait = retrySeconds(upstream.headers.get('Retry-After'));
            cooldowns.set(endpoint.source, Date.now() + wait * 1000);
            return error('rate_limited', 429, wait);
        }
        if (upstream.status === 404 && endpoint.kind !== 'search') return error('not_found', 404);
        if (!upstream.ok) return error('upstream', 502);
        let data = await upstream.json();
        if (endpoint.kind === 'unit-values') {
            const details = data?.details ?? data?.Details;
            data = String(data?.id ?? data?.Id) === endpoint.id && details ?
                { Units: details.Units, UnitInfos: details.UnitInfos, UnitDeaths: details.UnitDeaths } : null;
        }
        if (!valid(data, endpoint.kind)) {
            if ((endpoint.kind === 'player' && isObject(data) && !Object.keys(data).length) ||
                (endpoint.kind === 'report' && isObject(data) && (!Object.keys(data).length || data.Data === null ||
                    (isObject(data.Data) && !Object.keys(data.Data).length)))) return error('not_found', 404);
            return error('upstream', 502);
        }
        const response = Response.json(data, { headers: { 'Cache-Control': `public, max-age=${endpoint.ttl}` } });
        if (cache && context.waitUntil) context.waitUntil(cache.put(key, response.clone()).catch(() => {}));
        return withCors(response);
    } catch {
        return signal.aborted ? error('timeout', 504) : error('upstream', 502);
    }
}

export default { fetch: handleRequest };
