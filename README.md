# Mer grus i gpx.studio

[![Installera userscript](https://img.shields.io/badge/install-userscript-brightgreen)](https://raw.githubusercontent.com/martinaasa/gpx-studio-userscript/main/gpx-studio.user.js)

Ett userscript för Firefox och Violentmonkey. **Original** använder gpx.studios vanliga gruscykelprofil. **Mer grus** sänker GraphHoppers prioritet för vägar märkta `ASPHALT` eller `PAVED`. Väljaren finns i ruttplaneringspanelen. Valet sparas lokalt och gäller från nästa gång ett gruscykelsegment beräknas eller räknas om.

## Installera i Firefox

1. Installera [Violentmonkey från Firefox Add-ons](https://addons.mozilla.org/firefox/addon/violentmonkey/) om tillägget saknas.
2. Klicka på **install userscript** ovan och välj **Install** när Violentmonkey öppnar installationsdialogen.
3. Öppna eller ladda om [gpx.studio](https://gpx.studio/app) och klicka på pennikonen. **Grusprofil** visas överst i den utfällda routingpanelen.

## Jämför lägena

1. Aktivera routing och välj gruscykel som aktivitet. Behåll samma inställning för privata vägar i båda försöken.
2. Välj **Original** och rita ett segment. Välj sedan **Mer grus** och rita ett nytt segment mellan samma punkter.
3. Jämför vägval och avstånd. Välj underlag i höjdprofilens färgmeny för att se var rutterna går på asfalt, grus och andra ytor.

Två offentliga testpunkter nära Kortedala är `12.03177, 57.73233` och `12.07211, 57.73543` (longitud, latitud). Den manuella referensmätningen gav ungefär 2,95 km med Original och 3,04 km med Mer grus. Delen märkt asfalt minskade från cirka 1,99 km till 0,55 km. Vägval och mått kan variera när kartdata uppdateras.

Om routingservern avvisar en anpassad förfrågan visas ett meddelande vid väljaren. Välj **Original** och beräkna segmentet igen.

## Ändra viktningen

Öppna scriptet i Violentmonkeys redigerare och ändra `multiply_by` i `MODES.moreGravel.priority`. Använd en sträng med decimalpunkt. Ett lägre värde än `'0.45'` gör asfalt och belagd väg mindre attraktiva. Ett värde närmare `'1.0'` gör skillnaden mindre. Spara och ladda om gpx.studio. För ett nytt läge i repot, lägg till ett objekt med `label` och `priority` i `MODES`.

Kör `node --test` från repots rot. Scriptet har inga byggsteg eller externa JavaScript-beroenden.
