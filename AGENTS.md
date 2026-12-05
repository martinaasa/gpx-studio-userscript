# Underhåll av gpx-studio-userscript

- Behåll `gpx-studio.user.js` direkt installerbar i Firefox med Violentmonkey. Behåll tidig körning i sidkontext och undvik byggsteg och externa JavaScript-beroenden.
- Samla lägen, etiketter och prioritetsregler i `MODES`. Lägg varje ny regel sist i appens befintliga `custom_model.priority` och behåll resten av modellen, inklusive appens regel för privata vägar.
- Begränsa ändringar till `POST https://graphhopper.gpx.studio/route` med profilen `gravelbike` och ett anpassat läge. Vid okänd eller oläsbar kropp, lämna vidare appens ursprungliga `fetch`-argument.
- När gpx.studio ändrar routing eller verktygspanelen, kontrollera `getGraphHopperRoute` i `routing.ts` och routinghjälplänken i `Routing.svelte` i [uppströmsrepot](https://github.com/gpxstudio/gpx.studio).
- Använd offentliga kartpunkter i testdata. Logga aldrig koordinater eller råa routingförfrågningar från vanlig användning.
- Kör `node --test` från repots rot. Uppdatera testerna vid avsiktliga regeländringar och prova båda lägena i Firefox när miljön medger det.
