// ==UserScript==
// @name         gpx.studio – More gravel
// @namespace    https://github.com/martinaasa/gpx-studio-userscript
// @version      0.2.2
// @description  Tune gravel and mountain bike routing and see the surface breakdown in gpx.studio.
// @match        https://gpx.studio/*
// @run-at       document-start
// @inject-into  page
// @grant        none
// @noframes
// ==/UserScript==

(() => {
    'use strict';

    const ROUTE_URL = 'https://graphhopper.gpx.studio/route';
    const CARD = '[data-slot="card-content"]';
    const ROUTING_HELP = `${CARD} a[href$="/help/toolbar/routing"]`;
    const ORIGINAL = { label: 'Original', priority: [] };
    const SMOOTH_CYCLE_LINK = '(road_class == CYCLEWAY || (road_class == PATH && bike_priority >= 1.3))'
        + ' && (smoothness == GOOD || smoothness == EXCELLENT)'
        + ' && (surface == ASPHALT || surface == PAVED)';
    const GROUND_HIKING_PATH = {
        if: 'road_class == PATH && hike_rating == 1 && surface == GROUND',
        multiply_by: '0.50',
    };
    const PROFILES = {
        gravelbike: {
            label: 'Gravel profile',
            storageKey: 'gpx-studio-userscript.mode',
            modes: {
                original: ORIGINAL,
                balancedGravel: {
                    label: 'Balanced gravel',
                    priority: [
                        { if: 'surface == SAND || surface == GRASS', multiply_by: '0.30' },
                        { else_if: 'smoothness == VERY_BAD || smoothness == HORRIBLE || smoothness == VERY_HORRIBLE || smoothness == IMPASSABLE', multiply_by: '0.40' },
                        { else_if: 'surface == MISSING && road_class == TRACK && (track_type == GRADE4 || track_type == GRADE5)', multiply_by: '0.55' },
                        { else_if: SMOOTH_CYCLE_LINK, multiply_by: '0.85' },
                        { else_if: 'surface == ASPHALT || surface == PAVED', multiply_by: '0.68' },
                        { else_if: 'surface == MISSING || surface == OTHER', multiply_by: '0.65' },
                        GROUND_HIKING_PATH,
                    ],
                },
                moreGravel: {
                    label: 'More gravel',
                    priority: [
                        { if: SMOOTH_CYCLE_LINK, multiply_by: '0.85' },
                        { else_if: 'surface == ASPHALT || surface == PAVED', multiply_by: '0.45' },
                        { if: 'road_class == PATH && (surface == COMPACTED || surface == GRAVEL || surface == FINE_GRAVEL)', multiply_by: '1.80' },
                        GROUND_HIKING_PATH,
                        { if: 'road_class == TRACK && surface == GRAVEL && bike_road_access == YES', multiply_by: '2.20' },
                        { if: 'road_class == PATH && surface == GROUND && hike_rating == 0 && bike_priority < 1.0', multiply_by: '0.50' },
                    ],
                },
            },
        },
        mtb: {
            label: 'MTB profile',
            storageKey: 'gpx-studio-userscript.mtbMode',
            modes: {
                original: ORIGINAL,
                xc: {
                    label: 'MTB XC',
                    priority: [
                        { if: 'mtb_rating >= 4', multiply_by: '0.35' },
                        { else_if: 'road_class == PATH && mtb_rating == 0 && mtb_network == MISSING', multiply_by: '0.85' },
                    ],
                },
            },
        },
    };

    const states = Object.fromEntries(Object.keys(PROFILES).map((profile) => [
        profile, { requestId: 0, message: '', surfaceText: '' },
    ]));

    function savedMode({ storageKey, modes }) {
        try {
            const saved = localStorage.getItem(storageKey);
            if (Object.hasOwn(modes, saved)) return saved;
        } catch {
            // The current tab still works when storage is unavailable.
        }
        return 'original';
    }

    let preferences = Object.fromEntries(Object.entries(PROFILES).map(([name, profile]) => [
        name, { mode: savedMode(profile) },
    ]));
    let requestId = 0;

    function showFeedback(state, message, surfaceText = '') {
        state.message = message;
        state.surfaceText = surfaceText;
        if (state.status) state.status.textContent = message;
        if (state.summary) state.summary.textContent = surfaceText;
    }

    function isObject(value) {
        return value !== null && typeof value === 'object' && !Array.isArray(value);
    }

    function withPriority(payload, rules) {
        const model = payload.custom_model === undefined ? {} : payload.custom_model;
        if (!isObject(model)) return undefined;

        const priority = model.priority === undefined ? [] : model.priority;
        if (!Array.isArray(priority)) return undefined;
        return JSON.stringify({
            ...payload,
            custom_model: { ...model, priority: [...priority, ...rules] },
        });
    }

    function distanceInMetres([lon1, lat1], [lon2, lat2]) {
        const radians = Math.PI / 180;
        const a = Math.sin((lat2 - lat1) * radians / 2) ** 2
            + Math.cos(lat1 * radians) * Math.cos(lat2 * radians)
            * Math.sin((lon2 - lon1) * radians / 2) ** 2;
        return 12_742_000 * Math.asin(Math.sqrt(Math.min(1, a)));
    }

    const SURFACE_GROUPS = {
        gravel: 'gravel',
        fine_gravel: 'gravel',
        compacted: 'gravel',
        asphalt: 'asphalt',
        missing: 'unknown',
        other: 'unknown',
    };

    function surfaceBreakdown(path) {
        const coordinates = path?.points?.coordinates;
        if (!Array.isArray(coordinates) || coordinates.length < 2 || !coordinates.every(
            (point) => Array.isArray(point) && Number.isFinite(point[0]) && Number.isFinite(point[1]),
        )) return undefined;

        // A span [start, end] covers the edges up to its end vertex. Adjacent spans share that vertex.
        const details = path.details?.surface;
        const spans = Array.isArray(details) ? details.filter((range) =>
            Array.isArray(range) && Number.isInteger(range[0]) && Number.isInteger(range[1])
            && range[0] >= 0 && range[0] < range[1] && range[1] < coordinates.length,
        ) : [];
        const totals = { gravel: 0, asphalt: 0, unknown: 0, other: 0 };
        let nextSpan = 0;
        for (let i = 0; i < coordinates.length - 1; i++) {
            while (spans[nextSpan] && spans[nextSpan][1] <= i) nextSpan++;
            const span = spans[nextSpan];
            const surface = span && span[0] <= i ? span[2] : undefined;
            const group = !surface ? 'unknown'
                : Object.hasOwn(SURFACE_GROUPS, surface) ? SURFACE_GROUPS[surface] : 'other';
            totals[group] += distanceInMetres(coordinates[i], coordinates[i + 1]);
        }
        return totals;
    }

    function formatBreakdown(path, label) {
        const totals = surfaceBreakdown(path);
        if (!totals) return 'Surface breakdown unavailable for this segment.';

        const total = Object.values(totals).reduce((sum, distance) => sum + distance, 0);
        const amount = (metres) => {
            const percentage = total ? Math.round(metres / total * 100) : 0;
            return `${(metres / 1000).toFixed(2)} km (${percentage}%)`;
        };
        const lines = [
            `Last gravel segment · ${label}`,
            `Known gravel ${amount(totals.gravel)}`,
            `Asphalt ${amount(totals.asphalt)}`,
            `Unknown surface ${amount(totals.unknown)}`,
        ];
        if (totals.other > 0) lines.push(`Other surfaces ${amount(totals.other)}`);
        return lines.join('\n');
    }

    const originalFetch = window.fetch;
    window.fetch = function (...args) {
        const forward = () => Reflect.apply(originalFetch, this, args);
        const [input, init] = args;
        const request = input instanceof Request ? input : undefined;
        const url = request?.url ?? (input instanceof URL ? input.href : input);
        const methodOverride = init?.method;
        const method = methodOverride === undefined ? request?.method : methodOverride;
        if (url !== ROUTE_URL || typeof method !== 'string' || method.toUpperCase() !== 'POST') {
            return forward();
        }

        const startedWith = preferences;
        const id = ++requestId;
        const send = (body) => {
            let payload;
            try {
                payload = JSON.parse(body);
            } catch {
                return forward();
            }

            const profile = payload?.profile;
            if (typeof profile !== 'string' || !Object.hasOwn(PROFILES, profile)) return forward();

            const measureSurface = profile === 'gravelbike';
            const selected = startedWith[profile];
            const { label, priority } = PROFILES[profile].modes[selected.mode];
            const modifiedBody = priority.length ? withPriority(payload, priority) : undefined;
            if (modifiedBody === undefined && !measureSurface) return forward();

            const state = states[profile];
            if (preferences[profile] === selected && id > state.requestId) {
                state.requestId = id;
                showFeedback(state, '');
            }
            const isCurrent = () => preferences[profile] === selected && id === state.requestId;

            const result = modifiedBody === undefined
                ? forward()
                : Reflect.apply(originalFetch, this, [input, { ...init, body: modifiedBody }]);
            result.then(async (response) => {
                if (!isCurrent()) return;
                if (!response.ok) {
                    if (modifiedBody !== undefined) {
                        showFeedback(state, `The routing server rejected ${label} (HTTP ${response.status}). Choose Original and try again.`);
                    }
                    return;
                }

                if (!measureSurface) return;
                let path;
                try {
                    const route = await response.clone().json();
                    path = route?.paths?.[0];
                } catch {
                    // A missing breakdown must not interfere with the app reading the response.
                }
                if (isCurrent()) showFeedback(state, '', formatBreakdown(path, label));
            }, (error) => {
                if (modifiedBody !== undefined && error?.name !== 'AbortError' && isCurrent()) {
                    showFeedback(state, `Could not reach the routing server in ${label} mode. Choose Original and try again.`);
                }
            });
            return result;
        };

        if (typeof init?.body === 'string') return send(init.body);
        if (init?.body != null || !request?.body || request.bodyUsed) return forward();

        // Inspect a copy so a request that passes through retains its body.
        let body;
        try {
            body = request.clone().text();
        } catch {
            return forward();
        }
        return body.then(send, forward);
    };

    const ACTIVITY_PROFILES = {
        bike: null, racing_bike: null, gravel_bike: 'gravelbike', mountain_bike: 'mtb',
        foot: null, motorcycle: null, water: null, railway: null,
    };
    // These labels allow the correct control to appear before the activity menu has been opened.
    const activityLabels = new Map([
        ['Gravel bike', 'gravelbike'], ['Mountain bike', 'mtb'], ['Mountainbike', 'mtb'],
        ...['Bike', 'Road bike', 'Run/hike', 'Motorcycle', 'Water', 'Railway',
            'Cykel', 'Racingcykel', 'Löpa/vandra', 'Motorcykel', 'Vatten', 'Järnväg',
        ].map((label) => [label, null]),
    ]);

    let control;
    let routingHelp;

    function createControl() {
        const container = document.createElement('div');
        container.lang = 'en-GB';
        container.style.marginBottom = '0.75rem';

        for (const [profile, { label: title, modes, storageKey }] of Object.entries(PROFILES)) {
            const state = states[profile];
            const section = document.createElement('div');
            state.section = section;

            const label = document.createElement('label');
            label.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:0.5rem;font-size:0.8125rem';
            label.append(title);

            const select = document.createElement('select');
            select.style.cssText = 'font:inherit;color:inherit;background:var(--background, Canvas);border:1px solid var(--border, GrayText);border-radius:0.375rem;padding:0.2rem 0.4rem';
            for (const [value, option] of Object.entries(modes)) {
                const item = document.createElement('option');
                item.value = value;
                item.textContent = option.label;
                select.append(item);
            }
            select.value = preferences[profile].mode;
            select.addEventListener('change', () => {
                if (!Object.hasOwn(modes, select.value)) return;
                preferences = { ...preferences, [profile]: { mode: select.value } };
                showFeedback(state, '', state.surfaceText);
                try {
                    localStorage.setItem(storageKey, select.value);
                } catch {
                    // Keep using the selected mode in this tab.
                }
            });
            label.append(select);

            state.status = document.createElement('div');
            state.status.setAttribute('role', 'status');
            state.status.style.cssText = 'font-size:0.75rem;line-height:1.4';
            section.append(label, state.status);
            if (profile === 'gravelbike') {
                state.summary = document.createElement('div');
                state.summary.setAttribute('aria-live', 'polite');
                state.summary.style.cssText = 'font-size:0.75rem;line-height:1.4;white-space:pre-line';
                section.append(state.summary);
            }
            showFeedback(state, state.message, state.surfaceText);
            container.append(section);
        }
        return container;
    }

    function updateVisibility(panel) {
        const trigger = panel.querySelector('[data-slot="select-trigger"]');
        if (trigger?.getAttribute('aria-expanded') === 'true') {
            for (const item of document.querySelectorAll('[data-slot="select-item"][data-value]')) {
                const value = item.getAttribute('data-value');
                if (Object.hasOwn(ACTIVITY_PROFILES, value)) {
                    activityLabels.set(item.textContent.trim(), ACTIVITY_PROFILES[value]);
                }
            }
        }

        const profile = activityLabels.get(trigger?.textContent.trim());
        control.hidden = !trigger || profile === null;
        for (const [name, state] of Object.entries(states)) {
            state.section.hidden = profile !== undefined && profile !== name;
        }
    }

    function mountControl() {
        if (!routingHelp?.isConnected) routingHelp = document.querySelector(ROUTING_HELP);
        if (!routingHelp) {
            control?.remove();
            return;
        }
        const panel = routingHelp.closest(CARD);
        control ??= createControl();
        if (!control.isConnected) panel.prepend(control);
        updateVisibility(panel);
    }

    // The routing card is recreated when switching tools or navigating in the app.
    new MutationObserver(mountControl).observe(document, {
        childList: true, subtree: true, characterData: true,
    });
    mountControl();
})();
