/* Steampunky: an isometric steampunk town with scripted townsfolk.
   Everything is drawn in code on a low-resolution canvas and scaled up without smoothing. */
(() => {
  "use strict";

  // ---------------------------------------------------------------- constants
  const N = 28;                 // map is N x N tiles
  const TW = 16, TH = 8;        // half tile width / height in buffer pixels
  const TOP = 190;              // headroom above the map for towers and the airship
  const BW = N * TW * 2 + 40, BH = TOP + N * TH * 2 + 40;
  const OX = N * TW + 20, OY = TOP;
  const MIN_PER_SEC = 2;        // game minutes per real second at 1x
  const WALK = 0.9;             // tiles per game minute

  const P = (x, y, z = 0) => [OX + (x - y) * TW, OY + (x + y) * TH - z];

  const view = document.getElementById("view");
  const vctx = view.getContext("2d");
  const buf = document.createElement("canvas");
  buf.width = BW; buf.height = BH;
  const mainCtx = buf.getContext("2d");
  let ctx = mainCtx;            // points at `layer` while a see-through building is drawn
  const ground = document.createElement("canvas");
  ground.width = BW; ground.height = BH;
  const dark = document.createElement("canvas");
  dark.width = BW; dark.height = BH;
  const layer = document.createElement("canvas");
  layer.width = BW; layer.height = BH;

  // ---------------------------------------------------------------- helpers
  const hash = (a, b) => { let h = (a * 374761393 + b * 668265263) ^ 0x5bd1e995; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  function shade(hex, f) {
    const n = parseInt(hex.slice(1), 16);
    const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => clamp(Math.round(f >= 1 ? v + (255 - v) * (f - 1) : v * f), 0, 255));
    return `rgb(${c[0]},${c[1]},${c[2]})`;
  }
  function mix(a, b, t) {
    const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
    const c = [16, 8, 0].map((s) => Math.round(lerp((pa >> s) & 255, (pb >> s) & 255, t)));
    return `rgb(${c[0]},${c[1]},${c[2]})`;
  }
  function poly(c, pts, fill, stroke) {
    c.beginPath();
    pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.closePath();
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = 1; c.stroke(); }
  }
  const fmt = (m) => { m = ((Math.floor(m) % 1440) + 1440) % 1440; return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };
  const hm = (s) => { const [h, m] = s.split(":").map(Number); return h * 60 + m; };
  const OUTLINE = "rgba(20,12,8,0.55)";

  // ---------------------------------------------------------------- map
  const isStreet = (x, y) => y === 6 || y === 14 || x === 7 || x === 15 || (y === 18 && x >= 22) || y === 26;
  const isPlaza = (x, y) => x >= 8 && x <= 14 && y >= 7 && y <= 13;
  const isDock = (x, y) => x >= 16 && x <= 21 && y >= 15 && y <= 21;
  const RINK = { x: 22, y: 19, w: 4, d: 5 }; // the ice rink, off the harbour street
  const isRink = (x, y) => x >= RINK.x && x < RINK.x + RINK.w && y >= RINK.y && y < RINK.y + RINK.d;

  const B = (o) => Object.assign({ occ: 0, chimneys: [], windows: true, lit: false }, o);
  const buildings = [
    B({ id: "workshop", name: "Cogsworth Workshop", x: 1, y: 2, w: 5, d: 4, h: 30, wall: "#6e3a2a", roof: { type: "gable", dir: "x", h: 14, color: "#4f8a78" }, door: { face: "y", u: 2.5 }, chim: [[1, 1, 26]], gear: { face: "x", v: 1.4, z: 18, r: 7, teeth: 10, speed: 1.4 }, sign: "gear", ports: true, tesla: true, pipe: true }),
    B({ id: "cottageN", name: "Lamplighter's Cottage", x: 8, y: 3, w: 2, d: 3, h: 18, wall: "#7a6450", roof: { type: "gable", dir: "y", h: 10, color: "#3a3632" }, door: { face: "y", u: 0.5 }, chim: [[1.6, 0.6, 16]], turbine: true }),
    B({ id: "clock", name: "Clocktower", x: 10, y: 3, w: 3, d: 3, h: 74, wall: "#8a7658", roof: { type: "spire", h: 34, color: "#4f8a78" }, door: { face: "y", u: 1.5 }, clock: true, windows: "tower", plates: true, timeball: true }),
    B({ id: "boiler", name: "Boiler House", x: 16, y: 1, w: 4, d: 5, h: 34, wall: "#5a2e22", roof: { type: "gable", dir: "y", h: 12, color: "#3a3632" }, door: { face: "y", u: 1.5 }, stack: { u: 1.2, v: 1.2, h: 92 }, gear: { face: "y", u: 3.1, z: 20, r: 9, teeth: 12, speed: -0.9 }, gauge: true, ports: true, plates: true, pipe: true }),
    B({ id: "cottageNE", name: "Engineer's Cottage", x: 20, y: 3, w: 2, d: 3, h: 18, wall: "#6b4a30", roof: { type: "gable", dir: "y", h: 10, color: "#b06a3b" }, door: { face: "y", u: 0.5 }, chim: [[1.5, 0.7, 16]], horn: true }),
    B({ id: "bakery", name: "Bunsworth Bakery", x: 3, y: 7, w: 4, d: 3, h: 22, wall: "#a8784e", roof: { type: "gable", dir: "x", h: 12, color: "#8f4b35" }, door: { face: "x", v: 1.5 }, chim: [[0.8, 1.2, 18]], sign: "loaf", pipe: true, gear: { face: "y", u: 3.2, z: 14, r: 5, teeth: 8, speed: 0.8 } }),
    B({ id: "house1", name: "Cogsworth House", x: 1, y: 11, w: 3, d: 3, h: 20, wall: "#7a5038", roof: { type: "gable", dir: "x", h: 12, color: "#4f8a78" }, door: { face: "y", u: 1.5 }, chim: [[2.4, 0.8, 16]], turbine: true, pipe: true, scope: true }),
    B({ id: "post", name: "Pneumatic Post Office", x: 16, y: 10, w: 4, d: 4, h: 26, wall: "#4e5a5e", roof: { type: "flat", h: 4, color: "#3a3632" }, door: { face: "y", u: 1.5 }, tubes: true, sign: "letter", ports: true, plates: true, balloon: true }),
    B({ id: "house2", name: "Bunsworth House", x: 4, y: 16, w: 3, d: 3, h: 20, wall: "#9a6440", roof: { type: "gable", dir: "y", h: 12, color: "#3a3632" }, door: { face: "x", v: 1.5 }, chim: [[0.8, 2.2, 16]], pipe: true }),
    B({ id: "house3", name: "Postmistress's House", x: 4, y: 19, w: 3, d: 3, h: 20, wall: "#5e6466", roof: { type: "gable", dir: "y", h: 12, color: "#b06a3b" }, door: { face: "x", v: 1.5 }, chim: [[0.8, 0.8, 16]], horn: true, plates: true }),
    B({ id: "kiosk", name: "Fenwick Tea Kiosk", x: 4, y: 12, w: 2, d: 2, h: 16, wall: "#7b5a3c", roof: { type: "gable", dir: "x", h: 9, color: "#4f8a78" }, door: { face: "y", u: 0.5 }, chim: [[1.3, 0.6, 12]], sign: "mug", pipe: true, awning: true }),
    B({ id: "tavern", name: "The Rusty Kettle", x: 10, y: 16, w: 5, d: 4, h: 28, wall: "#5a3e28", roof: { type: "gable", dir: "x", h: 14, color: "#8f4b35" }, door: { face: "x", v: 1.5 }, chim: [[1.2, 1.2, 24], [3.6, 2.8, 24]], sign: "mug", festoon: true, pipe: true, gear: { face: "y", u: 4.3, z: 19, r: 6, teeth: 9, speed: 0.6 } }),
    B({ id: "gaugeshed", name: "Steamwright Gauge Shed", x: 5, y: 10, w: 2, d: 2, h: 14, wall: "#5c6a64", roof: { type: "gable", dir: "y", h: 8, color: "#b06a3b" }, door: { face: "x", v: 0.5 }, chim: [[0.6, 1.3, 10]], gauge: true, pipe: true, plates: true }),
    B({ id: "clockshop", name: "Thimble Clockmaker's Shop", x: 22, y: 11, w: 2, d: 3, h: 18, wall: "#6a4e3a", roof: { type: "gable", dir: "y", h: 10, color: "#4f8a78" }, door: { face: "y", u: 0.5 }, chim: [[1.5, 0.7, 14]], sign: "gear", gear: { face: "x", v: 1.5, z: 12, r: 5, teeth: 8, speed: 1.1 }, pipe: true }),
    B({ id: "dockoffice", name: "Harbour Master's Office", x: 23, y: 15, w: 2, d: 3, h: 16, wall: "#4a5a66", roof: { type: "gable", dir: "x", h: 9, color: "#8f4b35" }, door: { face: "y", u: 0.5 }, chim: [[1.4, 0.6, 12]], pipe: true, plates: true, beacon: true }),
    B({ id: "caskstore", name: "Barrow's Cask Store", x: 12, y: 22, w: 3, d: 3, h: 18, wall: "#6a3a26", roof: { type: "gable", dir: "y", h: 10, color: "#3a3632" }, door: { face: "x", v: 1.5 }, sign: "cask", pipe: true }),
    B({ id: "press", name: "Inkwell Print Shop", x: 4, y: 22, w: 3, d: 3, h: 20, wall: "#5a4a3e", roof: { type: "gable", dir: "y", h: 11, color: "#4f8a78" }, door: { face: "x", v: 1.5 }, chim: [[0.8, 0.8, 16]], sign: "paper", gear: { face: "y", u: 1.6, z: 13, r: 5, teeth: 8, speed: 1.3 }, pipe: true }),
    B({ id: "glasshouse", name: "Wicklow Glasshouse", x: 23, y: 3, w: 3, d: 3, h: 15, wall: "#3e5a4c", roof: { type: "gable", dir: "x", h: 9, color: "#a9d4c8" }, door: { face: "y", u: 1.5 }, chim: [[0.5, 1.5, 9]], glass: true, pipe: true }),
    B({ id: "sweephouse", name: "Sootworth Sweep's House", x: 24, y: 11, w: 2, d: 3, h: 20, wall: "#4a3a34", roof: { type: "gable", dir: "y", h: 10, color: "#3a3632" }, door: { face: "y", u: 0.5 }, chim: [[1.4, 0.7, 16], [1.4, 2.3, 16]], sign: "brush", pipe: true }),
    B({ id: "baths", name: "Dockside Steam Baths", x: 17, y: 23, w: 3, d: 3, h: 18, wall: "#7a6a58", roof: { type: "gable", dir: "y", h: 10, color: "#b06a3b" }, door: { face: "y", u: 1.5 }, chim: [[0.7, 0.8, 12], [2.3, 0.8, 12]], sign: "tub", pipe: true, plates: true }),
  ];
  const byId = Object.fromEntries(buildings.map((b) => [b.id, b]));
  for (const b of buildings) {
    b.doorTile = b.door.face === "y" ? [b.x + Math.floor(b.door.u), b.y + b.d] : [b.x + b.w, b.y + Math.floor(b.door.v)];
    b.chimneys = (b.chim || []).map(([u, v, top]) => ({ x: b.x + u, y: b.y + v, z: b.h + top }));
    if (b.stack) b.chimneys.push({ x: b.x + b.stack.u + 0.4, y: b.y + b.stack.v + 0.4, z: b.stack.h + 2, big: true });
    // wall pipe with a valve near the front corner of the +x face; the valve hisses now and then
    if (b.pipe) b.valve = { x: b.x + b.w + 0.08, y: b.y + b.d - 0.3, z: 12 };
  }

  // small props: trees, lamps, fountain, etc. Each blocks its tile.
  const props = [];
  const prop = (kind, x, y, extra) => props.push(Object.assign({ kind, x, y }, extra));
  [[9, 8], [13, 8], [9, 12], [13, 12], [1, 17], [2, 20], [8, 20], [8, 17]].forEach(([x, y]) => prop("tree", x, y, { s: 0.85 + hash(x, y) * 0.35 }));
  prop("tank", 17, 8); prop("tank", 20, 1); prop("tank", 21, 2, { small: true }); prop("tank", 12, 21, { small: true });
  prop("cogs", 19, 8); prop("cogs", 0, 9);
  prop("turbine", 0, 1); prop("turbine", 21, 10);
  prop("valve", 21, 8); prop("valve", 0, 15); prop("valve", 9, 21);
  prop("fountain", 11, 10);
  prop("bench", 11, 8); prop("bench", 11, 12);
  prop("coal", 21, 13);
  prop("mast", 19, 18);
  prop("crates", 21, 21); prop("crates", 16, 21); prop("barrels", 14, 20); prop("barrels", 21, 16);
  prop("mailbox", 20, 13);
  prop("coop", 13, 4);
  prop("barometer", 6, 4);
  prop("noticeboard", 8, 10);
  prop("pump", 14, 9);
  prop("statue", 13, 11);
  prop("sundial", 12, 8);
  prop("telegraph", 20, 12);
  prop("weathervane", 17, 20);
  prop("streetclock", 11, 13);
  prop("watertower", 22, 5);
  prop("vegbed", 8, 22, { crop: "cabbage" }); prop("vegbed", 9, 22, { crop: "beans" }); prop("vegbed", 8, 23, { crop: "carrot" }); prop("vegbed", 9, 23, { crop: "cabbage" });
  prop("scarecrow", 10, 22);
  prop("firtree", 12, 7);
  prop("brazier", 14, 11);
  prop("chesstable", 9, 9);
  prop("crane", 21, 19);
  prop("rinklamp", 26, 19); prop("rinklamp", 26, 23); prop("rinklamp", 22, 24); prop("rinklamp", 25, 24); prop("skaterack", 26, 21);
  prop("rocketrack", 18, 16);
  const lampSpots = [[6, 5], [14, 5], [6, 13], [8, 7], [14, 7], [8, 13], [14, 13], [6, 15], [14, 15], [16, 15], [20, 15], [21, 7], [4, 15], [2, 15]];
  const lamps = [];
  lampSpots.forEach(([x, y]) => { const p = { kind: "lamp", x, y, lit: false }; props.push(p); lamps.push(p); });

  // occupancy and walkability
  const blocked = Array.from({ length: N }, () => Array(N).fill(false));
  for (const b of buildings) for (let i = b.x; i < b.x + b.w; i++) for (let j = b.y; j < b.y + b.d; j++) blocked[j][i] = true;
  for (const p of props) blocked[p.y][p.x] = true;
  const walk = Array.from({ length: N }, (_, y) => Array.from({ length: N }, (_, x) => !blocked[y][x] && (isStreet(x, y) || isPlaza(x, y) || isDock(x, y) || isRink(x, y))));
  for (const b of buildings) { const [x, y] = b.doorTile; walk[y][x] = true; }
  const nearWalk = (x, y) => [[0, 1], [1, 0], [0, -1], [-1, 0], [1, 1], [-1, -1], [1, -1], [-1, 1]].map(([a, b]) => [x + a, y + b]).find(([a, b]) => a >= 0 && b >= 0 && a < N && b < N && walk[b][a]);
  lamps.forEach((l) => (l.stand = nearWalk(l.x, l.y)));
  props.forEach((p) => { if (p.kind === "firtree") p.lamp = lamps.find((l) => l.x === 14 && l.y === 7); });

  function bfs(sx, sy, tx, ty) {
    if (sx === tx && sy === ty) return [];
    const prev = new Map(), key = (x, y) => y * N + x, q = [[sx, sy]];
    prev.set(key(sx, sy), null);
    while (q.length) {
      const [x, y] = q.shift();
      if (x === tx && y === ty) break;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= N || ny >= N || !walk[ny][nx] || prev.has(key(nx, ny))) continue;
        prev.set(key(nx, ny), [x, y]); q.push([nx, ny]);
      }
    }
    if (!prev.has(key(tx, ty))) return null;
    const path = [];
    for (let c = [tx, ty]; c && !(c[0] === sx && c[1] === sy); c = prev.get(key(c[0], c[1]))) path.unshift(c);
    return path;
  }

  // named places people walk to
  const places = {
    coal: [21, 14], yard: [4, 6], fountain: [10, 10], benchN: [11, 9], benchS: [11, 11], pigeons: [12, 10],
    mast: [18, 18], dock: [17, 17], market: [10, 11], crates: [20, 20], pump: [13, 9], watchspot: [10, 9], sundial: [12, 9], noticeboard: [9, 10], telegraph: [20, 14], watertower: [22, 6], flight: [10, 8], garden: [7, 22],
    catstep: [7, 8], catbench: [12, 9], catpigeons: [12, 9], catmarket: [11, 11],
    carolW: [11, 7], carolE: [13, 7], carolS: [10, 7], chestnuts: [14, 12], chessW: [8, 9], chessE: [10, 9], crane: [21, 18], rockets: [17, 16], rocketview: [16, 17],
    organdock: [18, 19], organsquare: [9, 13], organdoor: [15, 19],
    iceA: [22, 19], iceB: [25, 19], iceC: [25, 23], iceD: [22, 23], iceE: [23, 20], iceF: [24, 20], iceG: [24, 22], iceH: [23, 22],
  };
  const rinkLit = (m) => m >= 17 * 60 && m < 23 * 60;
  const brazierLit = (m) => m >= 14 * 60 && m < 23 * 60;
  const placeTile = (id) => (byId[id] ? byId[id].doorTile : id === "airship" ? places.mast : places[id]);
  const placeName = (id) => (byId[id] ? byId[id].name : { coal: "the coal pile", yard: "the workshop yard", fountain: "the fountain", benchN: "the bench", benchS: "the bench", pigeons: "the square", mast: "the mooring mast", crane: "the dock crane", rockets: "the rocket rack", rocketview: "the rocket rack", organdock: "the docks", organsquare: "the square", organdoor: "the Kettle's front step", dock: "the docks", market: "the square", pump: "the town pump", watchspot: "the fountain", sundial: "the sundial", noticeboard: "the noticeboard", telegraph: "the telegraph pole", watertower: "the water tower", garden: "the vegetable patch", flight: "the square", catstep: "the bakery step", catbench: "the bench", catpigeons: "the square", catmarket: "the square", crates: "the crates", carolW: "the winter fir", carolE: "the winter fir", carolS: "the winter fir", chestnuts: "the chestnut brazier", chessW: "the chess table", chessE: "the chess table", iceA: "the ice rink", iceB: "the ice rink", iceC: "the ice rink", iceD: "the ice rink", iceE: "the ice rink", iceF: "the ice rink", iceG: "the ice rink", iceH: "the ice rink", airship: "the airship" }[id] || id);

  // ---------------------------------------------------------------- townsfolk
  const S = (at, steps, label) => ({ at: hm(at), steps, label });
  const go = (to, extra) => Object.assign({ go: to }, extra);
  // a few laps of the rink, each spot a corner of the loop; the skater calls out once a set
  const laps = (spots, n, say) => Array.from({ length: spots.length * n }, (_, i) => go(spots[i % spots.length], i ? {} : { say }));
  const people = [
    {
      id: "ada", name: "Ada Cogsworth", role: "Inventor", home: "house1",
      look: { coat: "#3f6e8c", trim: "#d9a441", skin: "#f0c9a0", hair: "#5a2e1a", hat: "goggles" },
      sched: [
        S("07:15", [go("bakery", { stay: 12, say: "One cog-shaped bun, please" }), go("workshop")], "Breakfast, then the workshop"),
        S("11:00", [{ act: "boom" }, { wait: 2 }, go("yard", { stay: 18, say: "*cough* Nearly had it!" }), go("workshop")], "Testing the steam engine"),
        S("12:00", [go("benchN", { stay: 50, say: "Pressure gauges, over sandwiches" }), go("workshop")], "Lunch with Mabel"),
        S("13:00", [go("flight", { stay: 45, say: "Up she goes, my little ornithopter", carry: "ornithopter" }), go("workshop", { carry: null })], "Flying her ornithopter over the square"),
        S("16:20", [{ act: "boom", big: true }, { wait: 2 }, go("yard", { stay: 15, say: "EUREKA! ...wait, no." }), go("workshop")], "Another experiment"),
        S("19:00", [go("tavern")], "Evening at the tavern"),
        S("20:50", [go("rockets", { stay: 38, say: "Stand back, the fuses are only mostly tested" }), go("tavern")], "Letting off rockets at the docks"),
        S("22:30", [go("house1")], "Home to sleep"),
      ],
    },
    {
      id: "barnaby", name: "Barnaby Bunsworth", role: "Baker", home: "house2",
      look: { coat: "#e8e0d0", trim: "#c9a27a", skin: "#e8b48a", hair: "#3b2a1e", hat: "chef" },
      sched: [
        S("05:00", [go("bakery")], "Firing up the ovens"),
        S("07:30", [go("kiosk", { stay: 8, say: "Hot buns for the tea kiosk", carry: "bread", enter: false }), go("bakery", { carry: null })], "Buns for the tea kiosk"),
        S("09:00", [go("sundial", { stay: 6, say: "Shadow says the loaves are due" }), go("bakery")], "Checking the sundial"),
        S("10:00", [go("house1", { stay: 3, say: "Fresh bread!", carry: "bread" }), go("cottageN", { stay: 3, say: "Loaf for the lamplighter" }), go("tavern", { stay: 4, say: "Twelve loaves for the Kettle" }), go("house3", { stay: 3, say: "Fresh bread!" }), go("bakery", { carry: null })], "Delivering bread"),
        S("15:00", [go("market", { stay: 40, say: "Selling the last buns" }), go("bakery")], "Market stall"),
        S("18:00", [go("house2")], "Home for supper"),
        S("18:45", [go("carolW", { stay: 40, say: "God rest ye merry, gentle stokers", carry: "songbook" }), go("house2", { carry: null })], "Carol singing at the winter fir"),
      ],
    },
    {
      id: "pip", name: "Pip Wicklow", role: "Lamplighter", home: "cottageN",
      look: { coat: "#2e3a2e", trim: "#b06a3b", skin: "#f0c9a0", hair: "#c2502a", hat: "cap" },
      sched: [
        S("05:30", [{ lamps: "snuff" }, go("cottageN")], "Snuffing the street lamps"),
        S("07:50", [go("garden", { stay: 45, say: "Water for the cabbages", carry: "can" }), go("cottageN", { carry: null })], "Watering the vegetable patch"),
        S("10:40", [go("glasshouse", { stay: 3, say: "Winter seedlings, snug as toast" }), go("glasshouse"), { wait: 50 }, go("cottageN")], "Tending the glasshouse seedlings"),
        S("13:30", [go("pigeons", { stay: 50, say: "Feeding the pigeons" }), go("clock"), { wait: 40 }, go("cottageN")], "Pigeons, then winding the clock"),
        S("18:40", [{ lamps: "light", carry: "pole" }, go("tavern", { carry: null })], "Lighting the street lamps"),
        S("22:45", [go("cottageN")], "Home to sleep"),
      ],
    },
    {
      id: "odette", name: "Odette Quill", role: "Postmistress", home: "house3",
      look: { coat: "#7a2f3a", trim: "#d9a441", skin: "#c99a74", hair: "#1e1410", hat: "bonnet" },
      sched: [
        S("08:30", [go("post")], "Sorting the morning tubes"),
        S("10:30", [go("house1", { stay: 3, say: "Letter for Miss Cogsworth!", carry: "letter" }), go("clock", { stay: 3, say: "Telegram for the tower" }), go("boiler", { stay: 3, say: "Parcel of rivets" }), go("cottageNE", { stay: 3, say: "Letter for you!" }), go("tavern", { stay: 3, say: "Bills, I'm afraid" }), go("house2", { stay: 3, say: "Letter for you!" }), go("post", { carry: null }), { loop: true }], "Delivering the post"),
        S("12:30", [go("benchS", { stay: 40, say: "A quiet sandwich" }), go("post")], "Lunch on the bench"),
        S("13:30", [go("pigeons", { stay: 22, say: "Crumbs for Pip's pigeons" }), go("post")], "Feeding the pigeons with Pip"),
        S("14:00", [go("cottageN", { stay: 3, say: "Letter for Pip!", carry: "letter" }), go("bakery", { stay: 3, say: "Flour invoice" }), go("workshop", { stay: 3, say: "Strange parcel. It's ticking." }), go("post", { carry: null }), { loop: true }], "Afternoon round"),
        S("16:30", [go("telegraph", { stay: 8, say: "Tapping out the evening telegram" }), go("post")], "Sending the evening telegram"),
        S("17:30", [go("house3")], "Home for the evening"),
        S("18:45", [go("carolE", { stay: 40, say: "Deck the boilers with boughs of holly", carry: "songbook" }), go("house3", { carry: null })], "Carol singing at the winter fir"),
      ],
    },
    {
      id: "mabel", name: "Mabel Steamwright", role: "Boiler engineer", home: "cottageNE",
      look: { coat: "#5a4632", trim: "#c9a54a", skin: "#d9a882", hair: "#7a4a22", hat: "goggles" },
      sched: [
        S("06:00", [go("boiler")], "Opening the pressure valves"),
        S("07:00", [go("coal", { stay: 4, say: "Shovelling coal", carry: "coal" }), go("boiler", { stay: 4, say: "Stoking the boiler", act: "stoke", carry: null, enter: false }), { loop: true }], "Keeping the boiler fed"),
        S("09:45", [go("crane", { stay: 26, say: "Easy does it, mind the Captain's crates", carry: null }), go("boiler", { stay: 4, say: "Stoking the boiler", act: "stoke", enter: false })], "Working the dock crane"),
        S("11:00", [go("coal", { stay: 4, say: "Shovelling coal", carry: "coal" }), go("boiler", { stay: 4, say: "Stoking the boiler", act: "stoke", carry: null, enter: false }), { loop: true }], "Keeping the boiler fed"),
        S("12:00", [go("benchN", { stay: 50, say: "Ada talks gauges again" }), go("boiler")], "Lunch break"),
        S("13:15", [go("coal", { stay: 4, say: "Shovelling coal", carry: "coal" }), go("boiler", { stay: 4, say: "Stoking the boiler", act: "stoke", carry: null, enter: false }), { loop: true }], "Keeping the boiler fed"),
        S("14:30", [go("gaugeshed", { stay: 8, say: "Checking the gauges against the master dial" }), go("boiler", { stay: 4, say: "Stoking the boiler", act: "stoke", enter: false }), { loop: true }], "Calibrating gauges in the shed"),
        S("15:30", [go("pump", { stay: 6, say: "Fresh water for the boiler" }), go("boiler", { stay: 3, say: "Topping up the tank", enter: false })], "Fetching water from the pump"),
        S("15:50", [go("coal", { stay: 4, say: "Shovelling coal", carry: "coal" }), go("boiler", { stay: 4, say: "Stoking the boiler", act: "stoke", carry: null, enter: false }), { loop: true }], "Keeping the boiler fed"),
        S("17:10", [go("watertower", { stay: 10, say: "Letting the tower down into the boiler", act: "tower" }), go("boiler", { stay: 4, say: "Stoking the boiler", act: "stoke", enter: false })], "Opening the water tower valve"),
        S("17:35", [go("coal", { stay: 4, say: "Shovelling coal", carry: "coal" }), go("boiler", { stay: 4, say: "Stoking the boiler", act: "stoke", carry: null, enter: false }), { loop: true }], "Keeping the boiler fed"),
        S("18:00", [go("tavern")], "A pint at the Kettle"),
        S("20:52", [go("rocketview", { stay: 16 }), go("rocketview", { stay: 20, say: "Make the last one a cog, Ada" })], "Watching Ada's rockets"),
        S("21:30", [go("cottageNE")], "Home to sleep"),
      ],
    },
    {
      id: "fergus", name: "Fergus Barrow", role: "Tavern keeper", home: "tavern",
      look: { coat: "#3b5a3a", trim: "#e8e0d0", skin: "#e8b48a", hair: "#b8b0a0", hat: "none", beard: true },
      sched: [
        S("01:00", [{ act: "close" }, go("tavern")], "Closing up and sleeping"),
        S("09:30", [go("bakery", { stay: 6, say: "Morning, Barnaby!" }), go("dock", { stay: 10, say: "Checking the cask delivery", carry: "cask" }), go("caskstore", { stay: 8, say: "Stacking the casks to settle", carry: null }), go("tavern")], "Buying bread and casks"),
        S("14:00", [go("chestnuts", { stay: 75, say: "Hot chestnuts, a penny a bag", carry: "chestnuts" }), go("tavern", { carry: null })], "Roasting chestnuts in the square"),
        S("15:45", [go("noticeboard", { stay: 8, say: "Mutton stew tonight, a penny a bowl", enter: false }), go("tavern")], "Pinning up the menu"),
        S("16:45", [go("tavern"), { act: "open" }, go("crates", { stay: 5, say: "The Rusty Kettle is open!" }), go("tavern")], "Opening the tavern"),
      ],
    },
    {
      id: "tilly", name: "Tilly Fenwick", role: "Tea seller", home: "kiosk",
      look: { coat: "#8a5a7a", trim: "#e8e0d0", skin: "#f0c9a0", hair: "#3a2418", hat: "bonnet" },
      sched: [
        S("07:00", [go("kiosk", { stay: 2, say: "Kettle's on" })], "Opening the tea kiosk"),
        S("07:30", [go("kiosk", { stay: 8, say: "Barnaby's buns, still warm", enter: false })], "Taking in the morning buns"),
        S("10:30", [go("workshop", { stay: 4, say: "Tea for the inventor" }), go("boiler", { stay: 4, say: "Tea for the stokers" }), go("kiosk")], "Tea round"),
        S("12:10", [go("benchN", { stay: 6, say: "Tea for the gauge talkers" }), go("kiosk")], "Tea to the bench"),
        S("14:25", [go("kiosk", { stay: 14, say: "One for the Captain, mind the steam", enter: false })], "Serving the Captain"),
        S("15:30", [go("market", { stay: 30, say: "Hot tea, two pennies" }), go("kiosk")], "Tea in the square"),
        S("18:45", [go("carolS", { stay: 30, say: "Fa la la, and a pot of tea", carry: "songbook" }), go("kiosk", { carry: null })], "Carol singing at the winter fir"),
        S("19:30", [go("tavern", { stay: 40, say: "A pot of tea, Fergus" }), go("kiosk")], "A quiet evening at the Kettle"),
        S("21:30", [go("kiosk")], "Home to sleep"),
      ],
    },
    {
      id: "ignatius", name: "Ignatius Thimble", role: "Clockmaker", home: "clockshop",
      look: { coat: "#4a4036", trim: "#c9a54a", skin: "#e0b890", hair: "#b8b0a0", hat: "cap" },
      sched: [
        S("08:00", [go("clockshop", { stay: 2, say: "Springs and escapements" })], "Opening the clock shop"),
        S("08:50", [go("sundial", { stay: 8, say: "The sun is four minutes slow" }), go("clockshop")], "Checking the sundial against his watch"),
        S("09:30", [go("clock", { stay: 8, say: "Winding the great spring" }), go("clockshop")], "Winding the clocktower"),
        S("11:18", [go("clock", { stay: 40, say: "Up goes the time ball" })], "Hoisting the time ball for noon"),
        S("12:00", [go("kiosk", { stay: 14, say: "Tea, and a moment's quiet", enter: false }), go("clockshop")], "Tea at the kiosk"),
        S("13:00", [go("watchspot", { stay: 22, say: "Your watch is two minutes fast, Captain", carry: "watch" }), go("clockshop", { carry: null })], "Setting Captain Rook's pocket watch"),
        S("14:00", [go("chessE", { stay: 30, say: "Check, Miss Inkwell. Mind your clock" }), go("clockshop")], "A game of chess with Hettie"),
        S("15:00", [go("clock", { stay: 6, say: "Oiling the hands" }), go("clockshop")], "Oiling the clocktower"),
        S("18:30", [go("tavern", { stay: 60, say: "Not a tick out of place" }), go("clockshop")], "An evening at the Kettle"),
        S("21:30", [go("clockshop")], "Home to sleep"),
      ],
    },
    {
      id: "hettie", name: "Hettie Inkwell", role: "Printer", home: "press",
      look: { coat: "#2e2a26", trim: "#8a2420", skin: "#e8b48a", hair: "#6a3a1e", hat: "cap" },
      sched: [
        S("06:00", [go("press", { stay: 2, say: "Ink on the rollers" })], "Running the morning press"),
        S("08:35", [go("post", { stay: 6, say: "Any news on the wire, Miss Quill?", enter: false }), go("press")], "Collecting the overnight wires"),
        S("09:20", [go("fountain", { stay: 50, say: "Gazette! Read all about it!", carry: "papers" }), go("kiosk", { stay: 6, say: "A Gazette for your counter, Miss Fenwick", enter: false }), go("press", { carry: null })], "Selling the Steampunky Gazette"),
        S("14:00", [go("chessW", { stay: 32, say: "Your move, Mr Thimble" }), go("press")], "A game of chess with Ignatius"),
        S("16:20", [go("telegraph", { stay: 25, carry: null, say: "What came down the wire, Odette?" }), go("press")], "Taking down the evening telegram"),
        S("19:15", [go("tavern", { stay: 60, say: "Tomorrow's headline is a secret" }), go("press")], "An evening at the Kettle"),
        S("21:45", [go("press")], "Home to sleep"),
      ],
    },
    {
      id: "crumpet", name: "Crumpet", role: "Bakery cat", home: "bakery",
      look: { cat: true, coat: "#d07a32", trim: "#8a4a1e", skin: "#f3e6c8" },
      sched: [
        S("06:30", [go("catstep", { stay: 50, say: "Purr" }), go("bakery")], "Warming up on the bakery step"),
        S("09:35", [go("dock", { stay: 18, say: "Mrrow? Any fish?" }), go("caskstore", { stay: 10, say: "Purr", enter: false }), go("catbench", { stay: 25, say: "Mrrp" }), go("bakery")], "Following Fergus to the docks for fish scraps"),
        S("12:05", [go("catbench", { stay: 40, say: "Mrrp? Crumbs?" }), go("bakery")], "Begging crumbs from Ada and Mabel"),
        S("13:35", [go("catpigeons", { stay: 30, say: "Chirr chirr" }), go("bakery")], "Watching Pip's pigeons very closely"),
        S("15:05", [go("catmarket", { stay: 35, say: "Purr" }), go("bakery")], "Guarding Barnaby's market stall"),
        S("18:20", [go("tavern")], "Curled up by the Kettle's hearth"),
        S("22:40", [go("bakery")], "Home to the warm ovens"),
      ],
    },
    {
      id: "silas", name: "Silas Sootworth", role: "Chimney sweep", home: "sweephouse",
      look: { coat: "#26221f", trim: "#6a5e54", skin: "#c9a084", hair: "#1e1814", hat: "tophat" },
      sched: [
        S("06:45", [go("bakery", { stay: 8, say: "A bun to wash the soot down" }), go("sweephouse")], "A bun at the bakery"),
        S("08:15", [go("house1", { stay: 10, say: "Sweeping the Cogsworth flue", carry: "brush", act: "sweep", enter: false }), go("bakery", { stay: 12, say: "Oven flues want it most of all", act: "sweep", enter: false }), go("house2", { stay: 8, say: "Sweep, sweep, chimney sweep", act: "sweep", enter: false }), go("house3", { stay: 8, say: "Mind your parlour, Miss Quill", act: "sweep", enter: false }), go("press", { stay: 8, say: "Ink smoke and soot, a fine pair", act: "sweep", enter: false }), go("sweephouse", { carry: null })], "Sweeping the west end chimneys"),
        S("11:50", [go("benchS", { stay: 30, say: "Bread and dripping, black thumbs" }), go("sweephouse")], "Lunch on the bench"),
        S("13:20", [go("cottageN", { stay: 8, say: "A clean flue for the lamplighter", carry: "brush", act: "sweep", enter: false }), go("cottageNE", { stay: 8, say: "Mind the soot, Miss Steamwright", act: "sweep", enter: false }), go("clockshop", { stay: 8, say: "Not a speck on your springs, Mr Thimble", act: "sweep", enter: false }), go("tavern", { stay: 12, say: "Two chimneys at the Kettle, double rate", act: "sweep", enter: false }), go("sweephouse", { carry: null })], "Sweeping the east end chimneys"),
        S("16:30", [go("baths", { stay: 3, say: "A hot soak, and the soot comes off" }), go("baths"), { wait: 35 }, go("sweephouse")], "A soak at the steam baths"),
        S("17:30", [...laps(["iceE", "iceF", "iceG", "iceH"], 4, "Clean as a whistle and twice as quick"), { loop: true }], "Skating on the ice rink with Winifred"),
        S("19:00", [go("tavern", { stay: 90, say: "Shake a sweep's hand for luck" }), go("sweephouse")], "An evening at the Kettle"),
        S("21:30", [go("sweephouse")], "Home to sleep"),
      ],
    },
    {
      id: "winnie", name: "Winifred Lather", role: "Bath attendant", home: "baths",
      look: { coat: "#4f8a8c", trim: "#f3ead8", skin: "#e8b48a", hair: "#8a4a2a", hat: "bonnet" },
      sched: [
        S("06:30", [go("baths", { stay: 2, say: "Water on to heat" })], "Heating the bath water"),
        S("08:10", [go("coal", { stay: 4, say: "A scuttle for the bath boiler", carry: "coal" }), go("baths", { stay: 3, say: "Coal for the copper", carry: null, enter: false }), go("baths")], "Fetching coal for the bath boiler"),
        S("11:20", [go("tavern", { stay: 5, say: "Clean towels for the Kettle, Fergus", carry: "towels", enter: false }), go("kiosk", { stay: 5, say: "Tea towels, Miss Fenwick, fresh and warm", enter: false }), go("baths", { carry: null })], "Taking clean towels round"),
        S("12:40", [go("dock", { stay: 25, say: "Sea air after all that steam" }), go("baths")], "Lunch on the docks"),
        S("16:25", [go("baths", { stay: 10, say: "Hot water's ready, Mr Sootworth", carry: "towels", enter: false }), go("baths", { carry: null })], "Waiting on Silas with a warm towel"),
        S("17:20", [...laps(["iceA", "iceB", "iceC", "iceD"], 3, "Best use of bathwater yet, Mr Sootworth"), { loop: true }], "Skating on the ice rink with Silas"),
        S("19:40", [go("tavern", { stay: 70, say: "Steam all day, and a cold cider at night" }), go("baths")], "An evening at the Kettle"),
        S("21:50", [go("baths")], "Home to sleep"),
      ],
    },
    {
      id: "clementine", name: "Clementine Reed", role: "Organ grinder", home: "tavern",
      look: { coat: "#c2902e", trim: "#7a2f3a", skin: "#c99a74", hair: "#2a1a14", hat: "bowler" },
      sched: [
        S("08:10", [go("bakery", { stay: 8, say: "A bun for a song, Mr Bunsworth?" }), go("tavern")], "A bun at the bakery"),
        S("10:05", [go("organdock", { stay: 60, say: "A welcome tune for the Captain", carry: "organ" }), go("tavern", { carry: null })], "Playing the airship in at the docks"),
        S("12:40", [go("organsquare", { stay: 65, say: "A waltz for the flying machine", carry: "organ" }), go("tavern", { carry: null })], "Playing waltzes in the square"),
        S("15:00", [go("organsquare", { stay: 55, say: "Buy a bun and I'll play it twice", carry: "organ" }), go("tavern", { carry: null })], "Drumming up trade for the market stall"),
        S("17:00", [go("organdoor", { stay: 75, say: "Come in, come in, the Kettle's on", carry: "organ" }), go("tavern", { carry: null })], "Playing outside The Rusty Kettle"),
        S("22:15", [go("tavern")], "Asleep in the room above the Kettle"),
      ],
    },
    {
      id: "rook", name: "Captain Rook", role: "Airship captain", home: "airship",
      look: { coat: "#2b3550", trim: "#d9a441", skin: "#c99a74", hair: "#2a2a2a", hat: "tophat", beard: true },
      sched: [
        S("00:00", [go("airship")], "Away on the airship"),
        S("10:10", [go("dock", { stay: 6, say: "Ahoy, Steampunky!" }), go("dockoffice", { stay: 8, say: "Signing the harbour book" }), go("post", { stay: 10, say: "Air mail, three sacks", carry: "sack" }), go("tavern", { carry: null })], "Unloading the air mail"),
        S("13:00", [go("fountain", { stay: 30, say: "Two minutes fast, Mr Thimble? Never" }), go("clock", { stay: 4, say: "Setting my pocket watch" }), go("tavern")], "A stroll around town"),
        S("14:20", [go("kiosk", { stay: 18, say: "Strong tea, two sugars, Miss Fenwick", enter: false }), go("tavern")], "Tea at the Fenwick kiosk"),
        S("15:20", [go("airship")], "Back aboard the airship"),
      ],
    },
  ];
  for (const p of people) {
    p.inside = p.home;
    const t = placeTile(p.home);
    p.x = t[0] + 0.5; p.y = t[1] + 0.5;
    p.path = null; p.wait = 0; p.si = 0; p.entry = -1; p.say = ""; p.bubble = null; p.carry = null; p.face = 1; p.step = 0;
  }

  // ---------------------------------------------------------------- world state
  const state = { walls: false, mouse: null, min: 7 * 60 + 40, speed: 1, stoke: 0, tower: 0, tavernOpen: false, followId: null, hoverId: null, selId: null, lastHour: -1 };
  const particles = [];
  const floaters = []; // world-anchored text bubbles (BOOM!, bell)

  function entryIndex(p, m) {
    let idx = p.sched.length - 1;
    for (let i = 0; i < p.sched.length; i++) if (p.sched[i].at <= m) idx = i;
    return idx;
  }
  function expand(steps) {
    const out = [];
    for (const s of steps) {
      if (s.lamps) {
        const order = s.lamps === "light" ? lamps : [...lamps].reverse();
        order.forEach((l, i) => out.push({ go: l.stand, lamp: l, act: s.lamps, stay: 2, say: s.lamps === "light" ? "Let there be light" : "Lamp out", carry: i === 0 ? (s.carry === undefined ? "pole" : s.carry) : undefined, enter: false }));
      } else out.push(s);
    }
    return out;
  }
  function startEntry(p, idx) {
    p.entry = idx;
    p.plan = expand(p.sched[idx].steps);
    p.si = 0; p.path = null; p.wait = 0;
    p.doing = p.sched[idx].label;
  }
  function exitBuilding(p) {
    if (!p.inside) return;
    const t = placeTile(p.inside);
    p.x = t[0] + 0.5; p.y = t[1] + 0.5;
    p.inside = null;
  }
  function say(p, text) { if (text) p.bubble = { text, t: performance.now() }; }

  function act(p, s) {
    if (s.act === "light" && s.lamp) s.lamp.lit = true;
    if (s.act === "snuff" && s.lamp) s.lamp.lit = false;
    if (s.act === "stoke") { state.stoke = 1; puff(byId.boiler.chimneys.find((c) => c.big), 14, "#cfcac0"); }
    if (s.act === "open") state.tavernOpen = true;
    if (s.act === "close") state.tavernOpen = false;
    if (s.act === "boom") boom(s.big);
    if (s.act === "sweep" && byId[s.go]) byId[s.go].chimneys.forEach((c) => puff(c, 9, "#2a2624", 1.4));
    if (s.act === "tower") { state.tower = 1; const w = props.find((q) => q.kind === "watertower"); puff({ x: w.x + 0.5, y: w.y + 0.5, z: 66 }, 10, "#e4e0d8"); }
  }

  const onIce = (p) => isRink(Math.floor(p.x), Math.floor(p.y));

  function updatePerson(p, dt) {
    const m = state.min % 1440;
    const idx = entryIndex(p, m);
    if (idx !== p.entry) startEntry(p, idx);
    let budget = dt;
    for (let guard = 0; guard < 8 && budget > 0; guard++) {
      if (p.wait > 0) { const used = Math.min(p.wait, budget); p.wait -= used; budget -= used; if (p.wait > 0) return; continue; }
      const s = p.plan[p.si];
      if (!s) return;
      if (s.loop) { p.si = 0; continue; }
      if (s.act && !s.go) { act(p, s); p.si++; continue; }
      if (s.wait) { p.wait = s.wait; p.si++; continue; }
      if (s.go) {
        const target = Array.isArray(s.go) ? s.go : placeTile(s.go);
        if (s.go === "airship" && p.inside === "airship") { p.si++; continue; }
        if (!p.path) {
          if (p.inside && p.inside === s.go) { p.si++; continue; }
          if (p.inside) exitBuilding(p);
          p.path = bfs(Math.floor(p.x), Math.floor(p.y), target[0], target[1]) || [];
          p.going = Array.isArray(s.go) ? "the next lamp" : placeName(s.go);
          if (s.carry !== undefined) p.carry = s.carry;
        }
        // walk
        while (budget > 0 && p.path.length) {
          const [tx, ty] = p.path[0];
          const dx = tx + 0.5 - p.x, dy = ty + 0.5 - p.y, dist = Math.hypot(dx, dy);
          const pace = onIce(p) ? WALK * 1.6 : WALK, stepLen = pace * budget;
          if (dx || dy) p.face = dx - dy >= 0 ? 1 : -1;
          if (dist <= stepLen) { p.x = tx + 0.5; p.y = ty + 0.5; p.path.shift(); budget -= dist / pace; }
          else { p.x += (dx / dist) * stepLen; p.y += (dy / dist) * stepLen; budget = 0; }
          p.step += stepLen * 6;
        }
        if (p.path.length) return;
        // arrived
        p.path = null;
        if (s.act) act(p, s);
        const isBuilding = !Array.isArray(s.go) && (byId[s.go] || s.go === "airship");
        if (s.stay !== undefined || s.enter === false || !isBuilding) {
          p.wait = s.stay || 0;
          if (s.say) { say(p, s.say); p.now = s.say; }
        } else {
          p.inside = s.go;
          p.now = null;
        }
        p.si++;
      }
    }
  }

  // ---------------------------------------------------------------- particles
  function puff(c, n = 1, color = "#d8d4cc", spread = 1) {
    if (!c) return;
    const [sx, sy] = P(c.x, c.y, c.z);
    for (let i = 0; i < n; i++) {
      particles.push({ x: sx + (Math.random() - 0.5) * 3 * spread, y: sy, vx: (Math.random() - 0.3) * 4 * spread + 3, vy: -8 - Math.random() * 6 * spread, r: 1.5 + Math.random() * 1.5 * spread, life: 0, max: 2.2 + Math.random() * 1.6, color });
    }
  }
  let lastBoom = { t: -1e9, big: false };
  function boom(big) {
    lastBoom = { t: performance.now(), big: !!big };
    const c = byId.workshop.chimneys[0];
    const [sx, sy] = P(c.x, c.y, c.z);
    const colors = ["#8a8a8a", "#5c5c5c", "#c9a54a", "#e86a2a", "#9a6abf"];
    for (let i = 0; i < (big ? 70 : 40); i++) {
      const a = Math.random() * Math.PI * 2, sp = 10 + Math.random() * (big ? 34 : 22);
      particles.push({ x: sx, y: sy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 10, r: 2 + Math.random() * 3, life: 0, max: 1.2 + Math.random() * 1.8, color: colors[i % colors.length], drag: true });
    }
    floaters.push({ x: sx, y: sy - 18, text: big ? "KA-BOOM!" : "BOOM!", t: performance.now(), dur: 2600, boom: true });
  }

  // ---------------------------------------------------------------- time of day
  // light keyframes: minute, darkness alpha, tint
  const LIGHT = [[0, 0.68, "#140c08"], [300, 0.68, "#140c08"], [360, 0.34, "#3a2014"], [420, 0.06, "#c07a3a"], [480, 0, "#ffffff"], [1050, 0, "#ffffff"], [1110, 0.14, "#b0582a"], [1170, 0.42, "#2e160c"], [1260, 0.68, "#140c08"], [1440, 0.68, "#140c08"]];
  const SKY = [[0, "#0e0906", "#21150c"], [300, "#0e0906", "#21150c"], [360, "#2e1a10", "#8a4a24"], [420, "#6a4a2e", "#c08a52"], [540, "#8a6a46", "#d2b07c"], [1020, "#8a6a46", "#d2b07c"], [1110, "#5a321c", "#c06a30"], [1170, "#2e1a10", "#6a3418"], [1260, "#0e0906", "#21150c"], [1440, "#0e0906", "#21150c"]];
  function sample(keys, m) {
    for (let i = 0; i < keys.length - 1; i++) {
      if (m >= keys[i][0] && m <= keys[i + 1][0]) {
        const t = (m - keys[i][0]) / (keys[i + 1][0] - keys[i][0] || 1);
        return keys[i].slice(1).map((v, j) => (typeof v === "number" ? lerp(v, keys[i + 1][j + 1], t) : mix(v, keys[i + 1][j + 1], t)));
      }
    }
    return keys[0].slice(1);
  }
  const isNight = (m) => m < 390 || m > 1140;

  // ---------------------------------------------------------------- airship & tram
  function airship(m) {
    const dock = [19.5, 18.5, 76];
    if (m >= 540 && m < 600) { const t = (m - 540) / 60, e = t * t * (3 - 2 * t); return { pos: [lerp(-8, dock[0], e), lerp(6, dock[1], e), lerp(170, dock[2], e)], docked: false, vis: true, dir: 1 }; }
    if (m >= 600 && m < 960) return { pos: dock, docked: true, vis: true, dir: 1 };
    if (m >= 960 && m < 1030) { const t = (m - 960) / 70, e = t * t; return { pos: [lerp(dock[0], 34, e), lerp(dock[1], 4, e), lerp(dock[2], 190, e)], docked: false, vis: true, dir: 1 }; }
    return { vis: false };
  }
  const tram = { x: 2.5, dir: 1, wait: 0 };
  const STOPS = [2.5, 11.5, 19.5];
  function updateTram(dt) {
    const m = state.min % 1440;
    const running = m >= 360 && m < 1380;
    if (!running) { tram.x = Math.max(2.5, tram.x - dt * 0.6); return; }
    if (tram.wait > 0) { tram.wait -= dt; return; }
    const prev = tram.x;
    tram.x += tram.dir * dt * 0.6;
    for (const s of STOPS) {
      if ((prev - s) * (tram.x - s) <= 0 && prev !== s) { tram.x = s; tram.wait = 6; if (s === STOPS[0] || s === STOPS[STOPS.length - 1]) tram.dir = s === STOPS[0] ? 1 : -1; break; }
    }
    if (Math.random() < dt * 0.8) puff({ x: tram.x + 0.4 * tram.dir, y: 14.5, z: 26 }, 1, "#bdb6aa", 0.6);
  }

  // ---------------------------------------------------------------- drawing: ground (cached)
  function tile(c, x, y, fill, edge) {
    poly(c, [P(x, y), P(x + 1, y), P(x + 1, y + 1), P(x, y + 1)], fill, edge);
  }
  // brass street grates; some of them vent steam
  const grates = [];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (isStreet(x, y) && y !== 14 && hash(x * 5, y * 3) > 0.9) grates.push({ x: x + 0.5, y: y + 0.5 });

  // overhead copper pipes on iron stilts, cut into unit pieces so they depth-sort correctly
  const PIPE_Z = 30;
  const pipeRuns = [[[16.4, 6.04], [5.7, 6.04]], [[15.04, 6.04], [15.04, 13.6]], [[7.04, 6.04], [7.04, 7.6]]];
  const pipePieces = [];
  pipeRuns.forEach(([[ax, ay], [bx, by]], run) => {
    const len = Math.hypot(bx - ax, by - ay), n = Math.ceil(len);
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 1) / n;
      const p0 = [lerp(ax, bx, t0), lerp(ay, by, t0)], p1 = [lerp(ax, bx, t1), lerp(ay, by, t1)];
      pipePieces.push({ p0, p1, support: i % 3 === 1, drop: run > 0 && i === n - 1,
        x0: Math.min(p0[0], p1[0]) - 0.04, x1: Math.max(p0[0], p1[0]) + 0.04, y0: Math.min(p0[1], p1[1]) - 0.04, y1: Math.max(p0[1], p1[1]) + 0.04 });
    }
  });
  function drawPipe(q) {
    const a = P(q.p0[0], q.p0[1], PIPE_Z), b = P(q.p1[0], q.p1[1], PIPE_Z);
    if (q.support) {
      const mx = (q.p0[0] + q.p1[0]) / 2, my = (q.p0[1] + q.p1[1]) / 2, g = P(mx, my, 0), tp = P(mx, my, PIPE_Z);
      ctx.fillStyle = "#2e2a26"; ctx.fillRect(Math.round(g[0]) - 1, Math.round(tp[1]), 2, Math.round(g[1] - tp[1]));
      ctx.fillStyle = "#c9a54a"; ctx.fillRect(Math.round(g[0]) - 2, Math.round(g[1]) - 1, 4, 1);
    }
    ctx.lineCap = "round";
    for (const [lw, col, dy] of [[5, "#2a1a10", 0], [3, "#a8602e", 0], [1, "#e0a060", -1]]) { ctx.lineWidth = lw; ctx.strokeStyle = col; ctx.beginPath(); ctx.moveTo(a[0], a[1] + dy); ctx.lineTo(b[0], b[1] + dy); ctx.stroke(); }
    ctx.lineWidth = 1; ctx.lineCap = "butt";
    ctx.fillStyle = "#c9a54a"; ctx.fillRect(Math.round(a[0]) - 1, Math.round(a[1]) - 3, 3, 6);
    if (q.drop) { const g = P(q.p1[0], q.p1[1], 0); ctx.fillStyle = "#2a1a10"; ctx.fillRect(Math.round(b[0]) - 2, Math.round(b[1]), 5, Math.round(g[1] - b[1])); ctx.fillStyle = "#a8602e"; ctx.fillRect(Math.round(b[0]) - 1, Math.round(b[1]), 3, Math.round(g[1] - b[1])); ctx.fillStyle = "#c9a54a"; ctx.fillRect(Math.round(g[0]) - 3, Math.round(g[1]) - 2, 7, 2); }
  }

  // an iso-projected gear outline on the ground (tile coordinates)
  function groundGear(c, gx, gy, r, teeth, fill, stroke) {
    c.beginPath();
    for (let i = 0; i <= teeth * 4; i++) {
      const a = ((i + 0.5) / (teeth * 4)) * Math.PI * 2, rr = i % 4 < 2 ? r : r * 0.8;
      const [px, py] = P(gx + Math.cos(a) * rr, gy + Math.sin(a) * rr);
      i ? c.lineTo(px, py) : c.moveTo(px, py);
    }
    c.closePath(); c.fillStyle = fill; c.fill(); c.strokeStyle = stroke; c.stroke();
  }

  function drawGround() {
    const c = ground.getContext("2d");
    c.clearRect(0, 0, BW, BH);
    // the town sits on a riveted iron plinth
    const D = 24;
    poly(c, [P(0, N), P(N, N), P(N, N, -D), P(0, N, -D)], "#3b2e22");
    poly(c, [P(N, 0), P(N, N), P(N, N, -D), P(N, 0, -D)], "#2a2018");
    for (const [a0, a1] of [[P(0, N), P(N, N)], [P(N, 0), P(N, N)]]) {
      // brass band under the rim and a lower band
      for (const dz of [1, D - 3]) {
        poly(c, [[a0[0], a0[1] + dz], [a1[0], a1[1] + dz], [a1[0], a1[1] + dz + 2], [a0[0], a0[1] + dz + 2]], dz === 1 ? "#b8893a" : "#7a5a26");
      }
      // rivets and plate seams
      for (let k = 0; k <= N * 2; k++) {
        const t = k / (N * 2), x = lerp(a0[0], a1[0], t), y = lerp(a0[1], a1[1], t);
        c.fillStyle = "#c9a54a"; c.fillRect(Math.round(x), Math.round(y + 6), 1, 1); c.fillRect(Math.round(x), Math.round(y + D - 6), 1, 1);
        if (k % 4 === 0) { c.fillStyle = "rgba(0,0,0,0.35)"; c.fillRect(Math.round(x), Math.round(y + 3), 1, D - 6); }
      }
    }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const r = hash(x, y);
      let fill;
      if (isStreet(x, y)) fill = mix("#5e5850", "#6c655a", r);
      else if (isPlaza(x, y)) fill = (x + y) % 2 ? mix("#8a7a62", "#94846a", r) : mix("#7a6c56", "#857660", r);
      else if (isDock(x, y)) fill = mix("#5e4430", "#6b4e36", r);
      else fill = mix("#4f3e2c", "#5c4934", r);
      tile(c, x, y, fill, "rgba(0,0,0,0.14)");
      const [cx, cy] = P(x + 0.5, y + 0.5);
      if (isStreet(x, y) || isPlaza(x, y)) {
        for (let k = 0; k < 6; k++) {
          const a = hash(x * 7 + k, y * 13 + k), b = hash(y * 5 + k, x * 11 + k);
          c.fillStyle = k % 2 ? "rgba(255,230,190,0.08)" : "rgba(0,0,0,0.16)";
          c.fillRect(Math.round(cx + (a - 0.5) * 18), Math.round(cy + (b - 0.5) * 8), 2, 1);
        }
      } else if (isDock(x, y)) {
        c.strokeStyle = "rgba(0,0,0,0.3)";
        for (let k = 1; k < 4; k++) { const [a1, b1] = P(x + k / 4, y), [a2, b2] = P(x + k / 4, y + 1); c.beginPath(); c.moveTo(a1, b1); c.lineTo(a2, b2); c.stroke(); }
        c.fillStyle = "#3a3a3f"; c.fillRect(Math.round(cx - 6), Math.round(cy - 1), 1, 1); c.fillRect(Math.round(cx + 6), Math.round(cy + 1), 1, 1);
      } else {
        // cinders, rust flakes and the odd tuft of soot-grey moss
        for (let k = 0; k < 5; k++) {
          const a = hash(x * 3 + k, y * 17 + k), b = hash(y * 3 + k, x * 19 + k);
          c.fillStyle = ["rgba(20,14,10,0.45)", "rgba(150,80,40,0.45)", "rgba(120,110,70,0.45)", "rgba(200,170,120,0.18)", "rgba(20,14,10,0.3)"][k];
          c.fillRect(Math.round(cx + (a - 0.5) * 22), Math.round(cy + (b - 0.5) * 9), k === 2 ? 1 : 2, k === 2 ? 2 : 1);
        }
      }
    }
    // the ice rink: bathwater frozen inside a low timber kerb, scored by skates
    {
      const { x: rx, y: ry, w: rw, d: rd } = RINK, e = 0.1;
      poly(c, [P(rx - e, ry), P(rx + rw + e, ry), P(rx + rw + e, ry + rd + e), P(rx - e, ry + rd + e)], "#6b4a2a", "#2a1a10");
      poly(c, [P(rx + e, ry + e), P(rx + rw - e, ry + e), P(rx + rw - e, ry + rd - e), P(rx + e, ry + rd - e)], "#a9c6cc", "#e4eeee");
      for (let y = ry; y < ry + rd; y++) for (let x = rx; x < rx + rw; x++) for (let k = 0; k < 4; k++) {
        const [px, py] = P(x + 0.2 + hash(x * 7 + k, y * 5) * 0.6, y + 0.2 + hash(y * 9 + k, x * 3) * 0.6);
        c.fillStyle = k % 2 ? "#c6dcde" : "#93b3bc"; c.fillRect(Math.round(px), Math.round(py), k < 2 ? 4 : 2, 1);
      }
      // the two worn loops the skaters keep to
      c.lineWidth = 1;
      for (const [o, col] of [[0.5, "#dcebea"], [0.62, "#8fb0ba"], [1.5, "#dcebea"], [1.62, "#8fb0ba"]]) {
        poly(c, [P(rx + o, ry + o), P(rx + rw - o, ry + o), P(rx + rw - o, ry + rd - o), P(rx + o, ry + rd - o)], null, col);
      }
    }
    // brass gear mosaic in the square
    groundGear(c, 11.5, 10.5, 3.2, 14, "#a8803a", "#4a3212");
    const ring = (r, fill) => { c.beginPath(); for (let i = 0; i <= 48; i++) { const a = (i / 48) * Math.PI * 2, [px, py] = P(11.5 + Math.cos(a) * r, 10.5 + Math.sin(a) * r); i ? c.lineTo(px, py) : c.moveTo(px, py); } c.closePath(); c.fillStyle = fill; c.fill(); c.strokeStyle = "#4a3212"; c.stroke(); };
    ring(2.25, "#7d6e58");
    for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; poly(c, [P(11.5 + Math.cos(a - 0.12) * 0.9, 10.5 + Math.sin(a - 0.12) * 0.9), P(11.5 + Math.cos(a - 0.05) * 2.25, 10.5 + Math.sin(a - 0.05) * 2.25), P(11.5 + Math.cos(a + 0.05) * 2.25, 10.5 + Math.sin(a + 0.05) * 2.25), P(11.5 + Math.cos(a + 0.12) * 0.9, 10.5 + Math.sin(a + 0.12) * 0.9)], "#a8803a", "#4a3212"); }
    ring(0.95, "#a8803a");
    // street grates
    for (const g of grates) {
      poly(c, [P(g.x - 0.22, g.y - 0.22), P(g.x + 0.22, g.y - 0.22), P(g.x + 0.22, g.y + 0.22), P(g.x - 0.22, g.y + 0.22)], "#2a221a", "#b8893a");
      for (const o of [-0.1, 0, 0.1]) { const [a1, b1] = P(g.x + o, g.y - 0.2), [a2, b2] = P(g.x + o, g.y + 0.2); c.strokeStyle = "#8a6a2a"; c.beginPath(); c.moveTo(a1, b1); c.lineTo(a2, b2); c.stroke(); }
    }
    // tram rails along y = 14
    for (let x = 0; x < N; x++) {
      for (const s of [0.15, 0.55, 0.85]) { const [a, b] = P(x + s, 14.25), [a2, b2] = P(x + s, 14.75); c.strokeStyle = "#3a2c20"; c.beginPath(); c.moveTo(a, b); c.lineTo(a2, b2); c.stroke(); }
    }
    for (const r of [14.32, 14.68]) { const [a, b] = P(0, r), [a2, b2] = P(N, r); c.strokeStyle = "#a89a84"; c.beginPath(); c.moveTo(a, b); c.lineTo(a2, b2); c.stroke(); }
  }


  // ---------------------------------------------------------------- drawing: shapes
  function box(x, y, z, w, d, h, color, o = {}) {
    const top = z + h;
    poly(ctx, [P(x, y + d, z), P(x + w, y + d, z), P(x + w, y + d, top), P(x, y + d, top)], o.left || color, OUTLINE);
    poly(ctx, [P(x + w, y, z), P(x + w, y + d, z), P(x + w, y + d, top), P(x + w, y, top)], o.right || shade(color, 0.72), OUTLINE);
    if (!o.noTop) poly(ctx, [P(x, y, top), P(x + w, y, top), P(x + w, y + d, top), P(x, y + d, top)], o.top || shade(color, 1.15), OUTLINE);
  }
  // quad on a face: face 'y' uses u along x, face 'x' uses v along y
  function faceQuad(b, face, a, z, wd, ht, fill, stroke) {
    if (face === "y") poly(ctx, [P(b.x + a - wd / 2, b.y + b.d, z), P(b.x + a + wd / 2, b.y + b.d, z), P(b.x + a + wd / 2, b.y + b.d, z + ht), P(b.x + a - wd / 2, b.y + b.d, z + ht)], fill, stroke);
    else poly(ctx, [P(b.x + b.w, b.y + a - wd / 2, z), P(b.x + b.w, b.y + a + wd / 2, z), P(b.x + b.w, b.y + a + wd / 2, z + ht), P(b.x + b.w, b.y + a - wd / 2, z + ht)], fill, stroke);
  }
  function gear(cx, cy, r, teeth, ang, color) {
    ctx.beginPath();
    for (let i = 0; i < teeth * 2; i++) {
      const a0 = ang + (i / (teeth * 2)) * Math.PI * 2, a1 = ang + ((i + 1) / (teeth * 2)) * Math.PI * 2;
      const rr = i % 2 ? r * 0.78 : r;
      ctx.lineTo(cx + Math.cos(a0) * rr, cy + Math.sin(a0) * rr);
      ctx.lineTo(cx + Math.cos(a1) * rr, cy + Math.sin(a1) * rr);
    }
    ctx.closePath();
    ctx.fillStyle = color; ctx.fill(); ctx.strokeStyle = OUTLINE; ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, r * 0.32, 0, Math.PI * 2); ctx.fillStyle = shade(color.startsWith("#") ? color : "#c9a54a", 0.5); ctx.fill();
    for (let k = 0; k < 4; k++) { const a = ang + k * Math.PI / 2; ctx.strokeStyle = shade("#c9a54a", 0.7); ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * r * 0.32, cy + Math.sin(a) * r * 0.32); ctx.lineTo(cx + Math.cos(a) * r * 0.7, cy + Math.sin(a) * r * 0.7); ctx.stroke(); }
  }

  const lights = []; // filled each frame: {x, y, r, color}
  // people asleep (23:30 to 05:00) keep their windows dark
  const asleep = (m) => m >= 1410 || m < 300;
  function windowColor(b, night, m) {
    if (b.id === "tavern") return state.tavernOpen ? "#ffcf6a" : night ? "#1c2230" : "#5d7a8c";
    if (b.occ > 0 && (b.id === "workshop" || (night && !asleep(m)))) return "#ffd27a";
    return night ? "#1c2230" : "#5d7a8c";
  }
  function drawBuilding(b, m, t) {
    const night = isNight(m);
    const { x, y, w, d, h } = b;
    // foundation
    box(x - 0.05, y - 0.05, 0, w + 0.1, d + 0.1, 3, "#5a5248");
    box(x, y, 3, w, d, h - 3, b.wall, { noTop: b.roof.type !== "flat" });
    // brick courses
    ctx.strokeStyle = "rgba(0,0,0,0.12)";
    for (let z = 8; z < h; z += 6) {
      let [a, c] = [P(x, y + d, z), P(x + w, y + d, z)]; ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...c); ctx.stroke();
      [a, c] = [P(x + w, y, z), P(x + w, y + d, z)]; ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...c); ctx.stroke();
    }
    // riveted iron plating seams
    if (b.plates) {
      for (const face of ["y", "x"]) {
        const len = face === "y" ? w : d;
        for (let a = 1; a < len; a += 1) faceQuad(b, face, a, 3, 0.03, h - 3, "rgba(0,0,0,0.28)");
        for (let a = 0.08; a < len; a += 1) for (let z = 7; z < h - 2; z += 6) faceQuad(b, face, a + 0.84, z, 0.05, 1, "rgba(232,200,112,0.55)");
      }
    }
    // brass bands with rivets at the base and the eaves
    for (const z of [3, h - 3]) {
      for (const face of ["y", "x"]) {
        const len = face === "y" ? w : d;
        faceQuad(b, face, len / 2, z, len, 2, face === "y" ? "#b8893a" : "#8a6a2a");
        for (let a = 0.17; a < len; a += 0.33) faceQuad(b, face, a, z + 0.5, 0.05, 1, "#f0d890");
      }
    }
    // windows
    const wc = windowColor(b, night, m);
    const lit = wc === "#ffd27a" || wc === "#ffcf6a";
    const rows = b.windows === "tower" ? [14, 30, 46] : h > 26 ? [9, 20] : [9];
    const doorA = b.door.face === "y" ? b.door.u : b.door.v;
    for (const face of b.glass ? [] : ["y", "x"]) {
      const len = face === "y" ? w : d;
      for (let a = 0.5; a < len; a += 1) {
        for (const z of rows) {
          if (face === b.door.face && Math.abs(a - doorA) < 0.6 && z < 16) continue;
          if (b.gear && face === b.gear.face && Math.abs(a - (face === "y" ? b.gear.u : b.gear.v)) < 0.9 && Math.abs(z + 3 - b.gear.z) < b.gear.r + 4) continue;
          if (b.pipe && face === "x" && Math.abs(a - (d - 0.3)) < 0.4) continue;
          if (b.ports && z === rows[rows.length - 1]) {
            const [qx, qy] = face === "y" ? P(x + a, y + d, z + 3.5) : P(x + w, y + a, z + 3.5);
            ctx.beginPath(); ctx.arc(qx, qy, 3.6, 0, Math.PI * 2); ctx.fillStyle = "#b8893a"; ctx.fill(); ctx.strokeStyle = OUTLINE; ctx.stroke();
            ctx.beginPath(); ctx.arc(qx, qy, 2.4, 0, Math.PI * 2); ctx.fillStyle = wc; ctx.fill();
            ctx.fillStyle = "rgba(255,255,255,0.35)"; ctx.fillRect(Math.round(qx) - 1, Math.round(qy) - 2, 1, 1);
          } else {
            faceQuad(b, face, a, z, 0.38, 7, wc, OUTLINE);
            faceQuad(b, face, a, z + 3.5, 0.38, 0.6, "rgba(0,0,0,0.35)");
            faceQuad(b, face, a, z - 1, 0.48, 1, "#8a6a2a");
            faceQuad(b, face, a, z + 7, 0.44, 1, "#8a6a2a");
          }
          if (lit) { const [lx, ly] = face === "y" ? P(x + a, y + d, z + 4) : P(x + w, y + a, z + 4); lights.push({ x: lx, y: ly, r: 14, c: "255,200,110", a: 0.6 }); }
        }
      }
    }
    // glasshouse: tall panes in iron frames with green seedlings showing through
    if (b.glass) {
      for (const face of ["y", "x"]) {
        const len = face === "y" ? w : d;
        for (let a = 0.25; a < len; a += 0.5) {
          if (face === b.door.face && Math.abs(a - doorA) < 0.5) continue;
          if (b.pipe && face === "x" && Math.abs(a - (d - 0.3)) < 0.3) continue;
          faceQuad(b, face, a, 5, 0.42, h - 9, night ? (lit ? "#c8b070" : "#24323a") : "#7fa8a4");
          const leaf = hash(b.x * 7 + a * 10, face === "y" ? 3 : 5);
          faceQuad(b, face, a, 5, 0.42, 3 + leaf * 3, night ? "#1e3a24" : "#4f8a3a");
          faceQuad(b, face, a - 0.1, 7 + leaf * 3, 0.14, 2, night ? "#264a2c" : "#6aa848");
          faceQuad(b, face, a + 0.12, 5, 0.06, h - 9, "rgba(255,255,255,0.28)");
        }
      }
    }
    // door
    faceQuad(b, b.door.face, doorA, 3, 0.5, 12, b.glass ? "#2e4a3c" : "#3b2618", OUTLINE);
    faceQuad(b, b.door.face, doorA, 13, 0.56, 2, "#c9a54a");
    // striped canvas awning over the front, with iron brackets and a scalloped valance
    if (b.awning) {
      const out = 0.32, zb = h - 1, zf = h - 4, n = 6, fy = y + d;
      for (const u of [0.15, w - 0.15]) { ctx.strokeStyle = "#2a1a10"; ctx.beginPath(); ctx.moveTo(...P(x + u, fy, zb - 6)); ctx.lineTo(...P(x + u, fy + out, zf)); ctx.stroke(); }
      for (let k = 0; k < n; k++) {
        const u0 = x + 0.05 + ((w - 0.1) * k) / n, u1 = x + 0.05 + ((w - 0.1) * (k + 1)) / n, col = k % 2 ? "#f3e6c8" : "#b8302a";
        poly(ctx, [P(u0, fy, zb), P(u1, fy, zb), P(u1, fy + out, zf), P(u0, fy + out, zf)], col);
        poly(ctx, [P(u0, fy + out, zf), P(u1, fy + out, zf), P((u0 + u1) / 2, fy + out, zf - 2)], shade(k % 2 ? "#f3e6c8" : "#b8302a", 0.8));
      }
      poly(ctx, [P(x + 0.05, fy, zb), P(x + w - 0.05, fy, zb), P(x + w - 0.05, fy + out, zf), P(x + 0.05, fy + out, zf)], null, OUTLINE);
      poly(ctx, [P(x + w - 0.05, fy, zb), P(x + w - 0.05, fy + out, zf), P(x + w - 0.05, fy + out, zf - 2)], "#8a2420", OUTLINE);
    }
    // signs
    if (b.sign) {
      const [sx, sy] = b.door.face === "y" ? P(x + doorA + 0.55, y + d, 17) : P(x + w, y + doorA + 0.55, 17);
      ctx.fillStyle = "#3b2618"; ctx.fillRect(Math.round(sx) - 1, Math.round(sy) - 1, 9, 7);
      ctx.fillStyle = "#c9a54a";
      if (b.sign === "loaf") { ctx.fillRect(sx + 1, sy + 1, 5, 3); ctx.fillStyle = "#e8c890"; ctx.fillRect(sx + 2, sy + 1, 3, 1); }
      if (b.sign === "mug") { ctx.fillRect(sx + 1, sy + 1, 4, 4); ctx.fillRect(sx + 5, sy + 2, 1, 2); ctx.fillStyle = "#f3e6c8"; ctx.fillRect(sx + 1, sy, 4, 1); }
      if (b.sign === "letter") { ctx.fillStyle = "#f3e6c8"; ctx.fillRect(sx + 1, sy + 1, 6, 4); ctx.fillStyle = "#7a2f3a"; ctx.fillRect(sx + 3, sy + 2, 2, 2); }
      if (b.sign === "cask") { ctx.fillStyle = "#8a5a32"; ctx.fillRect(sx + 1, sy, 5, 5); ctx.fillStyle = "#c9a54a"; ctx.fillRect(sx + 1, sy + 1, 5, 1); ctx.fillRect(sx + 1, sy + 3, 5, 1); }
      if (b.sign === "paper") { ctx.fillStyle = "#f3e6c8"; ctx.fillRect(sx + 1, sy, 6, 5); ctx.fillStyle = "#3b2618"; ctx.fillRect(sx + 2, sy + 1, 4, 1); ctx.fillRect(sx + 2, sy + 3, 2, 1); ctx.fillRect(sx + 5, sy + 3, 1, 1); }
      if (b.sign === "brush") { ctx.fillStyle = "#8a6a4a"; ctx.fillRect(sx + 1, sy + 4, 4, 1); ctx.fillStyle = "#1e1a18"; ctx.fillRect(sx + 4, sy, 3, 5); ctx.fillRect(sx + 3, sy + 1, 5, 3); ctx.fillStyle = "#c9a54a"; ctx.fillRect(sx + 3, sy + 4, 1, 1); }
      if (b.sign === "tub") { ctx.fillStyle = "#b06a3b"; ctx.fillRect(sx, sy + 2, 7, 3); ctx.fillStyle = "#e8c890"; ctx.fillRect(sx, sy + 2, 7, 1); ctx.fillStyle = "#c9a54a"; ctx.fillRect(sx + 1, sy + 5, 1, 1); ctx.fillRect(sx + 5, sy + 5, 1, 1); ctx.fillStyle = "#f3e6c8"; ctx.fillRect(sx + 2, sy, 1, 1); ctx.fillRect(sx + 4, sy - 1, 1, 2); }
      if (b.sign === "gear") { const save = ctx.lineWidth; gear(sx + 3.5, sy + 2.5, 3, 6, t, "#c9a54a"); ctx.lineWidth = save; }
    }
    // roof
    const r = b.roof, rc = r.color, rh = r.h;
    if (r.type === "gable" && r.dir === "x") {
      poly(ctx, [P(x - 0.1, y - 0.1, h), P(x + w + 0.1, y - 0.1, h), P(x + w + 0.1, y + d / 2, h + rh), P(x - 0.1, y + d / 2, h + rh)], shade(rc, 0.85), OUTLINE);
      poly(ctx, [P(x - 0.1, y + d + 0.1, h), P(x + w + 0.1, y + d + 0.1, h), P(x + w + 0.1, y + d / 2, h + rh), P(x - 0.1, y + d / 2, h + rh)], rc, OUTLINE);
      poly(ctx, [P(x + w, y, h), P(x + w, y + d, h), P(x + w, y + d / 2, h + rh)], shade(b.wall, 0.72), OUTLINE);
      for (let k = 1; k < 4; k++) { const z = h + (rh * k) / 4, yy = y + d + 0.1 - ((d / 2 + 0.1) * k) / 4; const [a1, b1] = P(x - 0.1, yy, z), [a2, b2] = P(x + w + 0.1, yy, z); ctx.strokeStyle = "rgba(0,0,0,0.18)"; ctx.beginPath(); ctx.moveTo(a1, b1); ctx.lineTo(a2, b2); ctx.stroke(); }
    } else if (r.type === "gable") {
      poly(ctx, [P(x - 0.1, y - 0.1, h), P(x - 0.1, y + d + 0.1, h), P(x + w / 2, y + d + 0.1, h + rh), P(x + w / 2, y - 0.1, h + rh)], shade(rc, 0.85), OUTLINE);
      poly(ctx, [P(x + w + 0.1, y - 0.1, h), P(x + w + 0.1, y + d + 0.1, h), P(x + w / 2, y + d + 0.1, h + rh), P(x + w / 2, y - 0.1, h + rh)], shade(rc, 0.75), OUTLINE);
      poly(ctx, [P(x, y + d, h), P(x + w, y + d, h), P(x + w / 2, y + d, h + rh)], b.wall, OUTLINE);
      for (let k = 1; k < 4; k++) { const z = h + (rh * k) / 4, xx = x + w + 0.1 - ((w / 2 + 0.1) * k) / 4; const [a1, b1] = P(xx, y - 0.1, z), [a2, b2] = P(xx, y + d + 0.1, z); ctx.strokeStyle = "rgba(0,0,0,0.18)"; ctx.beginPath(); ctx.moveTo(a1, b1); ctx.lineTo(a2, b2); ctx.stroke(); }
    } else if (r.type === "spire") {
      // clock stage
      box(x - 0.1, y - 0.1, h, w + 0.2, d + 0.2, 3, "#6b604f");
      const apex = P(x + w / 2, y + d / 2, h + 3 + rh);
      poly(ctx, [P(x, y + d, h + 3), P(x + w, y + d, h + 3), apex], rc, OUTLINE);
      poly(ctx, [P(x + w, y, h + 3), P(x + w, y + d, h + 3), apex], shade(rc, 0.75), OUTLINE);
      if (b.timeball) drawTimeBall(Math.round(apex[0]), Math.round(apex[1]), m, night);
      else { ctx.fillStyle = "#c9a54a"; ctx.fillRect(Math.round(apex[0]) - 0.5, Math.round(apex[1]) - 7, 1, 7); }
      // bell swing on the hour
      const minute = m % 60, swing = minute < 2 ? Math.sin(t * 9) * 2 : 0;
      const [bx2, by2] = P(x + w / 2, y + d, h - 10);
      ctx.fillStyle = "#c9a54a"; ctx.fillRect(Math.round(bx2 - 2 + swing), Math.round(by2), 4, 4);
    } else if (r.type === "flat") {
      box(x - 0.05, y - 0.05, h, w + 0.1, d + 0.1, 3, r.color);
    }
    // clock faces
    if (b.clock) {
      for (const face of ["y", "x"]) {
        const [cx, cy] = face === "y" ? P(x + w / 2, y + d, h - 18) : P(x + w, y + d / 2, h - 18);
        ctx.beginPath(); ctx.arc(cx, cy, 8, 0, Math.PI * 2); ctx.fillStyle = "#c9a54a"; ctx.fill();
        ctx.beginPath(); ctx.arc(cx, cy, 6.5, 0, Math.PI * 2); ctx.fillStyle = night ? "#ffe6a0" : "#f3e6c8"; ctx.fill();
        const hr = ((m / 60) % 12) / 12 * Math.PI * 2 - Math.PI / 2, mn = (m % 60) / 60 * Math.PI * 2 - Math.PI / 2;
        ctx.strokeStyle = "#241708"; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(hr) * 3.5, cy + Math.sin(hr) * 3.5); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(mn) * 5.5, cy + Math.sin(mn) * 5.5); ctx.stroke();
        if (night) lights.push({ x: cx, y: cy, r: 16, c: "255,220,140", a: 0.7 });
        gear(cx + 9, cy - 7, 3.5, 7, (m / 3) % (Math.PI * 2), "#c9a54a");
        gear(cx - 9, cy + 6, 3, 6, -(m / 2) % (Math.PI * 2), "#b06a3b");
      }
    }
    // gear on a facade
    if (b.gear) {
      const g = b.gear;
      const [gx, gy] = g.face === "y" ? P(x + g.u, y + d, g.z) : P(x + w, y + g.v, g.z);
      const spin = b.id === "boiler" ? g.speed * (1 + state.stoke * 3) : g.speed * (b.occ > 0 ? 1 : 0.15);
      gear(gx, gy, g.r, g.teeth, t * spin, "#c9a54a");
      gear(gx + g.r * 1.15, gy + g.r * 0.6, g.r * 0.55, Math.round(g.teeth * 0.6), -t * spin * 1.8, "#b06a3b");
    }
    // Fergus's festoon: coloured glass lanterns swagged under the eaves, lit while the tavern is open
    if (b.festoon) {
      const glass = [["#d8402e", "255,110,80"], ["#f0a832", "255,200,100"], ["#4fa860", "120,230,140"]];
      let n = 0;
      for (const face of ["y", "x"]) {
        const len = face === "y" ? w : d;
        const at = (a, z) => (face === "y" ? P(x + a, y + d + 0.1, z) : P(x + w + 0.1, y + d - a, z));
        for (let k = 0; k < len; k++) {
          const pts = [0, 0.25, 0.5, 0.75, 1].map((f) => at(k + f, h - 1 - Math.sin(f * Math.PI) * 3));
          ctx.strokeStyle = "#1e1612"; ctx.beginPath(); pts.forEach((q, i) => (i ? ctx.lineTo(...q) : ctx.moveTo(...q))); ctx.stroke();
          for (const i of [1, 3]) {
            const [col, glow] = glass[n % 3], lx = Math.round(pts[i][0] + Math.sin(t * 1.5 + n) * 0.6), ly = Math.round(pts[i][1]);
            ctx.fillStyle = "#c9a54a"; ctx.fillRect(lx - 1, ly, 3, 1);
            ctx.fillStyle = state.tavernOpen ? shade(col, 1.25) : shade(col, 0.75); ctx.fillRect(lx - 1, ly + 1, 3, 4);
            ctx.fillStyle = state.tavernOpen ? "#fff0c0" : shade(col, 1.2); ctx.fillRect(lx, ly + 2, 1, 2);
            if (state.tavernOpen) lights.push({ x: lx, y: ly + 3, r: 9, c: glow, a: 0.75 });
            n++;
          }
        }
      }
    }
    // pressure gauge
    if (b.gauge) {
      const [gx, gy] = P(x + w, y + 3.5, 14);
      ctx.beginPath(); ctx.arc(gx, gy, 4, 0, Math.PI * 2); ctx.fillStyle = "#f3e6c8"; ctx.fill(); ctx.strokeStyle = "#c9a54a"; ctx.stroke();
      const a = -Math.PI * 0.9 + (0.4 + state.stoke * 0.5 + Math.sin(t * 3) * 0.05) * Math.PI * 1.4;
      ctx.strokeStyle = "#b8302a"; ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx + Math.cos(a) * 3, gy + Math.sin(a) * 3); ctx.stroke();
    }
    // pneumatic tubes on the post office
    if (b.tubes) {
      ctx.lineWidth = 3; ctx.strokeStyle = "#b06a3b";
      const t1 = P(x + w, y + 0.6, 6), t2 = P(x + w, y + 0.6, h + 18), t3 = P(x + w - 1.5, y + 0.6, h + 18);
      ctx.beginPath(); ctx.moveTo(...t1); ctx.lineTo(...t2); ctx.lineTo(...t3); ctx.stroke();
      ctx.lineWidth = 1;
      // capsule zipping up the tube
      const k = (t * 0.6) % 1, [ax, ay] = P(x + w, y + 0.6, 6 + k * (h + 12));
      ctx.fillStyle = "#e8c890"; ctx.fillRect(Math.round(ax) - 1, Math.round(ay) - 2, 3, 4);
    }
    // winch drum on the roof for Odette's post balloon
    if (b.balloon) {
      const a = postBalloonAnchor(b);
      box(a[0] - 0.3, a[1] - 0.25, h + 3, 0.6, 0.5, 2, "#4a4a52");
      const [wx, wy] = P(a[0], a[1] + 0.25, h + 6);
      ctx.beginPath(); ctx.arc(wx, wy, 2.5, 0, Math.PI * 2); ctx.fillStyle = "#c9a54a"; ctx.fill(); ctx.strokeStyle = OUTLINE; ctx.stroke();
      ctx.fillStyle = "#6a4e34"; ctx.fillRect(Math.round(wx) - 1, Math.round(wy) - 1, 2, 2);
    }
    // chimneys
    for (const c of b.chimneys) {
      if (c.big) {
        const s = b.stack;
        box(x + s.u, y + s.v, h - 6, 0.8, 0.8, s.h - h + 6, "#5a3424");
        for (const z of [h + 20, h + 40, s.h - 4]) box(x + s.u - 0.05, y + s.v - 0.05, z, 0.9, 0.9, 3, "#c9a54a");
      } else {
        box(c.x - 0.2, c.y - 0.2, b.h, 0.4, 0.4, c.z - b.h, shade(b.wall, 0.8));
        box(c.x - 0.25, c.y - 0.25, c.z - 2, 0.5, 0.5, 2, "#3a3a3f");
      }
    }
    // copper wall pipe with a valve wheel
    if (b.pipe) {
      const v = d - 0.3, a0 = P(x + w + 0.06, y + v, 3), a1 = P(x + w + 0.06, y + v, h + 3), a2 = P(x + w - 0.3, y + v, h + 3);
      ctx.lineCap = "round";
      for (const [lw, col] of [[4, "#2a1a10"], [2, "#a8602e"]]) { ctx.lineWidth = lw; ctx.strokeStyle = col; ctx.beginPath(); ctx.moveTo(...a0); ctx.lineTo(...a1); ctx.lineTo(...a2); ctx.stroke(); }
      ctx.lineWidth = 1; ctx.lineCap = "butt";
      for (let z = 8; z < h; z += 8) { const [jx, jy] = P(x + w + 0.06, y + v, z); ctx.fillStyle = "#c9a54a"; ctx.fillRect(Math.round(jx) - 2, Math.round(jy), 4, 1); }
      const [vx, vy] = P(x + w + 0.06, y + v, 12);
      ctx.strokeStyle = "#b8302a"; ctx.beginPath(); ctx.arc(vx + 3, vy, 2.5, 0, Math.PI * 2); ctx.stroke();
      const va = t * 0.4; ctx.beginPath(); ctx.moveTo(vx + 3 + Math.cos(va) * 2.5, vy + Math.sin(va) * 2.5); ctx.lineTo(vx + 3 - Math.cos(va) * 2.5, vy - Math.sin(va) * 2.5); ctx.stroke();
    }
    // iron glazing bars down the glass roof
    if (b.glass && r.type === "gable" && r.dir === "x") {
      ctx.strokeStyle = "rgba(40,60,50,0.75)";
      for (let k = 0.5; k < w; k += 0.5) {
        ctx.beginPath(); ctx.moveTo(...P(x + k, y + d + 0.1, h)); ctx.lineTo(...P(x + k, y + d / 2, h + rh)); ctx.stroke();
      }
      ctx.fillStyle = "rgba(255,255,255,0.35)";
      for (let k = 0.75; k < w; k += 1) { const [gx, gy] = P(x + k, y + d * 0.75, h + rh / 2); ctx.fillRect(Math.round(gx), Math.round(gy) - 1, 1, 2); }
    }
    // ridge point used by roof gadgets
    const ridge = (f) => (r.dir === "x" ? [x + w * f, y + d / 2, h + rh] : [x + w / 2, y + d * f, h + rh]);
    if (b.turbine) {
      const [tx, ty] = P(...ridge(0.3)); const hx = Math.round(tx), hy = Math.round(ty - 12);
      ctx.fillStyle = "#3a3632"; ctx.fillRect(hx, Math.round(ty) - 12, 1, 12);
      const spin = t * (2 + (b.occ ? 2 : 0));
      ctx.strokeStyle = "#c9a54a"; ctx.lineWidth = 2;
      for (let k = 0; k < 4; k++) { const a = spin + (k * Math.PI) / 2; ctx.beginPath(); ctx.moveTo(hx + 0.5, hy); ctx.lineTo(hx + 0.5 + Math.cos(a) * 7, hy + Math.sin(a) * 3.5); ctx.stroke(); }
      ctx.lineWidth = 1; ctx.fillStyle = "#b06a3b"; ctx.fillRect(hx - 1, hy - 1, 3, 3);
      ctx.fillStyle = "#8a6a2a"; ctx.fillRect(hx - 6, hy - 1, 4, 2);
    }
    if (b.horn) {
      const [tx, ty] = P(...ridge(0.7)); const hx = Math.round(tx), hy = Math.round(ty);
      ctx.fillStyle = "#8a6a2a"; ctx.fillRect(hx, hy - 7, 2, 7);
      poly(ctx, [[hx + 1, hy - 8], [hx + 9, hy - 13], [hx + 9, hy - 3], [hx + 1, hy - 6]], "#d9a441", OUTLINE);
      ctx.fillStyle = "#5a3a12"; ctx.fillRect(hx + 8, hy - 12, 1, 8);
      if (m % 60 < 1.5 && Math.random() < 0.3) particles.push({ x: hx + 10, y: hy - 8, vx: 10, vy: -6, r: 1.5, life: 0, max: 1.4, color: "#efe8dc" });
    }
    if (b.tesla) {
      const [cx0, cy0] = P(x + 3.7, y + d / 2, h + rh - 4);
      const bx = Math.round(cx0), by = Math.round(cy0);
      ctx.fillStyle = "#3a3632"; ctx.fillRect(bx - 3, by - 2, 7, 3);
      for (let k = 0; k < 7; k++) { ctx.fillStyle = k % 2 ? "#b06a3b" : "#6b3a1e"; ctx.fillRect(bx - 1, by - 4 - k * 2, 3, 2); }
      ctx.fillStyle = "#c9a54a"; ctx.beginPath(); ctx.ellipse(bx + 0.5, by - 18, 5, 2, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#d9d4c8"; ctx.beginPath(); ctx.arc(bx + 0.5, by - 21, 2.5, 0, Math.PI * 2); ctx.fill();
      if (b.occ > 0 && Math.random() < 0.45) {
        ctx.strokeStyle = Math.random() < 0.5 ? "#bfe8ff" : "#ffffff"; ctx.beginPath();
        let lx = bx + 0.5, ly = by - 21; ctx.moveTo(lx, ly);
        const dir = Math.random() * Math.PI * 2;
        for (let k = 0; k < 5; k++) { lx += Math.cos(dir) * 3 + (Math.random() - 0.5) * 5; ly += Math.sin(dir) * 2 + (Math.random() - 0.5) * 5; ctx.lineTo(lx, ly); }
        ctx.stroke();
        lights.push({ x: bx, y: by - 21, r: 20, c: "170,220,255", a: 0.9 });
      }
    }
    // brass signal lantern on the ridge, flashing red through the night for passing airships
    if (b.beacon) {
      const [tx, ty] = P(...ridge(0.3)); const hx = Math.round(tx), hy = Math.round(ty);
      ctx.fillStyle = "#3a3632"; ctx.fillRect(hx, hy - 6, 1, 6);
      ctx.fillStyle = "#8a6a2a"; ctx.fillRect(hx - 3, hy - 7, 7, 2);
      const on = night && Math.floor(t * 1.2) % 2 === 0;
      ctx.fillStyle = "#c9a54a"; ctx.fillRect(hx - 2, hy - 13, 5, 6);
      ctx.fillStyle = on ? "#ff5a3a" : "#7a2a22"; ctx.fillRect(hx - 1, hy - 12, 3, 4);
      ctx.fillStyle = "rgba(255,255,255,0.4)"; ctx.fillRect(hx - 1, hy - 12, 1, 1);
      poly(ctx, [[hx - 3, hy - 13], [hx + 0.5, hy - 17], [hx + 4, hy - 13]], "#b06a3b", OUTLINE);
      ctx.fillStyle = "#c9a54a"; ctx.fillRect(hx, hy - 19, 1, 2);
      if (on) lights.push({ x: hx + 0.5, y: hy - 10, r: 26, c: "255,80,50", a: 0.95 });
    }
    // Ada's brass star telescope on the ridge: parked low by day, sweeping the sky at night
    if (b.scope) {
      const [tx, ty] = P(...ridge(0.6)); const hx = Math.round(tx), hy = Math.round(ty);
      ctx.fillStyle = "#3a3632"; ctx.fillRect(hx - 2, hy - 1, 5, 1); ctx.fillRect(hx, hy - 6, 1, 6);
      ctx.fillStyle = "#8a6a2a"; ctx.fillRect(hx - 1, hy - 7, 3, 2);
      const a = night ? -1.05 + Math.sin(t * 0.25) * 0.35 : -0.32, ca = Math.cos(a), sa = Math.sin(a);
      const px = hx + 0.5, py = hy - 7, e = [px - ca * 4, py - sa * 4], o = [px + ca * 9, py + sa * 9];
      ctx.lineCap = "round";
      for (const [lw, col] of [[4, "#2a1a10"], [2, "#d9a441"]]) { ctx.lineWidth = lw; ctx.strokeStyle = col; ctx.beginPath(); ctx.moveTo(...e); ctx.lineTo(...o); ctx.stroke(); }
      ctx.lineWidth = 1; ctx.lineCap = "butt";
      ctx.fillStyle = "#b06a3b"; ctx.fillRect(Math.round(px + ca * 3) - 1, Math.round(py + sa * 3) - 1, 2, 2);
      ctx.fillStyle = "#3a3632"; ctx.fillRect(Math.round(e[0]) - 1, Math.round(e[1]) - 1, 2, 2);
      ctx.fillStyle = night ? "#cfe8ff" : "#7fa8a4"; ctx.fillRect(Math.round(o[0]), Math.round(o[1]) - 1, 2, 2);
      if (night) lights.push({ x: o[0] + 1, y: o[1], r: 6, c: "190,225,255", a: 0.5 });
    }
    if (b.id === "tavern" && state.tavernOpen) {
      const [lx, ly] = P(x + w, y + doorA + 0.7, 15);
      ctx.fillStyle = "#ffcf6a"; ctx.fillRect(Math.round(lx) - 1, Math.round(ly) - 2, 3, 4);
      lights.push({ x: lx, y: ly, r: 22, c: "255,190,90", a: 0.9 });
    }
  }

  // the dock crane works while Mabel stands at its levers: it hoists a crate from under the
  // airship, swings it round to the stack on the quay and comes back empty for the next one
  const craneBusy = () => { const q = people.find((o) => o.id === "mabel"); return !q.inside && !q.path && q.wait > 0 && Math.floor(q.x) === places.crane[0] && Math.floor(q.y) === places.crane[1]; };
  const crane = { a: Math.PI * 0.75, z: 30 };  // jib angle in tile space, hook height
  function drawCrane(p, m, t) {
    const busy = craneBusy(), X = p.x + 0.5, Y = p.y + 0.5, ship = Math.PI, quay = Math.PI / 2;
    let a = Math.PI * 0.75, z = 30, load = false;
    if (busy) {
      const k = (state.min / 12) % 1, seg = (k0, k1) => { const q = clamp((k - k0) / (k1 - k0), 0, 1); return q * q * (3 - 2 * q); };
      a = lerp(ship, quay, seg(0.2, 0.42) - seg(0.68, 0.9));
      z = 8 + 22 * (seg(0, 0.2) - seg(0.42, 0.56) + seg(0.58, 0.68) - seg(0.9, 1)) + 10 * (seg(0.42, 0.56) - seg(0.58, 0.68));
      load = k < 0.57;
    }
    crane.a = lerp(crane.a, a, 0.2); crane.z = lerp(crane.z, z, 0.2);
    const ux = Math.cos(crane.a), uy = Math.sin(crane.a);
    const at = (r, h) => P(X + ux * r, Y + uy * r, h);
    const line = (q, w, col, lw) => { ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.beginPath(); ctx.moveTo(...q); ctx.lineTo(...w); ctx.stroke(); ctx.lineWidth = 1; };
    // stone footing with a brass turning ring
    box(p.x + 0.12, p.y + 0.12, 0, 0.76, 0.76, 5, "#7a6e60");
    const [rx, ry] = P(X, Y, 6);
    ctx.fillStyle = "#4a3212"; ctx.beginPath(); ctx.ellipse(rx, ry + 1, 9, 4.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#c9a54a"; ctx.beginPath(); ctx.ellipse(rx, ry, 9, 4.5, 0, 0, Math.PI * 2); ctx.fill();
    // upright copper boiler riding opposite the jib as a counterweight
    const boiler = () => {
      const [bx, by] = at(-0.32, 6).map(Math.round);
      ctx.fillStyle = "#2a1a10"; ctx.fillRect(bx - 5, by - 16, 10, 17);
      ctx.fillStyle = "#a8602e"; ctx.fillRect(bx - 4, by - 15, 8, 15);
      ctx.fillStyle = "#e0a060"; ctx.fillRect(bx - 3, by - 15, 2, 15);
      ctx.fillStyle = "#c9a54a"; ctx.fillRect(bx - 5, by - 12, 10, 1); ctx.fillRect(bx - 5, by - 4, 10, 1);
      ctx.fillStyle = "#2e2a26"; ctx.fillRect(bx, by - 23, 3, 8); ctx.fillStyle = "#c9a54a"; ctx.fillRect(bx - 1, by - 24, 5, 1);
      ctx.fillStyle = busy ? "#ff9a40" : "#3a2418"; ctx.fillRect(bx - 1, by - 3, 3, 2);
      if (busy) lights.push({ x: bx, y: by - 2, r: 12, c: "255,150,70", a: 0.6 });
      if (busy && state.speed > 0 && Math.random() < 0.08) particles.push({ x: bx + 1, y: by - 25, vx: 3, vy: -9, r: 1.6, life: 0, max: 2, color: "#d8d4cc" });
    };
    const mast = () => {
      const [bx, by] = P(X, Y, 6), top = P(X, Y, 44), tip = at(1.6, 52), foot = at(0.12, 14);
      ctx.fillStyle = "#1e2a26"; ctx.fillRect(Math.round(bx) - 3, Math.round(top[1]), 6, Math.round(by - top[1]));
      ctx.fillStyle = "#3f6e5e"; ctx.fillRect(Math.round(bx) - 2, Math.round(top[1]), 3, Math.round(by - top[1]));
      // riveted jib: two chords laced together, with a stay back to the mast head
      const lo = [tip[0], tip[1] + 3], hi = [foot[0], foot[1] - 7];
      line(foot, lo, "#1e2a26", 3); line(hi, tip, "#1e2a26", 3);
      for (let i = 0; i < 6; i++) line([lerp(foot[0], lo[0], i / 6), lerp(foot[1], lo[1], i / 6)], [lerp(hi[0], tip[0], (i + 1) / 6), lerp(hi[1], tip[1], (i + 1) / 6)], "#c9a54a", 1);
      line(foot, lo, "#4f8a78", 1); line(hi, tip, "#4f8a78", 1);
      line(top, tip, "#2a2a2e", 1); line(top, at(-0.32, 22), "#2a2a2e", 1);
      gear(bx, by - 10, 5, 8, crane.a * 4, "#c9a54a");
      ctx.fillStyle = "#c9a54a"; ctx.fillRect(Math.round(bx) - 3, Math.round(top[1]) - 1, 6, 2);
      // pulley, cable, hook and crate
      const hook = at(1.6, crane.z), hx = Math.round(hook[0]), hy = Math.round(hook[1]);
      line([hx + 0.5, tip[1] + 2], [hx + 0.5, hy - 8], "#2a2a2e", 1);
      ctx.fillStyle = "#c9a54a"; ctx.fillRect(Math.round(tip[0]) - 2, Math.round(tip[1]) - 1, 5, 4);
      ctx.fillStyle = "#e0c06a"; ctx.fillRect(hx - 1, hy - 9, 3, 2); ctx.fillRect(hx + 1, hy - 7, 1, 2); ctx.fillRect(hx - 1, hy - 5, 2, 1);
      if (load) {
        line([hx + 0.5, hy - 6], [hx - 4, hy], "#2a2a2e", 1); line([hx + 0.5, hy - 6], [hx + 5, hy], "#2a2a2e", 1);
        ctx.fillStyle = "#3a2616"; ctx.fillRect(hx - 5, hy - 1, 11, 9);
        ctx.fillStyle = "#a07848"; ctx.fillRect(hx - 4, hy, 9, 7);
        ctx.fillStyle = "#6e4e2c"; ctx.fillRect(hx - 4, hy + 3, 9, 1); ctx.fillStyle = "#c9a54a"; ctx.fillRect(hx, hy, 1, 7);
      }
      if (isNight(m)) { ctx.fillStyle = "#ffd27a"; ctx.fillRect(Math.round(tip[0]) - 1, Math.round(tip[1]) - 4, 3, 3); lights.push({ x: tip[0], y: tip[1] - 2, r: 18, c: "255,200,110", a: 0.7 }); }
    };
    if (ux + uy > 0) { boiler(); mast(); } else { mast(); boiler(); }
  }

  function drawProp(p, m, t) {
    if (p.kind === "crane") return drawCrane(p, m, t);
    const { x, y } = p;
    const [cx, cy] = P(x + 0.5, y + 0.5);
    if (p.kind === "tree") {
      ctx.fillStyle = "rgba(0,0,0,0.25)"; ctx.beginPath(); ctx.ellipse(cx, cy, 9, 4, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#4a3324"; ctx.fillRect(cx - 1, cy - 12, 3, 12);
      const s = p.s, sway = Math.sin(t * 1.3 + x) * 0.6;
      for (const [dx, dy, r, col] of [[0, -18, 8, "#6b3a22"], [-4, -21, 6, "#8a4a2a"], [4, -22, 6, "#7a4226"], [0, -26, 5, "#a8622e"]]) {
        ctx.beginPath(); ctx.arc(cx + dx * s + sway, cy + dy * s, r * s, 0, Math.PI * 2); ctx.fillStyle = col; ctx.fill();
      }
    } else if (p.kind === "tank") {
      const rx = p.small ? 7 : 10, ht = p.small ? 16 : 26;
      ctx.fillStyle = "rgba(0,0,0,0.3)"; ctx.beginPath(); ctx.ellipse(cx, cy, rx + 2, (rx + 2) / 2, 0, 0, Math.PI * 2); ctx.fill();
      const g = ctx.createLinearGradient(cx - rx, 0, cx + rx, 0);
      g.addColorStop(0, "#d08a4a"); g.addColorStop(0.45, "#a8602e"); g.addColorStop(1, "#5a2e16");
      ctx.fillStyle = g; ctx.fillRect(cx - rx, cy - ht, rx * 2, ht);
      ctx.beginPath(); ctx.ellipse(cx, cy, rx, rx / 2, 0, 0, Math.PI); ctx.fill();
      ctx.fillStyle = "#c08048"; ctx.beginPath(); ctx.ellipse(cx, cy - ht, rx, rx / 2, 0, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = OUTLINE; ctx.stroke();
      for (const z of [4, ht / 2, ht - 3]) { ctx.fillStyle = "#c9a54a"; ctx.fillRect(cx - rx, Math.round(cy - z), rx * 2, 1); for (let k = -rx + 2; k < rx; k += 4) { ctx.fillStyle = "#f0d890"; ctx.fillRect(cx + k, Math.round(cy - z), 1, 1); } }
      ctx.fillStyle = "#3a3632"; ctx.fillRect(cx - 1, cy - ht - 5, 3, 5); ctx.fillStyle = "#c9a54a"; ctx.fillRect(cx - 2, cy - ht - 6, 5, 1);
      if (!p.small) { ctx.beginPath(); ctx.arc(cx + 3, cy - ht / 2 - 4, 3, 0, Math.PI * 2); ctx.fillStyle = "#f3e6c8"; ctx.fill(); ctx.strokeStyle = "#c9a54a"; ctx.stroke(); ctx.strokeStyle = "#b8302a"; const a = -2 + Math.sin(t * 0.7 + x) * 0.6; ctx.beginPath(); ctx.moveTo(cx + 3, cy - ht / 2 - 4); ctx.lineTo(cx + 3 + Math.cos(a) * 2.5, cy - ht / 2 - 4 + Math.sin(a) * 2.5); ctx.stroke(); }
    } else if (p.kind === "cogs") {
      ctx.fillStyle = "rgba(0,0,0,0.3)"; ctx.beginPath(); ctx.ellipse(cx, cy, 12, 5, 0, 0, Math.PI * 2); ctx.fill();
      box(x + 0.3, y + 0.3, 0, 0.4, 0.4, 4, "#5a5248");
      gear(cx - 2, cy - 15, 11, 12, t * 0.25 + x, "#b8893a");
      gear(cx + 9, cy - 7, 6, 8, -t * 0.45 + x, "#a8602e");
    } else if (p.kind === "turbine") {
      ctx.fillStyle = "rgba(0,0,0,0.3)"; ctx.beginPath(); ctx.ellipse(cx, cy, 7, 3, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#2e2a26"; ctx.beginPath(); ctx.moveTo(cx - 4, cy); ctx.lineTo(cx, cy - 34); ctx.lineTo(cx + 4, cy); ctx.stroke();
      for (let z = 8; z < 32; z += 8) { ctx.beginPath(); ctx.moveTo(cx - 4 + z / 8, cy - z); ctx.lineTo(cx + 4 - z / 8, cy - z); ctx.stroke(); }
      const hx = cx, hy = cy - 35, spin = t * 1.6 + x;
      ctx.strokeStyle = "#c9a54a"; ctx.lineWidth = 2;
      for (let k = 0; k < 6; k++) { const a = spin + (k * Math.PI) / 3; ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(hx + Math.cos(a) * 11, hy + Math.sin(a) * 11); ctx.stroke(); }
      ctx.lineWidth = 1; ctx.fillStyle = "#b06a3b"; ctx.beginPath(); ctx.arc(hx, hy, 2.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#8a6a2a"; ctx.fillRect(hx - 1, hy - 1, 7, 2); poly(ctx, [[hx + 6, hy - 4], [hx + 10, hy], [hx + 6, hy + 3]], "#8a6a2a");
    } else if (p.kind === "valve") {
      ctx.fillStyle = "rgba(0,0,0,0.3)"; ctx.beginPath(); ctx.ellipse(cx, cy, 6, 3, 0, 0, Math.PI * 2); ctx.fill();
      ctx.lineCap = "round";
      for (const [lw, col] of [[5, "#2a1a10"], [3, "#a8602e"]]) { ctx.lineWidth = lw; ctx.strokeStyle = col; ctx.beginPath(); ctx.moveTo(cx - 6, cy + 1); ctx.lineTo(cx - 2, cy - 1); ctx.lineTo(cx - 2, cy - 12); ctx.lineTo(cx + 5, cy - 15); ctx.stroke(); }
      ctx.lineWidth = 1; ctx.lineCap = "butt";
      ctx.fillStyle = "#c9a54a"; ctx.fillRect(cx - 4, cy - 8, 5, 2);
      ctx.strokeStyle = "#b8302a"; ctx.beginPath(); ctx.ellipse(cx - 2, cy - 13, 4, 1.6, 0, 0, Math.PI * 2); ctx.stroke();
    } else if (p.kind === "lamp") {
      ctx.fillStyle = "#2a2a2e"; ctx.fillRect(cx - 1, cy - 22, 2, 22); ctx.fillRect(cx - 2, cy - 2, 4, 2);
      ctx.fillStyle = "#c9a54a"; ctx.fillRect(cx - 3, cy - 27, 6, 1); ctx.fillRect(cx - 2, cy - 29, 4, 2);
      ctx.fillStyle = p.lit ? "#ffe08a" : "#4a5058"; ctx.fillRect(cx - 2, cy - 26, 4, 4);
      if (p.lit) lights.push({ x: cx, y: cy - 24, r: 30, c: "255,210,120", a: 1 });
    } else if (p.kind === "fountain") {
      box(x + 0.1, y + 0.1, 0, 0.8, 0.8, 4, "#a8602e");
      box(x + 0.08, y + 0.08, 4, 0.84, 0.84, 1, "#c9a54a");
      poly(ctx, [P(x + 0.2, y + 0.2, 5), P(x + 0.8, y + 0.2, 5), P(x + 0.8, y + 0.8, 5), P(x + 0.2, y + 0.8, 5)], "#4f6e6a");
      ctx.fillStyle = "#c9a54a"; ctx.fillRect(cx - 1, cy - 14, 3, 10);
      gear(cx + 0.5, cy - 14, 3, 6, t * 0.8, "#c9a54a");
      for (let k = 0; k < 6; k++) {
        const ph = (t * 1.5 + k / 6) % 1, a = (k / 6) * Math.PI * 2;
        ctx.fillStyle = "rgba(200,230,255,0.85)";
        ctx.fillRect(Math.round(cx + Math.cos(a) * ph * 6), Math.round(cy - 14 + ph * 8 - Math.sin(ph * Math.PI) * 6 + Math.sin(a) * ph * 2), 1, 1);
      }
    } else if (p.kind === "bench") {
      box(x + 0.2, y + 0.35, 3, 0.6, 0.3, 1.5, "#6b4a2a");
      box(x + 0.2, y + 0.35, 0, 0.08, 0.3, 3, "#2a2a2e"); box(x + 0.72, y + 0.35, 0, 0.08, 0.3, 3, "#2a2a2e");
    } else if (p.kind === "coal") {
      ctx.fillStyle = "#1e1e22";
      ctx.beginPath(); ctx.moveTo(cx - 12, cy + 2); ctx.quadraticCurveTo(cx - 2, cy - 14, cx + 12, cy + 2); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#3a3a40"; for (let k = 0; k < 6; k++) ctx.fillRect(Math.round(cx - 7 + hash(k, 3) * 14), Math.round(cy - 6 + hash(3, k) * 6), 2, 1);
    } else if (p.kind === "crates") {
      box(x + 0.1, y + 0.15, 0, 0.5, 0.5, 8, "#9a7448"); box(x + 0.55, y + 0.45, 0, 0.4, 0.4, 6, "#8a6438"); box(x + 0.2, y + 0.25, 8, 0.35, 0.35, 5, "#a27c4e");
    } else if (p.kind === "barrels") {
      for (const [dx, dy] of [[-4, 0], [3, 1], [0, -2]]) { ctx.fillStyle = "#6b4a2a"; ctx.fillRect(cx + dx - 3, cy + dy - 8, 6, 8); ctx.fillStyle = "#3a3a3f"; ctx.fillRect(cx + dx - 3, cy + dy - 7, 6, 1); ctx.fillRect(cx + dx - 3, cy + dy - 3, 6, 1); }
    } else if (p.kind === "mailbox") {
      ctx.fillStyle = "#2a2a2e"; ctx.fillRect(cx - 1, cy - 8, 2, 8);
      ctx.fillStyle = "#b8302a"; ctx.fillRect(cx - 3, cy - 14, 6, 7); ctx.fillStyle = "#f3e6c8"; ctx.fillRect(cx - 2, cy - 12, 4, 1);
    } else if (p.kind === "coop") {
      // Pip's pigeon coop: a copper-roofed loft on an iron post, with birds that circle by day
      ctx.fillStyle = "rgba(0,0,0,0.3)"; ctx.beginPath(); ctx.ellipse(cx, cy, 8, 4, 0, 0, Math.PI * 2); ctx.fill();
      box(x + 0.44, y + 0.44, 0, 0.12, 0.12, 14, "#2e2a26");
      ctx.fillStyle = "#c9a54a"; ctx.fillRect(Math.round(cx) - 3, Math.round(cy) - 1, 6, 1);
      box(x + 0.18, y + 0.18, 14, 0.64, 0.64, 1, "#6b4a2a");
      box(x + 0.22, y + 0.22, 15, 0.56, 0.56, 10, "#9a7448", { noTop: true });
      for (const a of [0.36, 0.64]) {
        poly(ctx, [P(x + a - 0.07, y + 0.78, 18), P(x + a + 0.07, y + 0.78, 18), P(x + a + 0.07, y + 0.78, 22), P(x + a - 0.07, y + 0.78, 22)], "#2a1a10");
        poly(ctx, [P(x + 0.78, y + a - 0.07, 18), P(x + 0.78, y + a + 0.07, 18), P(x + 0.78, y + a + 0.07, 22), P(x + 0.78, y + a - 0.07, 22)], "#2a1a10");
      }
      const rz = 25, ap = 33;
      poly(ctx, [P(x + 0.14, y + 0.86, rz), P(x + 0.86, y + 0.86, rz), P(x + 0.5, y + 0.5, ap)], "#a8602e", OUTLINE);
      poly(ctx, [P(x + 0.86, y + 0.14, rz), P(x + 0.86, y + 0.86, rz), P(x + 0.5, y + 0.5, ap)], "#7a4220", OUTLINE);
      const [fx, fy] = P(x + 0.5, y + 0.5, ap);
      ctx.fillStyle = "#c9a54a"; ctx.fillRect(Math.round(fx), Math.round(fy) - 4, 1, 4); ctx.fillRect(Math.round(fx) - 1, Math.round(fy) - 5, 3, 1);
      const day = !isNight(m), n = day ? 5 : 2;
      for (let k = 0; k < n; k++) {
        let bx, by, flap;
        if (day && k > 1) {
          const a = t * (0.9 + k * 0.15) + k * 2.1, r = 10 + k * 3;
          bx = fx + Math.cos(a) * r; by = fy - 10 - k * 2 + Math.sin(a) * r * 0.4; flap = Math.floor(t * 8 + k) % 2;
        } else {
          [bx, by] = P(x + 0.78, y + (k ? 0.3 : 0.62), 15); bx += 1; by -= 1; flap = -1;
        }
        ctx.fillStyle = "#8a8c94"; ctx.fillRect(Math.round(bx) - 1, Math.round(by), 3, 2);
        ctx.fillStyle = "#c8c6c0"; ctx.fillRect(Math.round(bx) + 1, Math.round(by) - 1, 1, 1);
        if (flap >= 0) { ctx.fillStyle = "#6a6c74"; ctx.fillRect(Math.round(bx) - 2, Math.round(by) - (flap ? 2 : -1), 2, 1); ctx.fillRect(Math.round(bx) + 1, Math.round(by) - (flap ? 2 : -1), 2, 1); }
      }
    } else if (p.kind === "sundial") {
      // a brass sundial on a stone pedestal in the square; the gnomon's shadow swings with the sun
      ctx.fillStyle = "rgba(0,0,0,0.3)"; ctx.beginPath(); ctx.ellipse(cx, cy, 9, 4, 0, 0, Math.PI * 2); ctx.fill();
      box(x + 0.3, y + 0.3, 0, 0.4, 0.4, 3, "#8a857a");
      box(x + 0.38, y + 0.38, 3, 0.24, 0.24, 8, "#9a948a");
      box(x + 0.2, y + 0.2, 11, 0.6, 0.6, 2, "#c9a54a");
      const [tx, ty] = P(x + 0.5, y + 0.5, 13);
      const sa = ((m / 1440) - 0.5) * 2.6;
      const day = !isNight(m);
      ctx.fillStyle = "#6b5a2a"; ctx.fillRect(Math.round(tx) - 4, Math.round(ty), 1, 1); ctx.fillRect(Math.round(tx) + 4, Math.round(ty), 1, 1);
      if (day) { ctx.strokeStyle = "rgba(40,30,20,0.55)"; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(tx + Math.sin(sa) * 6, ty + 1 + Math.abs(Math.cos(sa)) * 2); ctx.stroke(); }
      ctx.fillStyle = "#2e2a26"; ctx.fillRect(Math.round(tx), Math.round(ty) - 3, 1, 3);
    } else if (p.kind === "barometer") {
      // Ada's storm glass: a brass dial on an iron post by the workshop yard; the needle leaps when an experiment goes off
      ctx.fillStyle = "rgba(0,0,0,0.3)"; ctx.beginPath(); ctx.ellipse(cx, cy, 6, 3, 0, 0, Math.PI * 2); ctx.fill();
      box(x + 0.44, y + 0.44, 0, 0.12, 0.12, 16, "#2e2a26");
      box(x + 0.3, y + 0.3, 0, 0.4, 0.4, 2, "#4a4a52");
      const dx = Math.round(cx), dy = Math.round(cy) - 22;
      ctx.fillStyle = "#c9a54a"; ctx.beginPath(); ctx.arc(dx, dy, 7, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#f3e6c8"; ctx.beginPath(); ctx.arc(dx, dy, 5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#b8302a"; ctx.fillRect(dx + 2, dy - 4, 2, 2);
      const age = (performance.now() - lastBoom.t) / 1000;
      const kick = age < 4 ? Math.exp(-age * 0.9) * (lastBoom.big ? 1.9 : 1.2) * Math.cos(age * 7) : 0;
      const ang = -Math.PI / 2 - 0.5 + Math.sin(t * 0.3) * 0.15 + kick;
      ctx.strokeStyle = "#2a1a10"; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(dx, dy); ctx.lineTo(dx + Math.cos(ang) * 4.5, dy + Math.sin(ang) * 4.5); ctx.stroke();
      ctx.fillStyle = "#2a1a10"; ctx.fillRect(dx, dy, 1, 1);
    } else if (p.kind === "noticeboard") {
      // Odette's notice board: a small roofed board on two iron posts at the edge of the square, with pinned papers that stir in the breeze
      ctx.fillStyle = "rgba(0,0,0,0.3)"; ctx.beginPath(); ctx.ellipse(cx, cy, 9, 4, 0, 0, Math.PI * 2); ctx.fill();
      box(x + 0.12, y + 0.4, 0, 0.1, 0.1, 22, "#2e2a26");
      box(x + 0.78, y + 0.4, 0, 0.1, 0.1, 22, "#2e2a26");
      box(x + 0.1, y + 0.36, 8, 0.8, 0.18, 12, "#6b4a2a");
      box(x + 0.06, y + 0.3, 20, 0.88, 0.3, 3, "#4f8a78");
      const bx = Math.round(cx), by = Math.round(cy);
      const sway = Math.sin(t * 1.7 + x) > 0.6 ? 1 : 0;
      ctx.fillStyle = "#f3e6c8"; ctx.fillRect(bx - 5, by - 17, 4, 5); ctx.fillRect(bx + 1, by - 16 + sway, 4, 4); ctx.fillRect(bx - 3, by - 11, 5, 3);
      ctx.fillStyle = "#b8302a"; ctx.fillRect(bx - 4, by - 18, 1, 1); ctx.fillRect(bx + 2, by - 17 + sway, 1, 1);
      ctx.fillStyle = "#6b5a44"; ctx.fillRect(bx - 4, by - 15, 2, 1); ctx.fillRect(bx + 2, by - 14 + sway, 2, 1); ctx.fillRect(bx - 2, by - 10, 3, 1);
    } else if (p.kind === "weathervane") {
      // Captain Rook's weathervane: a brass airship on an iron post at the dock, turning slowly to face the wind
      ctx.fillStyle = "rgba(0,0,0,0.3)"; ctx.beginPath(); ctx.ellipse(cx, cy, 6, 3, 0, 0, Math.PI * 2); ctx.fill();
      box(x + 0.3, y + 0.3, 0, 0.4, 0.4, 2, "#4a4a52");
      box(x + 0.45, y + 0.45, 0, 0.1, 0.1, 30, "#2e2a26");
      const wx = Math.round(cx), wy = Math.round(cy) - 34;
      const dir = Math.sin(t * 0.25 + x) > 0 ? 1 : -1, wob = Math.sin(t * 0.9) > 0.7 ? 1 : 0;
      ctx.fillStyle = "#c9a54a"; ctx.fillRect(wx - 1, wy + 2, 3, 2);
      ctx.fillStyle = "#b06a3b"; ctx.beginPath(); ctx.ellipse(wx, wy - wob, 8, 3.5, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = OUTLINE; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = "#f0d890"; ctx.fillRect(wx - 4, wy - 1 - wob, 8, 1);
      ctx.fillStyle = "#4f8a78"; ctx.fillRect(wx - dir * 9, wy - 3 - wob, 3, 6);
      ctx.fillStyle = "#3a3632"; ctx.fillRect(wx + dir * 5, wy + 3 - wob, 3, 1);
      ctx.fillStyle = "#c9a54a"; ctx.fillRect(wx - 3, wy + 3 - wob, 6, 1);
    } else if (p.kind === "pump") {
      // the town pump: a cast-iron hand pump on a stone trough at the east edge of the square, dripping into the basin
      ctx.fillStyle = "rgba(0,0,0,0.3)"; ctx.beginPath(); ctx.ellipse(cx, cy, 9, 4, 0, 0, Math.PI * 2); ctx.fill();
      box(x + 0.12, y + 0.2, 0, 0.76, 0.6, 5, "#6e6a62");
      poly(ctx, [P(x + 0.2, y + 0.26, 5), P(x + 0.82, y + 0.26, 5), P(x + 0.82, y + 0.74, 5), P(x + 0.2, y + 0.74, 5)], "#4f6e6a");
      box(x + 0.62, y + 0.4, 5, 0.16, 0.16, 15, "#2e2a26");
      box(x + 0.58, y + 0.36, 20, 0.26, 0.24, 3, "#4f8a78");
      const px = Math.round(cx) + 3, py = Math.round(cy) - 22;
      const swing = Math.sin(t * 0.6) > 0.92 ? 3 : 0;
      ctx.strokeStyle = "#2e2a26"; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(px, py + 1); ctx.lineTo(px - 8, py - 3 + swing); ctx.stroke();
      ctx.fillStyle = "#c9a54a"; ctx.fillRect(px - 9, py - 4 + swing, 2, 2);
      ctx.fillStyle = "#2e2a26"; ctx.fillRect(px - 4, py + 5, 3, 2);
      const ph = (t * 1.2) % 1;
      ctx.fillStyle = "rgba(200,230,255,0.85)"; ctx.fillRect(px - 3, Math.round(py + 7 + ph * 11), 1, 1);
    } else if (p.kind === "statue") {
      // the founder's statue: a verdigris bronze engineer holding up a brass cog, on a stone plinth in the square
      ctx.fillStyle = "rgba(0,0,0,0.3)"; ctx.beginPath(); ctx.ellipse(cx, cy, 10, 5, 0, 0, Math.PI * 2); ctx.fill();
      box(x + 0.12, y + 0.12, 0, 0.76, 0.76, 4, "#77726a");
      box(x + 0.22, y + 0.22, 4, 0.56, 0.56, 12, "#8a857b");
      box(x + 0.28, y + 0.28, 16, 0.44, 0.44, 2, "#6e6a62");
      box(x + 0.36, y + 0.36, 18, 0.28, 0.28, 14, "#4f8a78");
      box(x + 0.4, y + 0.4, 32, 0.2, 0.2, 5, "#5f9c88");
      const sx = Math.round(cx), sy = Math.round(cy) - 41;
      const turn = Math.floor(t * 0.8) % 8;
      ctx.fillStyle = "#c9a54a"; ctx.fillRect(sx + 4, sy - 2, 5, 5); ctx.fillRect(sx + 6, sy - 3, 1, 1); ctx.fillRect(sx + 6, sy + 3, 1, 1);
      ctx.fillStyle = turn < 1 ? "#f0d890" : "#a8832f"; ctx.fillRect(sx + 6, sy, 1, 1);
      ctx.fillStyle = "#4f8a78"; ctx.fillRect(sx + 2, sy + 2, 3, 2);
    } else if (p.kind === "telegraph") {
      // a telegraph pole beside the post office: crossarm with glass insulators, a wire to the roof edge and a tapping spark
      ctx.fillStyle = "rgba(0,0,0,0.3)"; ctx.beginPath(); ctx.ellipse(cx, cy, 6, 3, 0, 0, Math.PI * 2); ctx.fill();
      box(x + 0.35, y + 0.35, 0, 0.3, 0.3, 3, "#6e6a62");
      box(x + 0.44, y + 0.44, 3, 0.12, 0.12, 40, "#5a4030");
      box(x + 0.2, y + 0.46, 36, 0.6, 0.08, 3, "#6a4a32");
      const tx = Math.round(cx), ty = Math.round(cy) - 39;
      ctx.fillStyle = "#7fc0b0"; ctx.fillRect(tx - 5, ty - 2, 2, 2); ctx.fillRect(tx + 3, ty - 2, 2, 2);
      const [wx, wy] = P(x, y + 0.5, 28);
      ctx.strokeStyle = "#2e2a26"; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(tx - 4, ty - 1); ctx.quadraticCurveTo((tx - 4 + wx) / 2, Math.max(ty, wy) + 5, wx, wy); ctx.stroke();
      if (Math.floor(t * 2) % 5 === 0) { ctx.fillStyle = "#f0d890"; ctx.fillRect(tx - 5, ty - 4, 1, 1); ctx.fillRect(Math.round((tx - 4 + wx) / 2), Math.max(ty, wy) + 3, 1, 1); }
    } else if (p.kind === "watertower") {
      // Mabel Steamwright's water tower: a riveted copper tank on four iron legs beside the boiler house, with a ladder, a level float and a feed pipe
      ctx.fillStyle = "rgba(0,0,0,0.3)"; ctx.beginPath(); ctx.ellipse(cx, cy, 13, 6, 0, 0, Math.PI * 2); ctx.fill();
      const LZ = 34;
      for (const [lx, ly] of [[0.14, 0.14], [0.78, 0.14], [0.14, 0.78], [0.78, 0.78]]) { box(x + lx - 0.02, y + ly - 0.02, 0, 0.12, 0.12, 2, "#6e6a62"); box(x + lx, y + ly, 2, 0.08, 0.08, LZ - 2, "#2e2a26"); }
      ctx.strokeStyle = "#3a3632";
      for (const z of [11, 23]) { const a = P(x + 0.18, y + 0.82, z), b = P(x + 0.82, y + 0.82, z), c2 = P(x + 0.82, y + 0.18, z); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(c2[0], c2[1]); ctx.stroke(); }
      { const a = P(x + 0.18, y + 0.82, 2), b = P(x + 0.82, y + 0.82, LZ), c2 = P(x + 0.82, y + 0.82, 2), d = P(x + 0.82, y + 0.18, LZ); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.moveTo(c2[0], c2[1]); ctx.lineTo(d[0], d[1]); ctx.stroke(); }
      // feed pipe down the middle, with a brass valve wheel at hand height
      box(x + 0.46, y + 0.46, 0, 0.1, 0.1, LZ, "#a8602e");
      const [vx, vy] = P(x + 0.56, y + 0.56, 9); ctx.strokeStyle = "#c9a54a"; ctx.beginPath(); ctx.arc(vx + 1, vy, 2.5, 0, Math.PI * 2); ctx.stroke();
      // the tank
      const rx = 11, ht = 20, ty = Math.round(cy - LZ);
      const g = ctx.createLinearGradient(cx - rx, 0, cx + rx, 0);
      g.addColorStop(0, "#d08a4a"); g.addColorStop(0.45, "#a8602e"); g.addColorStop(1, "#5a2e16");
      ctx.fillStyle = g; ctx.fillRect(cx - rx, ty - ht, rx * 2, ht);
      ctx.beginPath(); ctx.ellipse(cx, ty, rx, rx / 2, 0, 0, Math.PI); ctx.fill(); ctx.strokeStyle = OUTLINE; ctx.stroke();
      for (const z of [3, ht / 2, ht - 2]) { ctx.fillStyle = "#c9a54a"; ctx.fillRect(cx - rx, ty - z, rx * 2, 1); for (let k = -rx + 2; k < rx; k += 4) { ctx.fillStyle = "#f0d890"; ctx.fillRect(cx + k, ty - z, 1, 1); } }
      // level float: drops when Mabel lets the water down, then fills back up from the pump main
      const level = 1 - state.tower * 0.8, gx = cx - 6, gh = ht - 6;
      ctx.fillStyle = "#2a1a10"; ctx.fillRect(gx - 1, ty - ht + 3, 3, gh);
      ctx.fillStyle = "#7fc0b0"; ctx.fillRect(gx, ty - 3 - Math.round(gh * level), 1, Math.round(gh * level));
      // conical roof with a finial
      poly(ctx, [[cx - rx - 1, ty - ht], [cx, ty - ht - 13], [cx + rx + 1, ty - ht]], "#4f8a78", OUTLINE);
      poly(ctx, [[cx, ty - ht - 13], [cx + rx + 1, ty - ht], [cx + 2, ty - ht + 2]], "#3d6e60");
      ctx.fillStyle = "#4f8a78"; ctx.beginPath(); ctx.ellipse(cx, ty - ht, rx + 1, (rx + 1) / 2, 0, 0, Math.PI); ctx.fill();
      ctx.fillStyle = "#c9a54a"; ctx.fillRect(cx - 1, ty - ht - 17, 2, 4); ctx.fillRect(cx - 2, ty - ht - 18, 4, 1);
      // ladder up the front leg to the rim
      const la = P(x + 0.86, y + 0.62, 0), lb = P(x + 0.86, y + 0.62, LZ + 4);
      ctx.fillStyle = "#3a3632"; ctx.fillRect(Math.round(la[0]) + 2, Math.round(lb[1]), 1, Math.round(la[1] - lb[1])); ctx.fillRect(Math.round(la[0]) + 5, Math.round(lb[1]) - 1, 1, Math.round(la[1] - lb[1]));
      for (let z = 3; z < LZ + 3; z += 4) { const r = P(x + 0.86, y + 0.62, z); ctx.fillRect(Math.round(r[0]) + 2, Math.round(r[1]), 4, 1); }
      if (isNight(m)) { ctx.fillStyle = "#e85a3a"; ctx.fillRect(cx, ty - ht - 19, 1, 1); lights.push({ x: cx, y: ty - ht - 19, r: 6, c: "232,90,58", a: 0.7 }); }
    } else if (p.kind === "streetclock") {
      // Ignatius Thimble's street clock: a cast-iron post by the square's tram stop with a brass case and two faces that keep the town's time
      ctx.fillStyle = "rgba(0,0,0,0.3)"; ctx.beginPath(); ctx.ellipse(cx, cy, 7, 3, 0, 0, Math.PI * 2); ctx.fill();
      box(x + 0.32, y + 0.32, 0, 0.36, 0.36, 3, "#77726a");
      box(x + 0.4, y + 0.4, 3, 0.2, 0.2, 3, "#2e2a26");
      box(x + 0.45, y + 0.45, 6, 0.1, 0.1, 22, "#2e2a26");
      box(x + 0.41, y + 0.41, 16, 0.18, 0.18, 1, "#c9a54a");
      box(x + 0.3, y + 0.3, 28, 0.4, 0.4, 10, "#a8602e");
      box(x + 0.27, y + 0.27, 38, 0.46, 0.46, 1, "#c9a54a");
      const night = isNight(m);
      const hr = ((m / 60) % 12) / 12 * Math.PI * 2 - Math.PI / 2, mn = (m % 60) / 60 * Math.PI * 2 - Math.PI / 2;
      for (const [fx, fy] of [P(x + 0.5, y + 0.7, 33), P(x + 0.7, y + 0.5, 33)]) {
        ctx.fillStyle = "#c9a54a"; ctx.beginPath(); ctx.arc(fx, fy, 3.6, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = night ? "#ffe6a0" : "#f3e6c8"; ctx.beginPath(); ctx.arc(fx, fy, 2.8, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = "#241708"; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(fx + Math.cos(hr) * 1.6, fy + Math.sin(hr) * 1.6); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(fx + Math.cos(mn) * 2.5, fy + Math.sin(mn) * 2.5); ctx.stroke();
        if (night) lights.push({ x: fx, y: fy, r: 10, c: "255,220,140", a: 0.6 });
      }
      const [kx, ky] = P(x + 0.5, y + 0.5, 39);
      ctx.fillStyle = "#c9a54a"; ctx.fillRect(Math.round(kx), Math.round(ky) - 4, 1, 4); ctx.fillRect(Math.round(kx) - 1, Math.round(ky) - 3, 3, 1);
    } else if (p.kind === "vegbed") {
      // Pip's vegetable patch: plank-edged beds of dark soil with cabbages, carrots and beans on canes
      box(x + 0.06, y + 0.06, 0, 0.88, 0.88, 2, "#6b4a2a", { top: "#3a2818" });
      const sway = Math.sin(t * 1.1 + x * 1.7 + y) > 0.5 ? 1 : 0;
      for (const [u, v] of [[0.28, 0.28], [0.72, 0.28], [0.28, 0.72], [0.72, 0.72], [0.5, 0.5]]) {
        const [px, py] = P(x + u, y + v, 2), qx = Math.round(px), qy = Math.round(py);
        if (p.crop === "cabbage") {
          ctx.fillStyle = "#4a7a3a"; ctx.fillRect(qx - 3, qy - 3, 6, 3); ctx.fillStyle = "#7aa85a"; ctx.fillRect(qx - 2, qy - 4, 4, 3); ctx.fillStyle = "#a8c880"; ctx.fillRect(qx - 1, qy - 3, 2, 1);
        } else if (p.crop === "carrot") {
          ctx.fillStyle = "#d0702a"; ctx.fillRect(qx - 1, qy - 1, 2, 1);
          ctx.fillStyle = "#5a9a42"; ctx.fillRect(qx - 2 + sway, qy - 4, 1, 3); ctx.fillRect(qx + sway, qy - 5, 1, 4); ctx.fillRect(qx + 2 + sway, qy - 4, 1, 3);
        } else if (u !== 0.5) {
          ctx.fillStyle = "#8a6a3a"; ctx.fillRect(qx, qy - 16, 1, 16);
          ctx.fillStyle = "#4a7a3a"; for (let k = 2; k < 15; k += 3) ctx.fillRect(qx - 1 + ((k + sway) % 2), qy - k - 2, 2, 2);
          ctx.fillStyle = "#c83a2a"; ctx.fillRect(qx + 1, qy - 9, 1, 1); ctx.fillRect(qx - 1, qy - 13, 1, 1);
        }
      }
    } else if (p.kind === "scarecrow") {
      // a scarecrow in a battered top hat and a patched coat, guarding the patch from Pip's own pigeons
      ctx.fillStyle = "rgba(0,0,0,0.3)"; ctx.beginPath(); ctx.ellipse(cx, cy, 6, 3, 0, 0, Math.PI * 2); ctx.fill();
      box(x + 0.45, y + 0.45, 0, 0.1, 0.1, 22, "#6b4a2a");
      const sx = Math.round(cx), sy = Math.round(cy), lean = Math.sin(t * 0.8 + x) > 0.7 ? 1 : 0;
      ctx.fillStyle = "#6b4a2a"; ctx.fillRect(sx - 9, sy - 19, 19, 2);
      ctx.fillStyle = "#5a6a3a"; ctx.fillRect(sx - 4, sy - 20, 9, 9); ctx.fillStyle = "#8a2420"; ctx.fillRect(sx + 1, sy - 16, 3, 3);
      ctx.fillStyle = "#5a6a3a"; ctx.fillRect(sx - 8, sy - 19, 4, 2); ctx.fillRect(sx + 5, sy - 19, 4, 2);
      ctx.fillStyle = "#d8b860"; ctx.fillRect(sx - 9 - lean, sy - 18, 1, 3); ctx.fillRect(sx + 9 + lean, sy - 18, 1, 3); ctx.fillRect(sx - 3, sy - 11, 1, 2); ctx.fillRect(sx + 3, sy - 11, 1, 2);
      ctx.fillStyle = "#d8c08a"; ctx.fillRect(sx - 2, sy - 25, 5, 5); ctx.fillStyle = "#2a1a10"; ctx.fillRect(sx - 1, sy - 23, 1, 1); ctx.fillRect(sx + 1, sy - 23, 1, 1);
      ctx.fillStyle = "#1a1a1e"; ctx.fillRect(sx - 3, sy - 26, 7, 1); ctx.fillRect(sx - 2 + lean, sy - 30, 5, 4); ctx.fillStyle = "#c9a54a"; ctx.fillRect(sx - 2 + lean, sy - 27, 5, 1);
    } else if (p.kind === "firtree") {
      // the square's winter fir in a riveted copper tub, hung with brass baubles and little lanterns that Pip lights with the street lamps
      ctx.fillStyle = "rgba(0,0,0,0.3)"; ctx.beginPath(); ctx.ellipse(cx, cy, 11, 5, 0, 0, Math.PI * 2); ctx.fill();
      box(x + 0.25, y + 0.25, 0, 0.5, 0.5, 6, "#a8602e", { top: "#3a2818" });
      box(x + 0.23, y + 0.23, 5, 0.54, 0.54, 1, "#c9a54a");
      const fx = Math.round(cx), fy = Math.round(cy) - 6;
      ctx.fillStyle = "#4a3324"; ctx.fillRect(fx - 1, fy - 5, 3, 5);
      const tiers = [[0, 13, 11], [9, 10, 10], [17, 7, 9], [24, 4, 8]];
      for (const [z, r, h] of tiers) {
        poly(ctx, [[fx - r, fy - 4 - z], [fx + 1, fy - 4 - z - h], [fx + r + 1, fy - 4 - z]], "#2f5a3a", OUTLINE);
        poly(ctx, [[fx + 1, fy - 4 - z - h], [fx + r + 1, fy - 4 - z], [fx + 2, fy - 4 - z]], "#24482e");
        ctx.fillStyle = "#4a7a4a"; ctx.fillRect(fx - r + 2, fy - 5 - z, Math.max(2, r - 3), 1);
      }
      // a garland of red ribbon
      ctx.fillStyle = "#b8302a";
      for (const [dx, dz] of [[-9, 2], [-6, 3], [-3, 4], [0, 5], [3, 6], [6, 7], [-5, 13], [-2, 14], [1, 15], [4, 16], [-2, 21], [1, 22]]) ctx.fillRect(fx + dx, fy - 4 - dz, 2, 1);
      // lanterns: brass by day, glowing once Pip has lit the lamp at the corner of the square
      const lit = p.lamp ? p.lamp.lit : isNight(m);
      const spots = [[-8, 5], [6, 4], [-3, 9], [8, 10], [-6, 14], [4, 18], [-2, 20], [3, 25], [-1, 28]];
      spots.forEach(([dx, dz], k) => {
        const bx = fx + dx, by = fy - 4 - dz;
        if (lit) {
          const tw = Math.sin(t * 2.2 + k * 1.9) > -0.6;
          ctx.fillStyle = tw ? (k % 3 === 0 ? "#ffb070" : "#ffe08a") : "#c98a3a"; ctx.fillRect(bx, by, 2, 2);
          if (tw) lights.push({ x: bx + 1, y: by + 1, r: 7, c: "255,210,120", a: 0.55 });
        } else {
          ctx.fillStyle = k % 2 ? "#c9a54a" : "#a8602e"; ctx.fillRect(bx, by, 2, 2); ctx.fillStyle = "#f0d890"; ctx.fillRect(bx, by, 1, 1);
        }
      });
      // a brass cog for a star at the top
      gear(fx + 1, fy - 4 - 24 - 9, 3, 6, t * 0.4, "#c9a54a");
      if (lit) lights.push({ x: fx + 1, y: fy - 37, r: 12, c: "255,220,140", a: 0.7 });
    } else if (p.kind === "chesstable") {
      // Ignatius's chess table: a stone pedestal with an inlaid board and a brass chess clock; the pieces shift as the afternoon game goes on
      ctx.fillStyle = "rgba(0,0,0,0.3)"; ctx.beginPath(); ctx.ellipse(cx, cy, 10, 4, 0, 0, Math.PI * 2); ctx.fill();
      box(x + 0.32, y + 0.32, 0, 0.36, 0.36, 2, "#7a756c");
      box(x + 0.4, y + 0.4, 2, 0.2, 0.2, 7, "#9a948a");
      box(x + 0.14, y + 0.14, 9, 0.72, 0.72, 2, "#6b4a2a");
      const n = 6, z = 11, a0 = 0.2, sq = 0.6 / n;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        const u = x + a0 + i * sq, v = y + a0 + j * sq;
        poly(ctx, [P(u, v, z), P(u + sq, v, z), P(u + sq, v + sq, z), P(u, v + sq, z)], (i + j) % 2 ? "#3a2a1e" : "#e8dcc0");
      }
      const mm = m % 1440, playing = mm >= 14 * 60 && mm < 14 * 60 + 40, turn = playing ? Math.floor((mm - 14 * 60) / 3) : 0;
      for (let k = 0; k < 10; k++) {
        const side = k < 5 ? 0 : 1;
        let i = Math.floor(hash(k, 11) * n), j = side ? n - 1 - Math.floor(hash(11, k) * 2) : Math.floor(hash(11, k) * 2);
        if (turn) { i = Math.floor(hash(k, turn + 3) * n); j = Math.floor(hash(turn + 3, k) * n); }
        const [px, py] = P(x + a0 + (i + 0.5) * sq, y + a0 + (j + 0.5) * sq, z);
        ctx.fillStyle = side ? "#c9a54a" : "#2a1a10"; ctx.fillRect(Math.round(px), Math.round(py) - 2, 1, 2);
        if (k % 5 === 0) ctx.fillRect(Math.round(px), Math.round(py) - 3, 1, 1);
      }
      // the brass chess clock on the far corner, its two buttons rocking in turn while a game is on
      box(x + 0.66, y + 0.16, z, 0.16, 0.08, 3, "#c9a54a");
      const [kx, ky] = P(x + 0.74, y + 0.24, z + 2);
      ctx.fillStyle = "#f3e6c8"; ctx.fillRect(Math.round(kx) - 2, Math.round(ky) - 1, 1, 1); ctx.fillRect(Math.round(kx) + 1, Math.round(ky) - 1, 1, 1);
      const up = playing && turn % 2 ? 1 : 0;
      ctx.fillStyle = "#b8302a"; ctx.fillRect(Math.round(kx) - 2, Math.round(ky) - 4 + up, 1, 1); ctx.fillRect(Math.round(kx) + 1, Math.round(ky) - 3 - up, 1, 1);
    } else if (p.kind === "brazier") {
      // Fergus's chestnut brazier: an iron fire basket on three legs with a pierced roasting pan, lit from two till eleven
      const lit = brazierLit(m);
      ctx.fillStyle = "rgba(0,0,0,0.3)"; ctx.beginPath(); ctx.ellipse(cx, cy, 9, 4, 0, 0, Math.PI * 2); ctx.fill();
      const bx = Math.round(cx), by = Math.round(cy);
      ctx.fillStyle = "#2a2622";
      ctx.fillRect(bx - 6, by - 10, 1, 9); ctx.fillRect(bx + 5, by - 10, 1, 9); ctx.fillRect(bx, by - 9, 1, 11);
      ctx.fillRect(bx - 7, by - 1, 2, 1); ctx.fillRect(bx + 5, by - 1, 2, 1); ctx.fillRect(bx - 1, by + 2, 3, 1);
      // the fire basket
      ctx.fillStyle = "#3a3430"; ctx.beginPath(); ctx.ellipse(bx, by - 12, 8, 4, 0, 0, Math.PI); ctx.fill();
      ctx.fillRect(bx - 8, by - 16, 16, 4);
      ctx.fillStyle = "#4a423c"; for (let k = -6; k <= 6; k += 3) ctx.fillRect(bx + k, by - 16, 1, 6);
      const glow = lit ? 0.75 + 0.25 * Math.sin(t * 3.1) : 0;
      ctx.fillStyle = lit ? (glow > 0.8 ? "#ffb040" : "#e8702a") : "#2a2622";
      ctx.beginPath(); ctx.ellipse(bx, by - 16, 7, 3, 0, 0, Math.PI * 2); ctx.fill();
      if (lit) { ctx.fillStyle = "#ffe08a"; for (let k = 0; k < 4; k++) ctx.fillRect(bx - 4 + Math.round(hash(k, 7) * 8), by - 17 + Math.round(hash(7, k) * 2), 1, 1); }
      ctx.fillStyle = "#c9a54a"; ctx.fillRect(bx - 8, by - 17, 16, 1);
      // the roasting pan with its long handle and a heap of chestnuts
      ctx.fillStyle = "#1e1c1a"; ctx.beginPath(); ctx.ellipse(bx + 1, by - 19, 5, 2, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillRect(bx + 5, by - 21, 6, 1); ctx.fillStyle = "#6b4a2a"; ctx.fillRect(bx + 9, by - 22, 3, 1);
      ctx.fillStyle = "#7a4022"; for (const [dx, dy] of [[-2, -20], [0, -21], [2, -20], [1, -19], [-1, -19], [3, -21]]) ctx.fillRect(bx + dx, by + dy, 1, 1);
      ctx.fillStyle = "#b8703a"; ctx.fillRect(bx, by - 21, 1, 1);
      // a little painted board hung from the leg: a brown chestnut on cream
      ctx.fillStyle = "#e8dcc0"; ctx.fillRect(bx - 10, by - 9, 5, 4); ctx.strokeStyle = "#6b4a2a"; ctx.strokeRect(bx - 10.5, by - 9.5, 6, 5);
      ctx.fillStyle = "#7a4022"; ctx.fillRect(bx - 9, by - 8, 3, 2); ctx.fillStyle = "#e8dcc0"; ctx.fillRect(bx - 9, by - 8, 1, 1);
      if (lit) lights.push({ x: bx, y: by - 16, r: 22, c: "255,150,70", a: 0.85 * glow });
    } else if (p.kind === "rinklamp") {
      // a paper lantern on a crooked iron post beside the ice, lit from five till eleven
      const lx = Math.round(cx), ly = Math.round(cy);
      ctx.fillStyle = "rgba(0,0,0,0.3)"; ctx.fillRect(lx - 3, ly - 1, 7, 2);
      ctx.fillStyle = "#2a2a2e"; ctx.fillRect(lx, ly - 24, 1, 24); ctx.fillRect(lx - 1, ly - 2, 3, 2); ctx.fillRect(lx - 5, ly - 24, 6, 1); ctx.fillRect(lx - 5, ly - 23, 1, 2);
      const on = rinkLit(m);
      ctx.fillStyle = "#c9a54a"; ctx.fillRect(lx - 6, ly - 21, 3, 1); ctx.fillRect(lx - 6, ly - 14, 3, 1);
      ctx.fillStyle = on ? "#ffd27a" : "#d8c8a0"; ctx.fillRect(lx - 7, ly - 20, 5, 6);
      ctx.fillStyle = on ? "#ff9a4a" : "#b8302a"; ctx.fillRect(lx - 7, ly - 18, 5, 2);
      if (on) lights.push({ x: lx - 4, y: ly - 17, r: 28, c: "255,205,120", a: 0.9 });
    } else if (p.kind === "rocketrack") {
      // Ada's rocket rack: a tilted timber trestle that empties as the evening's rockets go up
      ctx.fillStyle = "rgba(0,0,0,0.3)"; ctx.beginPath(); ctx.ellipse(cx, cy, 13, 6, 0, 0, Math.PI * 2); ctx.fill();
      box(x + 0.12, y + 0.2, 0, 0.1, 0.6, 9, "#6b4a2a"); box(x + 0.78, y + 0.2, 0, 0.1, 0.6, 9, "#6b4a2a");
      const gone = rocketsFired(m);
      for (let row = 0; row < 2; row++) {
        box(x + 0.1, y + 0.25 + row * 0.4, 7, 0.8, 0.12, 2, "#8a5a32");
        for (let k = 0; k < ROCKETS.n / 2; k++) {
          const i = row * (ROCKETS.n / 2) + k;
          if (i < gone) continue;
          const [a, b] = P(x + 0.2 + k * 0.3, y + 0.31 + row * 0.4, 9), qx = Math.round(a), qy = Math.round(b);
          ctx.fillStyle = "#c9b48a"; ctx.fillRect(qx, qy - 1, 1, 5);
          ctx.fillStyle = ROCKET_COLORS[i % 3]; ctx.fillRect(qx - 1, qy - 7, 3, 6);
          ctx.fillStyle = "#f3e6c8"; ctx.fillRect(qx - 1, qy - 4, 3, 1);
          ctx.fillStyle = "#c9a54a"; ctx.fillRect(qx - 1, qy - 8, 3, 1); ctx.fillRect(qx, qy - 10, 1, 2);
        }
      }
      // a storm lantern on the near post while the show is on
      if (m >= 20 * 60 + 50 && m < 21 * 60 + 35) {
        const [a, b] = P(x + 0.12, y + 0.85, 11), qx = Math.round(a), qy = Math.round(b);
        ctx.fillStyle = "#c9a54a"; ctx.fillRect(qx - 2, qy - 5, 4, 1); ctx.fillRect(qx - 2, qy, 4, 1);
        ctx.fillStyle = "#ffd27a"; ctx.fillRect(qx - 2, qy - 4, 4, 4);
        lights.push({ x: qx, y: qy - 2, r: 34, c: "255,205,120", a: 0.85 });
      }
    } else if (p.kind === "skaterack") {
      // a timber rack of spare skates under a little painted board
      box(x + 0.35, y + 0.1, 0, 0.12, 0.12, 13, "#6b4a2a");
      box(x + 0.35, y + 0.78, 0, 0.12, 0.12, 13, "#6b4a2a");
      box(x + 0.33, y + 0.06, 13, 0.16, 0.88, 2, "#8a5a32");
      for (let k = 0; k < 3; k++) {
        const [sx, sy] = P(x + 0.48, y + 0.3 + k * 0.2, 11), qx = Math.round(sx), qy = Math.round(sy);
        ctx.fillStyle = ["#8a2420", "#2a1a10", "#4f8a8c"][k]; ctx.fillRect(qx - 1, qy, 2, 3); ctx.fillRect(qx - 1, qy + 3, 3, 1);
        ctx.fillStyle = "#e4eeee"; ctx.fillRect(qx - 1, qy + 5, 4, 1);
      }
    } else if (p.kind === "mast") {
      const top = 66;
      const legs = [[x + 0.15, y + 0.15], [x + 0.85, y + 0.15], [x + 0.85, y + 0.85], [x + 0.15, y + 0.85]];
      ctx.strokeStyle = "#2e2e34"; ctx.lineWidth = 1;
      legs.forEach(([lx, ly]) => { const a = P(lx, ly, 0), b = P(lerp(lx, x + 0.5, 0.6), lerp(ly, y + 0.5, 0.6), top); ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke(); });
      for (let z = 11; z < top; z += 11) {
        const k = z / top, pts = legs.map(([lx, ly]) => P(lerp(lx, x + 0.5, 0.6 * k), lerp(ly, y + 0.5, 0.6 * k), z));
        ctx.strokeStyle = "#4a4a52"; ctx.beginPath(); pts.forEach((q, i) => (i ? ctx.lineTo(...q) : ctx.moveTo(...q))); ctx.closePath(); ctx.stroke();
      }
      box(x + 0.25, y + 0.25, top, 0.5, 0.5, 3, "#c9a54a");
      const blink = Math.floor(t * 1.5) % 2 === 0;
      const [bx2, by2] = P(x + 0.5, y + 0.5, top + 8);
      ctx.fillStyle = blink ? "#ff4a3a" : "#6a2a24"; ctx.fillRect(Math.round(bx2) - 1, Math.round(by2) - 1, 3, 3);
      if (blink && isNight(m)) lights.push({ x: bx2, y: by2, r: 12, c: "255,80,60", a: 0.8 });
      ctx.fillStyle = "#2e2e34"; ctx.fillRect(Math.round(bx2), Math.round(by2) + 2, 1, 6);
    }
  }

  function drawTram(m) {
    const x = tram.x - 0.8, y = 14.18;
    ctx.fillStyle = "rgba(0,0,0,0.25)"; poly(ctx, [P(x, y), P(x + 1.6, y), P(x + 1.6, y + 0.64), P(x, y + 0.64)], "rgba(0,0,0,0.25)");
    box(x, y, 2, 1.6, 0.64, 13, "#2f5a4a");
    box(x - 0.05, y - 0.05, 15, 1.7, 0.74, 2, "#c9a54a");
    for (let a = 0.25; a < 1.6; a += 0.38) {
      const lit = isNight(m);
      poly(ctx, [P(x + a, y + 0.64, 7), P(x + a + 0.22, y + 0.64, 7), P(x + a + 0.22, y + 0.64, 12), P(x + a, y + 0.64, 12)], lit ? "#ffd27a" : "#9ab8c4", OUTLINE);
      if (lit) { const [lx, ly] = P(x + a + 0.1, y + 0.64, 10); lights.push({ x: lx, y: ly, r: 10, c: "255,200,110", a: 0.5 }); }
    }
    const sx = tram.dir > 0 ? x + 1.3 : x + 0.1;
    box(sx, y + 0.2, 17, 0.22, 0.22, 7, "#3a3a3f");
    for (const wx of [x + 0.3, x + 1.3]) { const [a, b] = P(wx, y + 0.64, 2); ctx.fillStyle = "#2a2a2e"; ctx.beginPath(); ctx.arc(a, b, 2.5, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = "#c9a54a"; ctx.fillRect(Math.round(a) - 0.5, Math.round(b) - 0.5, 1, 1); }
    if (isNight(m)) { const [hx, hy] = P(tram.dir > 0 ? x + 1.6 : x, y + 0.32, 6); lights.push({ x: hx, y: hy, r: 26, c: "255,230,170", a: 0.9 }); }
  }

  // open-top trailer car coupled to the west end of the tram: pulled going east, pushed going west
  const TRAILER = { len: 1.3, gap: 0.12 };
  const trailerX = () => tram.x - 0.8 - TRAILER.gap - TRAILER.len;
  function drawTrailer(m) {
    const x = trailerX(), y = 14.2, L = TRAILER.len, D = 0.6;
    poly(ctx, [P(x, y), P(x + L, y), P(x + L, y + D), P(x, y + D)], "rgba(0,0,0,0.25)");
    // coupling bar to the motor car
    { const [a, b] = P(x + L, y + 0.3, 4), [a2, b2] = P(x + L + TRAILER.gap + 0.02, y + 0.3, 4); ctx.strokeStyle = "#2a2a2e"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(a2, b2); ctx.stroke(); ctx.lineWidth = 1; }
    box(x, y, 2, L, D, 5, "#2f5a4a");
    box(x - 0.03, y - 0.03, 7, L + 0.06, D + 0.06, 1, "#c9a54a");
    // two wooden cross benches with a passenger or two, back rail first
    const day = Math.floor(state.min / 1440), lit = isNight(m);
    const coats = ["#6a3a4a", "#3e4a6a", "#5a4a32", "#4a5a3e"], hats = ["#2a2420", "#4a2e22", "#3a3632"];
    for (const [k, bx] of [[0, 0.3], [1, 0.85]]) {
      box(x + bx, y + 0.08, 8, 0.1, D - 0.16, 4, "#7a5434");
      for (const [j, by] of [[0, 0.18], [1, 0.4]]) {
        if (hash(day * 7 + k * 3 + j, 11) < 0.45) continue;
        const [px, py] = P(x + bx + 0.16, y + by + 0.06, 8);
        const c = coats[Math.floor(hash(day + k, j + 5) * coats.length)];
        ctx.fillStyle = c; ctx.fillRect(Math.round(px) - 1, Math.round(py) - 5, 3, 5);
        ctx.fillStyle = "#e0b48a"; ctx.fillRect(Math.round(px) - 1, Math.round(py) - 7, 3, 2);
        ctx.fillStyle = hats[Math.floor(hash(k + 2, day + j) * hats.length)]; ctx.fillRect(Math.round(px) - 1, Math.round(py) - 9, 3, 2);
      }
    }
    // brass railing posts along the open sides
    for (const ux of [0.04, L / 2, L - 0.04]) for (const vy of [0.04, D - 0.04]) {
      const [a, b] = P(x + ux, y + vy, 8), [, b2] = P(x + ux, y + vy, 13); ctx.fillStyle = "#c9a54a"; ctx.fillRect(Math.round(a), Math.round(b2), 1, Math.round(b - b2));
    }
    for (const vy of [0.04, D - 0.04]) { const [a, b] = P(x + 0.04, y + vy, 13), [a2, b2] = P(x + L - 0.04, y + vy, 13); ctx.strokeStyle = "#e0c06a"; ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(a2, b2); ctx.stroke(); }
    for (const wx of [x + 0.25, x + L - 0.25]) { const [a, b] = P(wx, y + D, 2); ctx.fillStyle = "#2a2a2e"; ctx.beginPath(); ctx.arc(a, b, 2.5, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = "#c9a54a"; ctx.fillRect(Math.round(a) - 0.5, Math.round(b) - 0.5, 1, 1); }
    if (lit) { const [lx, ly] = P(x + 0.02, y + 0.3, 9); ctx.fillStyle = "#ff6a4a"; ctx.fillRect(Math.round(lx) - 1, Math.round(ly) - 1, 2, 2); lights.push({ x: lx, y: ly, r: 10, c: "255,90,60", a: 0.6 }); }
  }

  function drawPerson(p) {
    const [fx, fy] = P(p.x, p.y);
    const x = Math.round(fx), y = Math.round(fy);
    const L = p.look, walking = p.path && p.path.length;
    const skating = walking && onIce(p);
    const ph = walking ? Math.floor(skating ? p.step / 5 : p.step) % 2 : 0;
    if (L.cat) {
      // a small ginger cat: trots when walking, sits up with its tail curled when it stops
      const t = performance.now() / 1000, d = p.face;
      ctx.fillStyle = "rgba(0,0,0,0.3)"; ctx.fillRect(x - 3, y - 1, 7, 1);
      if (walking) {
        ctx.fillStyle = L.trim; ctx.fillRect(x - 3, y - 2 + ph, 1, 2 - ph); ctx.fillRect(x + 2, y - 2 + (1 - ph), 1, 1 + ph); // legs
        ctx.fillStyle = L.coat; ctx.fillRect(x - 3, y - 5, 7, 3); // body
        ctx.fillStyle = L.trim; ctx.fillRect(x - 1, y - 5, 1, 1); ctx.fillRect(x + 1, y - 5, 1, 1); // stripes
        ctx.fillStyle = L.coat; ctx.fillRect(d > 0 ? x + 3 : x - 5, y - 7, 3, 3); // head
        ctx.fillRect(d > 0 ? x + 3 : x - 5, y - 8, 1, 1); ctx.fillRect(d > 0 ? x + 5 : x - 3, y - 8, 1, 1); // ears
        ctx.fillStyle = "#2a2a1a"; ctx.fillRect(d > 0 ? x + 5 : x - 5, y - 6, 1, 1);
        ctx.fillStyle = L.coat; ctx.fillRect(d > 0 ? x - 4 : x + 4, y - 7, 1, 3); // tail up
      } else {
        const sw = Math.floor(t * 1.5) % 4 === 0 ? 1 : 0;
        ctx.fillStyle = L.coat; ctx.fillRect(x - 2, y - 6, 5, 6); // sitting body
        ctx.fillStyle = L.skin; ctx.fillRect(d > 0 ? x + 1 : x - 1, y - 4, 2, 3); // pale chest
        ctx.fillStyle = L.trim; ctx.fillRect(x - 2, y - 4, 1, 1); ctx.fillRect(x - 2, y - 2, 1, 1);
        ctx.fillStyle = L.coat; ctx.fillRect(x - 2, y - 9, 5, 3); // head
        ctx.fillRect(x - 2, y - 10, 1, 1); ctx.fillRect(x + 2, y - 10, 1, 1); // ears
        ctx.fillStyle = "#2a2a1a"; ctx.fillRect(x - 1, y - 8, 1, 1); ctx.fillRect(x + 1, y - 8, 1, 1);
        ctx.fillStyle = L.coat; ctx.fillRect(d > 0 ? x - 4 : x + 3, y - 1, 2, 1); ctx.fillRect(d > 0 ? x - 4 - sw : x + 4 + sw, y - 2, 1, 1); // tail
      }
      p.screen = [x, y - 2];
      return;
    }
    ctx.fillStyle = "rgba(0,0,0,0.3)"; ctx.fillRect(x - 3, y - 1, 7, 2);
    // legs
    ctx.fillStyle = "#2a2220";
    if (skating) {
      // a long glide on one foot with the other pushed out behind, steel blades under both
      const d = p.face, front = d > 0 ? x + (ph ? 1 : 0) : x - (ph ? 2 : 1), back = d > 0 ? x - 4 : x + 3;
      ctx.fillRect(front, y - 4, 2, 4); ctx.fillRect(d > 0 ? x - 3 : x + 2, y - 4, 2, 1); ctx.fillRect(back, y - 3 - ph, 2, 2);
      ctx.fillStyle = "#eef4f4"; ctx.fillRect(front - 1, y, 4, 1); ctx.fillRect(back - 1, y - 1 - ph, 3, 1);
    } else {
      ctx.fillRect(x - 2, y - 4 - (ph ? 1 : 0), 2, 4 - (ph ? 0 : 0));
      ctx.fillRect(x + 1, y - 4 - (ph ? 0 : walking ? 1 : 0), 2, 4);
    }
    // coat
    ctx.fillStyle = L.coat; ctx.fillRect(x - 3, y - 11, 7, 7);
    ctx.fillStyle = shade(L.coat, 0.7); ctx.fillRect(x + (p.face > 0 ? 2 : -3), y - 11, 2, 7);
    ctx.fillStyle = L.trim; ctx.fillRect(x, y - 11, 1, 6);
    // arms
    ctx.fillStyle = shade(L.coat, 0.85);
    const sw = walking ? (ph ? 1 : -1) : 0;
    ctx.fillRect(x - 4, y - 10 + sw, 1, 4); ctx.fillRect(x + 4, y - 10 - sw, 1, 4);
    // head
    ctx.fillStyle = L.skin; ctx.fillRect(x - 2, y - 15, 5, 4);
    ctx.fillStyle = L.hair; ctx.fillRect(x - 2, y - 16, 5, 1); ctx.fillRect(p.face > 0 ? x - 2 : x + 2, y - 15, 1, 2);
    if (L.beard) { ctx.fillStyle = L.hair; ctx.fillRect(x - 2, y - 12, 5, 1); }
    ctx.fillStyle = "#1a1210"; ctx.fillRect(p.face > 0 ? x + 1 : x - 1, y - 14, 1, 1);
    // hats
    if (L.hat === "tophat") { ctx.fillStyle = "#1a1a1e"; ctx.fillRect(x - 3, y - 17, 7, 1); ctx.fillRect(x - 2, y - 21, 5, 4); ctx.fillStyle = L.trim; ctx.fillRect(x - 2, y - 18, 5, 1); }
    if (L.hat === "goggles") { ctx.fillStyle = L.hair; ctx.fillRect(x - 2, y - 17, 5, 2); ctx.fillStyle = "#c9a54a"; ctx.fillRect(x - 2, y - 16, 5, 1); ctx.fillStyle = "#7ad0e0"; ctx.fillRect(x - 1, y - 16, 1, 1); ctx.fillRect(x + 1, y - 16, 1, 1); }
    if (L.hat === "chef") { ctx.fillStyle = "#ffffff"; ctx.fillRect(x - 2, y - 20, 5, 4); ctx.fillRect(x - 3, y - 21, 7, 2); }
    if (L.hat === "cap") { ctx.fillStyle = "#3a3a3f"; ctx.fillRect(x - 2, y - 17, 5, 2); ctx.fillRect(p.face > 0 ? x + 2 : x - 4, y - 16, 3, 1); }
    if (L.hat === "bonnet") { ctx.fillStyle = "#e8d8b8"; ctx.fillRect(x - 3, y - 17, 7, 2); ctx.fillRect(x - 3, y - 15, 1, 3); ctx.fillRect(x + 3, y - 15, 1, 3); }
    if (L.hat === "bowler") { ctx.fillStyle = "#3a2a24"; ctx.fillRect(x - 3, y - 17, 7, 1); ctx.fillRect(x - 2, y - 19, 5, 2); ctx.fillStyle = L.trim; ctx.fillRect(x - 2, y - 18, 5, 1); ctx.fillStyle = "#4f9a84"; ctx.fillRect(p.face > 0 ? x - 2 : x + 2, y - 22, 1, 4); ctx.fillRect(p.face > 0 ? x - 3 : x + 3, y - 22, 1, 2); }
    // carried things
    const hx = p.face > 0 ? x + 4 : x - 6;
    if (p.carry === "coal") { ctx.fillStyle = "#6b4a2a"; ctx.fillRect(hx, y - 8, 3, 4); ctx.fillStyle = "#1e1e22"; ctx.fillRect(hx, y - 9, 3, 1); }
    if (p.carry === "bread") { ctx.fillStyle = "#c98a3a"; ctx.fillRect(hx, y - 8, 4, 3); ctx.fillStyle = "#e8c890"; ctx.fillRect(hx + 1, y - 8, 2, 1); }
    if (p.carry === "letter") { ctx.fillStyle = "#f3e6c8"; ctx.fillRect(hx, y - 8, 3, 2); }
    if (p.carry === "cask") { ctx.fillStyle = "#8a5a32"; ctx.fillRect(hx, y - 10, 4, 5); ctx.fillStyle = "#c9a54a"; ctx.fillRect(hx, y - 9, 4, 1); ctx.fillRect(hx, y - 7, 4, 1); }
    if (p.carry === "papers") { ctx.fillStyle = "#e8dcc0"; ctx.fillRect(hx, y - 10, 4, 5); ctx.fillStyle = "#6a5a4a"; ctx.fillRect(hx, y - 9, 4, 1); ctx.fillRect(hx, y - 7, 4, 1); ctx.fillStyle = "#8a2420"; ctx.fillRect(hx + 1, y - 10, 2, 5); }
    if (p.carry === "can") {
      // a copper watering can; once Pip stops it tips and sprinkles
      const tip = walking ? 0 : 1;
      ctx.fillStyle = "#a8602e"; ctx.fillRect(hx, y - 9 + tip, 4, 4); ctx.fillStyle = "#c9a54a"; ctx.fillRect(hx, y - 10 + tip, 4, 1);
      const sx = p.face > 0 ? hx + 4 : hx - 2;
      ctx.fillStyle = "#8a4a22"; ctx.fillRect(sx, y - 8 + tip * 2, 2, 1);
      if (!walking) { const tt = performance.now() / 1000; ctx.fillStyle = "rgba(200,230,255,0.85)"; for (let k = 0; k < 3; k++) { const ph = (tt * 1.4 + k / 3) % 1; ctx.fillRect(sx + (p.face > 0 ? 1 + k : -k), Math.round(y - 6 + ph * 6), 1, 1); } }
    }
    if (p.carry === "watch") {
      // a brass pocket watch on a chain; walking it sits in the hand, standing it is held up and swings while he reads it
      const t = performance.now() / 1000;
      const sw = walking ? 0 : Math.round(Math.sin(t * 3) * 1.4);
      const top = walking ? y - 9 : y - 15;
      ctx.fillStyle = "#c9a54a"; ctx.fillRect(hx + 1, top, 1, 3);
      const wx = hx + sw, wy = top + 3;
      ctx.fillStyle = "#8a6a2a"; ctx.fillRect(wx, wy, 4, 4);
      ctx.fillStyle = "#e0c060"; ctx.fillRect(wx, wy, 3, 3);
      ctx.fillStyle = "#f3ead0"; ctx.fillRect(wx + 1, wy + 1, 1, 1);
      if (!walking && Math.floor(t * 2) % 2) { ctx.fillStyle = "#fff4c0"; ctx.fillRect(wx + 3, wy - 1, 1, 1); }
    }
    if (p.carry === "songbook") {
      // a red carol book; walking it is tucked in the hand, standing it is held open and little notes drift up from the singer
      if (walking) { ctx.fillStyle = "#8a2420"; ctx.fillRect(hx, y - 8, 3, 3); }
      else {
        const t = performance.now() / 1000;
        const bx = p.face > 0 ? x + 2 : x - 5;
        ctx.fillStyle = "#8a2420"; ctx.fillRect(bx, y - 11, 5, 3);
        ctx.fillStyle = "#f3e6c8"; ctx.fillRect(bx, y - 12, 2, 2); ctx.fillRect(bx + 3, y - 12, 2, 2);
        ctx.fillStyle = "#c9a54a"; ctx.fillRect(bx + 2, y - 12, 1, 3);
        const ph = (t * 0.6 + (p.x + p.y) * 0.37) % 1;
        const nx = Math.round(x + (p.face > 0 ? 3 : -3) + Math.sin(ph * 6.3) * 2), ny = Math.round(y - 20 - ph * 10);
        ctx.fillStyle = `rgba(255,230,160,${(1 - ph).toFixed(2)})`; ctx.fillRect(nx, ny, 2, 2); ctx.fillRect(nx + 1, ny - 3, 1, 3);
      }
    }
    if (p.carry === "organ") {
      // a barrel organ on two wheels, pushed ahead on the street; standing she turns the crank and notes drift from the pipes
      const t = performance.now() / 1000, d = p.face;
      const ox = d > 0 ? x + 6 : x - 16; // left edge of the case, 11 wide
      ctx.fillStyle = "rgba(0,0,0,0.3)"; ctx.fillRect(ox, y - 1, 11, 2);
      ctx.fillStyle = "#5a2a1e"; ctx.fillRect(ox, y - 11, 11, 8); // walnut case
      ctx.fillStyle = "#8a2420"; ctx.fillRect(ox + 1, y - 9, 9, 5);
      ctx.fillStyle = "#c9a54a"; ctx.fillRect(ox, y - 11, 11, 1); ctx.fillRect(ox, y - 4, 11, 1); ctx.fillRect(ox + 4, y - 8, 3, 3);
      ctx.fillStyle = "#8a2420"; ctx.fillRect(ox + 5, y - 7, 1, 1);
      for (let k = 0; k < 5; k++) { // brass pipes, tallest in the middle
        const ht = [3, 5, 6, 5, 3][k], hop = !walking && Math.floor(t * 4 + k * 1.7) % 3 === 0 ? 1 : 0;
        ctx.fillStyle = k % 2 ? "#a8803a" : "#e0c060"; ctx.fillRect(ox + 1 + k * 2, y - 11 - ht - hop, 1, ht + hop);
      }
      for (const wx of [ox + 1, ox + 7]) { ctx.fillStyle = "#1e1a18"; ctx.fillRect(wx, y - 3, 3, 3); ctx.fillStyle = "#c9a54a"; ctx.fillRect(wx + 1, y - 2, 1, 1); }
      const hx0 = d > 0 ? x + 4 : x - 5; // handle, or the crank going round
      ctx.fillStyle = "#c9a54a";
      if (walking) ctx.fillRect(hx0, y - 8, 2, 1);
      else {
        const a = t * 6;
        ctx.fillRect(hx0, y - 7, 2, 1); ctx.fillRect(hx0 + (d > 0 ? 0 : 1), Math.round(y - 7 + Math.sin(a) * 2), 1, 1);
        for (let k = 0; k < 3; k++) {
          const ph = (t * 0.45 + k / 3) % 1;
          const nx = Math.round(ox + 5 + Math.sin(ph * 6.3 + k * 2) * 4), ny = Math.round(y - 20 - ph * 15);
          ctx.fillStyle = `rgba(255,230,160,${(1 - ph).toFixed(2)})`; ctx.fillRect(nx, ny, 2, 2); ctx.fillRect(nx + 1, ny - 3, 1, 3);
        }
      }
    }
    if (p.carry === "brush") {
      // a chimney sweep's rods and round black brush, carried over the shoulder; standing he twirls it so the bristles flick
      const t = performance.now() / 1000, tw = walking ? 0 : Math.round(Math.sin(t * 6));
      const bx = p.face > 0 ? x + 3 : x - 4;
      ctx.fillStyle = "#8a6a4a"; ctx.fillRect(bx, y - 22, 1, 15);
      ctx.fillStyle = "#1e1a18"; ctx.fillRect(bx - 2 + tw, y - 25, 5, 3); ctx.fillRect(bx - 1, y - 26, 3, 5);
      ctx.fillStyle = "#c9a54a"; ctx.fillRect(bx, y - 22, 1, 1);
    }
    if (p.carry === "chestnuts") { ctx.fillStyle = "#c9b08a"; ctx.fillRect(hx, y - 9, 3, 4); ctx.fillStyle = "#6a3a1e"; ctx.fillRect(hx, y - 10, 1, 1); ctx.fillRect(hx + 2, y - 10, 1, 1); }
    if (p.carry === "towels") { ctx.fillStyle = "#f3ead8"; ctx.fillRect(hx, y - 10, 4, 5); ctx.fillStyle = "#4f8a8c"; ctx.fillRect(hx, y - 9, 4, 1); ctx.fillStyle = "#c98a7a"; ctx.fillRect(hx, y - 7, 4, 1); }
    if (p.carry === "sack") { ctx.fillStyle = "#a89070"; ctx.fillRect(hx, y - 10, 4, 5); }
    if (p.carry === "pole") { ctx.fillStyle = "#6b4a2a"; ctx.fillRect(hx + 1, y - 24, 1, 18); ctx.fillStyle = "#ffb040"; ctx.fillRect(hx, y - 25, 3, 2); if (isNight(state.min % 1440)) lights.push({ x: hx + 1, y: y - 24, r: 10, c: "255,180,80", a: 0.8 }); }
    if (p.carry === "ornithopter") {
      // held under the arm while walking; once she stops it flaps in slow circles over her head
      const t = performance.now() / 1000;
      const flying = !walking;
      const ang = t * 1.6;
      const ox = flying ? Math.round(x + Math.cos(ang) * 11) : hx + 1;
      const oy = flying ? Math.round(y - 30 + Math.sin(ang) * 4 + Math.sin(t * 7) * 1) : y - 8;
      const flap = flying ? Math.floor(t * 10) % 2 : 0;
      const dir = flying ? (-Math.sin(ang) >= 0 ? 1 : -1) : p.face;
      if (flying) { ctx.fillStyle = "rgba(0,0,0,0.18)"; ctx.fillRect(ox - 2, Math.round(y + Math.sin(ang) * 2) - 1, 4, 1); }
      ctx.fillStyle = "#e8dcc0"; // canvas wings
      if (flap) { ctx.fillRect(ox - 4, oy - 3, 3, 2); ctx.fillRect(ox + 2, oy - 3, 3, 2); }
      else { ctx.fillRect(ox - 5, oy, 4, 1); ctx.fillRect(ox + 2, oy, 4, 1); }
      ctx.fillStyle = "#6b4a2a"; ctx.fillRect(flap ? ox - 2 : ox - 3, oy - (flap ? 1 : 0), 1, 1); ctx.fillRect(flap ? ox + 2 : ox + 3, oy - (flap ? 1 : 0), 1, 1);
      ctx.fillStyle = "#b06a3b"; ctx.fillRect(ox - 1, oy - 1, 3, 2); // copper body
      ctx.fillStyle = "#c9a54a"; ctx.fillRect(dir > 0 ? ox + 2 : ox - 2, oy - 1, 1, 1); // brass nose
      ctx.fillStyle = "#3a3632"; ctx.fillRect(dir > 0 ? ox - 2 : ox + 2, oy, 1, 1); // tail
      if (flying && Math.floor(t * 3) % 4 === 0) { ctx.fillStyle = "rgba(230,226,216,0.7)"; ctx.fillRect(dir > 0 ? ox - 3 : ox + 3, oy - 1, 1, 1); }
    }
    p.screen = [x, y - 10];
  }

  // Ignatius Thimble's time ball: hoisted up the clocktower's mast before noon and midnight,
  // and let fall on the stroke of twelve
  function timeBallLift(m) {
    const q = m % 720;
    if (q < 1.6) return 1 - (q / 1.6) ** 2;
    if (q < 3.2) return Math.sin(((q - 1.6) / 1.6) * Math.PI) * 0.12; // one small bounce
    if (q >= 702) { const k = Math.min(1, (q - 702) / 12); return k * k * (3 - 2 * k); }
    return 0;
  }
  function drawTimeBall(ax, ay, m, night) {
    const by = Math.round(ay - 9 - timeBallLift(m) * 20);
    // iron mast with a brass collar, a crosstree and a cap
    ctx.fillStyle = "#2e2a26"; ctx.fillRect(ax - 1, ay - 36, 2, 37);
    ctx.fillStyle = "#8a6a2a"; ctx.fillRect(ax - 3, ay - 3, 6, 2);
    ctx.fillStyle = "#c9a54a"; ctx.fillRect(ax - 4, ay - 36, 8, 1); ctx.fillRect(ax - 1, ay - 39, 2, 3);
    // the ball: brass with a red band, glowing from a lamp inside after dark
    ctx.fillStyle = "#2a1a10"; ctx.beginPath(); ctx.arc(ax, by, 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = night ? "#ffd27a" : "#d9a441"; ctx.beginPath(); ctx.arc(ax, by, 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#a8322a"; ctx.fillRect(ax - 5, by - 1, 10, 2);
    ctx.fillStyle = "#fff0c0"; ctx.fillRect(ax - 3, by - 4, 2, 2);
    if (night) lights.push({ x: ax, y: by, r: 22, c: "255,200,110", a: 0.85 });
  }

  // Odette's post balloon: tethered to a winch on the post office roof, let up high by day
  // and wound down to rest on the roof through the night, with a lantern under its basket
  const postBalloonAnchor = (b) => [b.x + 1.2, b.y + 2.6];
  function postBalloonLift(m) {
    if (m >= 390 && m < 410) { const k = (m - 390) / 20; return k * k * (3 - 2 * k); }
    if (m >= 410 && m < 1140) return 1;
    if (m >= 1140 && m < 1160) { const k = 1 - (m - 1140) / 20; return k * k * (3 - 2 * k); }
    return 0;
  }
  function drawPostBalloon(m, t) {
    const b = byId.post, [ax, ay] = postBalloonAnchor(b);
    const base = state.walls ? STUB : b.h + 6, lift = postBalloonLift(m);
    const sway = Math.sin(t * 0.7) * 3 * lift, bob = Math.sin(t * 1.3) * (0.5 + lift);
    const [wx, wy] = P(ax, ay + 0.25, base);
    const bx = Math.round(wx + sway), by = Math.round(wy - 6 - lift * 36 + bob);
    // tether
    ctx.strokeStyle = "rgba(40,30,24,0.8)"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(wx, wy); ctx.quadraticCurveTo(wx + sway * 0.3, (wy + by) / 2, bx, by); ctx.stroke();
    // basket with a mail sack
    ctx.fillStyle = "#6a4e34"; ctx.fillRect(bx - 3, by - 4, 6, 4); ctx.fillStyle = "#8a6a44"; ctx.fillRect(bx - 3, by - 4, 6, 1);
    ctx.fillStyle = "#f3e6c8"; ctx.fillRect(bx - 1, by - 6, 3, 2);
    ctx.strokeStyle = "#2a2a2e"; ctx.beginPath(); ctx.moveTo(bx - 3, by - 4); ctx.lineTo(bx - 6, by - 10); ctx.moveTo(bx + 3, by - 4); ctx.lineTo(bx + 6, by - 10); ctx.stroke();
    // envelope in postal red and cream stripes with a brass band
    const ey = by - 18;
    ctx.fillStyle = "#7a2f3a"; ctx.beginPath(); ctx.ellipse(bx, ey, 9, 10, 0, 0, Math.PI * 2); ctx.fill();
    ctx.save(); ctx.beginPath(); ctx.ellipse(bx, ey, 9, 10, 0, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = "#f3e6c8"; for (const k of [-6, 0, 6]) ctx.fillRect(bx + k - 1, ey - 10, 2, 20);
    ctx.fillStyle = "rgba(0,0,0,0.22)"; ctx.beginPath(); ctx.ellipse(bx + 4, ey + 2, 7, 10, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.strokeStyle = OUTLINE; ctx.beginPath(); ctx.ellipse(bx, ey, 9, 10, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = "#c9a54a"; ctx.fillRect(bx - 8, ey + 5, 16, 1);
    // little envelope badge and a pennant on top
    ctx.fillStyle = "#f3e6c8"; ctx.fillRect(bx - 3, ey - 2, 6, 4); ctx.fillStyle = "#7a2f3a"; ctx.fillRect(bx - 1, ey - 1, 2, 2);
    const fl = Math.sin(t * 4) > 0 ? 1 : 0;
    ctx.fillStyle = "#2e2a26"; ctx.fillRect(bx, ey - 13, 1, 4);
    ctx.fillStyle = "#c9a54a"; poly(ctx, [[bx + 1, ey - 13], [bx + 6, ey - 12 + fl], [bx + 1, ey - 11]], "#c9a54a");
    if (isNight(m)) {
      ctx.fillStyle = "#ffd27a"; ctx.fillRect(bx - 1, by - 1, 2, 2);
      lights.push({ x: bx, y: by, r: 14, c: "255,200,110", a: 0.6 });
    }
  }
  function drawAirship(a, t) {
    const [x, y] = P(...a.pos);
    const bob = a.docked ? Math.sin(t * 1.2) * 1.2 : Math.sin(t * 2) * 0.8;
    const cx = Math.round(x - 14), cy = Math.round(y - 18 + bob);
    // envelope
    ctx.fillStyle = "#8a5a3a"; ctx.beginPath(); ctx.ellipse(cx, cy, 30, 11, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#a8724a"; ctx.beginPath(); ctx.ellipse(cx - 2, cy - 3, 26, 7, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "rgba(40,24,12,0.6)"; for (const k of [-16, -6, 4, 14]) { ctx.beginPath(); ctx.moveTo(cx + k, cy - 10); ctx.quadraticCurveTo(cx + k + 3, cy, cx + k, cy + 10); ctx.stroke(); }
    ctx.fillStyle = "#c9a54a"; ctx.fillRect(cx - 30, cy - 1, 60, 2);
    // fins
    poly(ctx, [[cx - 28, cy], [cx - 38, cy - 9], [cx - 34, cy]], "#6b4a2a"); poly(ctx, [[cx - 28, cy], [cx - 38, cy + 8], [cx - 34, cy]], "#5a3a22");
    // gondola
    ctx.strokeStyle = "#2a2a2e"; for (const k of [-8, 8]) { ctx.beginPath(); ctx.moveTo(cx + k, cy + 9); ctx.lineTo(cx + k * 0.8, cy + 15); ctx.stroke(); }
    ctx.fillStyle = "#4a3324"; ctx.fillRect(cx - 11, cy + 15, 22, 6); ctx.fillStyle = "#c9a54a"; ctx.fillRect(cx - 11, cy + 15, 22, 1);
    const night = isNight(state.min % 1440);
    ctx.fillStyle = night ? "#ffd27a" : "#9ab8c4"; for (let k = -8; k <= 6; k += 5) ctx.fillRect(cx + k, cy + 17, 2, 2);
    if (night) lights.push({ x: cx, y: cy + 18, r: 18, c: "255,200,110", a: 0.6 });
    // propeller
    const pr = Math.abs(Math.sin(t * 25)) * 5;
    ctx.fillStyle = "#3a3a3f"; ctx.fillRect(cx + 11, cy + 17, 3, 1); ctx.fillStyle = "#c9a54a"; ctx.fillRect(cx + 14, cy + 17 - pr, 1, pr * 2 + 1);
    if (Math.random() < 0.15) particles.push({ x: cx - 8, y: cy + 14, vx: -6, vy: -3, r: 1.5, life: 0, max: 1.6, color: "#cfcac0" });
  }

  // Ada's fireworks: from nine each evening the rockets go up one by one from the rack on the
  // docks, and every third one (the last included) bursts into a turning brass cog
  const ROCKETS = { from: 21 * 60 + 1, every: 4, rise: 1.8, burst: 4.5, n: 6, top: 222 };
  const ROCKET_COLORS = ["#c0392e", "#4f9a84", "#d9a441"];
  const rocketsFired = (m) => clamp(Math.floor((m - ROCKETS.from) / ROCKETS.every) + 1, 0, ROCKETS.n);
  // the rockets in the air at minute m; k runs 0 to 1 over the climb, then over the burst
  function rocketsUp(m) {
    const rack = props.find((q) => q.kind === "rocketrack"), out = [];
    for (let i = 0; i < ROCKETS.n; i++) {
      const age = m - ROCKETS.from - i * ROCKETS.every;
      if (age < 0 || age > ROCKETS.rise + ROCKETS.burst) continue;
      const [x0, y0] = P(rack.x + 0.5, rack.y + 0.5, 14);
      const drift = (hash(i, 21) - 0.5) * 110, top = ROCKETS.top + (hash(21, i) - 0.5) * 50;
      const rising = age < ROCKETS.rise, k = rising ? age / ROCKETS.rise : (age - ROCKETS.rise) / ROCKETS.burst;
      const at = (q) => [x0 + drift * q, y0 - top * (1 - (1 - q) * (1 - q))];
      out.push({ i, rising, k, at, pos: at(rising ? k : 1), cog: i % 3 === 2 });
    }
    return out;
  }
  function lightRockets(m) {
    for (const f of rocketsUp(m)) {
      const [x, y] = f.pos;
      if (f.rising) lights.push({ x, y, r: 16, c: "255,200,120", a: 0.8 });
      else lights.push({ x, y, r: 110, c: ["255,120,90", "130,225,195", "255,200,100"][f.i % 3], a: 0.7 * (1 - f.k) });
    }
  }
  function drawRockets(m) {
    for (const f of rocketsUp(m)) {
      const [x, y] = f.pos;
      if (f.rising) {
        for (let j = 1; j < 9; j++) { const [a, b] = f.at(Math.max(0, f.k - j * 0.025)); ctx.globalAlpha = 1 - j / 9; ctx.fillStyle = j < 3 ? "#ffe08a" : "#e8702a"; ctx.fillRect(Math.round(a), Math.round(b), 1, 2); }
        ctx.globalAlpha = 1; ctx.fillStyle = "#fff3cf"; ctx.fillRect(Math.round(x) - 1, Math.round(y) - 1, 2, 3);
        continue;
      }
      const grow = 1 - Math.pow(1 - f.k, 3), fall = f.k * f.k * 14, fade = clamp((1 - f.k) * 1.8, 0, 1);
      const spark = (r, a, color, size) => { ctx.fillStyle = color; ctx.fillRect(Math.round(x + Math.cos(a) * r * grow), Math.round(y + Math.sin(a) * r * grow + fall), size, size); };
      ctx.globalAlpha = fade;
      if (f.cog) {
        // eight teeth, a rim, four spokes and a hub, turning slowly as it falls
        const turn = f.k * 0.9;
        for (let j = 0; j < 128; j++) spark(Math.floor(j / 8) % 2 ? 39 : 49, turn + (j / 128) * Math.PI * 2, j % 3 ? "#ffcf5a" : "#fff0b8", 2);
        for (let j = 0; j < 32; j++) spark(13, turn + (j / 32) * Math.PI * 2, "#ff9a4a", 1);
        for (let j = 0; j < 4; j++) for (let r = 17; r < 38; r += 4) spark(r, turn + (j * Math.PI) / 2, "#ffcf5a", 1);
      } else {
        const color = ["#ff6a4a", "#7fe0c0"][f.i % 3];
        for (let j = 0; j < 80; j++) {
          const a = hash(j, f.i) * Math.PI * 2, r = 50 * Math.sqrt(0.08 + 0.92 * hash(f.i + 3, j));
          spark(r, a, j % 4 ? color : "#ffe6a0", 2);
          ctx.globalAlpha = fade * 0.45; spark(r * 0.8, a, color, 1); ctx.globalAlpha = fade;
        }
      }
      ctx.globalAlpha = 1;
    }
  }

  // ---------------------------------------------------------------- see-through buildings
  // A building fades when it hides someone (more so the person being followed) or when the
  // pointer rests on it. With walls down every building is cut to a low stub instead.
  const STUB = 7;
  function outline(b) {
    if (b.hull) return b.hull;
    const { x, y, w, d, h } = b, r = b.roof, top = h + (r.h || 0);
    const pts = [];
    for (const z of [0, h]) pts.push([x, y, z], [x + w, y, z], [x + w, y + d, z], [x, y + d, z]);
    if (r.type === "spire") pts.push([x + w / 2, y + d / 2, top + 3 + (b.timeball ? 39 : 0)]);
    else if (r.type === "flat") pts.push([x, y, top], [x + w, y, top], [x + w, y + d, top], [x, y + d, top]);
    else if (r.dir === "x") pts.push([x, y + d / 2, top], [x + w, y + d / 2, top]);
    else pts.push([x + w / 2, y, top], [x + w / 2, y + d, top]);
    for (const c of b.chimneys) pts.push([c.x - 0.3, c.y - 0.3, c.z], [c.x + 0.3, c.y + 0.3, c.z]);
    if (b.awning) pts.push([x, y + d + 0.32, h - 6], [x + w, y + d + 0.32, h - 6]);
    if (b.scope) pts.push(r.dir === "x" ? [x + w * 0.6, y + d / 2, top + 14] : [x + w / 2, y + d * 0.6, top + 14]);
    if (b.beacon) pts.push(r.dir === "x" ? [x + w * 0.3, y + d / 2, top + 9] : [x + w / 2, y + d * 0.3, top + 9]);
    // convex hull of the projected points (monotone chain)
    const q = pts.map(([a, c, z]) => P(a, c, z)).sort((a, c) => a[0] - c[0] || a[1] - c[1]);
    const cross = (o, a, c) => (a[0] - o[0]) * (c[1] - o[1]) - (a[1] - o[1]) * (c[0] - o[0]);
    const half = (list) => { const out = []; for (const pt of list) { while (out.length > 1 && cross(out[out.length - 2], out[out.length - 1], pt) <= 0) out.pop(); out.push(pt); } out.pop(); return out; };
    return (b.hull = [...half(q), ...half(q.slice().reverse())]);
  }
  function inHull(hull, px, py) {
    let inside = false;
    for (let i = 0, j = hull.length - 1; i < hull.length; j = i++) {
      const [xi, yi] = hull[i], [xj, yj] = hull[j];
      if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }
  // does building b stand between the viewer and tile point (px, py)?
  const hides = (b, px, py) => px < b.x + b.w && py < b.y + b.d && !(px >= b.x && py >= b.y) && [6, 13].some((z) => inHull(outline(b), ...P(px, py, z)));
  function updateFades(dt) {
    let hover = null;
    if (state.mouse && !state.walls) {
      // frontmost building under the pointer
      for (const b of buildings) if (inHull(outline(b), ...state.mouse) && (!hover || b.x + b.w + b.y + b.d > hover.x + hover.w + hover.y + hover.d)) hover = b;
    }
    state.hoverBuilding = hover;
    for (const b of buildings) {
      let target = 1;
      if (b === hover) target = 0.35;
      for (const p of people) {
        if (p.inside) continue;
        if (hides(b, p.x, p.y)) target = Math.min(target, p.id === state.followId ? 0.25 : 0.55);
      }
      if (b.alpha === undefined) b.alpha = target;
      b.alpha += (target - b.alpha) * Math.min(1, dt * 8);
    }
  }
  function drawStub(b, m, t) {
    const { x, y, w, d } = b, n = lights.length;
    ctx.save();
    ctx.beginPath();
    for (const [i, pt] of [P(x - 0.1, y + d + 0.1, 0), P(x + w + 0.1, y + d + 0.1, 0), P(x + w + 0.1, y - 0.1, 0), P(x + w + 0.1, y - 0.1, STUB), P(x - 0.1, y - 0.1, STUB), P(x - 0.1, y + d + 0.1, STUB)].entries()) i ? ctx.lineTo(...pt) : ctx.moveTo(...pt);
    ctx.clip();
    drawBuilding(b, m, t);
    ctx.restore();
    lights.length = n; // no window glow from walls that are not there
    // the cut: floorboards inside the walls
    const i = 0.25;
    poly(ctx, [P(x, y, STUB), P(x + w, y, STUB), P(x + w, y + d, STUB), P(x, y + d, STUB)], shade(b.wall, 0.55), OUTLINE);
    poly(ctx, [P(x + i, y + i, STUB), P(x + w - i, y + i, STUB), P(x + w - i, y + d - i, STUB), P(x + i, y + d - i, STUB)], "#6a4e34", "rgba(30,18,10,0.5)");
    ctx.strokeStyle = "rgba(40,24,12,0.35)";
    ctx.beginPath();
    for (let k = 1; k < w * 2; k++) { const [ax, ay] = P(x + k / 2, y + i, STUB), [bx, by] = P(x + k / 2, y + d - i, STUB); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); }
    ctx.stroke();
  }
  function drawBuildingItem(b, m, t) {
    if (state.walls) return drawStub(b, m, t);
    if (b.alpha > 0.98) return drawBuilding(b, m, t);
    // draw into a scratch layer, then blend it in, so the building fades as one piece
    const hull = outline(b), xs = hull.map((q) => q[0]), ys = hull.map((q) => q[1]);
    const bx = Math.max(0, Math.floor(Math.min(...xs)) - 8), by = Math.max(0, Math.floor(Math.min(...ys)) - 40);
    const bw = Math.min(BW, Math.ceil(Math.max(...xs)) + 8) - bx, bh = Math.min(BH, Math.ceil(Math.max(...ys)) + 8) - by;
    const lc = layer.getContext("2d");
    lc.clearRect(bx, by, bw, bh);
    ctx = lc;
    try { drawBuilding(b, m, t); } finally { ctx = mainCtx; }
    ctx.globalAlpha = b.alpha;
    ctx.drawImage(layer, bx, by, bw, bh, bx, by, bw, bh);
    ctx.globalAlpha = 1;
  }

  // ---------------------------------------------------------------- frame
  function render(t) {
    const m = state.min % 1440;
    lights.length = 0;
    ctx.clearRect(0, 0, BW, BH);
    ctx.drawImage(ground, 0, 0);
    const ship = airship(m);
    if (ship.vis) { const [sx, sy] = P(ship.pos[0] - 1, ship.pos[1] + 1); ctx.fillStyle = "rgba(0,0,0,0.18)"; ctx.beginPath(); ctx.ellipse(sx, sy, 26, 9, 0, 0, Math.PI * 2); ctx.fill(); }

    // depth-sorted scene
    const items = [];
    for (const b of buildings) items.push({ x0: b.x, y0: b.y, x1: b.x + b.w, y1: b.y + b.d, h: b.h + (b.roof.h || 0) + 100, draw: () => drawBuildingItem(b, m, t) });
    for (const p of props) items.push({ x0: p.x + 0.1, y0: p.y + 0.1, x1: p.x + 0.9, y1: p.y + 0.9, h: p.kind === "mast" || p.kind === "watertower" || p.kind === "crane" ? 80 : 40, draw: () => drawProp(p, m, t) });
    for (const p of people) if (!p.inside) items.push({ x0: p.x - 0.15, y0: p.y - 0.15, x1: p.x + 0.15, y1: p.y + 0.15, h: 24, draw: () => drawPerson(p) });
    items.push({ x0: tram.x - 0.8, y0: 14.18, x1: tram.x + 0.8, y1: 14.82, h: 30, draw: () => drawTram(m) });
    items.push({ x0: trailerX(), y0: 14.2, x1: trailerX() + TRAILER.len, y1: 14.8, h: 16, draw: () => drawTrailer(m) });
    for (const q of pipePieces) items.push({ x0: q.x0, y0: q.y0, x1: q.x1, y1: q.y1, h: PIPE_Z + 6, draw: () => drawPipe(q) });
    for (const it of items) {
      const l = P(it.x0, it.y1)[0], r = P(it.x1, it.y0)[0], b = P(it.x1, it.y1)[1], top = P(it.x0, it.y0, it.h)[1];
      it.sb = [l, top, r, b];
    }
    const behind = (a, b) => {
      if (a.x1 <= b.x0) return true; if (b.x1 <= a.x0) return false;
      if (a.y1 <= b.y0) return true; if (b.y1 <= a.y0) return false;
      return a.x0 + a.y0 < b.x0 + b.y0;
    };
    const n = items.length, deps = items.map(() => []);
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const A = items[i].sb, Bb = items[j].sb;
      if (A[2] < Bb[0] || Bb[2] < A[0] || A[3] < Bb[1] || Bb[3] < A[1]) continue;
      if (behind(items[i], items[j])) deps[j].push(i); else deps[i].push(j);
    }
    const seen = new Uint8Array(n);
    const visit = (i) => { if (seen[i]) return; seen[i] = 1; for (const k of deps[i]) visit(k); items[i].draw(); };
    items.map((it, i) => [it.x0 + it.y0, i]).sort((a, b) => a[0] - b[0]).forEach(([, i]) => visit(i));

    // particles
    for (const q of particles) {
      const k = q.life / q.max;
      ctx.globalAlpha = (1 - k) * 0.85;
      ctx.fillStyle = q.color;
      ctx.beginPath(); ctx.arc(q.x, q.y, q.r * (1 + k * 1.5), 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    drawPostBalloon(m, t);
    if (ship.vis) drawAirship(ship, t);
    lightRockets(m);

    // night: darken, then cut holes for lights and add a warm glow
    const [alpha, tint] = sample(LIGHT, m);
    if (alpha > 0.01) {
      const d = dark.getContext("2d");
      d.globalCompositeOperation = "source-over";
      d.clearRect(0, 0, BW, BH);
      d.fillStyle = tint; d.globalAlpha = alpha; d.fillRect(0, 0, BW, BH); d.globalAlpha = 1;
      d.globalCompositeOperation = "destination-out";
      for (const L of lights) {
        const g = d.createRadialGradient(L.x, L.y, 0, L.x, L.y, L.r);
        g.addColorStop(0, `rgba(0,0,0,${0.9 * L.a})`); g.addColorStop(1, "rgba(0,0,0,0)");
        d.fillStyle = g; d.fillRect(L.x - L.r, L.y - L.r, L.r * 2, L.r * 2);
      }
      ctx.globalCompositeOperation = "source-atop";
      ctx.drawImage(dark, 0, 0);
      ctx.globalCompositeOperation = "lighter";
      const strength = alpha / 0.66;
      for (const L of lights) {
        const g = ctx.createRadialGradient(L.x, L.y, 0, L.x, L.y, L.r * 0.7);
        g.addColorStop(0, `rgba(${L.c},${0.35 * L.a * strength})`); g.addColorStop(1, `rgba(${L.c},0)`);
        ctx.fillStyle = g; ctx.fillRect(L.x - L.r, L.y - L.r, L.r * 2, L.r * 2);
      }
      ctx.globalCompositeOperation = "source-over";
    }
    drawRockets(m);
  }

  // ---------------------------------------------------------------- camera & screen
  const cam = { x: P(N / 2, N / 2)[0], y: P(N / 2, N / 2, 30)[1], zoom: 2, tx: null, ty: null };
  let W = 0, H = 0, DPR = 1;
  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = innerWidth; H = innerHeight;
    view.width = Math.round(W * DPR); view.height = Math.round(H * DPR);
    const fit = Math.min(W / (BW - 60), H / (BH - 80));
    cam.zoom = clamp(Math.round(fit * 1.2 * 2) / 2, 1, 6);
  }
  const toScreen = (bx, by) => [(bx - cam.x) * cam.zoom + W / 2, (by - cam.y) * cam.zoom + H / 2];
  const toBuf = (sx, sy) => [(sx - W / 2) / cam.zoom + cam.x, (sy - H / 2) / cam.zoom + cam.y];

  // a far-off industrial skyline: chimneys, domes, gasometers and a giant gear
  const skyline = document.createElement("canvas");
  skyline.width = 1600; skyline.height = 220;
  (function buildSkyline() {
    const c = skyline.getContext("2d");
    const layer = (seed, base, col, scale) => {
      c.fillStyle = col;
      let x = 0;
      while (x < skyline.width) {
        const r = hash(x + seed, seed), w = (20 + r * 60) * scale, kind = Math.floor(hash(seed, x) * 6);
        const h = (40 + hash(x, seed * 3) * 70) * scale;
        c.fillRect(x, base - h, w, h);
        if (kind === 0) { c.fillRect(x + w * 0.3, base - h - 50 * scale, 8 * scale, 50 * scale); c.fillRect(x + w * 0.65, base - h - 34 * scale, 6 * scale, 34 * scale); }
        if (kind === 1) { c.beginPath(); c.arc(x + w / 2, base - h, w / 2, Math.PI, 0); c.fill(); c.fillRect(x + w / 2 - 1, base - h - w / 2 - 12 * scale, 2, 12 * scale); }
        if (kind === 2) { c.beginPath(); c.moveTo(x, base - h); c.lineTo(x + w / 2, base - h - 30 * scale); c.lineTo(x + w, base - h); c.fill(); }
        if (kind === 3) { const r2 = 26 * scale; c.beginPath(); for (let i = 0; i < 32; i++) { const a = (i / 32) * Math.PI * 2, rr = i % 2 ? r2 : r2 * 0.82; c.lineTo(x + w / 2 + Math.cos(a) * rr, base - h - r2 * 0.6 + Math.sin(a) * rr); } c.fill(); }
        if (kind === 4) { c.fillRect(x - 4 * scale, base - h * 0.6, w + 8 * scale, h * 0.6); c.fillRect(x + w / 2 - 2, base - h - 70 * scale, 4 * scale, 70 * scale); }
        x += w + hash(seed, x * 7) * 18 * scale;
      }
      c.fillRect(0, base, skyline.width, skyline.height - base);
    };
    layer(11, 190, "rgba(70,44,26,0.55)", 0.8);
    layer(37, 205, "rgba(46,28,16,0.85)", 1.1);
  })();
  const haze = Array.from({ length: 6 }, (_, i) => ({ x: hash(i, 9) * 1.4 - 0.2, y: 0.15 + hash(9, i) * 0.4, r: 120 + hash(i, i) * 160, v: 0.004 + hash(i, 2) * 0.006 }));

  function present(now) {
    const m = state.min % 1440;
    const [top, bottom] = sample(SKY, m);
    const g = vctx.createLinearGradient(0, 0, 0, view.height);
    g.addColorStop(0, top); g.addColorStop(1, bottom);
    vctx.setTransform(1, 0, 0, 1, 0, 0);
    vctx.fillStyle = g; vctx.fillRect(0, 0, view.width, view.height);
    vctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (isNight(m)) {
      vctx.fillStyle = "rgba(255,235,200,0.55)";
      for (let i = 0; i < 70; i++) { const sx = hash(i, 1) * W, sy = hash(1, i) * H * 0.6; if (Math.sin(now / 700 + i) > -0.6) vctx.fillRect(Math.round(sx), Math.round(sy), 1, 1); }
    }
    // far skyline with a little parallax, then drifting smog
    const night = isNight(m), dusk = sample(LIGHT, m)[0] / 0.68;
    const horizon = toScreen(0, OY + N * TH * 0.55)[1];
    const sx0 = (-(cam.x - BW / 2) * cam.zoom * 0.25) % skyline.width;
    vctx.globalAlpha = 1 - dusk * 0.55;
    for (let k = -1; k <= Math.ceil(W / skyline.width) + 1; k++) vctx.drawImage(skyline, sx0 + k * skyline.width, horizon - skyline.height, skyline.width, skyline.height);
    vctx.fillStyle = "rgba(46,28,16,0.85)"; vctx.fillRect(0, horizon - 1, W, H - horizon + 1);
    vctx.globalAlpha = 1;
    for (const h of haze) {
      const hx = (((h.x + now / 1000 * h.v) % 1.4) - 0.2) * W, hy = h.y * H;
      const g2 = vctx.createRadialGradient(hx, hy, 0, hx, hy, h.r);
      g2.addColorStop(0, night ? "rgba(40,26,16,0.25)" : "rgba(150,110,70,0.22)"); g2.addColorStop(1, "rgba(0,0,0,0)");
      vctx.fillStyle = g2; vctx.fillRect(hx - h.r, hy - h.r, h.r * 2, h.r * 2);
    }
    vctx.imageSmoothingEnabled = false;
    const [ox, oy] = toScreen(0, 0);
    vctx.drawImage(buf, ox, oy, BW * cam.zoom, BH * cam.zoom);
    // sepia grade and vignette over everything
    vctx.globalCompositeOperation = "multiply";
    vctx.fillStyle = "#f2d9b0"; vctx.fillRect(0, 0, W, H);
    vctx.globalCompositeOperation = "source-over";
    const vg = vctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
    vg.addColorStop(0, "rgba(30,18,8,0)"); vg.addColorStop(1, "rgba(30,18,8,0.55)");
    vctx.fillStyle = vg; vctx.fillRect(0, 0, W, H);

    // bubbles and labels in screen space
    vctx.textBaseline = "middle";
    const drawBubble = (sx, sy, text, opts = {}) => {
      vctx.font = `${opts.size || 14}px "IM Fell English", Georgia, serif`;
      const w = vctx.measureText(text).width + 16, h = (opts.size || 14) + 12;
      const x = Math.round(sx - w / 2), y = Math.round(sy - h - 8);
      vctx.globalAlpha = opts.alpha ?? 1;
      vctx.fillStyle = opts.bg || "#f3e6c8"; vctx.strokeStyle = opts.edge || "#6b4a22"; vctx.lineWidth = 1.5;
      vctx.beginPath(); vctx.roundRect(x, y, w, h, 6); vctx.fill(); vctx.stroke();
      vctx.beginPath(); vctx.moveTo(sx - 5, y + h); vctx.lineTo(sx, y + h + 7); vctx.lineTo(sx + 5, y + h); vctx.closePath(); vctx.fill();
      vctx.beginPath(); vctx.moveTo(sx - 5, y + h); vctx.lineTo(sx, y + h + 7); vctx.lineTo(sx + 5, y + h); vctx.stroke();
      vctx.fillStyle = opts.fg || "#241708"; vctx.fillText(text, x + 8, y + h / 2 + 1);
      vctx.globalAlpha = 1;
    };
    for (const p of people) {
      if (p.inside || !p.screen) continue;
      const [sx, sy] = toScreen(p.screen[0], p.screen[1] - 10);
      const hovered = state.hoverId === p.id || state.selId === p.id;
      if (p.bubble && now - p.bubble.t < 3200) drawBubble(sx, sy, p.bubble.text, { alpha: Math.min(1, (3200 - (now - p.bubble.t)) / 400) });
      else if (hovered) drawBubble(sx, sy, p.name, { bg: "#2a1f17", fg: "#f3e6c8", edge: "#d9a441" });
      if (state.selId === p.id) { const [fx, fy] = toScreen(...P(p.x, p.y)); vctx.strokeStyle = "#d9a441"; vctx.lineWidth = 2; vctx.beginPath(); vctx.ellipse(fx, fy, 6 * cam.zoom, 3 * cam.zoom, 0, 0, Math.PI * 2); vctx.stroke(); }
    }
    for (let i = floaters.length - 1; i >= 0; i--) {
      const f = floaters[i], age = now - f.t;
      if (age > f.dur) { floaters.splice(i, 1); continue; }
      const [sx, sy] = toScreen(f.x, f.y - age / 120);
      drawBubble(sx, sy, f.text, { size: f.boom ? 20 : 14, bg: f.boom ? "#ffd27a" : "#f3e6c8", alpha: Math.min(1, (f.dur - age) / 500) });
    }
  }

  // ---------------------------------------------------------------- simulation loop
  let last = performance.now();
  function tick(now) {
    const realDt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const dt = realDt * MIN_PER_SEC * state.speed; // game minutes
    state.min += dt;
    const m = state.min % 1440;
    // hourly bell
    const hour = Math.floor(state.min / 60);
    if (hour !== state.lastHour) {
      if (state.lastHour >= 0 && state.speed > 0) { const c = byId.clock; const [bx, by] = P(c.x + c.w / 2, c.y + c.d, c.h + 6); floaters.push({ x: bx, y: by, text: `♪ Bong × ${((hour % 12) || 12)}`, t: now, dur: 2200 }); }
      // a breath of steam as the time ball lands at noon and midnight
      if (state.lastHour >= 0 && hour % 12 === 0 && !state.walls) { const c = byId.clock; puff({ x: c.x + c.w / 2, y: c.y + c.d / 2, z: c.h + c.roof.h + 6 }, 8, "#efe8dc"); }
      state.lastHour = hour;
    }
    if (dt > 0) {
      // substeps keep walking smooth at high speed
      const steps = Math.max(1, Math.ceil(dt / 0.5));
      for (let k = 0; k < steps; k++) { for (const p of people) updatePerson(p, dt / steps); updateTram(dt / steps); }
      state.stoke = Math.max(0, state.stoke - dt * 0.08);
      state.tower = Math.max(0, state.tower - dt * 0.012);
      for (const b of buildings) b.occ = 0;
      for (const p of people) if (p.inside && byId[p.inside]) byId[p.inside].occ++;
      // chimney smoke
      if (!state.walls) for (const b of buildings) for (const c of b.chimneys) {
        const rate = c.big ? 1.2 + state.stoke * 4 : b.occ > 0 || (b.id === "tavern" && state.tavernOpen) ? 0.5 : 0.06;
        if (Math.random() < rate * realDt * 4 * Math.max(1, state.speed / 2)) puff(c, 1, c.big ? "#bdb6aa" : "#d8d4cc", c.big ? 1.4 : 1);
      }
      if (Math.random() < realDt * 1.2) { const g = grates[Math.floor(Math.random() * grates.length)]; puff({ x: g.x, y: g.y, z: 0 }, 3, "#e8e4dc", 0.5); }
      for (const b of buildings) if (!state.walls && b.valve && Math.random() < realDt * 0.08) puff(b.valve, 4, "#efe8dc", 0.7);
      for (const p of props) if (p.kind === "brazier" && brazierLit(state.min % 1440) && Math.random() < realDt * 0.9) puff({ x: p.x + 0.5, y: p.y + 0.5, z: 22 }, 1, "#b8b0a4", 0.4);
      for (const p of props) if (p.kind === "valve" && Math.random() < realDt * 0.15) puff({ x: p.x + 0.7, y: p.y + 0.3, z: 16 }, 3, "#efe8dc", 0.6);
      if (Math.random() < realDt * 0.25) { const q = pipePieces[Math.floor(Math.random() * pipePieces.length)]; puff({ x: q.p0[0], y: q.p0[1], z: PIPE_Z }, 2, "#efe8dc", 0.4); }
    }
    // particles update in real time
    for (let i = particles.length - 1; i >= 0; i--) {
      const q = particles[i];
      q.life += realDt; if (q.life > q.max) { particles.splice(i, 1); continue; }
      q.x += q.vx * realDt; q.y += q.vy * realDt;
      if (q.drag) { q.vx *= 0.94; q.vy = q.vy * 0.94 - 4 * realDt; }
    }
    if (particles.length > 900) particles.splice(0, particles.length - 900);
    // follow camera
    if (state.followId) {
      const p = people.find((q) => q.id === state.followId);
      const [tx, ty] = p.inside ? P(...placeTile(p.inside).map((v) => v + 0.5)) : P(p.x, p.y, 16);
      cam.x = lerp(cam.x, tx, 0.08); cam.y = lerp(cam.y, ty, 0.08);
    }
    updateFades(realDt);
    render(now / 1000);
    present(now);
    updateUI(m);
    requestAnimationFrame(tick);
  }

  // ---------------------------------------------------------------- UI
  const $ = (id) => document.getElementById(id);
  const list = $("folkList");
  list.innerHTML = people.map((p) => `<div class="person" data-id="${p.id}"><span class="swatch" style="background:${p.look.coat}"></span><div><div class="nm">${p.name}</div><div class="act" id="act-${p.id}"></div></div></div>`).join("");
  list.addEventListener("click", (e) => { const el = e.target.closest(".person"); if (el) select(el.dataset.id); });
  $("folkToggle").addEventListener("click", () => $("folk").classList.toggle("open"));
  function activity(p) {
    if (p.inside === "airship") return airship(state.min % 1440).vis ? "Aboard the airship" : "Away on the airship";
    if (p.inside) return `Inside ${placeName(p.inside)}`;
    if (onIce(p) && !p.inside && p.path) return p.doing;
    if (p.path && p.path.length) return `Walking to ${p.going}`;
    return p.now || p.doing;
  }
  function select(id) {
    state.selId = id; state.followId = id;
    $("card").classList.add("show");
    $("folk").classList.remove("open");
    const p = people.find((q) => q.id === id);
    $("cName").textContent = p.name;
    $("cRole").textContent = p.role;
    $("cSched").innerHTML = p.sched.map((s, i) => `<li data-i="${i}"><span>${fmt(s.at)}</span><span>${s.label}</span></li>`).join("");
    document.querySelectorAll(".person").forEach((el) => el.classList.toggle("sel", el.dataset.id === id));
  }
  $("cClose").addEventListener("click", () => { state.selId = state.followId = null; $("card").classList.remove("show"); document.querySelectorAll(".person").forEach((el) => el.classList.remove("sel")); });
  let lastUi = 0, tipAt = null;
  function updateUI(m) {
    const now = performance.now();
    if (now - lastUi < 150) return;
    lastUi = now;
    $("time").textContent = fmt(m);
    const hb = state.hoverBuilding, tip = $("tip");
    if (hb && tipAt && !state.hoverId) { tip.textContent = hb.name; tip.style.left = `${tipAt[0] + 14}px`; tip.style.top = `${tipAt[1] + 12}px`; tip.classList.add("show"); }
    else tip.classList.remove("show");
    $("day").textContent = `Day ${Math.floor(state.min / 1440) + 1}`;
    for (const p of people) $(`act-${p.id}`).textContent = activity(p);
    if (state.selId) {
      const p = people.find((q) => q.id === state.selId);
      $("cNow").textContent = activity(p);
      document.querySelectorAll("#cSched li").forEach((li) => li.classList.toggle("cur", Number(li.dataset.i) === p.entry));
    }
  }
  $("speeds").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    state.speed = Number(b.dataset.s);
    document.querySelectorAll("#speeds button").forEach((x) => x.classList.toggle("on", x === b));
  });
  const zoomBy = (f, sx = W / 2, sy = H / 2) => {
    const [bx, by] = toBuf(sx, sy);
    cam.zoom = clamp(cam.zoom * f, 1, 8);
    const [nx, ny] = toBuf(sx, sy);
    cam.x += bx - nx; cam.y += by - ny;
  };
  $("zIn").addEventListener("click", () => zoomBy(1.25));
  $("walls").addEventListener("click", () => {
    state.walls = !state.walls;
    $("walls").classList.toggle("on", state.walls);
    $("walls").setAttribute("aria-pressed", state.walls);
  });
  $("zOut").addEventListener("click", () => zoomBy(0.8));
  view.addEventListener("wheel", (e) => { e.preventDefault(); zoomBy(e.deltaY < 0 ? 1.12 : 0.89, e.clientX, e.clientY); }, { passive: false });

  // drag to pan, pinch to zoom, click to select
  const pointers = new Map();
  let drag = null, pinch = null;
  view.addEventListener("pointerdown", (e) => {
    view.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    if (pointers.size === 1) drag = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y, moved: false };
    if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), z: cam.zoom }; drag = null; }
  });
  view.addEventListener("pointermove", (e) => {
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, [e.clientX, e.clientY]);
    if (pinch && pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      zoomBy((pinch.z * d / pinch.d) / cam.zoom, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
      return;
    }
    if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) { drag.moved = true; view.classList.add("dragging"); state.followId = null; state.mouse = null; }
      if (drag.moved) { cam.x = drag.cx - dx / cam.zoom; cam.y = drag.cy - dy / cam.zoom; }
      return;
    }
    const hit = pick(e.clientX, e.clientY);
    state.hoverId = hit ? hit.id : null;
    view.style.cursor = hit ? "pointer" : "";
    if (e.pointerType === "mouse") { state.mouse = toBuf(e.clientX, e.clientY); tipAt = [e.clientX, e.clientY]; }
  });
  const end = (e) => {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = null;
    if (drag && !drag.moved && e.type === "pointerup") { const hit = pick(e.clientX, e.clientY); if (hit) select(hit.id); }
    if (pointers.size === 0) { drag = null; view.classList.remove("dragging"); }
  };
  view.addEventListener("pointerup", end);
  view.addEventListener("pointerleave", () => { state.mouse = null; });
  view.addEventListener("pointercancel", end);
  function pick(sx, sy) {
    let best = null, bd = 1e9;
    for (const p of people) {
      if (p.inside || !p.screen) continue;
      const [px, py] = toScreen(p.screen[0], p.screen[1]);
      const d = Math.hypot(px - sx, py - sy);
      if (d < Math.max(18, 9 * cam.zoom) && d < bd) { best = p; bd = d; }
    }
    return best;
  }

  addEventListener("resize", resize);
  resize();
  drawGround();
  // lamps start lit if the page opens at night
  const m0 = state.min % 1440;
  if (m0 > 1140 || m0 < 330) lamps.forEach((l) => (l.lit = true));
  // a little starting life: smoke in the air already
  for (let i = 0; i < 60; i++) for (const b of buildings) for (const c of b.chimneys) if (c.big || Math.random() < 0.1) { puff(c, 1); }
  // sanity checks for changes to the town: returns a list of problems (empty when all is well)
  function check() {
    const out = [], hub = places.fountain;
    const reach = (t) => t && (t[0] === hub[0] && t[1] === hub[1] || bfs(hub[0], hub[1], t[0], t[1]));
    const ids = new Set();
    for (const b of buildings) {
      if (ids.has(b.id)) out.push(`duplicate id ${b.id}`);
      ids.add(b.id);
      if (b.x < 0 || b.y < 0 || b.x + b.w > N || b.y + b.d > N) out.push(`${b.id} is outside the map`);
      for (const o of buildings) if (o !== b && b.x < o.x + o.w && o.x < b.x + b.w && b.y < o.y + o.d && o.y < b.y + b.d) out.push(`${b.id} overlaps ${o.id}`);
      for (const p of props) if (p.x >= b.x && p.x < b.x + b.w && p.y >= b.y && p.y < b.y + b.d) out.push(`${b.id} covers a ${p.kind} at ${p.x},${p.y}`);
      for (let i = b.x; i < b.x + b.w; i++) for (let j = b.y; j < b.y + b.d; j++) if (isStreet(i, j) || isPlaza(i, j) || isDock(i, j) || isRink(i, j)) out.push(`${b.id} sits on a street at ${i},${j}`);
      if (!reach(b.doorTile)) out.push(`${b.id} door ${b.doorTile} cannot be reached`);
    }
    const tiles = new Set();
    for (const p of props) { const k = `${p.x},${p.y}`; if (tiles.has(k)) out.push(`two props on ${k}`); tiles.add(k); }
    for (const l of lamps) if (!l.stand || !reach(l.stand)) out.push(`lamp at ${l.x},${l.y} cannot be reached`);
    for (const id in places) if (!reach(places[id])) out.push(`place ${id} cannot be reached`);
    const pids = new Set();
    for (const p of people) {
      if (pids.has(p.id)) out.push(`duplicate person ${p.id}`);
      pids.add(p.id);
      if (!byId[p.home] && p.home !== "airship") out.push(`${p.id} has an unknown home ${p.home}`);
      p.sched.forEach((e, i) => {
        if (i && e.at <= p.sched[i - 1].at) out.push(`${p.id}: entry ${e.label} is out of order`);
        for (const st of e.steps) if (st.go !== undefined) {
          const t = Array.isArray(st.go) ? st.go : placeTile(st.go);
          if (!t) out.push(`${p.id}: unknown place ${st.go}`);
          else if (!reach(t)) out.push(`${p.id}: ${st.go} cannot be reached`);
        }
      });
    }
    return out;
  }
  // test hook: window.__town.set(minutes) jumps the clock
  window.__town = { outline, hides, state, people, lamps, set(min) { state.min = min; for (const p of people) { p.entry = -1; } }, buildings, props, check };
  requestAnimationFrame(tick);
})();
