export const MATCH_GOAL = 12;
const REPORT_CONCURRENCY = 4;
const playerIdPattern = /^[1-9][0-9]{0,9}$/;
const matchIdPattern = /^[1-9][0-9]{0,19}$/;
const steamIdPattern = /^[0-9]{17}$/;
const numeric = value => Number.isFinite(value) ? value : null;
const count = value => Math.max(numeric(value) ?? 0, 0);
const isObject = value => value && typeof value === 'object' && !Array.isArray(value);
const isPlayerId = value => playerIdPattern.test(value) && Number(value) <= 2147483647;
const economy = (score, total) => Number.isSafeInteger(score) ? score :
    (score == null && (total == null || total === 0) ? 0 : null);

export function averageRank(values, value) {
    if (value == null) return null;
    const above = values.filter(other => other != null && other > value).length;
    const tied = values.filter(other => other === value).length;
    return 1 + above + (tied - 1) / 2;
}

export function teamAwards(players, metrics) {
    const awards = new Map(players.map(player => [player.id, []]));
    for (const key of metrics) {
        const value = player => player.breakdown[key];
        const best = Math.max(0, ...players.map(player => Number.isFinite(value(player)) ? value(player) : 0));
        if (best <= 0) continue;
        for (const player of players) {
            if (value(player) === best) awards.get(player.id).push({ key, val: best });
        }
    }
    return awards;
}

export function scoreFromRanks(ranks) {
    if (ranks.length !== MATCH_GOAL) return null;
    const average = ranks.reduce((a, b) => a + b, 0) / MATCH_GOAL;
    return 1 + 4.5 * (1 - Math.cos(Math.PI * (average - 1) / 4));
}

const categories = ['recon', 'infantry', 'vehicles', 'support', 'other', 'helicopters', 'aircrafts'];

function summarizeUnits(units, catalog) {
    const composition = new Map();
    const deployedUnits = new Map();
    for (const { instanceId, unit } of units) {
        if (!isObject(unit) || unit.Id == null) continue;
        const unitId = String(unit.Id);
        deployedUnits.set(instanceId, { unitId, refunded: unit.WasRefunded === true, died: count(unit.DeathTime) > 0 });
        const entry = catalog.get(unitId);
        const categoryKey = categories[entry?.CategoryType] ?? 'other';
        const group = composition.get(categoryKey) ?? { categoryKey, count: 0, totalDamage: 0 };
        const damage = count(unit.TotalDamageDealt);
        group.count++;
        group.totalDamage += damage;
        composition.set(categoryKey, group);
    }
    return { unitCategories: [...composition.values()], deployedUnits };
}

function indexUnits(entries) {
    const instances = new Map();
    const senders = new Map();
    for (const [key, raw] of entries) {
        if (!isObject(raw)) continue;
        const owner = String(raw.Id ?? key);
        for (const [unitId, unit] of Object.entries(raw.UnitData ?? {})) instances.set(unitId, { owner, unit });
        for (const unitId of Object.keys(raw.TransferredUnits ?? {})) senders.set(unitId, owner);
    }
    const unitsByOwner = new Map();
    for (const [unitId, { owner, unit }] of instances) {
        const sender = senders.get(unitId) ?? owner;
        if (!unitsByOwner.has(sender)) unitsByOwner.set(sender, []);
        unitsByOwner.get(sender).push({ instanceId: unitId, unit });
    }
    return unitsByOwner;
}

export function normalizeReport(id, report, catalog) {
    const entries = Object.entries(report.Data ?? {});
    const unitsByOwner = catalog ? indexUnits(entries) : new Map();
    const players = [];
    for (const [key, raw] of entries) {
        if (!isObject(raw)) continue;
        const id = String(raw.Id ?? key);
        const teamId = Object.hasOwn(raw, 'TeamId') ? raw.TeamId : 0;
        if (!isPlayerId(id) || (teamId !== 0 && teamId !== 1)) continue;
        const kScore = economy(raw.DestructionScore, raw.Destruction);
        const lScore = economy(raw.LossesScore, raw.Losses);
        const objectives = raw.ObjectivesCaptured == null ? 0 :
            (Number.isSafeInteger(raw.ObjectivesCaptured) ? raw.ObjectivesCaptured : null);
        const contribution = kScore == null || lScore == null || objectives == null
            ? null : kScore - lScore + objectives * 1000;
        const oldRating = numeric(raw.OldRating);
        const newRating = numeric(raw.NewRating);
        const investment = count(raw.TotalSpawnedUnitScore);
        const refunded = count(raw.TotalRefundedUnitScore);
        const spent = investment - refunded;
        const damage = count(raw.DamageDealt);
        const kd = kScore == null || lScore == null ? null : kScore / (lScore || 1);
        const roi = kScore != null && spent > 0 ? kScore / spent : null;
        const supply = count(raw.SupplyPointsConsumedByAllies);
        players.push({ id, name: typeof raw.Name === 'string' ? raw.Name : `#${id}`, teamId, kScore, lScore,
            objectives, contribution: Number.isSafeInteger(contribution) ? contribution : null, oldRating, newRating,
            kd, roi, investment, refunded, damage, supply,
            breakdown: { destruction: kScore, damage, dlRatio: kd, efficiency: roi, objectives, supply },
            ...summarizeUnits(unitsByOwner.get(id) ?? [], catalog) });
    }
    const team0 = players.filter(player => player.teamId === 0);
    const team1 = players.filter(player => player.teamId === 1);
    const ranked = (Object.hasOwn(report, 'Type') ? report.Type === 0 : true) && entries.length === 10 &&
        team0.length === 5 && team1.length === 5 && new Set(players.map(player => player.id)).size === 10;
    const winner = Object.hasOwn(report, 'WinnerTeam') ? report.WinnerTeam : 0;
    return { id, team0, team1, ranked, winner, draw: winner === 101 && report.VictoryLevel === 40,
        startTime: numeric(report.StartTime) };
}

export function rankMatch(report, playerId) {
    if (!report.ranked) return null;
    const me = [...report.team0, ...report.team1].find(player => player.id === playerId);
    if (!me || me.oldRating == null || me.newRating == null || Math.abs(me.newRating - me.oldRating) < 0.01) return null;
    const ally = me.teamId === 0 ? report.team0 : report.team1;
    if (ally.some(player => player.contribution == null)) return null;
    const enemy = me.teamId === 0 ? report.team1 : report.team0;
    const result = report.draw ? 'draw' : report.winner === me.teamId ? 'win' :
        (report.winner === 0 || report.winner === 1 ? 'loss' : 'unknown');
    return { id: report.id, startTime: report.startTime, ally, enemy, me, result,
        rank: averageRank(ally.map(player => player.contribution), me.contribution) };
}

export function summarize(matches) {
    const history = matches.map(match => match.rank);
    const avg = ranks => {
        const known = ranks.filter(rank => rank != null);
        return known.length ? known.reduce((a, b) => a + b, 0) / known.length : null;
    };
    const metric = key => avg(matches.map(({ ally, me }) => averageRank(ally.map(p => p[key]), me[key])));
    return { maggotIndex: scoreFromRanks(history), avgRank: avg(history), avgKillRank: metric('kScore'),
        avgCapRank: metric('objectives'), avgKDRank: metric('kd'),
        avgLossRank: avg(matches.map(({ ally, me }) => averageRank(ally.map(p => p.lScore == null ? null : -p.lScore),
            me.lScore == null ? null : -me.lScore))), validMatches: matches.length, history };
}

export const UNIT_METRICS = ['kills', 'losses', 'spent'];

export function replayUnitValues(match, details) {
    if (!isObject(details?.Units) || !Array.isArray(details.UnitInfos) || !Array.isArray(details.UnitDeaths)) return null;
    const teams = new Map([...match.ally, ...match.enemy].map(player => [player.id, player.teamId]));
    const units = new Map();
    for (const [id, instance] of Object.entries(details.Units)) {
        const info = details.UnitInfos[instance?.InfoIndex];
        const cost = /^\d+$/.test(String(info?.Cost)) ? Number(info.Cost) : null;
        if (!/^\d+$/.test(String(info?.UnitId)) || String(instance.NetId ?? id) !== id) continue;
        units.set(id, { owner: String(instance.ClientId), unitId: String(info.UnitId),
            cost: Number.isSafeInteger(cost) ? cost : null });
    }

    const owned = match.me.deployedUnits;
    const totals = Object.fromEntries(UNIT_METRICS.map(metric => [metric, new Map()]));
    const add = (metric, unitId, score) => totals[metric].set(unitId, (totals[metric].get(unitId) ?? 0) + score);
    const sum = metric => [...totals[metric].values()].reduce((a, b) => a + b, 0);
    let allPrices = true;
    for (const [id, reportUnit] of owned) {
        const unit = units.get(id);
        if (unit?.cost == null || unit.unitId !== reportUnit.unitId) allPrices = false;
        else add('spent', unit.unitId, unit.cost);
    }
    const victims = new Map();
    let killsVerified = true;
    let lossesVerified = allPrices;
    for (const death of details.UnitDeaths) {
        const victimId = String(death?.VictimNetId);
        const killerId = String(death?.KillerNetId);
        const victim = units.get(victimId);
        const killer = units.get(killerId);
        const previous = victims.get(victimId);
        if (victims.has(victimId)) {
            if (previous !== killerId && (killer?.owner === match.me.id || units.get(previous)?.owner === match.me.id)) killsVerified = false;
            continue;
        }
        victims.set(victimId, killerId);
        if (owned.has(victimId) && !owned.get(victimId).refunded) {
            if (victim?.cost == null) lossesVerified = false;
            else add('losses', victim.unitId, victim.cost);
        }
        if (killer?.owner !== match.me.id) continue;
        const victimTeam = teams.get(victim?.owner);
        if (victimTeam === match.me.teamId) continue;
        if (victimTeam == null || victim.cost == null) killsVerified = false;
        else add('kills', killer.unitId, victim.cost);
    }
    return {
        kills: killsVerified && sum('kills') === match.me.kScore ? totals.kills : null,
        losses: lossesVerified && sum('losses') >= match.me.lScore ? totals.losses : null,
        spent: allPrices && sum('spent') === match.me.investment ? totals.spent : null
    };
}

export function estimateUnitValues(match, catalog) {
    const units = [...match.me.deployedUnits.values()];
    const estimate = (selected, reportedTotal) => {
        if (!selected.length && reportedTotal > 0) return null;
        const totals = new Map();
        for (const { unitId } of selected) {
            const cost = catalog.get(unitId)?.Cost;
            if (!Number.isSafeInteger(cost) || cost <= 0) return null;
            totals.set(unitId, (totals.get(unitId) ?? 0) + cost);
        }
        return totals;
    };
    return {
        losses: estimate(units.filter(unit => unit.died && !unit.refunded), match.me.lScore),
        spent: estimate(units, match.me.investment)
    };
}

export function unitLeaders(samples, catalog) {
    return UNIT_METRICS.map(metric => {
        const totals = new Map();
        let covered = 0;
        let estimated = false;
        for (const sample of samples) {
            const values = sample?.exact?.[metric] ?? sample?.fallback?.[metric];
            if (!values) continue;
            covered++;
            if (!sample.exact?.[metric]) estimated = true;
            for (const [id, score] of values) totals.set(id, (totals.get(id) ?? 0) + score);
        }
        const [id, score] = [...totals].sort(([aId, a], [bId, b]) => b - a || Number(aId) - Number(bId))[0] ?? [];
        const entry = catalog.get(id);
        return { metric, covered, estimated, score: covered ? score ?? 0 : null,
            name: score > 0 ? entry?.HUDName || entry?.Name || `#${id}` : null };
    });
}

export class ApiError extends Error {
    constructor(code, retryAfter = 0) {
        super(code);
        this.code = code;
        this.retryAfter = retryAfter;
    }
}

// The singleton on each page shares its queue, cache and in-flight requests across all cards.
export function createClient({ base = '', fetcher = fetch } = {}) {
    const cached = new Map();
    const inFlight = new Map();
    const cooldowns = new Map();
    const queue = [];
    let active = 0;

    function drain() {
        while (active < REPORT_CONCURRENCY && queue.length) {
            const { job, resolve, reject } = queue.shift();
            active++;
            job().then(resolve, reject).finally(() => { active--; drain(); });
        }
    }

    function get(path, source, ttl, queued = false) {
        const entry = cached.get(path);
        if (entry && entry.expires > Date.now()) {
            cached.delete(path);
            cached.set(path, entry);
            return Promise.resolve(entry.data);
        }
        if (inFlight.has(path)) return inFlight.get(path);
        const job = async () => {
            const remaining = Math.ceil(((cooldowns.get(source) ?? 0) - Date.now()) / 1000);
            if (remaining > 0) throw new ApiError('rate_limited', remaining);
            const signal = AbortSignal.timeout(20000);
            let response;
            let data;
            try {
                response = await fetcher(`${base}${path}`, { signal });
                data = await response.json();
            } catch {
                throw new ApiError(signal.aborted ? 'timeout' : response ? 'upstream' : 'network');
            }
            if (!response.ok) {
                const wait = response.status === 429 ? Math.max(30, Number(response.headers.get('Retry-After')) || 0) : 0;
                if (wait) cooldowns.set(source, Date.now() + wait * 1000);
                throw new ApiError(data?.error || 'upstream', wait);
            }
            cached.set(path, { data, expires: Date.now() + ttl });
            if (cached.size > 128) cached.delete(cached.keys().next().value);
            return data;
        };
        const request = (queued ? new Promise((resolve, reject) => {
            queue.push({ job, resolve, reject });
            drain();
        }) : job()).finally(() => inFlight.delete(path));
        inFlight.set(path, request);
        return request;
    }

    const search = async query => {
        query = query.trim();
        if (!query || query.length > 100) throw new ApiError('invalid');
        const { players } = await get(`/api/search?${new URLSearchParams({ q: query })}`, 'search', 60000);
        const results = players.filter(player => player && isPlayerId(String(player.id)) && typeof player.name === 'string');
        return steamIdPattern.test(query) ? results.filter(player => player.steam_id === query) : results;
    };
    const resolve = query => isPlayerId(query) ? Promise.resolve([{ id: query }]) : search(query);
    const report = (id, catalog) => {
        if (!matchIdPattern.test(id)) throw new ApiError('invalid');
        return get(`/api/matches/${id}`, 'report', 86400000, true).then(data => normalizeReport(id, data, catalog));
    };
    const unitValues = id => {
        if (!matchIdPattern.test(id)) throw new ApiError('invalid');
        return get(`/api/matches/${id}/unit-values`, 'game', 86400000, true);
    };

    async function analyze(id, { catalog, onProgress = () => {}, isCurrent = () => true } = {}) {
        if (!isPlayerId(id)) throw new ApiError('invalid');
        const [raw, recent] = await Promise.all([get(`/api/players/${id}`, 'game', 60000),
            get(`/api/players/${id}/recent`, 'game', 60000)]);
        const profile = { id, name: raw.name, level: numeric(raw.lvl), rating: numeric(raw.rt) };
        const ids = [...new Set(recent.map(value => value.trim()).filter(value => matchIdPattern.test(value)))];
        const matches = [];
        let issue = null;
        let checked = 0;
        for (let offset = 0; offset < ids.length && matches.length < MATCH_GOAL && isCurrent(); offset += REPORT_CONCURRENCY) {
            const group = await Promise.allSettled(ids.slice(offset, offset + REPORT_CONCURRENCY).map(id => report(id, catalog)));
            for (const result of group) {
                checked++;
                if (result.status === 'rejected') {
                    if (result.reason.code !== 'not_found') {
                        if (!issue || result.reason.code === 'rate_limited') issue = result.reason;
                    }
                } else {
                    const match = rankMatch(result.value, id);
                    if (match) matches.push(match);
                }
                if (matches.length === MATCH_GOAL) break;
            }
            onProgress({ checked, total: ids.length, valid: matches.length });
            if (issue?.code === 'rate_limited') break;
        }
        matches.sort((a, b) => (b.startTime ?? 0) - (a.startTime ?? 0));
        const stats = summarize(matches);
        if (issue) stats.maggotIndex = null;
        return { profile, matches, stats, issue };
    }

    return { analyze, report, resolve, search, unitValues };
}

const configuredBase = globalThis.MAGGOT_API_BASE?.replace(/\/+$/, '') ?? '';
const needsWorker = typeof location !== 'undefined' && !['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
export const client = createClient({ base: configuredBase, fetcher: !configuredBase && needsWorker ?
    () => Promise.resolve(Response.json({ error: 'unconfigured' }, { status: 503 })) : fetch });
