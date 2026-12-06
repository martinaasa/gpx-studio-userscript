# Gravel and MTB routing in gpx.studio

[![Install userscript](https://img.shields.io/badge/install-userscript-brightgreen)](https://raw.githubusercontent.com/martinaasa/gpx-studio-userscript/main/gpx-studio.user.js)

A userscript for Firefox and Violentmonkey that adds gravel and mountain bike modes to the gpx.studio routing panel. Each activity defaults to **Original**, and the script saves your choice for gravel and MTB separately. The selected mode applies to the next segment you draw or recalculate.

## Install in Firefox

1. Install [Violentmonkey from Firefox Add-ons](https://addons.mozilla.org/firefox/addon/violentmonkey/) if needed.
2. Click **install userscript** above, then click **Install** in the Violentmonkey dialogue.
3. Open or reload [gpx.studio](https://gpx.studio/app) and click the pencil icon. Enable routing and select **Gravel bike** or **Mountain bike** to see its profile selector.

If you installed version 0.1.0, open the Violentmonkey dashboard and click **Update** next to the existing script to upgrade to the English version.

## Routing modes

| Activity | Mode | Routing preference |
| --- | --- | --- |
| Gravel bike | **Balanced gravel** | Favours known gravel over asphalt, generic paved surfaces and unknown surfaces. Gives a stronger penalty to sand, grass, very rough surfaces and grade 4–5 tracks where the surface tag is missing. |
| Gravel bike | **More gravel** | Applies a 0.45 priority factor to asphalt and generic paved surfaces, and a 1.80 factor to paths with gravel, fine gravel or compacted surfaces. |
| Mountain bike | **MTB XC** | Reduces priority for trails rated S3 and above. Applies a small penalty to paths with no technical grade or MTB network information. |

Both custom gravel modes apply a 0.50 priority factor to paths tagged with both `sac_scale=hiking` and `surface=ground`.

## Compare segments

1. Select **Original** and draw a segment. Then select **Balanced gravel**, **More gravel** or **MTB XC** for the relevant activity and draw the segment again between the same points. Keep the private roads setting consistent.
2. For gravel, read **Last gravel segment** beneath the selector. It shows the distance and percentage of known gravel, asphalt, unknown surface and other surfaces where present. Known gravel includes gravel, fine gravel and compacted surfaces. Generic paved surfaces count as other surfaces. The distances are approximate and come from GraphHopper's route geometry and surface data.
3. Select **Surface** in the elevation profile's colour menu to see where the surfaces change along the route.

Two public test points near Kortedala are `12.03177, 57.73233` and `12.07211, 57.73543` (longitude, latitude). In Firefox, **Balanced gravel** increased known gravel from 0.76 km to 1.14 km compared with **Original**. Asphalt fell from 1.99 km to 1.78 km and unknown surface from 0.20 km to 0.00 km. An earlier **More gravel** run gave 0.55 km of asphalt. Routes and distances may vary as map data changes.

If the routing server rejects a customised request, a message appears next to the selector. Choose **Original** and recalculate the segment.

## Adjust the weighting

Open the script in the Violentmonkey editor and find the activity and mode under `PROFILES`. For example, the asphalt and generic paved surface rule for **Balanced gravel** is in `PROFILES.gravelbike.modes.balancedGravel.priority`. Change `multiply_by` using a string with a decimal point. Lower values reduce priority more strongly. Save and reload gpx.studio.

Run `node --test` from the repository root. The script has no build steps or external JavaScript dependencies.
