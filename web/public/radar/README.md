# Map pictures for the 2D replay

Put one top-down picture per map here, named after the map, for example `de_mirage.png`, `de_dust2.png`.
They must be the 1024×1024 radar pictures from CS2, so player dots land in the right place.
The positions of each picture are in `web/lib/maps.ts`.

The pictures here come from https://github.com/MurkyYT/cs2-map-icons (`images/radars/<map>_radar_psd.png`,
copied from the CS2 game files). When Valve changes a map, download the new picture from there, or get it
from your own CS2 install:

1. Download Source 2 Viewer (https://valveresourceformat.github.io/).
2. Open `Steam/steamapps/common/Counter-Strike Global Offensive/game/csgo/pak01_dir.vpk`.
3. Go to `panorama/images/overheadmaps/` and export `de_<map>_radar_psd.vtex_c` as PNG.
4. Save it here as `de_<map>.png`.

Without a picture the replay still works: it draws the map's shape from where players walked.
