# Maintaining gpx-studio-userscript

- Keep `gpx-studio.user.js` directly installable in Firefox with Violentmonkey. Run it early in the page context and avoid build steps and external JavaScript dependencies.
- Keep modes, labels and priority rules in `MODES`. Append each new rule to the app's existing `custom_model.priority` and preserve the rest of the model, including its rule for private roads.
- Only modify `POST https://graphhopper.gpx.studio/route` requests for the `gravelbike` profile when a custom mode is selected. Pass through the app's original `fetch` arguments for unrecognised or unreadable bodies.
- When gpx.studio changes its routing or toolbar, check `getGraphHopperRoute` in `routing.ts` and the routing help link in `Routing.svelte` in the [upstream repository](https://github.com/gpxstudio/gpx.studio).
- Use public map points in test data. Never log coordinates or raw routing requests from normal use.
- Run `node --test` from the repository root. Update the tests when changing priority rules and try both modes in Firefox when available.
- Use British English for documentation and userscript interface text.
