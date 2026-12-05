const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { runInNewContext } = require('node:vm');

const script = readFileSync(path.join(__dirname, '../gpx-studio.user.js'), 'utf8');
const routeUrl = 'https://graphhopper.gpx.studio/route';
const privateRoadRule = { if: 'bike_road_access == PRIVATE', multiply_by: '0.0' };
const pavedRule = { if: 'surface == ASPHALT || surface == PAVED', multiply_by: '0.45' };
const route = {
    points: [[12.03177, 57.73233], [12.07211, 57.73543]],
    profile: 'gravelbike',
    elevation: true,
    points_encoded: false,
    details: ['road_class', 'surface'],
    custom_model: { priority: [privateRoadRule] },
};

function install(savedMode, response = new Response(null, { status: 200 })) {
    const calls = [];
    const promise = Promise.resolve(response);
    const window = {
        fetch(...args) {
            calls.push(args);
            return promise;
        },
    };
    runInNewContext(script, {
        window,
        URL,
        Request,
        localStorage: { getItem: () => savedMode },
        document: { querySelector: () => null },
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

test('More gravel appends a separate rule and preserves the existing model', async () => {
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
        custom_model: { ...customModel, priority: [...customModel.priority, pavedRule] },
    });
    assert.deepEqual(JSON.parse(init.body), payload);
});

test('More gravel can add priority when the app allows private roads', async () => {
    const { fetch, calls } = install('moreGravel');
    await fetch(routeUrl, post({ ...route, custom_model: {} }));
    assert.deepEqual(JSON.parse(calls[0][1].body).custom_model, { priority: [pavedRule] });
});

test('Request bodies are read without consuming the original', async () => {
    const { fetch, calls } = install('moreGravel');
    const request = new Request(routeUrl, post());
    await fetch(request);
    assert.strictEqual(calls[0][0], request);
    assert.deepEqual(JSON.parse(calls[0][1].body).custom_model.priority, [privateRoadRule, pavedRule]);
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
