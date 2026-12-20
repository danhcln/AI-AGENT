// Chuyển từ Hermes Virtual Office (MIT) src/lib/office/nav.ts @ 1d23350d7df734b551bea52167d02aeaf23158e2
// bằng scripts/port-engine.mjs (bỏ kiểu TypeScript, đổi import). Xem THIRD_PARTY_NOTICES.md.
import { blockingFootprints, FLOOR, FOOTPRINTS, HALF_D, HALF_W, LEVEL_BOUNDS, OPENINGS, STAIR_FLIGHT_TOP, STAIR_FOOT, STAIR_TOP, STAIRS, WALL_T } from './layout.js';
export const CELL = 0.5;
export const BODY_R = 0.34;
const COLS = Math.ceil(FLOOR.width / CELL);
const ROWS = Math.ceil(FLOOR.depth / CELL);
export const worldX = (cx)=>-HALF_W + (cx + 0.5) * CELL;
export const worldZ = (cz)=>-HALF_D + (cz + 0.5) * CELL;
export const gridX = (x)=>Math.floor((x + HALF_W) / CELL);
export const gridZ = (z)=>Math.floor((z + HALF_D) / CELL);
const wallsAt = (level)=>FOOTPRINTS.filter((f)=>f.kind === 'wall' && f.level === level);
const propsAt = (level)=>blockingFootprints().filter((f)=>f.level === level);
const wallsByLevel = {
    0: wallsAt(0),
    1: wallsAt(1)
};
const propsByLevel = {
    0: propsAt(0),
    1: propsAt(1)
};
function inside(f, x, z, pad) {
    return Math.abs(x - f.x) < f.hw + pad && Math.abs(z - f.z) < f.hd + pad;
}
function inOpening(x, z, pad, level) {
    return OPENINGS.some((o)=>o.level === level && Math.abs(x - o.x) < o.hw - pad && Math.abs(z - o.z) < o.hd + 0.6);
}
export function onStairFlight(x, z) {
    return x > STAIRS.x1 - 0.15 && x < STAIRS.x2 + 0.15 && z < STAIRS.z2 && z > STAIR_FLIGHT_TOP;
}
export function onStairLanding(x, z) {
    return x > STAIRS.x1 - 0.15 && x < STAIRS.x2 + 0.15 && z <= STAIR_FLIGHT_TOP && z > STAIRS.z1 - 0.4;
}
export const stairCentre = STAIR_FOOT;
export function onStairArea(x, z) {
    return x > STAIRS.x1 - 0.3 && x < STAIRS.x2 + 0.3 && z <= STAIRS.z2 + 0.35 && z >= STAIRS.z1 - 0.45;
}
export function blocked(x, z, pad = BODY_R, opts = {}) {
    const level = opts.level ?? 0;
    const b = LEVEL_BOUNDS[level];
    if (x < b.x1 + WALL_T + BODY_R * 0.5 || x > b.x2 - WALL_T - BODY_R * 0.5 || z < b.z1 + WALL_T + BODY_R * 0.5 || z > b.z2 - WALL_T - BODY_R * 0.5) {
        return true;
    }
    if (onStairFlight(x, z) && !opts.onStair) return true;
    if (level === 1 && onStairLanding(x, z)) return false;
    for (const w of wallsByLevel[level]){
        if (inside(w, x, z, pad) && !inOpening(x, z, pad, level)) return true;
    }
    if (opts.allowWater) return false;
    if (opts.settling) return false;
    for (const p of propsByLevel[level]){
        if (opts.allowSeat && p.kind === 'seat') continue;
        if (inside(p, x, z, pad)) return true;
    }
    return false;
}
const walkable = {
    0: new Uint8Array(COLS * ROWS),
    1: new Uint8Array(COLS * ROWS)
};
function buildGrid() {
    for (const level of [
        0,
        1
    ]){
        for(let cz = 0; cz < ROWS; cz++){
            for(let cx = 0; cx < COLS; cx++){
                const ok = blocked(worldX(cx), worldZ(cz), BODY_R, {
                    level
                }) ? 0 : 1;
                walkable[level][cz * COLS + cx] = ok;
            }
        }
    }
}
buildGrid();
function free(cx, cz, level) {
    if (cx < 0 || cz < 0 || cx >= COLS || cz >= ROWS) return false;
    return walkable[level][cz * COLS + cx] === 1;
}
function nearestFree(cx, cz, level, maxRings = 14) {
    if (free(cx, cz, level)) return [
        cx,
        cz
    ];
    for(let r = 1; r <= maxRings; r++){
        for(let dx = -r; dx <= r; dx++){
            for(let dz = -r; dz <= r; dz++){
                if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
                if (free(cx + dx, cz + dz, level)) return [
                    cx + dx,
                    cz + dz
                ];
            }
        }
    }
    return null;
}
const STEPS = [
    [
        1,
        0
    ],
    [
        -1,
        0
    ],
    [
        0,
        1
    ],
    [
        0,
        -1
    ],
    [
        1,
        1
    ],
    [
        1,
        -1
    ],
    [
        -1,
        1
    ],
    [
        -1,
        -1
    ]
];
function routeOnLevel(from, to, level) {
    const start = nearestFree(gridX(from.x), gridZ(from.z), level);
    const goal = nearestFree(gridX(to.x), gridZ(to.z), level);
    if (!start || !goal) return [];
    if (start[0] === goal[0] && start[1] === goal[1]) return [
        {
            x: to.x,
            z: to.z
        }
    ];
    const n = COLS * ROWS;
    const g = new Float32Array(n).fill(Infinity);
    const f = new Float32Array(n).fill(Infinity);
    const prev = new Int32Array(n).fill(-1);
    const closed = new Uint8Array(n);
    const idx = (cx, cz)=>cz * COLS + cx;
    const goalI = idx(goal[0], goal[1]);
    const h = (cx, cz)=>Math.hypot(cx - goal[0], cz - goal[1]) * 1.0001;
    const startI = idx(start[0], start[1]);
    g[startI] = 0;
    f[startI] = h(start[0], start[1]);
    const heap = [
        startI
    ];
    const push = (i)=>{
        heap.push(i);
        let c = heap.length - 1;
        while(c > 0){
            const p = c - 1 >> 1;
            if (f[heap[p]] <= f[heap[c]]) break;
            [heap[p], heap[c]] = [
                heap[c],
                heap[p]
            ];
            c = p;
        }
    };
    const pop = ()=>{
        const top = heap[0];
        const last = heap.pop();
        if (heap.length) {
            heap[0] = last;
            let p = 0;
            for(;;){
                const l = 2 * p + 1;
                const r = l + 1;
                let m = p;
                if (l < heap.length && f[heap[l]] < f[heap[m]]) m = l;
                if (r < heap.length && f[heap[r]] < f[heap[m]]) m = r;
                if (m === p) break;
                [heap[p], heap[m]] = [
                    heap[m],
                    heap[p]
                ];
                p = m;
            }
        }
        return top;
    };
    let guard = 0;
    const MAX_EXPAND = 24000;
    while(heap.length && guard++ < MAX_EXPAND){
        const cur = pop();
        if (cur === goalI) break;
        if (closed[cur]) continue;
        closed[cur] = 1;
        const cx = cur % COLS;
        const cz = (cur - cx) / COLS;
        for (const [dx, dz] of STEPS){
            const nx = cx + dx;
            const nz = cz + dz;
            if (!free(nx, nz, level)) continue;
            if (dx !== 0 && dz !== 0 && (!free(cx + dx, cz, level) || !free(cx, cz + dz, level))) continue;
            const ni = idx(nx, nz);
            if (closed[ni]) continue;
            const step = dx !== 0 && dz !== 0 ? 1.4142 : 1;
            const ng = g[cur] + step;
            if (ng < g[ni]) {
                g[ni] = ng;
                f[ni] = ng + h(nx, nz);
                prev[ni] = cur;
                push(ni);
            }
        }
    }
    if (prev[goalI] === -1 && goalI !== startI) return [];
    const cells = [];
    for(let c = goalI; c !== -1 && cells.length < 4000; c = prev[c]){
        cells.push(c);
        if (c === startI) break;
    }
    if (cells[cells.length - 1] !== startI) return [];
    cells.reverse();
    const pts = [];
    const dir = (a, b)=>{
        const ax = a % COLS;
        const az = (a - ax) / COLS;
        const bx = b % COLS;
        const bz = (b - bx) / COLS;
        return `${Math.sign(bx - ax)},${Math.sign(bz - az)}`;
    };
    for(let i = 0; i < cells.length; i++){
        const isCorner = i === 0 || i === cells.length - 1 || dir(cells[i - 1], cells[i]) !== dir(cells[i], cells[i + 1]);
        if (!isCorner) continue;
        const cx = cells[i] % COLS;
        const cz = (cells[i] - cx) / COLS;
        pts.push({
            x: worldX(cx),
            z: worldZ(cz)
        });
    }
    pts[pts.length - 1] = {
        x: to.x,
        z: to.z
    };
    return pts;
}
export function route(from, to, level = 0) {
    return routeOnLevel(from, to, level);
}
export function planRoute(from, target) {
    const legs = routeBetween({
        x: from.x,
        z: from.z,
        level: from.level
    }, {
        x: target.x,
        z: target.z,
        level: from.targetLevel
    });
    return legs.length ? legs : [
        {
            x: target.x,
            z: target.z,
            level: from.targetLevel
        }
    ];
}
export function routeBetween(from, to) {
    if (from.level === to.level) {
        return routeOnLevel(from, to, from.level).map((p)=>({
                ...p,
                level: from.level
            }));
    }
    const up = from.level === 0;
    const toStair = up ? routeOnLevel(from, STAIR_FOOT, 0) : routeOnLevel(from, STAIR_TOP, 1);
    const fromStair = up ? routeOnLevel(STAIR_TOP, to, 1) : routeOnLevel(STAIR_FOOT, to, 0);
    if (!toStair.length || !fromStair.length) return [];
    if (up) {
        return [
            ...toStair.map((p)=>({
                    ...p,
                    level: 0
                })),
            {
                x: STAIR_TOP.x,
                z: STAIR_TOP.z,
                level: 1
            },
            ...fromStair.map((p)=>({
                    ...p,
                    level: 1
                }))
        ];
    }
    return [
        ...toStair.map((p)=>({
                ...p,
                level: 1
            })),
        {
            x: STAIR_TOP.x,
            z: STAIR_TOP.z,
            level: 0
        },
        {
            x: STAIR_FOOT.x,
            z: STAIR_FOOT.z,
            level: 0
        },
        ...fromStair.map((p)=>({
                ...p,
                level: 0
            }))
    ];
}
export const NAV_DEBUG = {
    COLS,
    ROWS,
    walkable
};
