// ==UserScript==
// @name         gpx.studio – More gravel
// @namespace    https://github.com/martinaasa/gpx-studio-userscript
// @version      0.1.1
// @description  Favour unpaved roads when routing with the gravel bike profile in gpx.studio.
// @match        https://gpx.studio/*
// @run-at       document-start
// @inject-into  page
// @grant        none
// @noframes
// ==/UserScript==

(() => {
    'use strict';

    const ROUTE_URL = 'https://graphhopper.gpx.studio/route';
    const STORAGE_KEY = 'gpx-studio-userscript.mode';
    const CARD = '[data-slot="card-content"]';
    const ROUTING_HELP = `${CARD} a[href$="/help/toolbar/routing"]`;
    const MODES = {
        original: { label: 'Original', priority: [] },
        moreGravel: {
            label: 'More gravel',
            priority: [{ if: 'surface == ASPHALT || surface == PAVED', multiply_by: '0.45' }],
        },
    };

    let mode = 'original';
    try {
        const savedMode = localStorage.getItem(STORAGE_KEY);
        if (Object.hasOwn(MODES, savedMode)) mode = savedMode;
    } catch {
        // The current tab still works when storage is unavailable.
    }

    let modeRevision = 0;
    let message = '';
    let status;

    function showStatus(text) {
        message = text;
        if (status) status.textContent = text;
    }

    function isObject(value) {
        return value !== null && typeof value === 'object' && !Array.isArray(value);
    }

    function withPriority(body, rules) {
        let payload;
        try {
            payload = JSON.parse(body);
        } catch {
            return undefined;
        }
        if (!isObject(payload) || payload.profile !== 'gravelbike') return undefined;

        const model = payload.custom_model === undefined ? {} : payload.custom_model;
        if (!isObject(model)) return undefined;

        const priority = model.priority === undefined ? [] : model.priority;
        if (!Array.isArray(priority)) return undefined;

        payload.custom_model = { ...model, priority: [...priority, ...rules] };
        return JSON.stringify(payload);
    }

    const originalFetch = window.fetch;
    window.fetch = function (...args) {
        const forward = () => Reflect.apply(originalFetch, this, args);
        const { label, priority } = MODES[mode];
        if (!priority.length) return forward();

        const [input, init] = args;
        const request = input instanceof Request ? input : undefined;
        const url = request?.url ?? (input instanceof URL ? input.href : input);
        const methodOverride = init?.method;
        const method = methodOverride === undefined ? request?.method : methodOverride;
        if (url !== ROUTE_URL || typeof method !== 'string' || method.toUpperCase() !== 'POST') {
            return forward();
        }

        const revision = modeRevision;
        const send = (body) => {
            const modifiedBody = withPriority(body, priority);
            if (modifiedBody === undefined) return forward();

            if (revision === modeRevision) showStatus('');
            return Reflect.apply(originalFetch, this, [input, { ...init, body: modifiedBody }]).then(
                (response) => {
                    if (!response.ok && revision === modeRevision) {
                        showStatus(`The routing server rejected ${label} (HTTP ${response.status}). Choose Original and try again.`);
                    }
                    return response;
                },
                (error) => {
                    if (error?.name !== 'AbortError' && revision === modeRevision) {
                        showStatus(`Could not reach the routing server in ${label} mode. Choose Original and try again.`);
                    }
                    throw error;
                },
            );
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

    let control;
    let routingHelp;

    function createControl() {
        const container = document.createElement('div');
        container.lang = 'en-GB';
        container.style.marginBottom = '0.75rem';

        const label = document.createElement('label');
        label.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:0.5rem;font-size:0.8125rem';
        label.append('Gravel profile');

        const select = document.createElement('select');
        select.style.cssText = 'font:inherit;color:inherit;background:var(--background, Canvas);border:1px solid var(--border, GrayText);border-radius:0.375rem;padding:0.2rem 0.4rem';
        for (const [value, option] of Object.entries(MODES)) {
            const item = document.createElement('option');
            item.value = value;
            item.textContent = option.label;
            select.append(item);
        }
        select.value = mode;
        select.addEventListener('change', () => {
            mode = select.value;
            modeRevision++;
            showStatus('');
            try {
                localStorage.setItem(STORAGE_KEY, mode);
            } catch {
                // Keep using the selected mode in this tab.
            }
        });
        label.append(select);

        status = document.createElement('div');
        status.setAttribute('role', 'status');
        status.style.cssText = 'font-size:0.75rem;line-height:1.4';
        status.textContent = message;
        container.append(label, status);
        return container;
    }

    function mountControl() {
        if (routingHelp?.isConnected && control?.isConnected) return;
        routingHelp = document.querySelector(ROUTING_HELP);
        if (!routingHelp) {
            control?.remove();
            return;
        }
        control ??= createControl();
        routingHelp.closest(CARD).prepend(control);
    }

    // The routing card is recreated when switching tools or navigating in the app.
    new MutationObserver(mountControl).observe(document, { childList: true, subtree: true });
    mountControl();
})();
