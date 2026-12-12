// Where each map's top-down picture sits in game units, from the map's overview file in CS2
// (game/csgo/resource/overviews/<map>.txt: pos_x, pos_y, scale). The picture is 1024×1024 pixels:
// pixel x = (game x - posX) / scale, pixel y = (posY - game y) / scale.
//
// Map pictures go in web/public/radar/<map>.png (see the README there). Without one, the 2D replay
// draws the map's shape from where players walked during the match.

export interface MapOverview {
  posX: number;
  posY: number;
  scale: number;
}

export const MAP_OVERVIEWS: Record<string, MapOverview> = {
  de_ancient: { posX: -2953, posY: 2164, scale: 5 },
  de_anubis: { posX: -2796, posY: 3328, scale: 5.22 },
  de_dust2: { posX: -2476, posY: 3239, scale: 4.4 },
  de_inferno: { posX: -2087, posY: 3870, scale: 4.9 },
  de_mirage: { posX: -3230, posY: 1713, scale: 5 },
  de_nuke: { posX: -3453, posY: 2887, scale: 7 },
  de_overpass: { posX: -4831, posY: 1781, scale: 5.2 },
  de_train: { posX: -2308, posY: 2078, scale: 4.082077 },
  de_vertigo: { posX: -3168, posY: 1762, scale: 4 },
};

export function radarImageUrl(map: string): string {
  return `/radar/${map}.png`;
}
