const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { runInNewContext } = require('node:vm');

const script = readFileSync(path.join(__dirname, '../gpx-studio.user.js'), 'utf8');
const routeUrl = 'https://graphhopper.gpx.studio/route';
const privateRoadRule = { if: 'bike_road_access == PRIVATE', multiply_by: '0.0' };
const smoothCycleLink = '(road_class == CYCLEWAY || (road_class == PATH && bike_priority >= 1.3)) && (smoothness == GOOD || smoothness == EXCELLENT) && (surface == ASPHALT || surface == PAVED)';
const cycleLinkRule = { if: smoothCycleLink, multiply_by: '0.85' };
const pavedRule = { else_if: 'surface == ASPHALT || surface == PAVED', multiply_by: '0.45' };
const gravelPathRule = {
    if: 'road_class == PATH && (surface == COMPACTED || surface == GRAVEL || surface == FINE_GRAVEL)',
    multiply_by: '1.80',
};
const groundHikingRule = {
    if: 'road_class == PATH && hike_rating == 1 && surface == GROUND',
    multiply_by: '0.50',
};
const moreGravelRules = [
    cycleLinkRule, pavedRule, gravelPathRule, groundHikingRule,
    { if: 'road_class == TRACK && surface == GRAVEL && bike_road_access == YES', multiply_by: '2.20' },
    { if: 'road_class == PATH && surface == GROUND && hike_rating == 0 && bike_priority < 1.0', multiply_by: '0.50' },
];
const route = {
    points: [[0, 0], [0, 0.01]],
    profile: 'gravelbike',
    elevation: true,
    points_encoded: false,
    details: ['road_class', 'surface'],
    custom_model: { priority: [privateRoadRule] },
};

function install(savedMode, response = new Response(null, { status: 200 }), options = {}) {
    const calls = [];
    const promise = Promise.resolve(response);
    const window = {
        fetch(...args) {
            calls.push(args);
            return options.fetch ? options.fetch() : promise;
        },
    };
    runInNewContext(script, {
        window,
        URL,
        Request,
        localStorage: {
            getItem: (key) => key === 'gpx-studio-userscript.mode' ? savedMode : options.mtbMode,
        },
        document: options.document ?? { querySelector: () => null },
        MutationObserver: class { observe() {} },
    });
    return { fetch: window.fetch, calls, promise };
}

function post(payload = route) {
    return {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
    };
}

test('Original is the default and forwards the same arguments and promise', () => {
    for (const savedMode of [null, 'original', 'unknown mode']) {
        const { fetch, calls, promise } = install(savedMode);
        const init = post();
        assert.strictEqual(fetch(routeUrl, init), promise);
        assert.strictEqual(calls[0][0], routeUrl);
        assert.strictEqual(calls[0][1], init);
    }
});

test('More gravel passes through other URLs, methods and routing profiles unchanged', () => {
    const { fetch, calls, promise } = install('moreGravel');
    for (const [url, init] of [
        ['https://example.com/route', post()],
        [`${routeUrl}?extra=1`, post()],
        ['https://graphhopper.gpx.studio/route/other', post()],
        [routeUrl, { ...post(), method: 'PUT' }],
        [routeUrl, post({ ...route, profile: 'racingbike' })],
    ]) {
        assert.strictEqual(fetch(url, init), promise);
        const forwarded = calls.at(-1);
        assert.strictEqual(forwarded[0], url);
        assert.strictEqual(forwarded[1], init);
    }
    assert.strictEqual(fetch(routeUrl), promise);
    assert.deepEqual(calls.at(-1), [routeUrl]);

    const request = new Request(routeUrl, post());
    for (const method of ['GET', null]) {
        const init = { method };
        assert.strictEqual(fetch(request, init), promise);
        assert.strictEqual(calls.at(-1)[0], request);
        assert.strictEqual(calls.at(-1)[1], init);
    }
});

test('More gravel passes through unreadable or unexpected request bodies unchanged', () => {
    const { fetch, calls, promise } = install('moreGravel');
    for (const body of [undefined, '{', 'null', '[]', JSON.stringify({
        ...route, custom_model: { priority: 'invalid' },
    })]) {
        const init = { ...post(), body };
        assert.strictEqual(fetch(routeUrl, init), promise);
        assert.strictEqual(calls.at(-1)[1], init);
    }
});

test('More gravel keeps the asphalt penalty, favours known gravel paths and preserves the existing model', async () => {
    const { fetch, calls, promise } = install('moreGravel');
    const customModel = {
        priority: [privateRoadRule, { if: 'road_class == PRIMARY', multiply_by: '0.8' }],
        speed: [{ if: 'true', limit_to: '25' }],
        distance_influence: 90,
    };
    const payload = { ...route, custom_model: customModel };
    const init = { ...post(payload), credentials: 'omit', signal: new AbortController().signal };
    const url = new URL(routeUrl);

    assert.strictEqual(await fetch(url, init), await promise);
    assert.equal(calls.length, 1);
    const [[sentUrl, options]] = calls;
    assert.strictEqual(sentUrl, url);
    assert.deepEqual({ ...options }, { ...init, body: options.body });
    assert.deepEqual(JSON.parse(options.body), {
        ...payload,
        custom_model: { ...customModel, priority: [...customModel.priority, ...moreGravelRules] },
    });
    assert.deepEqual(JSON.parse(init.body), payload);
});

test('More gravel can add priority when the app allows private roads', async () => {
    const { fetch, calls } = install('moreGravel');
    await fetch(routeUrl, post({ ...route, custom_model: {} }));
    assert.deepEqual(JSON.parse(calls[0][1].body).custom_model, {
        priority: moreGravelRules,
    });
});

test('Request bodies are read without consuming the original', async () => {
    const { fetch, calls } = install('moreGravel');
    const request = new Request(routeUrl, post());
    await fetch(request);
    assert.strictEqual(calls[0][0], request);
    assert.deepEqual(JSON.parse(calls[0][1].body).custom_model.priority, [
        privateRoadRule, ...moreGravelRules,
    ]);
    assert.deepEqual(await request.json(), route);

    const malformed = new Request(routeUrl, { ...post(), body: '{' });
    await fetch(malformed);
    assert.deepEqual(calls[1], [malformed]);
    assert.equal(await malformed.text(), '{');
});

test('A rejected More gravel request returns the same response without retrying', async () => {
    const response = new Response('{"message":"Test error"}', { status: 400 });
    const { fetch, calls } = install('moreGravel', response);
    assert.strictEqual(await fetch(routeUrl, post()), response);
    assert.equal(response.bodyUsed, false);
    assert.equal(calls.length, 1);
});

test('Balanced gravel accounts for track type and rough surfaces before penalising asphalt', async () => {
    const { fetch, calls } = install('balancedGravel');
    await fetch(routeUrl, post());
    assert.deepEqual(JSON.parse(calls[0][1].body).custom_model.priority, [
        privateRoadRule,
        { if: 'surface == SAND || surface == GRASS', multiply_by: '0.30' },
        { else_if: 'smoothness == VERY_BAD || smoothness == HORRIBLE || smoothness == VERY_HORRIBLE || smoothness == IMPASSABLE', multiply_by: '0.40' },
        { else_if: 'surface == MISSING && road_class == TRACK && (track_type == GRADE4 || track_type == GRADE5)', multiply_by: '0.55' },
        { else_if: smoothCycleLink, multiply_by: '0.85' },
        { else_if: 'surface == ASPHALT || surface == PAVED', multiply_by: '0.68' },
        { else_if: 'surface == MISSING || surface == OTHER', multiply_by: '0.65' },
        groundHikingRule,
    ]);
});

test('MTB XC uses its own stored mode and leaves gravel and road profiles on Original', async () => {
    const { fetch, calls, promise } = install(null, undefined, { mtbMode: 'xc' });
    await fetch(routeUrl, post({ ...route, profile: 'mtb' }));
    assert.deepEqual(JSON.parse(calls[0][1].body).custom_model.priority, [
        privateRoadRule,
        { if: 'mtb_rating >= 4', multiply_by: '0.35' },
        { else_if: 'road_class == PATH && mtb_rating == 0 && mtb_network == MISSING', multiply_by: '0.85' },
    ]);

    for (const profile of ['gravelbike', 'racingbike']) {
        const init = post({ ...route, profile });
        assert.strictEqual(fetch(routeUrl, init), promise);
        assert.strictEqual(calls.at(-1)[1], init);
    }
});

test('A gravel preference does not change Original MTB requests', () => {
    const { fetch, calls, promise } = install('balancedGravel');
    const init = post({ ...route, profile: 'mtb' });
    assert.strictEqual(fetch(routeUrl, init), promise);
    assert.strictEqual(calls[0][1], init);
});

function gravelPanel(reportSummary) {
    const panel = {
        prepend(control) { control.isConnected = true; },
        querySelector() { return { textContent: 'Gravel bike', getAttribute: () => 'false' }; },
    };
    return {
        querySelector: () => ({ isConnected: true, closest: () => panel }),
        createElement() {
            return {
                style: {},
                append() {},
                addEventListener() {},
                setAttribute(name, value) { this[name] = value; },
                set textContent(value) {
                    if (this['aria-live'] === 'polite' && value) reportSummary(value);
                },
            };
        },
    };
}

test('Original gravel reports distances and shares from surface ranges without consuming the response', { timeout: 2000 }, async () => {
    let reportSummary;
    const summary = new Promise((resolve) => { reportSummary = resolve; });
    const path = {
        points: { coordinates: Array.from({ length: 11 }, (_, i) => [0, 0.001 * i]) },
        details: { surface: [
            [0, 1, 'gravel'], [1, 2, 'fine_gravel'], [2, 3, 'compacted'], [3, 5, 'asphalt'],
            [5, 6, 'missing'], [6, 7, 'other'], [8, 10, 'paved'],
        ] },
    };
    const response = Response.json({ paths: [path] });
    const { fetch, calls, promise } = install(null, response, { document: gravelPanel(reportSummary) });
    const init = post();
    const result = fetch(routeUrl, init);
    assert.strictEqual(result, promise);
    assert.strictEqual(calls[0][1], init);
    assert.deepEqual(await (await result).json(), { paths: [path] });
    assert.equal(await summary, [
        'Last gravel segment · Original',
        'Known gravel 0.33 km (30%)',
        'Asphalt 0.22 km (20%)',
        'Unknown surface 0.33 km (30%)',
        'Other surfaces 0.22 km (20%)',
    ].join('\n'));
});

test('A late gravel response cannot replace the latest segment breakdown', { timeout: 2000 }, async () => {
    let reportSummary;
    const summary = new Promise((resolve) => { reportSummary = resolve; });
    let finishOlderRequest;
    const olderResponse = new Promise((resolve) => { finishOlderRequest = resolve; });
    const newerResponse = Response.json({ paths: [{
        points: { coordinates: route.points },
        details: { surface: [[0, 1, 'gravel']] },
    }] });
    const pending = [olderResponse, Promise.resolve(newerResponse)];
    const { fetch } = install('balancedGravel', undefined, {
        document: gravelPanel(reportSummary),
        fetch: () => pending.shift(),
    });

    const first = fetch(routeUrl, post());
    await fetch(routeUrl, post());
    assert.match(await summary, /Last gravel segment · Balanced gravel\nKnown gravel .* \(100%\)/);

    let olderResponseCloned = false;
    finishOlderRequest({ ok: true, clone() { olderResponseCloned = true; return newerResponse.clone(); } });
    await first;
    assert.equal(olderResponseCloned, false);
});
