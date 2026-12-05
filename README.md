# More gravel in gpx.studio

[![Install userscript](https://img.shields.io/badge/install-userscript-brightgreen)](https://raw.githubusercontent.com/martinaasa/gpx-studio-userscript/main/gpx-studio.user.js)

A userscript for Firefox and Violentmonkey. **Original** uses the standard gpx.studio gravel bike profile. **More gravel** lowers GraphHopper's priority for roads marked `ASPHALT` or `PAVED`. Your choice is saved locally and takes effect the next time a gravel bike segment is calculated or recalculated.

## Install in Firefox

1. Install [Violentmonkey from Firefox Add-ons](https://addons.mozilla.org/firefox/addon/violentmonkey/) if needed.
2. Click **install userscript** above, then click **Install** in the Violentmonkey dialogue.
3. Open or reload [gpx.studio](https://gpx.studio/app) and click the pencil icon. **Gravel profile** appears at the top of the expanded routing panel.

If you installed version 0.1.0, open the Violentmonkey dashboard and click **Update** next to the existing script to upgrade to the English version.

## Compare the modes

1. Enable routing and select **Gravel bike** as the activity. Use the same private roads setting for both runs.
2. Select **Original** and draw a segment. Then select **More gravel** and draw another segment between the same points.
3. Compare the routes and distances. Select **Surface** in the elevation profile's colour menu to see which sections use asphalt, gravel and other surfaces.

Two public test points near Kortedala are `12.03177, 57.73233` and `12.07211, 57.73543` (longitude, latitude). The reference route measured about 2.95 km with Original and 3.04 km with More gravel. The length marked as asphalt fell from about 1.99 km to 0.55 km. Routes and distances may vary as map data changes.

If the routing server rejects a customised request, a message appears next to the selector. Choose **Original** and recalculate the segment.

## Adjust the weighting

Open the script in the Violentmonkey editor and change `multiply_by` in `MODES.moreGravel.priority`. Use a string with a decimal point. A value below `'0.45'` gives roads marked `ASPHALT` or `PAVED` even lower priority. A value closer to `'1.0'` reduces the effect. Save and reload gpx.studio. To add a mode, add an entry with `label` and `priority` to `MODES`.

Run `node --test` from the repository root. The script has no build steps or external JavaScript dependencies.
