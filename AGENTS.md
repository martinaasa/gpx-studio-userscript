# Maintaining gpx-studio-userscript

- Keep `gpx-studio.user.js` directly installable in Firefox with Violentmonkey. Run it early in the page context and avoid build steps and external JavaScript dependencies.
- Keep modes, labels and priority rules in `PROFILES`. Append each mode's rules to the app's existing `custom_model.priority` and preserve the rest of the model, including its rule for private roads.
- Only modify `POST https://graphhopper.gpx.studio/route` requests for the `gravelbike` or `mtb` profile when that activity has a custom mode selected. Pass through the app's original `fetch` arguments for unrecognised or unreadable bodies.
- Read gravel surface details from a cloned response, including in Original mode. Keep unknown surfaces separate from gravel, asphalt and other mapped surfaces.
- When gpx.studio changes its routing or toolbar, check `getGraphHopperRoute` in `routing.ts` and the routing help link in `Routing.svelte` in the [upstream repository](https://github.com/gpxstudio/gpx.studio).
- Use synthetic coordinates in test fixtures. Keep real route coordinates and local test route descriptions out of the public repository. Never log coordinates or raw routing requests from normal use.
- Run `node --test` from the repository root. Update the tests when changing priority rules and try the affected activities in Firefox when available.
- For each userscript change, update `@version`, verify the change, then commit and push it to GitHub. Use a major version for breaking changes, a minor version for backwards-compatible features and a patch version for fixes.
- Use British English for documentation and userscript interface text.
