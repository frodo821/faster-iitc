/**
 * For the specs of the label plugins (portal-names, portal-level-numbers): portals in dense clusters, as in a city,
 * and which of them upstream labels.
 *
 * Upstream meant to group the portals into buckets, but made the bucket keys of L.Points built from an array, which
 * have no coordinates: every key was 'Point(NaN, NaN)', so all portals were in one bucket and each pair was tested.
 * The references below are that test of each pair, in the order of window.portals; the plugins must label the same
 * portals, faster.
 */

/**
 * @returns {Array<{guid: string, x: number, y: number, title: string, level: number, onMap: boolean}>} clusters of
 *   portals in pixels, a few on the point of the one before, some off the map, without a title or a level
 */
export const clusteredPortals = () => {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const portals = [];
  for (let c = 0; c < 30; c++) {
    const cx = random() * 4000;
    const cy = random() * 4000;
    for (let k = 0; k < 50; k++) {
      const previous = portals[portals.length - 1];
      const same = previous && random() < 0.05;
      portals.push({
        guid: `p${portals.length}`,
        x: same ? previous.x : cx + random() * 120,
        y: same ? previous.y : cy + random() * 120,
        title: random() < 0.9 ? 'Portal' : '',
        level: random() < 0.9 ? Math.floor(random() * 9) : undefined,
        onMap: random() < 0.95,
      });
    }
  }
  return portals;
};

/** The portals as window.portals has them, with a map that gives their points back. */
export const asWindowPortals = (portals) => {
  const byGuid = {};
  for (const p of portals) {
    byGuid[p.guid] = {
      _map: p.onMap ? {} : undefined,
      options: { level: p.level ?? 0, data: { title: p.title, level: p.level } },
      getLatLng: () => p,
    };
  }
  return { portals: byGuid, map: { hasLayer: () => true, project: (p) => ({ x: p.x, y: p.y }) } };
};

const within = (p, q, left, right, up, down) => q.x >= p.x - left && q.x <= p.x + right && q.y >= p.y - up && q.y <= p.y + down;

/** Upstream's portal names: a portal on the map with a title, and no other within its name's width either way and its height down. */
export const namesOfUpstream = (portals, width, height) => {
  const shown = portals.filter((p) => p.onMap && p.title);
  return shown.filter((p) => !shown.some((q) => q !== p && within(p, q, width, width, 0, height))).map((p) => p.guid);
};

/**
 * Upstream's level numbers: a portal on the map with a level, and none within the square around it with a level as
 * high that still has its label, going through the portals in order.
 */
export const levelsOfUpstream = (portals, size) => {
  const shown = portals.filter((p) => p.onMap && p.level !== undefined);
  const covered = new Set();
  for (const p of shown) {
    for (const q of shown) {
      if (q !== p && !covered.has(q) && within(p, q, size, size, size, size)) {
        if ((p.level ?? 0) > (q.level ?? 0)) continue;
        covered.add(p);
        break;
      }
    }
  }
  return shown.filter((p) => !covered.has(p)).map((p) => p.guid);
};
