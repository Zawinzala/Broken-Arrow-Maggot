import assert from 'node:assert/strict';
import test from 'node:test';
import { createClient, estimateUnitValues, normalizeReport, rankMatch, replayUnitValues, scoreFromRanks, teamAwards, unitLeaders } from './maggot.mjs';
import { handleRequest } from './worker.mjs';

const playerId = '1';

test('awards each metric to the exact positive leaders separately for each team', () => {
    const metrics = ['destruction', 'damage', 'dlRatio', 'efficiency', 'objectives', 'supply'];
    const player = (id, breakdown) => ({ id, breakdown });
    const teamA = [player('1', { damage: 1000, dlRatio: 2, objectives: 0 }),
        player('2', { damage: 960, dlRatio: 2, objectives: -1 }),
        player('3', { damage: 920, dlRatio: 1.9999, destruction: 100, supply: 25 })];
    const teamB = [player('4', { damage: 50, efficiency: 2 }), player('5', { damage: 50, efficiency: 1.5 })];
    const a = teamAwards(teamA, metrics);
    const b = teamAwards(teamB, metrics);
    assert.deepEqual(a.get('1'), [{ key: 'damage', val: 1000 }, { key: 'dlRatio', val: 2 }]);
    assert.deepEqual(a.get('2'), [{ key: 'dlRatio', val: 2 }]);
    assert.deepEqual(a.get('3'), [{ key: 'destruction', val: 100 }, { key: 'supply', val: 25 }]);
    assert.deepEqual(b.get('4'), [{ key: 'damage', val: 50 }, { key: 'efficiency', val: 2 }]);
    assert.deepEqual(b.get('5'), [{ key: 'damage', val: 50 }]);
    assert.deepEqual(teamAwards([player('6', { damage: 0, supply: 0 })], metrics).get('6'), []);
});

function fixture() {
    const Data = {};
    const scores = [[3000, 2500, 2], [5000, 3000, 0], [4500, 3000, 1], [6000, 1000, 0], [0, 1000, 0]];
    for (const [i, [kill, loss, objectives]] of scores.entries()) {
        Data[i + 1] = { Name: `Player ${i + 1}`, OldRating: 1000, NewRating: 1010,
            DestructionScore: kill, LossesScore: loss, ObjectivesCaptured: objectives };
        Data[i + 6] = { Name: `Player ${i + 6}`, TeamId: 1 };
    }
    return { Data };
}

test('matches BAX scoring for ties and omitted Alpha defaults', () => {
    const match = rankMatch(normalizeReport('100', fixture()), playerId);
    assert.equal(match.rank, 2.5);
    assert.equal(match.result, 'win');
    assert.equal(scoreFromRanks(Array(11).fill(match.rank)), null);
    assert.equal(scoreFromRanks(Array(12).fill(match.rank)).toFixed(1), '3.8');
    assert.equal(scoreFromRanks(Array(12).fill(1)), 1);
    assert.equal(scoreFromRanks(Array(12).fill(5)), 10);
});

test('rejects invalid ranked samples and distinguishes draws from unknown results', () => {
    const report = fixture();
    report.WinnerTeam = 101;
    assert.equal(rankMatch(normalizeReport('100', report), playerId).result, 'unknown');
    report.VictoryLevel = 40;
    assert.equal(rankMatch(normalizeReport('100', report), playerId).result, 'draw');
    report.Data[1].NewRating = 1000;
    assert.equal(rankMatch(normalizeReport('100', report), playerId), null);
    report.Data[1].NewRating = 1010;
    delete report.Data[2].DestructionScore;
    report.Data[2].Destruction = 1;
    assert.equal(rankMatch(normalizeReport('100', report), playerId), null);
    report.Data[2].DestructionScore = 100;
    report.Data[11] = { TeamId: 100 };
    assert.equal(normalizeReport('100', report).ranked, false);
    delete report.Data[11];
    report.Data[10].Id = -1;
    assert.equal(normalizeReport('100', report).ranked, false);
    delete report.Data[10].Id;
    report.Type = 1;
    assert.equal(normalizeReport('100', report).ranked, false);
});

test('counts a transferred unit once, with its original owner', () => {
    const report = fixture();
    report.Data[1].TransferredUnits = { instance: { Id: 1 } };
    report.Data[2].UnitData = { instance: { Id: 1, TotalDamageDealt: 200 } };
    const normalized = normalizeReport('100', report, new Map([['1', { Name: 'BTR-82', CategoryType: 2 }]]));
    assert.deepEqual([...normalized.team0[0].deployedUnits], [['instance', { unitId: '1', refunded: false, died: false }]]);
    assert.equal(normalized.team0[0].unitCategories[0].totalDamage, 200);
    assert.equal(normalized.team0[1].deployedUnits.size, 0);
});

test('ranks three separate unit values by actual replay prices and labels partial coverage', () => {
    const report = fixture();
    Object.assign(report.Data[1], { DestructionScore: 600, LossesScore: 180, TotalSpawnedUnitScore: 850,
        UnitData: { 11: { Id: 1 }, 12: { Id: 2 }, 13: { Id: 3, WasRefunded: true } } });
    const match = rankMatch(normalizeReport('100', report, new Map()), '1');
    const details = {
        UnitInfos: [{ UnitId: '1', Cost: '150' }, { UnitId: '2', Cost: '180' }, { UnitId: '3', Cost: '520' },
            { UnitId: '4', Cost: '600' }],
        Units: { 11: { ClientId: '1', InfoIndex: '0' }, 12: { ClientId: '1', InfoIndex: '1' },
            13: { ClientId: '1', InfoIndex: '2' }, 14: { ClientId: '6', InfoIndex: '3' } },
        UnitDeaths: [{ KillerNetId: '11', VictimNetId: '14' }, { KillerNetId: '14', VictimNetId: '12' },
            { KillerNetId: '11', VictimNetId: '13' }]
    };
    const sample = replayUnitValues(match, details);
    const catalog = new Map([['1', { Name: 'Attacker' }], ['2', { Name: 'Lost unit' }], ['3', { Name: 'Refunded unit' }]]);
    assert.deepEqual(unitLeaders([{ exact: sample }, { exact: sample }, null], catalog), [
        { metric: 'kills', name: 'Attacker', score: 1200, covered: 2, estimated: false },
        { metric: 'losses', name: 'Lost unit', score: 360, covered: 2, estimated: false },
        { metric: 'spent', name: 'Refunded unit', score: 1040, covered: 2, estimated: false }
    ]);
    details.UnitInfos[3].Cost = '610';
    assert.equal(replayUnitValues(match, details).kills, null);
    delete details.UnitInfos[2].Cost;
    assert.equal(replayUnitValues(match, details).spent, null);
});

test('estimates only losses and spending from known base prices when replays are missing', () => {
    const report = fixture();
    Object.assign(report.Data[1], { UnitData: { 11: { Id: 1, DeathTime: 10 }, 12: { Id: 2, WasRefunded: true, DeathTime: 11 } },
        TotalSpawnedUnitScore: 480 });
    const match = rankMatch(normalizeReport('100', report, new Map()), '1');
    const catalog = new Map([['1', { Cost: 120, Name: 'Destroyed unit' }], ['2', { Cost: 260, Name: 'Returned unit' }]]);
    assert.deepEqual(unitLeaders([{ fallback: estimateUnitValues(match, catalog) }], catalog), [
        { metric: 'kills', name: null, score: null, covered: 0, estimated: false },
        { metric: 'losses', name: 'Destroyed unit', score: 120, covered: 1, estimated: true },
        { metric: 'spent', name: 'Returned unit', score: 260, covered: 1, estimated: true }
    ]);
    catalog.delete('2');
    assert.equal(estimateUnitValues(match, catalog).spent, null);
});

test('uses exact Steam64 strings and returns all nickname candidates', async () => {
    const steam = '76561198000000001';
    const client = createClient({ fetcher: async path => {
        assert.match(path, /^\/api\/search\?q=/);
        return Response.json({ players: [{ id: 1, name: 'Same', steam_id: steam },
            { id: 2, name: 'Same', steam_id: '76561198000000002' }] });
    } });
    assert.deepEqual(await client.resolve('42'), [{ id: '42' }]);
    assert.equal((await client.resolve('Same')).length, 2);
    assert.equal((await client.resolve(steam))[0].steam_id, steam);
    assert.deepEqual(await client.resolve('76561198000000003'), []);
});

test('coalesces shared requests, caps concurrency and stops at twelve eligible matches', async () => {
    const ids = Array.from({ length: 17 }, (_, i) => String(i + 100));
    let active = 0;
    let peak = 0;
    const calls = [];
    const client = createClient({ fetcher: async path => {
        calls.push(path);
        if (path.endsWith('/recent')) return Response.json([ids[0], ...ids]);
        if (path.includes('/players/')) return Response.json({ name: 'Player 1', lvl: 12, rt: 1000 });
        peak = Math.max(peak, ++active);
        await new Promise(resolve => setTimeout(resolve, 3));
        active--;
        if (path.endsWith('/100')) return Response.json({ error: 'not_found' }, { status: 404 });
        return Response.json(fixture());
    } });
    const [home, batch] = await Promise.all([client.analyze(playerId), client.analyze(playerId)]);
    assert.deepEqual(home, batch);
    assert.equal(home.stats.maggotIndex.toFixed(1), '3.8');
    assert.equal(home.matches.length, 12);
    assert.equal(peak, 4);
    assert.equal(calls.length, new Set(calls).size);
    assert.ok(!calls.includes('/api/matches/116'));
});

test('keeps partial results and pauses independent report requests after 429', async () => {
    const client = createClient({ fetcher: async path => {
        if (path.endsWith('/recent')) return Response.json(['100', '101']);
        if (path.includes('/players/')) return Response.json({ name: 'Player 1' });
        if (path.endsWith('/100')) return Response.json(fixture());
        return Response.json({ error: 'rate_limited' }, { status: 429, headers: { 'Retry-After': '60' } });
    } });
    const results = await client.analyze(playerId);
    assert.equal(results.stats.validMatches, 1);
    assert.equal(results.stats.maggotIndex, null);
    assert.equal(results.issue.retryAfter, 60);
    await assert.rejects(client.report('102'), { code: 'rate_limited' });
    assert.equal((await client.report('100')).ranked, true);
});

test('worker routes fixed upstreams, enforces CORS and never caches empty or failed reports', async () => {
    const origin = 'https://zawinzala.github.io';
    const request = path => new Request(`https://worker.example${path}`, { headers: { Origin: origin } });
    const calls = [];
    const fetcher = async url => {
        calls.push(url);
        if (url.includes('/fights/')) return Response.json({ Data: {} });
        if (url.includes('/search')) return Response.json({ players: [] });
        return Response.json({ name: 'Player' });
    };
    const handle = path => handleRequest(request(path), {}, {}, fetcher);
    const info = await handle('/api/players/1');
    assert.equal(info.status, 200);
    assert.equal(info.headers.get('Access-Control-Allow-Origin'), origin);
    assert.equal(info.headers.get('Cache-Control'), 'public, max-age=60');
    const empty = await handle('/api/matches/100');
    assert.equal(empty.status, 404);
    assert.equal(empty.headers.get('Cache-Control'), 'no-store');
    await handle('/api/search?q=Hello%26limit%3D100');
    assert.equal((await handle('/api/matches/100?url=https://other.example')).status, 400);
    assert.equal((await handleRequest(new Request('https://worker.example/api/players/1', {
        headers: { Origin: 'https://other.example' }
    }), {}, {}, fetcher)).status, 403);
    assert.deepEqual(calls, ['https://api.brokenarrowgame.tech/user/1', 'https://s3.brokenarrowgame.tech/fights/fight_100.json',
        'https://bot.batrace.top/api/players/search?q=Hello%26limit%3D100&limit=20']);
});

test('worker exposes unit replay fields for the requested match only', async () => {
    const request = new Request('https://worker.example/api/matches/100/unit-values');
    const details = { UnitInfos: [], UnitDeaths: [], Units: {}, FightStatistic: { Data: {} } };
    const result = await handleRequest(request, {}, {}, async url => {
        assert.equal(url, 'https://api.brokenarrowgame.tech/replay/100/meta');
        return Response.json({ id: '100', details, clientNames: ['unused'] });
    });
    assert.deepEqual(await result.json(), { UnitInfos: [], UnitDeaths: [], Units: {} });
    const mismatch = await handleRequest(request, {}, {}, async () => Response.json({ id: '101', details }));
    assert.equal(mismatch.status, 502);
});
