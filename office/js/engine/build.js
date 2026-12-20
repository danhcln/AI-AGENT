// Chuyển từ Hermes Virtual Office (MIT) src/lib/office/build.ts @ 1d23350d7df734b551bea52167d02aeaf23158e2
// bằng scripts/port-engine.mjs (bỏ kiểu TypeScript, đổi import). Xem THIRD_PARTY_NOTICES.md.
// P4 (3D Dev): đã chỉnh cho AI Solutions; các chỗ đổi có chú thích "P4".
import * as THREE from '../../vendor/three.module.js';
import { rbox } from './bevel.js';
import { carpetGrey, glassReal, goldAccent, marbleLight, plasterClean, stoneDark, woodPanelDark, woodWarm } from './materials.js';
import { BARS, BBQ, DINING_SETS, diningChairs, diningChairFacing, BOARD_COLUMNS, CEILING_Y, CEO_SUITE, CONFERENCE, DESKS, DESK_CHAIR, DOOR, FLOOR, FOOTPRINTS, GARDEN_BEDS, GYM, PLANTING, SUNBEDS, HALF_D, HALF_W, KANBAN_BOARD, LEVEL_H, LOUNGE, LOUNGE_TABLE, LOUNGE_TV, ROOM_PROPS, TERRACE_PROPS, DARTBOARD, DART_THROW, RACING_RIGS, RACING_SEAT_H, BOWLING, PIN_R, PIN_H, BALL_R, PIN_OFFSETS, courtyardWallSegments, MEETING_ROOMS, MEETING_ROOM_IDS, MEETING_TABLES, PANTRY, PANTRY_COUNTER, PANTRY_COFFEE_Z, PANTRY_SINK_Z, PANTRY_STOOLS, PANTRY_STOOL_GAP, FRIDGE, WATER_COOLER, POOL, WATER_Y, POOL_BENCHES, POOL_LOUNGERS, RECEPTION, ROOMS, ROOM_PLAQUES, PLAQUE_T, PLAQUE_W, PLAQUE_H, STAIRS, STAIR_FLIGHT_TOP, STAIR_RAIL_EXTENSION, WALL_H, WALL_T, paletteFor, roomById, WEST_SPLITS, DEPARTMENT_ROOMS } from './layout.js';
import { HEALTH_COLOR } from './health.js';
const stdMat = (color, o = {})=>new THREE.MeshStandardMaterial({
        color,
        metalness: o.metal ?? 0,
        roughness: o.rough ?? 0.75,
        emissive: o.emissive ?? 0x000000,
        emissiveIntensity: o.ei ?? (o.emissive ? 0.9 : 0)
    });
const box = (w, h, d, color, o = {})=>new THREE.Mesh(new THREE.BoxGeometry(w, h, d), stdMat(color, o));
const cyl = (rt, rb, h, color, seg = 14, metal = 0)=>new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), stdMat(color, {
        metal,
        rough: 0.6
    }));
function canvasTex(size, draw) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = size;
    const ctx = cv.getContext('2d');
    draw(ctx, size);
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
}
function bumpFrom(source, strength = 0.5) {
    const src = source.image;
    const cv = document.createElement('canvas');
    cv.width = src.width;
    cv.height = src.height;
    const g = cv.getContext('2d');
    g.drawImage(src, 0, 0);
    const img = g.getImageData(0, 0, cv.width, cv.height);
    const d = img.data;
    for(let i = 0; i < d.length; i += 4){
        const l = (d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114) / 255;
        const v = Math.max(0, Math.min(255, 128 + (l - 0.5) * 255 * strength * 2));
        d[i] = d[i + 1] = d[i + 2] = v;
    }
    g.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    return tex;
}
function rng(seed) {
    let s = seed >>> 0;
    return ()=>{
        s = s * 1664525 + 1013904223 >>> 0;
        return s / 4294967296;
    };
}
function earthTexture(base, dark, light) {
    return canvasTex(512, (c, s)=>{
        const rand = rng(211);
        c.fillStyle = base;
        c.fillRect(0, 0, s, s);
        for(let i = 0; i < 26; i++){
            const g = c.createRadialGradient(rand() * s, rand() * s, 8, rand() * s, rand() * s, 60 + rand() * 120);
            g.addColorStop(0, rand() > 0.5 ? light : dark);
            g.addColorStop(1, 'rgba(0,0,0,0)');
            c.globalAlpha = 0.16 + rand() * 0.18;
            c.fillStyle = g;
            c.fillRect(0, 0, s, s);
        }
        c.globalAlpha = 1;
        for(let i = 0; i < 420; i++){
            c.globalAlpha = 0.06 + rand() * 0.14;
            c.fillStyle = rand() > 0.35 ? dark : light;
            c.beginPath();
            c.ellipse(rand() * s, rand() * s, 3 + rand() * 14, 2 + rand() * 9, rand() * 3, 0, Math.PI * 2);
            c.fill();
        }
        for(let i = 0; i < 5200; i++){
            c.globalAlpha = 0.05 + rand() * 0.16;
            c.fillStyle = rand() > 0.5 ? light : dark;
            c.fillRect(rand() * s, rand() * s, 1 + rand() * 2, 1 + rand() * 2);
        }
        c.globalAlpha = 1;
    });
}
function asphaltTexture(base, grit) {
    return canvasTex(512, (c, s)=>{
        const rand = rng(77);
        c.fillStyle = base;
        c.fillRect(0, 0, s, s);
        for(let i = 0; i < 4200; i++){
            c.globalAlpha = 0.05 + rand() * 0.16;
            c.fillStyle = rand() > 0.35 ? grit : '#2b2e31';
            const r = 0.6 + rand() * 1.9;
            c.beginPath();
            c.arc(rand() * s, rand() * s, r, 0, Math.PI * 2);
            c.fill();
        }
        c.globalAlpha = 1;
    });
}
function pavementTexture(base, joint) {
    return canvasTex(512, (c, s)=>{
        const rand = rng(13);
        c.fillStyle = base;
        c.fillRect(0, 0, s, s);
        const n = 4;
        const t = s / n;
        for(let i = 0; i < n; i++){
            for(let j = 0; j < n; j++){
                c.globalAlpha = 0.06 + rand() * 0.1;
                c.fillStyle = rand() > 0.5 ? '#ffffff' : '#000000';
                c.fillRect(i * t + 2, j * t + 2, t - 4, t - 4);
                c.globalAlpha = 1;
            }
        }
        c.strokeStyle = joint;
        c.lineWidth = 3;
        for(let i = 0; i <= n; i++){
            c.beginPath();
            c.moveTo(i * t, 0);
            c.lineTo(i * t, s);
            c.moveTo(0, i * t);
            c.lineTo(s, i * t);
            c.stroke();
        }
    });
}
function laneTexture() {
    return canvasTex(512, (c, s)=>{
        const rand = rng(41);
        const boards = 16;
        const h = s / boards;
        for(let i = 0; i < boards; i++){
            const t = 0.86 + rand() * 0.28;
            c.fillStyle = `rgb(${Math.round(201 * t)},${Math.round(160 * t)},${Math.round(106 * t)})`;
            c.fillRect(0, i * h, s, h);
            for(let g = 0; g < 7; g++){
                c.globalAlpha = 0.05 + rand() * 0.07;
                c.strokeStyle = rand() > 0.5 ? '#8a6a3c' : '#e8cfa4';
                c.lineWidth = 1;
                const y = i * h + rand() * h;
                c.beginPath();
                c.moveTo(0, y);
                c.lineTo(s, y + (rand() - 0.5) * 6);
                c.stroke();
                c.globalAlpha = 1;
            }
            c.fillStyle = 'rgba(60,40,20,0.5)';
            c.fillRect(0, i * h, s, 1.5);
        }
    });
}
function grassTexture(base, blade) {
    return canvasTex(256, (c, s)=>{
        const rand = rng(97);
        c.fillStyle = base;
        c.fillRect(0, 0, s, s);
        for(let i = 0; i < 9000; i++){
            c.globalAlpha = 0.10 + rand() * 0.22;
            c.strokeStyle = rand() > 0.5 ? blade : base;
            c.lineWidth = 0.8;
            const x = rand() * s;
            const y = rand() * s;
            c.beginPath();
            c.moveTo(x, y);
            c.lineTo(x + (rand() - 0.5) * 3, y - 2 - rand() * 3);
            c.stroke();
        }
        c.globalAlpha = 1;
    });
}
function signTexture(text, sub) {
    const cv = document.createElement('canvas');
    cv.width = 512;
    cv.height = 128;
    const c = cv.getContext('2d');
    c.fillStyle = '#2a1f16';
    c.fillRect(0, 0, 512, 128);
    c.strokeStyle = '#c9a24a';
    c.lineWidth = 6;
    c.strokeRect(8, 8, 496, 112);
    c.fillStyle = '#e8cf8a';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    let size = 54;
    while(size > 18){
        c.font = `bold ${size}px Georgia, serif`;
        if (c.measureText(text).width <= 452) break;
        size -= 2;
    }
    c.fillText(text, 256, sub ? 50 : 64);
    if (sub) {
        c.fillStyle = '#a89a72';
        c.font = '26px Georgia, serif';
        c.fillText(sub, 256, 94);
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
}
function racingFeedTexture() {
    const cv = document.createElement('canvas');
    cv.width = 512;
    cv.height = 288;
    const c = cv.getContext('2d');
    const HORIZON = 118;
    const sky = c.createLinearGradient(0, 0, 0, HORIZON);
    sky.addColorStop(0, '#0d1b3a');
    sky.addColorStop(1, '#5b4a86');
    c.fillStyle = sky;
    c.fillRect(0, 0, 512, HORIZON);
    c.fillStyle = '#2b3a2a';
    c.fillRect(0, HORIZON, 512, 288 - HORIZON);
    c.beginPath();
    c.moveTo(234, HORIZON);
    c.lineTo(278, HORIZON);
    c.lineTo(572, 288);
    c.lineTo(-60, 288);
    c.closePath();
    c.fillStyle = '#3b4046';
    c.fill();
    c.fillStyle = '#c8402f';
    c.beginPath();
    c.moveTo(234, HORIZON);
    c.lineTo(252, HORIZON);
    c.lineTo(-88, 288);
    c.lineTo(-118, 288);
    c.closePath();
    c.fill();
    c.beginPath();
    c.moveTo(278, HORIZON);
    c.lineTo(296, HORIZON);
    c.lineTo(600, 288);
    c.lineTo(630, 288);
    c.closePath();
    c.fill();
    c.fillStyle = '#e8e2c8';
    for(let i = 0; i < 7; i++){
        const t0 = i / 7;
        const t1 = t0 + 0.06;
        const y0 = HORIZON + (288 - HORIZON) * t0 * t0;
        const y1 = HORIZON + (288 - HORIZON) * t1 * t1;
        const w = 1 + 6 * t0 * t0;
        c.fillRect(256 - w / 2, y0, w, Math.max(1, y1 - y0));
    }
    c.fillStyle = 'rgba(6,10,16,0.74)';
    c.fillRect(0, 288 - 48, 512, 48);
    c.textBaseline = 'middle';
    c.font = 'bold 30px ui-monospace, monospace';
    c.textAlign = 'left';
    c.fillStyle = '#7ef0a8';
    c.fillText('LAP 3/5', 18, 288 - 24);
    c.textAlign = 'right';
    c.fillStyle = '#ffd45e';
    c.fillText('248 KM/H', 494, 288 - 24);
    c.fillStyle = '#39d3ff';
    c.fillRect(150, 288 - 21, 212, 9);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
}
function whiteboardTexture() {
    const cv = document.createElement('canvas');
    cv.width = 1024;
    cv.height = 512;
    const c = cv.getContext('2d');
    const grad = c.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, '#4f9c6f');
    grad.addColorStop(1, '#3d8058');
    c.fillStyle = grad;
    c.fillRect(0, 0, 1024, 512);
    c.fillStyle = '#f2fff0';
    c.font = 'bold 44px ui-monospace, monospace';
    c.textAlign = 'center';
    c.textBaseline = 'top';
    const colW = 1024 / BOARD_COLUMNS.length;
    for(let i = 0; i < BOARD_COLUMNS.length; i++){
        c.fillText(BOARD_COLUMNS[i], colW * (i + 0.5), 24);
        c.strokeStyle = 'rgba(242,255,240,0.45)';
        c.lineWidth = 3;
        if (i > 0) {
            c.beginPath();
            c.moveTo(colW * i, 12);
            c.lineTo(colW * i, 500);
            c.stroke();
        }
    }
    const rand = rng(53);
    c.strokeStyle = 'rgba(242,255,240,0.30)';
    c.lineWidth = 2;
    for(let i = 0; i < 40; i++){
        const x = rand() * 1024;
        const y = 90 + rand() * 380;
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x + 20 + rand() * 60, y);
        c.stroke();
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
}
export function buildOffice(scene, hour, opts = {}) {
    const group = new THREE.Group();
    scene.add(group);
    const bbqSmoke = [];
    let bbqFire = null;
    let bbqGlow = null;
    let tvScreen = null;
    let tvIdleEmissive = 0x2a4a5a;
    let tvIdleIntensity = 0.6;
    const rackBarParts = [];
    let pal = paletteFor(hour);
    const disposables = [];
    const track = (t)=>{
        disposables.push(t);
        return t;
    };
    const marbleMat = track(marbleLight());
    const woodMat = track(woodWarm());
    const glassMat = track(glassReal());
    const stoneMat = track(stoneDark());
    const plasterMat = track(plasterClean());
    const panelMat = track(woodPanelDark());
    const carpetMat = track(carpetGrey());
    const goldMat = track(goldAccent());
    const whiteboardMat = track(new THREE.MeshStandardMaterial({
        map: whiteboardTexture(),
        roughness: 0.8,
        emissive: 0x2a5c3e,
        emissiveIntensity: 0.35
    }));
    const grassMat = track(new THREE.MeshStandardMaterial({
        map: grassTexture('#4f7a45', '#6da05c'),
        roughness: 1
    }));
    const monitors = [];
    const lamps = [];
    const streaks = [];
    const add = (m, y = 0)=>{
        m.position.y += y;
        group.add(m);
        return m;
    };
    for (const bar of [
        BARS.west,
        BARS.north,
        BARS.east,
        BARS.lobby
    ]){
        const w = bar.x2 - bar.x1;
        const d = bar.z2 - bar.z1;
        const slab = new THREE.Mesh(new THREE.PlaneGeometry(w, d), marbleMat);
        slab.rotation.x = -Math.PI / 2;
        slab.position.set((bar.x1 + bar.x2) / 2, 0, (bar.z1 + bar.z2) / 2);
        slab.receiveShadow = true;
        group.add(slab);
    }
    {
        const c = BARS.courtyard;
        const deckMat = track(new THREE.MeshStandardMaterial({
            color: 0xcfc7b4,
            roughness: 0.9
        }));
        const px1 = POOL.x - POOL.w / 2 - 0.4;
        const px2 = POOL.x + POOL.w / 2 + 0.4;
        const pz1 = POOL.z - POOL.d / 2 - 0.4;
        const pz2 = POOL.z + POOL.d / 2 + 0.4;
        for (const [x1, x2, z1, z2] of [
            [
                c.x1,
                c.x2,
                c.z1,
                pz1
            ],
            [
                c.x1,
                c.x2,
                pz2,
                c.z2
            ],
            [
                c.x1,
                px1,
                pz1,
                pz2
            ],
            [
                px2,
                c.x2,
                pz1,
                pz2
            ]
        ]){
            const w = x2 - x1;
            const d = z2 - z1;
            if (w <= 0.01 || d <= 0.01) continue;
            const slab = new THREE.Mesh(new THREE.PlaneGeometry(w, d), deckMat);
            slab.rotation.x = -Math.PI / 2;
            slab.position.set((x1 + x2) / 2, 0.01, (z1 + z2) / 2);
            slab.receiveShadow = true;
            group.add(slab);
        }
    }
    {
        const { x, z, w, d } = POOL;
        const wallH = 0.5;
        const t = 0.35;
        for (const [sx, sz, sw, sd] of [
            [
                x,
                z - d / 2 + t / 2,
                w,
                t
            ],
            [
                x,
                z + d / 2 - t / 2,
                w,
                t
            ],
            [
                x - w / 2 + t / 2,
                z,
                t,
                d
            ],
            [
                x + w / 2 - t / 2,
                z,
                t,
                d
            ]
        ]){
            const m = new THREE.Mesh(new THREE.BoxGeometry(sw, wallH, sd), stoneMat);
            m.position.set(sx, -wallH / 2 + 0.02, sz);
            group.add(m);
        }
        const floorM = new THREE.Mesh(new THREE.BoxGeometry(w - t * 2, 0.12, d - t * 2), stoneMat);
        floorM.position.set(x, -wallH + 0.06, z);
        group.add(floorM);
        const water = new THREE.Mesh(new THREE.PlaneGeometry(w - t * 2, d - t * 2), track(new THREE.MeshPhysicalMaterial({
            color: 0x2f8fb5,
            roughness: 0.06,
            metalness: 0.1,
            // P4: bỏ transmission (vẽ lại cả cảnh mỗi khung); chỉ dùng trong suốt thường.
            transparent: true,
            opacity: 0.8
        })));
        water.rotation.x = -Math.PI / 2;
        water.position.set(x, WATER_Y, z);
        group.add(water);
        for (const [sx, sz, sw, sd] of [
            [
                x,
                z - d / 2 - 0.18,
                w + 0.72,
                0.36
            ],
            [
                x,
                z + d / 2 + 0.18,
                w + 0.72,
                0.36
            ],
            [
                x - w / 2 - 0.18,
                z,
                0.36,
                d
            ],
            [
                x + w / 2 + 0.18,
                z,
                0.36,
                d
            ]
        ]){
            const m = box(sw, 0.09, sd, 0xd8d2c2, {
                rough: 0.7
            });
            m.position.set(sx, 0.045, sz);
            group.add(m);
        }
        for (const lz of [
            z - 0.5,
            z + 0.5
        ]){
            const rail = cyl(0.035, 0.035, 1.1, 0xcfd6da, 10, 0.9);
            rail.position.set(x + w / 2 - 0.2, 0.35, lz);
            rail.rotation.z = 0.18;
            group.add(rail);
        }
    }
    {
        const w = GYM.x2 - GYM.x1;
        const d = GYM.z2 - GYM.z1;
        const mat = new THREE.Mesh(new THREE.PlaneGeometry(w, d), stdMat(0x3d6b4b, {
            rough: 0.98
        }));
        mat.rotation.x = -Math.PI / 2;
        mat.position.set((GYM.x1 + GYM.x2) / 2, 0.035, (GYM.z1 + GYM.z2) / 2);
        mat.receiveShadow = true;
        group.add(mat);
        for (const [bx, bz, bw, bd] of [
            [
                GYM.x1,
                (GYM.z1 + GYM.z2) / 2,
                0.12,
                d
            ],
            [
                GYM.x2,
                (GYM.z1 + GYM.z2) / 2,
                0.12,
                d
            ],
            [
                (GYM.x1 + GYM.x2) / 2,
                GYM.z1,
                w,
                0.12
            ],
            [
                (GYM.x1 + GYM.x2) / 2,
                GYM.z2,
                w,
                0.12
            ]
        ]){
            const edge = new THREE.Mesh(new THREE.PlaneGeometry(bw, bd), stdMat(0xd8d2c4, {
                rough: 0.9
            }));
            edge.rotation.x = -Math.PI / 2;
            edge.position.set(bx, 0.04, bz);
            group.add(edge);
        }
        {
            const g = new THREE.Group();
            g.position.set(GYM.rack.x, 0, GYM.rack.z);
            for (const ux of [
                -0.55,
                0.55
            ]){
                const post = box(0.11, 1.35, 0.11, 0x2f3438, {
                    metal: 0.7
                });
                post.position.set(ux, 0.675, 0);
                post.castShadow = true;
                g.add(post);
                const foot = box(0.14, 0.09, 0.9, 0x2f3438, {
                    metal: 0.7
                });
                foot.position.set(ux, 0.045, 0);
                g.add(foot);
            }
            const bar = cyl(0.035, 0.035, 2.2, 0xb9c0c6, 12, 0.85);
            bar.rotation.z = Math.PI / 2;
            bar.position.set(0, GYM.rack.barY, 0);
            g.add(bar);
            rackBarParts.push(bar);
            for (const side of [
                -1,
                1
            ]){
                for (const [off, r] of [
                    [
                        0.78,
                        0.22
                    ],
                    [
                        0.88,
                        0.19
                    ],
                    [
                        0.97,
                        0.15
                    ]
                ]){
                    const plate = cyl(r, r, 0.07, 0x24282c, 18, 0.55);
                    plate.rotation.z = Math.PI / 2;
                    plate.position.set(side * off, GYM.rack.barY, 0);
                    g.add(plate);
                    rackBarParts.push(plate);
                }
            }
            const pad = new THREE.Mesh(rbox(0.36, 0.12, 1.25, 0.03), stdMat(0x1f2427, {
                rough: 0.85
            }));
            pad.position.set(0, 0.46, 0.05);
            g.add(pad);
            for (const pz of [
                -0.42,
                0.52
            ]){
                const leg = box(0.3, 0.4, 0.1, 0x2f3438, {
                    metal: 0.7
                });
                leg.position.set(0, 0.2, pz);
                g.add(leg);
            }
            group.add(g);
        }
        {
            const g = new THREE.Group();
            g.position.set(GYM.dumbbells.x, 0, GYM.dumbbells.z);
            for (const [ty, tz] of [
                [
                    0.42,
                    0.16
                ],
                [
                    0.72,
                    -0.16
                ]
            ]){
                const shelf = box(1.9, 0.06, 0.3, 0x2f3438, {
                    metal: 0.7
                });
                shelf.position.set(0, ty, tz);
                shelf.castShadow = true;
                g.add(shelf);
            }
            for (const sx of [
                -0.88,
                0,
                0.88
            ]){
                for (const sgn of [
                    -1,
                    1
                ]){
                    const leg = box(0.07, 0.78, 0.07, 0x2f3438, {
                        metal: 0.7
                    });
                    leg.position.set(sx, 0.39, sgn * 0.14);
                    leg.rotation.x = sgn * 0.2;
                    g.add(leg);
                }
            }
            for(let i = 0; i < 6; i++){
                const x = -0.72 + i * 0.29;
                const tier = i < 3 ? 0.45 : 0.75;
                const z = i < 3 ? 0.16 : -0.16;
                const r = 0.1 + i % 3 * 0.022;
                const handle = cyl(0.022, 0.022, 0.2, 0x9aa2a8, 8, 0.85);
                handle.rotation.z = Math.PI / 2;
                handle.position.set(x, tier + 0.11, z);
                g.add(handle);
                for (const hx of [
                    -0.09,
                    0.09
                ]){
                    const head = cyl(r, r, 0.09, 0x24282c, 14, 0.55);
                    head.rotation.z = Math.PI / 2;
                    head.position.set(x + hx, tier + 0.11, z);
                    g.add(head);
                }
            }
            group.add(g);
        }
        {
            const g = new THREE.Group();
            g.position.set(GYM.rig.x, 0, GYM.rig.z);
            const H = 2.45;
            for (const px of [
                -GYM.rig.span / 2,
                GYM.rig.span / 2
            ]){
                const post = box(0.12, H, 0.12, 0x2f3438, {
                    metal: 0.7
                });
                post.position.set(px, H / 2, 0);
                post.castShadow = true;
                g.add(post);
                const foot = box(0.18, 0.1, 1.0, 0x2f3438, {
                    metal: 0.7
                });
                foot.position.set(px, 0.05, 0);
                g.add(foot);
            }
            const bar = cyl(0.032, 0.032, GYM.rig.span + 0.12, 0xb9c0c6, 12, 0.85);
            bar.rotation.z = Math.PI / 2;
            bar.position.set(0, GYM.rig.barY, 0);
            g.add(bar);
            for (const gx of [
                -0.5,
                0.5
            ]){
                const strap = box(0.05, 0.42, 0.05, 0x3a4045, {
                    rough: 0.9
                });
                strap.position.set(gx, H - 0.27, 0);
                g.add(strap);
                const ring = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.025, 8, 16), stdMat(0x9aa2a8, {
                    metal: 0.8
                }));
                ring.position.set(gx, H - 0.52, 0);
                g.add(ring);
            }
            group.add(g);
        }
    }
    {
        const g = new THREE.Group();
        const cx = (PLANTING.x1 + PLANTING.x2) / 2;
        const cz = (PLANTING.z1 + PLANTING.z2) / 2;
        const w = PLANTING.x2 - PLANTING.x1;
        const d = PLANTING.z2 - PLANTING.z1;
        const kerb = new THREE.Mesh(rbox(w, 0.34, d, 0.05), stoneMat);
        kerb.position.set(cx, 0.17, cz);
        kerb.castShadow = true;
        kerb.receiveShadow = true;
        g.add(kerb);
        const soil = new THREE.Mesh(new THREE.BoxGeometry(w - 0.16, 0.06, d - 0.16), stdMat(0x3b2f23));
        soil.position.set(cx, 0.36, cz);
        g.add(soil);
        const rand = rng(77);
        for(let i = 0; i < PLANTING.count; i++){
            const t = (i + 0.5) / PLANTING.count;
            const px = PLANTING.x1 + t * w;
            const pz = cz + (rand() - 0.5) * (d - 0.5);
            const big = i % 3 === 0;
            const h = big ? 0.95 : 0.5;
            const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(big ? 0.42 : 0.28, 0), stdMat(big ? 0x4f8b55 : 0x6da05c, {
                rough: 0.9
            }));
            bush.position.set(px, 0.4 + h / 2, pz);
            bush.scale.set(1, big ? 1.15 : 0.85, 1);
            bush.castShadow = true;
            g.add(bush);
        }
        group.add(g);
    }
    for (const b of SUNBEDS){
        const g = new THREE.Group();
        g.position.set(b.x, 0, b.z);
        g.rotation.y = b.facing;
        const frame = new THREE.Mesh(rbox(1.0, 0.12, 2.1, 0.04), woodMat);
        frame.position.y = 0.36;
        frame.castShadow = true;
        frame.receiveShadow = true;
        g.add(frame);
        const mattress = new THREE.Mesh(rbox(0.9, 0.14, 1.95, 0.05), stdMat(0xe8e2d2, {
            rough: 0.95
        }));
        mattress.position.y = 0.49;
        g.add(mattress);
        const head = new THREE.Mesh(rbox(0.9, 0.1, 0.62, 0.04), stdMat(0xe8e2d2, {
            rough: 0.95
        }));
        head.position.set(0, 0.66, -0.72);
        head.rotation.x = 0.5;
        head.castShadow = true;
        g.add(head);
        for (const [lx, lz] of [
            [
                -0.4,
                -0.92
            ],
            [
                0.4,
                -0.92
            ],
            [
                -0.4,
                0.92
            ],
            [
                0.4,
                0.92
            ]
        ]){
            const leg = box(0.09, 0.36, 0.09, 0x8a6a44, {
                rough: 0.8
            });
            leg.position.set(lx, 0.18, lz);
            g.add(leg);
        }
        group.add(g);
    }
    for (const b of POOL_BENCHES){
        const g = new THREE.Group();
        g.position.set(b.x, 0, b.z);
        g.rotation.y = b.facing;
        const seat = new THREE.Mesh(rbox(1.7, 0.09, 0.5, 0.03), woodMat);
        seat.position.y = 0.46;
        seat.castShadow = true;
        g.add(seat);
        for (const [by, tilt] of [
            [
                0.72,
                0.22
            ],
            [
                0.9,
                0.28
            ]
        ]){
            const slat = new THREE.Mesh(rbox(1.7, 0.1, 0.05, 0.02), woodMat);
            slat.position.set(0, by, 0.26);
            slat.rotation.x = -tilt;
            g.add(slat);
        }
        for (const lx of [
            -0.7,
            0.7
        ]){
            const leg = box(0.09, 0.42, 0.42, 0x8a6a44, {
                rough: 0.8
            });
            leg.position.set(lx, 0.21, 0.02);
            g.add(leg);
        }
        group.add(g);
    }
    {
        const g = new THREE.Group();
        g.position.set(BBQ.x, 0, BBQ.z);
        const base = new THREE.Mesh(rbox(2.0, 0.9, 1.15, 0.05), stoneMat);
        base.position.y = 0.45;
        base.castShadow = true;
        g.add(base);
        const top = box(2.1, 0.07, 1.25, 0x4a5054, {
            metal: 0.5,
            rough: 0.4
        });
        top.position.y = 0.93;
        g.add(top);
        const grill = box(1.05, 0.18, 0.72, 0x2b2f33, {
            metal: 0.6
        });
        grill.position.set(-0.35, 1.03, 0);
        g.add(grill);
        const hood = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 1.05, 16, 1, false, 0, Math.PI), stdMat(0x3a3f43, {
            metal: 0.6,
            rough: 0.35
        }));
        hood.rotation.z = Math.PI / 2;
        hood.position.set(-0.35, 1.12, 0);
        g.add(hood);
        const shelf = box(0.62, 0.05, 0.8, 0xb9b2a2, {
            rough: 0.8
        });
        shelf.position.set(0.62, 0.98, 0);
        g.add(shelf);
        for(let i = 0; i < 3; i++){
            const knob = cyl(0.045, 0.045, 0.05, 0x24282c, 10, 0.6);
            knob.rotation.x = Math.PI / 2;
            knob.position.set(0.35 + i * 0.22, 0.72, 0.6);
            g.add(knob);
        }
        const fire = box(0.95, 0.05, 0.62, 0xff5a1e, {
            emissive: 0xff5a1e,
            ei: 1.4
        });
        fire.name = 'bbq-fire';
        fire.position.set(-0.35, 0.97, 0);
        g.add(fire);
        bbqFire = fire;
        for(let i = 0; i < 4; i++){
            const puff = new THREE.Mesh(new THREE.SphereGeometry(0.3 + i * 0.09, 12, 10), new THREE.MeshBasicMaterial({
                color: 0xe8edf1,
                transparent: true,
                opacity: 0.55 - i * 0.08,
                depthWrite: false
            }));
            puff.name = `bbq-smoke-${i}`;
            puff.position.set(-0.35 + (i - 1.5) * 0.14, 1.5 + i * 0.36, 0);
            g.add(puff);
            bbqSmoke.push(puff);
        }
        const glow = new THREE.PointLight(0xff7a2e, 0.5, 3.2, 2);
        glow.name = 'bbq-glow';
        glow.position.set(-0.35, 1.05, 0);
        g.add(glow);
        bbqGlow = glow;
        group.add(g);
    }
    for (const bed of GARDEN_BEDS){
        const g = new THREE.Group();
        g.position.set(bed.x, 0, bed.z);
        const box0 = new THREE.Mesh(rbox(bed.w, 0.42, bed.d, 0.05), woodMat);
        box0.position.y = 0.21;
        box0.castShadow = true;
        g.add(box0);
        const soil = new THREE.Mesh(new THREE.BoxGeometry(bed.w - 0.14, 0.06, bed.d - 0.14), stdMat(0x3b2f23));
        soil.position.y = 0.44;
        g.add(soil);
        const rand = rng(41);
        for(let i = 0; i < 12; i++){
            const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(0.16 + rand() * 0.12, 0), stdMat(rand() > 0.5 ? 0x4f8b55 : 0x6da05c, {
                rough: 0.9
            }));
            bush.position.set((rand() - 0.5) * (bed.w - 0.5), 0.56 + rand() * 0.08, (rand() - 0.5) * (bed.d - 0.5));
            g.add(bush);
        }
        group.add(g);
    }
    for (const set of DINING_SETS){
        const g = new THREE.Group();
        g.position.set(set.x, 0, set.z);
        g.rotation.y = set.facing;
        const top = new THREE.Mesh(rbox(set.d, 0.06, set.w, 0.03), woodMat);
        top.position.y = 0.74;
        top.castShadow = true;
        g.add(top);
        const stem = cyl(0.07, 0.09, 0.72, 0x6f5334, 10, 0.2);
        stem.position.y = 0.37;
        g.add(stem);
        const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.38, 0.05, 16), stdMat(0x5c4429, {
            rough: 0.7
        }));
        foot.position.y = 0.025;
        g.add(foot);
        group.add(g);
        for (const c of diningChairs(set)){
            const cg = new THREE.Group();
            cg.position.set(c.x, 0, c.z);
            cg.rotation.y = diningChairFacing(set, c.x, c.z);
            const seat = new THREE.Mesh(rbox(0.44, 0.07, 0.44, 0.02), woodMat);
            seat.position.y = 0.46;
            seat.castShadow = true;
            cg.add(seat);
            const back = new THREE.Mesh(rbox(0.44, 0.5, 0.06, 0.02), woodMat);
            back.position.set(0, 0.73, 0.19);
            back.castShadow = true;
            cg.add(back);
            for (const [lx, lz] of [
                [
                    -0.18,
                    -0.18
                ],
                [
                    0.18,
                    -0.18
                ],
                [
                    -0.18,
                    0.18
                ],
                [
                    0.18,
                    0.18
                ]
            ]){
                const leg = box(0.05, 0.46, 0.05, 0x6f5334, {
                    rough: 0.7
                });
                leg.position.set(lx, 0.23, lz);
                cg.add(leg);
            }
            group.add(cg);
        }
    }
    function wallRun(x1, z1, x2, z2, level, mat = plasterMat, h = WALL_H) {
        const y0 = level * LEVEL_H;
        const horizontal = Math.abs(x2 - x1) > Math.abs(z2 - z1);
        const len = horizontal ? Math.abs(x2 - x1) : Math.abs(z2 - z1);
        const cx = (x1 + x2) / 2;
        const cz = (z1 + z2) / 2;
        const m = new THREE.Mesh(new THREE.BoxGeometry(horizontal ? len : WALL_T, h, horizontal ? WALL_T : len), mat);
        m.position.set(cx, y0 + h / 2, cz);
        m.castShadow = true;
        m.receiveShadow = true;
        group.add(m);
    }
    const CUT_H = 1.6;
    const shell = (x1, z1, x2, z2)=>{
        const horizontal = Math.abs(x2 - x1) > Math.abs(z2 - z1);
        const len = horizontal ? Math.abs(x2 - x1) : Math.abs(z2 - z1);
        const m = new THREE.Mesh(new THREE.BoxGeometry(horizontal ? len : WALL_T, CUT_H, horizontal ? WALL_T : len), plasterMat);
        m.position.set((x1 + x2) / 2, CUT_H / 2, (z1 + z2) / 2);
        m.castShadow = true;
        m.receiveShadow = true;
        group.add(m);
    };
    shell(-HALF_W, -HALF_D, HALF_W, -HALF_D);
    shell(-HALF_W, -HALF_D, -HALF_W, HALF_D);
    shell(HALF_W, -HALF_D, HALF_W, HALF_D);
    shell(-HALF_W, HALF_D, -14, HALF_D);
    shell(14, HALF_D, HALF_W, HALF_D);
    shell(-14, HALF_D, DOOR.x - 2.2, HALF_D);
    shell(DOOR.x + 2.2, HALF_D, 14, HALF_D);
    {
        const m = box(4.4, 0.5, WALL_T, 0xe8eef2, {
            rough: 0.6
        });
        m.position.set(DOOR.x, 2.35, HALF_D);
        group.add(m);
    }
    for (const s of courtyardWallSegments())shell(s.x1, s.z1, s.x2, s.z2);
    shell(-14, 16, -4, 16);
    shell(4, 16, 14, 16);
    for (const z of WEST_SPLITS.slice(1, -1))shell(-HALF_W, z, -14, z);
    shell(14, 2, HALF_W, 2);
    {
        const n = BARS.north;
        const notch = {
            x1: STAIRS.x1 - 0.25,
            x2: STAIRS.x2 + 0.25,
            z1: STAIRS.z1,
            z2: n.z2
        };
        const slabs = [
            [
                n.x1,
                n.z1,
                notch.x1,
                n.z2
            ],
            [
                notch.x2,
                n.z1,
                n.x2,
                n.z2
            ],
            [
                notch.x1,
                n.z1,
                notch.x2,
                notch.z1
            ]
        ];
        for (const [x1, z1, x2, z2] of slabs){
            const w = x2 - x1;
            const d = z2 - z1;
            if (w <= 0.01 || d <= 0.01) continue;
            const piece = new THREE.Mesh(new THREE.PlaneGeometry(w, d), marbleMat);
            piece.rotation.x = -Math.PI / 2;
            piece.position.set((x1 + x2) / 2, LEVEL_H, (z1 + z2) / 2);
            piece.receiveShadow = true;
            group.add(piece);
        }
        for (const [x1, x2] of [
            [
                n.x1,
                notch.x1
            ],
            [
                notch.x2,
                n.x2
            ]
        ]){
            const w = x2 - x1;
            if (w <= 0.05) continue;
            const f = box(w, 0.45, WALL_T, 0xdfe6ea, {
                rough: 0.85
            });
            f.position.set((x1 + x2) / 2, LEVEL_H - 0.22, n.z2);
            group.add(f);
        }
    }
    const shell1 = (x1, z1, x2, z2)=>{
        const horizontal = Math.abs(x2 - x1) > Math.abs(z2 - z1);
        const len = horizontal ? Math.abs(x2 - x1) : Math.abs(z2 - z1);
        const m = new THREE.Mesh(new THREE.BoxGeometry(horizontal ? len : WALL_T, CUT_H, horizontal ? WALL_T : len), plasterMat);
        m.position.set((x1 + x2) / 2, LEVEL_H + CUT_H / 2, (z1 + z2) / 2);
        m.castShadow = true;
        m.receiveShadow = true;
        group.add(m);
    };
    shell1(-HALF_W, -HALF_D, HALF_W, -HALF_D);
    shell1(-HALF_W, -HALF_D, -HALF_W, -9);
    shell1(HALF_W, -HALF_D, HALF_W, -9);
    {
        const r = roomById('meeting');
        const m = new THREE.Mesh(new THREE.BoxGeometry(r.x2 - r.x1, WALL_H, WALL_T), plasterMat);
        m.position.set((r.x1 + r.x2) / 2, LEVEL_H + WALL_H / 2, r.z1 + WALL_T / 2);
        m.receiveShadow = true;
        group.add(m);
    }
    {
        const gap = {
            x1: STAIRS.x1 - 0.6,
            x2: STAIRS.x2 + 0.6
        };
        const runs = [
            [
                -HALF_W,
                gap.x1
            ],
            [
                gap.x2,
                HALF_W
            ]
        ];
        for (const [x1, x2] of runs){
            const w = x2 - x1;
            if (w <= 0.05) continue;
            const mid = (x1 + x2) / 2;
            const rail = new THREE.Mesh(new THREE.BoxGeometry(w, 1.0, 0.06), glassMat);
            rail.position.set(mid, LEVEL_H + 0.5, -9);
            group.add(rail);
            const cap = box(w, 0.07, 0.12, 0x8a8f95, {
                metal: 0.6,
                rough: 0.35
            });
            cap.position.set(mid, LEVEL_H + 1.0, -9);
            group.add(cap);
            for(let x = x1 + 1; x <= x2 - 1; x += 4){
                const post = cyl(0.04, 0.04, 1.0, 0x8a8f95, 8, 0.6);
                post.position.set(x, LEVEL_H + 0.5, -9);
                group.add(post);
            }
        }
        for (const gx of [
            gap.x1,
            gap.x2
        ]){
            const end = cyl(0.045, 0.045, 1.05, 0x8a8f95, 8, 0.6);
            end.position.set(gx, LEVEL_H + 0.5, -9);
            group.add(end);
        }
    }
    for (const f of FOOTPRINTS.filter((x)=>x.level === 1 && x.kind === 'wall')){
        if (f.id.startsWith('stair-')) continue;
        const m = new THREE.Mesh(new THREE.BoxGeometry(f.hw * 2, 1.5, f.hd * 2), plasterMat);
        m.position.set(f.x, LEVEL_H + 0.75, f.z);
        m.castShadow = true;
        m.receiveShadow = true;
        group.add(m);
    }
    for (const r of ROOMS.filter((x)=>x.level === 1 && x.door)){
        const d = r.door;
        const lin = box(d.hw * 2, WALL_H - 2.15, WALL_T, 0xe8eef2, {
            rough: 0.7
        });
        lin.position.set(d.x, LEVEL_H + 2.15 + (WALL_H - 2.15) / 2, d.z);
        group.add(lin);
    }
    {
        const w = STAIRS.x2 - STAIRS.x1;
        const cx = (STAIRS.x1 + STAIRS.x2) / 2;
        const flightRun = STAIRS.z2 - STAIR_FLIGHT_TOP;
        const steps = 15;
        const tread = flightRun / steps;
        for(let i = 0; i < steps; i++){
            const h = LEVEL_H / steps * (i + 1);
            const z = STAIRS.z2 - tread * (i + 0.5);
            const step = box(w - 0.24, h, tread, 0xd8d2c4, {
                rough: 0.82
            });
            step.position.set(cx, h / 2, z);
            step.castShadow = true;
            step.receiveShadow = true;
            group.add(step);
        }
        {
            const land = box(w - 0.24, 0.16, STAIRS.landing, 0xd8d2c4, {
                rough: 0.82
            });
            land.position.set(cx, LEVEL_H - 0.08, STAIRS.z1 + STAIRS.landing / 2);
            land.castShadow = true;
            land.receiveShadow = true;
            group.add(land);
        }
        for (const sx of [
            STAIRS.x1 + 0.1,
            STAIRS.x2 - 0.1
        ]){
            for(let i = 0; i < steps; i += 3){
                const h = LEVEL_H / steps * (i + 1);
                const z = STAIRS.z2 - tread * (i + 0.5);
                const leg = box(0.12, h, tread * 3, 0xb9b2a2, {
                    rough: 0.9
                });
                leg.position.set(sx, h / 2, z);
                group.add(leg);
            }
        }
        const rise = LEVEL_H;
        const pitch = Math.atan2(rise, flightRun);
        const railLen = Math.hypot(rise, flightRun);
        for (const rx of [
            STAIRS.x1 + 0.06,
            STAIRS.x2 - 0.06
        ]){
            const rail = box(0.07, 0.07, railLen, 0x8a8f95, {
                metal: 0.6
            });
            rail.position.set(rx, LEVEL_H / 2 + 0.95, (STAIRS.z2 + STAIR_FLIGHT_TOP) / 2);
            rail.rotation.x = pitch;
            group.add(rail);
            for(let i = 0; i <= 5; i++){
                const f = i / 5;
                const h = 0.95 + rise * f;
                const z = STAIRS.z2 - flightRun * f;
                const post = cyl(0.035, 0.035, h, 0x8a8f95, 8, 0.6);
                post.position.set(rx, h / 2, z);
                group.add(post);
            }
            const lrail = box(0.07, 0.07, STAIR_RAIL_EXTENSION, 0x8a8f95, {
                metal: 0.6
            });
            lrail.position.set(rx, LEVEL_H + 0.95, STAIR_FLIGHT_TOP - STAIR_RAIL_EXTENSION / 2);
            group.add(lrail);
            {
                const post = cyl(0.045, 0.045, 1.0, 0x8a8f95, 8, 0.6);
                post.position.set(rx, LEVEL_H + 0.5, STAIR_FLIGHT_TOP - STAIR_RAIL_EXTENSION);
                group.add(post);
            }
        }
    }
    {
        const c = BARS.courtyard;
        const off = 2.0;
        for (const [x, z] of [
            [
                c.x1 + off,
                -7
            ],
            [
                c.x1 + off,
                -1
            ],
            [
                c.x1 + off,
                5
            ],
            [
                c.x1 + off,
                11
            ],
            [
                c.x1 + off,
                15
            ],
            [
                c.x2 - off,
                -7
            ],
            [
                c.x2 - off,
                -1
            ],
            [
                c.x2 - off,
                5
            ],
            [
                c.x2 - off,
                11
            ],
            [
                c.x2 - off,
                15
            ],
            [
                -9,
                c.z2 - off
            ],
            [
                -3,
                c.z2 - off
            ],
            [
                3,
                c.z2 - off
            ],
            [
                9,
                c.z2 - off
            ]
        ]){
            const post = cyl(0.1, 0.1, LEVEL_H, 0xe6e2d8, 10);
            post.position.set(x, LEVEL_H / 2, z);
            post.castShadow = true;
            group.add(post);
        }
        for (const [cx, cz, cw, cd] of [
            [
                c.x1 + off,
                4,
                3.2,
                c.z2 - c.z1
            ],
            [
                c.x2 - off,
                4,
                3.2,
                c.z2 - c.z1
            ],
            [
                0,
                c.z2 - off,
                c.x2 - c.x1,
                3.2
            ]
        ]){
            const roof = box(cw, 0.16, cd, 0xe8eef2, {
                rough: 0.85
            });
            roof.position.set(cx, LEVEL_H - 0.08, cz);
            roof.castShadow = true;
            group.add(roof);
        }
    }
    {
        const n = BARS.north;
        for (const [px, pz, pw, pd] of [
            [
                0,
                -HALF_D - 0.3,
                HALF_W * 2 + 0.6,
                0.6
            ],
            [
                0,
                -9 + 0.3,
                HALF_W * 2 + 0.6,
                0.6
            ],
            [
                -HALF_W - 0.3,
                (n.z1 + n.z2) / 2,
                0.6,
                n.z2 - n.z1 + 0.6
            ],
            [
                HALF_W + 0.3,
                (n.z1 + n.z2) / 2,
                0.6,
                n.z2 - n.z1 + 0.6
            ]
        ]){
            const p = box(pw, 0.55, pd, 0x8f9aa0, {
                rough: 0.9
            });
            p.position.set(px, LEVEL_H * 2 + 0.35, pz);
            p.castShadow = true;
            group.add(p);
        }
    }
    for (const bar of [
        BARS.west,
        BARS.east,
        BARS.lobby
    ]){
        const w = bar.x2 - bar.x1;
        const d = bar.z2 - bar.z1;
        const cx = (bar.x1 + bar.x2) / 2;
        const cz = (bar.z1 + bar.z2) / 2;
        for (const [bx, bz, bw, bd] of [
            [
                cx,
                bar.z1 + 0.15,
                w,
                0.3
            ],
            [
                cx,
                bar.z2 - 0.15,
                w,
                0.3
            ],
            [
                bar.x1 + 0.15,
                cz,
                0.3,
                d
            ],
            [
                bar.x2 - 0.15,
                cz,
                0.3,
                d
            ]
        ]){
            const beam = box(bw, 0.34, bd, 0xf2f4f4, {
                rough: 0.95
            });
            beam.position.set(bx, LEVEL_H - 0.17, bz);
            group.add(beam);
        }
    }
    const panelRows = [
        {
            x: 0,
            z: -19,
            w: HALF_W * 2 - 4,
            y: LEVEL_H * 2 - 0.35
        },
        {
            x: 0,
            z: -15.5,
            w: HALF_W * 2 - 4,
            y: LEVEL_H * 2 - 0.35
        },
        {
            x: -21,
            z: -13,
            w: 12,
            y: LEVEL_H - 0.35
        },
        {
            x: -21,
            z: 0,
            w: 12,
            y: LEVEL_H - 0.35
        },
        {
            x: -21,
            z: 13,
            w: 12,
            y: LEVEL_H - 0.35
        },
        {
            x: 21,
            z: -12,
            w: 12,
            y: LEVEL_H - 0.35
        },
        {
            x: 21,
            z: 8,
            w: 12,
            y: LEVEL_H - 0.35
        },
        {
            x: 0,
            z: 18,
            w: 20,
            y: LEVEL_H - 0.35
        }
    ];
    for (const p of panelRows){
        const panel = box(p.w, 0.05, 0.4, 0xffffff, {
            emissive: 0xfff4e0,
            ei: 1
        });
        panel.position.set(p.x, p.y, p.z);
        group.add(panel);
        streaks.push(panel);
        // P4: bỏ đèn điểm dưới tấm đèn trần (đèn điểm tốn chi phí tô mọi điểm ảnh); ánh sáng chung lo phần này.
    }
    for (const p of ROOM_PLAQUES){
        const nx = Math.sin(p.face);
        const nz = Math.cos(p.face);
        const back = box(PLAQUE_W + 0.06, PLAQUE_H + 0.055, PLAQUE_T, 0x2a1f16, {
            rough: 0.7
        });
        back.position.set(p.x, p.y, p.z);
        back.rotation.y = p.face;
        group.add(back);
        const plate = new THREE.Mesh(new THREE.PlaneGeometry(PLAQUE_W, PLAQUE_H), new THREE.MeshStandardMaterial({
            map: track(signTexture(p.text)),
            roughness: 0.55
        }));
        plate.position.set(p.x + nx * (PLAQUE_T / 2 + 0.002), p.y, p.z + nz * (PLAQUE_T / 2 + 0.002));
        plate.rotation.y = p.face;
        group.add(plate);
    }
    const healthGroup = new THREE.Group();
    healthGroup.position.set(RECEPTION.x, 0, RECEPTION.z - 1.0);
    const postMat = stdMat(0x2b3138, {
        metal: 0.5,
        rough: 0.4
    });
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 1.5, 10), postMat);
    post.position.y = 0.75;
    post.castShadow = true;
    healthGroup.add(post);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.05, 12), postMat);
    base.position.y = 0.025;
    healthGroup.add(base);
    const healthMat = new THREE.MeshStandardMaterial({
        color: HEALTH_COLOR.ok,
        emissive: HEALTH_COLOR.ok,
        emissiveIntensity: 0.9,
        roughness: 0.3
    });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.19, 16, 12), healthMat);
    bulb.position.y = 1.62;
    healthGroup.add(bulb);
    const healthLight = new THREE.PointLight(HEALTH_COLOR.ok, 0, 4.5, 2);
    healthLight.position.y = 1.62;
    healthGroup.add(healthLight);
    group.add(healthGroup);
    for (const tp of TERRACE_PROPS){
        const tg = new THREE.Group();
        tg.position.set(tp.x, 0, tp.z);
        if (tp.facing !== undefined) tg.rotation.y = tp.facing;
        const W = tp.hw * 2;
        const D = tp.hd * 2;
        switch(tp.kind){
            case 'sofa':
                {
                    const seat = new THREE.Mesh(rbox(W, 0.34, D - 0.12, 0.06), stdMat(0x7d8f6a, {
                        rough: 0.95
                    }));
                    seat.position.y = 0.28;
                    tg.add(seat);
                    const back = new THREE.Mesh(rbox(W, 0.5, 0.22, 0.06), stdMat(0x7d8f6a, {
                        rough: 0.95
                    }));
                    back.position.set(0, 0.6, tp.hd - 0.11);
                    tg.add(back);
                    for (const ax of [
                        -tp.hw + 0.13,
                        tp.hw - 0.13
                    ]){
                        const arm = new THREE.Mesh(rbox(0.24, 0.4, D - 0.12, 0.06), stdMat(0x6f8060, {
                            rough: 0.95
                        }));
                        arm.position.set(ax, 0.48, 0);
                        tg.add(arm);
                    }
                    for (const [lx, lz] of [
                        [
                            -tp.hw + 0.14,
                            -tp.hd + 0.14
                        ],
                        [
                            tp.hw - 0.14,
                            -tp.hd + 0.14
                        ],
                        [
                            -tp.hw + 0.14,
                            tp.hd - 0.14
                        ],
                        [
                            tp.hw - 0.14,
                            tp.hd - 0.14
                        ]
                    ]){
                        const foot = cyl(0.03, 0.03, 0.14, 0x5a4a34, 8);
                        foot.position.set(lx, 0.07, lz);
                        tg.add(foot);
                    }
                    break;
                }
            case 'lowtable':
                {
                    const top = new THREE.Mesh(rbox(W, 0.05, D, 0.03), woodMat);
                    top.position.y = tp.h;
                    tg.add(top);
                    for (const [lx, lz] of [
                        [
                            -tp.hw + 0.12,
                            -tp.hd + 0.12
                        ],
                        [
                            tp.hw - 0.12,
                            -tp.hd + 0.12
                        ],
                        [
                            -tp.hw + 0.12,
                            tp.hd - 0.12
                        ],
                        [
                            tp.hw - 0.12,
                            tp.hd - 0.12
                        ]
                    ]){
                        const leg = cyl(0.025, 0.025, tp.h, 0x6b4423, 8);
                        leg.position.set(lx, tp.h / 2, lz);
                        tg.add(leg);
                    }
                    break;
                }
            case 'longtable':
                {
                    const top = new THREE.Mesh(rbox(W, 0.07, D, 0.03), woodMat);
                    top.position.y = tp.h;
                    tg.add(top);
                    for (const tz of [
                        -tp.hd + 0.5,
                        tp.hd - 0.5
                    ]){
                        for (const tx of [
                            -tp.hw + 0.16,
                            tp.hw - 0.16
                        ]){
                            const leg = box(0.1, tp.h - 0.06, 0.1, 0x8a9096, {
                                metal: 0.4,
                                rough: 0.5
                            });
                            leg.position.set(tx, (tp.h - 0.06) / 2, tz);
                            tg.add(leg);
                        }
                    }
                    break;
                }
            case 'tbench':
                {
                    const top = new THREE.Mesh(rbox(W, 0.06, D, 0.03), stdMat(0x9c7a52, {
                        rough: 0.8
                    }));
                    top.position.y = tp.h;
                    tg.add(top);
                    for (const tz of [
                        -tp.hd + 0.3,
                        0,
                        tp.hd - 0.3
                    ]){
                        for (const tx of [
                            -tp.hw + 0.1,
                            tp.hw - 0.1
                        ]){
                            const leg = cyl(0.022, 0.022, tp.h, 0x6b4423, 8);
                            leg.position.set(tx, tp.h / 2, tz);
                            tg.add(leg);
                        }
                    }
                    break;
                }
            case 'workbar':
                {
                    const body = box(W, tp.h - 0.06, D, 0x6f5a44, {
                        rough: 0.85
                    });
                    body.position.y = (tp.h - 0.06) / 2;
                    tg.add(body);
                    const top = new THREE.Mesh(rbox(W + 0.08, 0.06, D + 0.1, 0.03), marbleMat);
                    top.position.y = tp.h - 0.03;
                    tg.add(top);
                    for(let i = 0; i < 4; i++){
                        const sx = -W / 2 + (i + 0.5) * (W / 4);
                        const sock = box(0.11, 0.09, 0.02, 0xe8e4d8, {
                            rough: 0.5
                        });
                        sock.position.set(sx, tp.h - 0.28, tp.hd + 0.005);
                        tg.add(sock);
                    }
                    break;
                }
            case 'stool':
                {
                    const seat = new THREE.Mesh(new THREE.CylinderGeometry(tp.hw, tp.hw, 0.06, 16), stdMat(0x8f6f4a, {
                        rough: 0.75
                    }));
                    seat.position.y = tp.h;
                    tg.add(seat);
                    const stem = cyl(0.032, 0.045, tp.h, 0x8a8f95, 10, 0.6);
                    stem.position.y = tp.h / 2;
                    tg.add(stem);
                    const ring = new THREE.Mesh(new THREE.TorusGeometry(tp.hw * 0.72, 0.018, 6, 16), stdMat(0x8a8f95, {
                        metal: 0.6
                    }));
                    ring.rotation.x = Math.PI / 2;
                    ring.position.y = 0.22;
                    tg.add(ring);
                    const base = cyl(0.16, 0.18, 0.03, 0x8a8f95, 16, 0.6);
                    base.position.y = 0.015;
                    tg.add(base);
                    break;
                }
            case 'locker':
                {
                    const body = box(W, tp.h, D, 0x4f6b7a, {
                        rough: 0.6
                    });
                    body.position.y = tp.h / 2;
                    tg.add(body);
                    const doors = Math.max(2, Math.round(D / 0.45));
                    for(let i = 0; i < doors; i++){
                        const dz = -tp.hd + (i + 0.5) * (D / doors);
                        const line = box(0.012, tp.h - 0.12, 0.012, 0x2f3f48, {
                            rough: 0.7
                        });
                        line.position.set(-tp.hw + 0.005, tp.h / 2, dz - D / (2 * doors));
                        tg.add(line);
                        const handle = box(0.02, 0.1, 0.02, 0xd8d8d2, {
                            metal: 0.7
                        });
                        handle.position.set(-tp.hw - 0.01, tp.h / 2, dz + 0.12);
                        tg.add(handle);
                        for(let k = 0; k < 3; k++){
                            const vent = box(0.01, 0.02, 0.14, 0x2f3f48, {
                                rough: 0.7
                            });
                            vent.position.set(-tp.hw - 0.005, tp.h - 0.16 - k * 0.05, dz);
                            tg.add(vent);
                        }
                    }
                    break;
                }
            case 'coffee':
                {
                    const cab = box(W, 0.9, D, 0x6f5a44, {
                        rough: 0.8
                    });
                    cab.position.y = 0.45;
                    tg.add(cab);
                    const cabTop = new THREE.Mesh(rbox(W + 0.05, 0.05, D + 0.05, 0.02), marbleMat);
                    cabTop.position.y = 0.925;
                    tg.add(cabTop);
                    const mg = box(0.34, 0.42, 0.32, 0x2f3438, {
                        metal: 0.4,
                        rough: 0.4
                    });
                    mg.position.y = 1.16;
                    tg.add(mg);
                    const head = box(0.28, 0.09, 0.24, 0x3d4449, {
                        metal: 0.5
                    });
                    head.position.set(0, 1.06, -0.13);
                    tg.add(head);
                    const tray = box(0.28, 0.03, 0.18, 0x9aa2a8, {
                        metal: 0.7
                    });
                    tray.position.set(0, 0.97, 0.12);
                    tg.add(tray);
                    const plate = box(0.28, 0.02, 0.24, 0x6f767c, {
                        metal: 0.6
                    });
                    plate.position.y = 1.38;
                    tg.add(plate);
                    for (const cx of [
                        -0.075,
                        0.075
                    ]){
                        const cup = cyl(0.033, 0.026, 0.07, 0xf2efe8, 12, 0.1);
                        cup.position.set(cx, 1.42, 0);
                        tg.add(cup);
                    }
                    break;
                }
            case 'shelf':
                {
                    const H = tp.h;
                    for (const sx of [
                        -tp.hw + 0.03,
                        tp.hw - 0.03
                    ]){
                        const side = box(0.06, H, D, 0x8f6f4a, {
                            rough: 0.75
                        });
                        side.position.set(sx, H / 2, 0);
                        tg.add(side);
                    }
                    const back = box(W, H, 0.04, 0x7a5f3f, {
                        rough: 0.8
                    });
                    back.position.set(0, H / 2, -tp.hd + 0.02);
                    tg.add(back);
                    const levels = 4;
                    for(let i = 0; i < levels; i++){
                        const y = 0.14 + i * ((H - 0.28) / (levels - 1));
                        const shelf = box(W, 0.04, D, 0x9c7a52, {
                            rough: 0.7
                        });
                        shelf.position.set(0, y, 0);
                        tg.add(shelf);
                        for(let k = 0; k < 2; k++){
                            const oz = -tp.hd + 0.3 + k * (D - 0.6);
                            const oh = 0.16 + (i + k) % 3 * 0.06;
                            const col = [
                                0x4a6d8c,
                                0x8c6d4a,
                                0x6d8c4a
                            ][(i + k) % 3];
                            const thing = box(0.18, oh, 0.12, col, {
                                rough: 0.7
                            });
                            thing.position.set(0, y + 0.02 + oh / 2, oz);
                            tg.add(thing);
                        }
                    }
                    break;
                }
            case 'plant':
                {
                    const pot = cyl(tp.hw * 0.72, tp.hw * 0.56, 0.4, 0x8c5a3f, 14, 0.1);
                    pot.position.y = 0.2;
                    tg.add(pot);
                    const soil = cyl(tp.hw * 0.66, tp.hw * 0.66, 0.03, 0x3a2a1e, 14);
                    soil.position.y = 0.4;
                    tg.add(soil);
                    for(let i = 0; i < 5; i++){
                        const a = i / 5 * Math.PI * 2;
                        const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.62, 6), stdMat(0x3f6b3a, {
                            rough: 0.9
                        }));
                        leaf.position.set(Math.sin(a) * 0.12, 0.7, Math.cos(a) * 0.12);
                        leaf.rotation.set(Math.cos(a) * 0.4, 0, -Math.sin(a) * 0.4);
                        tg.add(leaf);
                    }
                    const crown = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 8), stdMat(0x4a7a42, {
                        rough: 0.95
                    }));
                    crown.position.y = 0.86;
                    tg.add(crown);
                    break;
                }
        }
        group.add(tg);
    }
    for (const rp of ROOM_PROPS){
        const rg = new THREE.Group();
        rg.position.set(rp.x, (rp.level ?? 0) * LEVEL_H, rp.z);
        if (rp.facing !== undefined) rg.rotation.y = rp.facing + Math.PI;
        switch(rp.kind){
            case 'rack':
                {
                    const body = box(rp.hw * 2, rp.h, rp.hd * 2, 0x20262b, {
                        metal: 0.5,
                        rough: 0.45
                    });
                    body.position.y = rp.h / 2;
                    rg.add(body);
                    const glass = box(rp.hw * 2 - 0.06, rp.h - 0.3, 0.04, 0x18242a, {
                        emissive: 0x1d3b4a,
                        ei: 0.5
                    });
                    glass.position.set(0, rp.h / 2, rp.hd - 0.01);
                    rg.add(glass);
                    const units = Math.max(3, Math.floor((rp.h - 0.4) / 0.22));
                    for(let i = 0; i < units; i++){
                        const y = 0.24 + i * 0.22;
                        const blade = box(rp.hw * 2 - 0.1, 0.16, 0.02, 0x2f373d, {
                            rough: 0.6
                        });
                        blade.position.set(0, y, rp.hd + 0.005);
                        rg.add(blade);
                        for (const [lx, col] of [
                            [
                                -rp.hw + 0.16,
                                0x4ad07a
                            ],
                            [
                                -rp.hw + 0.26,
                                0x4ad07a
                            ],
                            [
                                -rp.hw + 0.36,
                                Math.random() > 0.5 ? 0x4ad07a : 0xd0a04a
                            ]
                        ]){
                            const led = box(0.035, 0.035, 0.01, col, {
                                emissive: col,
                                ei: 1.0
                            });
                            led.position.set(lx, y, rp.hd + 0.018);
                            rg.add(led);
                        }
                    }
                    break;
                }
            case 'whiteboard':
                {
                    const frame = box(0.06, rp.h, rp.hd * 2, 0xb9c4cb, {
                        metal: 0.5,
                        rough: 0.4
                    });
                    frame.position.y = rp.h / 2 + 0.5;
                    rg.add(frame);
                    const board = box(0.03, rp.h - 0.16, rp.hd * 2 - 0.16, 0xf4f4ee, {
                        rough: 0.35
                    });
                    board.position.set(0.03, rp.h / 2 + 0.5, 0);
                    rg.add(board);
                    const tray = box(0.14, 0.04, rp.hd * 2 - 0.2, 0x9aa2a8, {
                        metal: 0.6
                    });
                    tray.position.set(0.06, 0.52, 0);
                    rg.add(tray);
                    for (const [tz, col] of [
                        [
                            -0.5,
                            0xc23b2f
                        ],
                        [
                            -0.42,
                            0x2f5d3a
                        ]
                    ]){
                        const pen = cyl(0.012, 0.012, 0.12, col, 8, 0.2);
                        pen.rotation.z = Math.PI / 2;
                        pen.position.set(0.06, 0.56, tz);
                        rg.add(pen);
                    }
                    break;
                }
            case 'bench':
                {
                    const top = new THREE.Mesh(rbox(rp.hw * 2, 0.06, rp.hd * 2, 0.03), woodMat);
                    top.position.y = rp.h;
                    rg.add(top);
                    for (const tx of [
                        -rp.hw + 0.18,
                        rp.hw - 0.18
                    ]){
                        const trestle = box(0.12, rp.h, rp.hd * 1.5, 0x8a9096, {
                            metal: 0.4,
                            rough: 0.5
                        });
                        trestle.position.set(tx, rp.h / 2, 0);
                        rg.add(trestle);
                    }
                    const peg = box(0.05, 0.9, rp.hd * 1.8, 0x9aa2a8, {
                        rough: 0.7
                    });
                    peg.position.set(-rp.hw + 0.1, rp.h + 0.55, 0);
                    rg.add(peg);
                    for (const [pz, ph] of [
                        [
                            -0.5,
                            0.26
                        ],
                        [
                            -0.1,
                            0.34
                        ],
                        [
                            0.3,
                            0.22
                        ],
                        [
                            0.6,
                            0.3
                        ]
                    ]){
                        const tool = box(0.03, ph, 0.05, 0x3a4147, {
                            metal: 0.5
                        });
                        tool.position.set(-rp.hw + 0.16, rp.h + 0.55 - ph / 2 + 0.2, pz);
                        rg.add(tool);
                    }
                    for (const [bx, bz, bw] of [
                        [
                            -0.1,
                            -0.4,
                            0.3
                        ],
                        [
                            0.25,
                            0.35,
                            0.24
                        ]
                    ]){
                        const b = box(bw, 0.18, bw * 0.8, 0x6f767c, {
                            rough: 0.8
                        });
                        b.position.set(bx, rp.h + 0.12, bz);
                        rg.add(b);
                    }
                    break;
                }
            case 'shelf':
                {
                    const H = rp.h;
                    const W = rp.hw * 2;
                    const D = rp.hd * 2;
                    for (const sx of [
                        -rp.hw + 0.03,
                        rp.hw - 0.03
                    ]){
                        const side = box(0.06, H, D, 0x8f6f4a, {
                            rough: 0.75
                        });
                        side.position.set(sx, H / 2, 0);
                        rg.add(side);
                    }
                    const back = box(W, H, 0.04, 0x7a5f3f, {
                        rough: 0.8
                    });
                    back.position.set(0, H / 2, -rp.hd + 0.02);
                    rg.add(back);
                    const levels = 5;
                    for(let i = 0; i < levels; i++){
                        const y = 0.12 + i * ((H - 0.24) / (levels - 1));
                        const shelf = box(W, 0.04, D, 0x9c7a52, {
                            rough: 0.7
                        });
                        shelf.position.set(0, y, 0);
                        rg.add(shelf);
                        const count = 2 + i % 2;
                        for(let k = 0; k < count; k++){
                            const oz = -rp.hd + 0.25 + k * ((D - 0.5) / Math.max(1, count - 1));
                            const oh = 0.16 + (i + k) % 3 * 0.06;
                            const col = [
                                0x4a6d8c,
                                0x8c6d4a,
                                0x6d8c4a,
                                0x8c4a6d
                            ][(i + k) % 4];
                            const thing = box(0.2, oh, 0.14, col, {
                                rough: 0.7
                            });
                            thing.position.set(0, y + 0.02 + oh / 2, oz);
                            rg.add(thing);
                        }
                    }
                    break;
                }
            case 'screenwall':
                {
                    const W = rp.hw * 2;
                    const H = rp.h;
                    const frame = box(W, H, 0.1, 0x1b2226, {
                        rough: 0.5
                    });
                    frame.position.y = H / 2 + 0.5;
                    rg.add(frame);
                    for (const [ox, oy] of [
                        [
                            -W / 4,
                            H / 4
                        ],
                        [
                            W / 4,
                            H / 4
                        ],
                        [
                            -W / 4,
                            -H / 4
                        ],
                        [
                            W / 4,
                            -H / 4
                        ]
                    ]){
                        const scr = box(W / 2 - 0.08, H / 2 - 0.08, 0.02, 0x24343c, {
                            emissive: 0x2a4a5a,
                            ei: 0.75
                        });
                        scr.position.set(ox, H / 2 + 0.5 + oy, 0.06);
                        rg.add(scr);
                    }
                    const stand = box(W * 0.5, 0.06, 0.36, 0x2a2f34, {
                        metal: 0.5
                    });
                    stand.position.y = 0.5;
                    rg.add(stand);
                    for (const lx of [
                        -W * 0.2,
                        W * 0.2
                    ]){
                        const leg = cyl(0.03, 0.03, 0.5, 0x3a4147, 8, 0.7);
                        leg.position.set(lx, 0.25, 0);
                        rg.add(leg);
                    }
                    break;
                }
            case 'nook':
                {
                    const topm = cyl(rp.hw, rp.hw, 0.05, 0x8f6f4a, 22, 0.1);
                    topm.position.y = rp.h;
                    rg.add(topm);
                    const stem = cyl(0.06, 0.09, rp.h, 0x6d7378, 10, 0.5);
                    stem.position.y = rp.h / 2;
                    rg.add(stem);
                    const base = cyl(0.28, 0.32, 0.04, 0x6d7378, 16, 0.5);
                    base.position.y = 0.02;
                    rg.add(base);
                    for (const [cxx, czz, rot] of [
                        [
                            -0.95,
                            0,
                            -Math.PI / 2
                        ],
                        [
                            0.95,
                            0,
                            Math.PI / 2
                        ]
                    ]){
                        const cg = new THREE.Group();
                        cg.position.set(cxx, 0, czz);
                        cg.rotation.y = rot;
                        const cs = new THREE.Mesh(rbox(0.62, 0.14, 0.6, 0.06), stdMat(0x8c6d5a, {
                            rough: 0.95
                        }));
                        cs.position.y = 0.42;
                        cg.add(cs);
                        const cb = new THREE.Mesh(rbox(0.62, 0.5, 0.14, 0.06), stdMat(0x8c6d5a, {
                            rough: 0.95
                        }));
                        cb.position.set(0, 0.66, 0.23);
                        cg.add(cb);
                        for (const [lx, lz] of [
                            [
                                -0.24,
                                -0.22
                            ],
                            [
                                0.24,
                                -0.22
                            ],
                            [
                                -0.24,
                                0.22
                            ],
                            [
                                0.24,
                                0.22
                            ]
                        ]){
                            const cl = cyl(0.025, 0.025, 0.42, 0x6b4423, 8);
                            cl.position.set(lx, 0.21, lz);
                            cg.add(cl);
                        }
                        rg.add(cg);
                    }
                    break;
                }
            case 'backdrop':
                {
                    const W = rp.hw * 2;
                    const H = rp.h;
                    for (const sx of [
                        -rp.hw + 0.08,
                        rp.hw - 0.08
                    ]){
                        const post = cyl(0.035, 0.035, H, 0x3a4147, 8, 0.7);
                        post.position.set(sx, H / 2, 0);
                        rg.add(post);
                    }
                    const cross = cyl(0.045, 0.045, W, 0x3a4147, 10, 0.7);
                    cross.rotation.z = Math.PI / 2;
                    cross.position.y = H;
                    rg.add(cross);
                    const sheet = box(W - 0.16, H - 0.1, 0.02, 0xe8e4d8, {
                        rough: 0.95
                    });
                    sheet.position.set(0, (H - 0.1) / 2, 0);
                    rg.add(sheet);
                    const tint = box(W - 0.16, H * 0.42, 0.015, 0xbfc9d4, {
                        rough: 0.9
                    });
                    tint.position.set(0, H - 0.1 - H * 0.42 / 2, 0.02);
                    rg.add(tint);
                    break;
                }
            case 'tripod':
                {
                    const H = rp.h;
                    const hubY = H * 0.62;
                    const footR = 0.42;
                    const hubR = 0.06;
                    const up = new THREE.Vector3(0, 1, 0);
                    for(let i = 0; i < 3; i++){
                        const a = i / 3 * Math.PI * 2 + Math.PI / 6;
                        const foot = new THREE.Vector3(Math.sin(a) * footR, 0, Math.cos(a) * footR);
                        const hub = new THREE.Vector3(Math.sin(a) * hubR, hubY, Math.cos(a) * hubR);
                        const dir = new THREE.Vector3().subVectors(hub, foot);
                        const len = dir.length();
                        const leg = cyl(0.016, 0.022, len, 0x2f373d, 8, 0.6);
                        leg.position.copy(foot).addScaledVector(dir, 0.5);
                        leg.quaternion.setFromUnitVectors(up, dir.clone().normalize());
                        rg.add(leg);
                        const pad = cyl(0.034, 0.038, 0.03, 0x1b2226, 10, 0.3);
                        pad.position.copy(foot).setY(0.015);
                        rg.add(pad);
                    }
                    const column = cyl(0.028, 0.03, H * 0.4, 0x2f373d, 10, 0.6);
                    column.position.set(0, hubY + H * 0.14, 0);
                    rg.add(column);
                    const camY = hubY + H * 0.34;
                    const cam = box(0.24, 0.16, 0.18, 0x1b2226, {
                        rough: 0.45
                    });
                    cam.position.set(0, camY, 0);
                    rg.add(cam);
                    const lens = cyl(0.055, 0.06, 0.12, 0x14181b, 14, 0.5);
                    lens.rotation.x = Math.PI / 2;
                    lens.position.set(0, camY, -0.14);
                    rg.add(lens);
                    const mon = box(0.16, 0.12, 0.02, 0x24343c, {
                        emissive: 0x2a4a5a,
                        ei: 0.6
                    });
                    mon.position.set(0, camY - 0.02, 0.13);
                    mon.rotation.x = -0.35;
                    rg.add(mon);
                    break;
                }
            case 'lightstand':
                {
                    const H = rp.h;
                    const hubY = H * 0.45;
                    const footR = 0.38;
                    const hubR = 0.05;
                    const up = new THREE.Vector3(0, 1, 0);
                    for(let i = 0; i < 3; i++){
                        const a = i / 3 * Math.PI * 2 + Math.PI / 6;
                        const foot = new THREE.Vector3(Math.sin(a) * footR, 0, Math.cos(a) * footR);
                        const hub = new THREE.Vector3(Math.sin(a) * hubR, hubY, Math.cos(a) * hubR);
                        const dir = new THREE.Vector3().subVectors(hub, foot);
                        const leg = cyl(0.015, 0.02, dir.length(), 0x3a4147, 8, 0.6);
                        leg.position.copy(foot).addScaledVector(dir, 0.5);
                        leg.quaternion.setFromUnitVectors(up, dir.clone().normalize());
                        rg.add(leg);
                        const pad = cyl(0.03, 0.034, 0.028, 0x1b2226, 10, 0.3);
                        pad.position.copy(foot).setY(0.014);
                        rg.add(pad);
                    }
                    const riser = cyl(0.026, 0.028, H * 0.62, 0x3a4147, 10, 0.6);
                    riser.position.y = hubY + H * 0.31;
                    rg.add(riser);
                    const headY = H * 0.92;
                    const arm = cyl(0.02, 0.02, 0.26, 0x3a4147, 8, 0.6);
                    arm.rotation.x = Math.PI / 2;
                    arm.position.set(0, headY, -0.13);
                    rg.add(arm);
                    const panel = box(0.72, 0.72, 0.05, 0xf4efe2, {
                        emissive: 0xfff0d0,
                        ei: 0.85
                    });
                    panel.position.set(0, headY, -0.30);
                    panel.rotation.x = -0.3;
                    rg.add(panel);
                    const rim = box(0.78, 0.78, 0.03, 0x2f373d, {
                        rough: 0.5
                    });
                    rim.position.set(0, headY, -0.255);
                    rim.rotation.x = -0.3;
                    rg.add(rim);
                    break;
                }
            case 'plant':
                {
                    const pot = cyl(rp.hw * 0.7, rp.hw * 0.55, 0.4, 0x8c5a3f, 14, 0.1);
                    pot.position.y = 0.2;
                    rg.add(pot);
                    const soil = cyl(rp.hw * 0.65, rp.hw * 0.65, 0.03, 0x3a2a1e, 14);
                    soil.position.y = 0.4;
                    rg.add(soil);
                    for(let i = 0; i < 5; i++){
                        const a = i / 5 * Math.PI * 2;
                        const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.62, 6), stdMat(0x3f6b3a, {
                            rough: 0.9
                        }));
                        leaf.position.set(Math.sin(a) * 0.12, 0.7, Math.cos(a) * 0.12);
                        leaf.rotation.set(Math.cos(a) * 0.4, 0, -Math.sin(a) * 0.4);
                        rg.add(leaf);
                    }
                    const crown = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 8), stdMat(0x4a7a42, {
                        rough: 0.95
                    }));
                    crown.position.y = 0.86;
                    rg.add(crown);
                    break;
                }
        }
        group.add(rg);
    }
    const deskTopMat = woodMat;
    for (const d of DESKS){
        const g = new THREE.Group();
        g.position.set(d.x, d.level * LEVEL_H, d.z);
        g.rotation.y = d.facing;
        const top = new THREE.Mesh(rbox(1.7, 0.06, 1.0, 0.03), deskTopMat);
        top.position.y = 0.72;
        top.castShadow = true;
        top.receiveShadow = true;
        g.add(top);
        for (const lx of [
            -0.62,
            0.62
        ]){
            const leg = box(0.08, 0.72, 0.86, 0xa9b7c1, {
                metal: 0.35,
                rough: 0.45
            });
            leg.position.set(lx, 0.36, 0);
            g.add(leg);
        }
        const screen = box(0.86, 0.5, 0.04, 0x24343c, {
            emissive: 0x1d3b4a,
            ei: 0.55,
            rough: 0.35
        });
        screen.position.set(0, 1.12, -0.28);
        screen.userData = {
            kind: 'monitor',
            deskIndex: d.index
        };
        g.add(screen);
        monitors[d.index] = screen;
        const stand = box(0.1, 0.26, 0.1, 0x3a4147, {
            metal: 0.5
        });
        stand.position.set(0, 0.86, -0.28);
        g.add(stand);
        const foot = box(0.34, 0.03, 0.2, 0x3a4147, {
            metal: 0.5
        });
        foot.position.set(0, 0.755, -0.28);
        g.add(foot);
        const arm = cyl(0.025, 0.025, 0.42, 0x6d7378, 8, 0.6);
        arm.position.set(0.66, 0.94, -0.3);
        g.add(arm);
        const shade = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.16, 12, 1, true), stdMat(0xf0e2c4, {
            emissive: 0xffd89a,
            ei: hour >= 18 || hour < 6 ? 0.9 : 0.2
        }));
        shade.position.set(0.66, 1.12, -0.3);
        shade.rotation.x = 0.5;
        g.add(shade);
        // P4: bỏ đèn điểm của đèn bàn (38 bàn); chao đèn vẫn phát sáng nhờ emissive.
        const chair = new THREE.Group();
        chair.position.set(DESK_CHAIR.x, 0, DESK_CHAIR.z);
        const seat = new THREE.Mesh(rbox(0.5, 0.08, 0.48, 0.03), stdMat(0x5f7382, {
            rough: 0.85
        }));
        seat.position.y = 0.5;
        chair.add(seat);
        const backr = new THREE.Mesh(rbox(0.48, 0.5, 0.08, 0.03), stdMat(0x5f7382, {
            rough: 0.85
        }));
        backr.position.set(0, 0.78, 0.28);
        chair.add(backr);
        const post = cyl(0.05, 0.05, 0.42, 0x8a8f95, 10, 0.6);
        post.position.y = 0.26;
        chair.add(post);
        for(let i = 0; i < 5; i++){
            const a = i / 5 * Math.PI * 2;
            const arm = box(0.32, 0.04, 0.06, 0x8a8f95, {
                metal: 0.5
            });
            arm.position.set(Math.cos(a) * 0.16, 0.06, Math.sin(a) * 0.16);
            arm.rotation.y = -a;
            chair.add(arm);
        }
        g.add(chair);
        group.add(g);
    }
    for (const r of DEPARTMENT_ROOMS.map((d)=>roomById(d.id))){
        const m = new THREE.Mesh(new THREE.PlaneGeometry(r.x2 - r.x1 - 1.2, r.z2 - r.z1 - 1.2), carpetMat);
        m.rotation.x = -Math.PI / 2;
        m.position.set((r.x1 + r.x2) / 2, r.level * LEVEL_H + 0.02, (r.z1 + r.z2) / 2);
        m.receiveShadow = true;
        group.add(m);
    }
    let boardSurface = null;
    for (const id of MEETING_ROOM_IDS){
        const t = MEETING_TABLES[id];
        const y = LEVEL_H;
        const g = new THREE.Group();
        g.position.set(t.x, y, t.z);
        const top = new THREE.Mesh(rbox(t.rx * 2, 0.07, t.rz * 2, 0.06), woodMat);
        top.position.y = 0.74;
        top.castShadow = true;
        top.receiveShadow = true;
        g.add(top);
        const ped = box(t.rx * 0.8, 0.7, t.rz * 0.8, 0x8a6a44, {
            rough: 0.6
        });
        ped.position.y = 0.35;
        g.add(ped);
        for (const s of MEETING_ROOMS[id].seats){
            const chair = new THREE.Group();
            chair.position.set(s.x - t.x, 0, s.z - t.z);
            chair.rotation.y = s.facing + Math.PI;
            const seat = new THREE.Mesh(rbox(0.48, 0.08, 0.46, 0.03), stdMat(0x6b7d8a, {
                rough: 0.85
            }));
            seat.position.y = 0.5;
            chair.add(seat);
            const backr = new THREE.Mesh(rbox(0.46, 0.46, 0.07, 0.03), stdMat(0x6b7d8a, {
                rough: 0.85
            }));
            backr.position.set(0, 0.75, 0.25);
            chair.add(backr);
            for (const [lx, lz] of [
                [
                    -0.2,
                    -0.2
                ],
                [
                    0.2,
                    -0.2
                ],
                [
                    -0.2,
                    0.2
                ],
                [
                    0.2,
                    0.2
                ]
            ]){
                const leg = cyl(0.025, 0.025, 0.48, 0x8a8f95, 8, 0.5);
                leg.position.set(lx, 0.24, lz);
                chair.add(leg);
            }
            g.add(chair);
        }
        group.add(g);
    }
    {
        const board = new THREE.Mesh(new THREE.BoxGeometry(KANBAN_BOARD.w, KANBAN_BOARD.h, 0.1), whiteboardMat);
        board.position.set(KANBAN_BOARD.x, KANBAN_BOARD.y, KANBAN_BOARD.z + 0.08);
        board.name = 'kanban-board';
        board.userData = {
            kind: 'whiteboard'
        };
        board.castShadow = true;
        group.add(board);
        const frame = box(KANBAN_BOARD.w + 0.16, KANBAN_BOARD.h + 0.16, 0.08, 0x8a6a44, {
            rough: 0.6
        });
        frame.position.set(KANBAN_BOARD.x, KANBAN_BOARD.y, KANBAN_BOARD.z);
        group.add(frame);
        const tray = box(KANBAN_BOARD.w, 0.06, 0.14, 0x6f5c45, {
            rough: 0.7
        });
        tray.position.set(KANBAN_BOARD.x, KANBAN_BOARD.y - KANBAN_BOARD.h / 2 - 0.08, KANBAN_BOARD.z + 0.06);
        group.add(tray);
        boardSurface = board;
    }
    {
        const S = CEO_SUITE;
        const y = LEVEL_H;
        const suite = new THREE.Group();
        suite.name = 'ceo-suite';
        group.add(suite);
        const leather = stdMat(0x2b2522, {
            rough: 0.55
        });
        const chrome = stdMat(0x9aa0a6, {
            metal: 0.85,
            rough: 0.3
        });
        const fabric = stdMat(0x83a7cc, {
            rough: 0.95
        });
        const guestFabric = stdMat(0xb59a7a, {
            rough: 0.8
        });
        const desk = new THREE.Group();
        desk.name = 'ceo-desk';
        desk.position.set(S.desk.x, y, S.desk.z);
        const top = new THREE.Mesh(rbox(S.desk.w, 0.06, S.desk.d, 0.03), woodMat);
        top.position.y = S.desk.h - 0.03;
        top.castShadow = true;
        desk.add(top);
        for (const sx of [
            -1,
            1
        ]){
            const ped = new THREE.Mesh(rbox(0.5, S.desk.h - 0.06, S.desk.d - 0.12, 0.02), panelMat);
            ped.position.set(sx * (S.desk.w / 2 - 0.32), (S.desk.h - 0.06) / 2, 0);
            desk.add(ped);
        }
        const modesty = new THREE.Mesh(rbox(S.desk.w - 1.2, 0.46, 0.04, 0.01), panelMat);
        modesty.position.set(0, S.desk.h - 0.3, S.desk.d / 2 - 0.08);
        desk.add(modesty);
        const mon = box(0.62, 0.36, 0.03, 0x1b1d20, {
            rough: 0.4,
            emissive: 0x1d3b4a,
            ei: 0.55
        });
        mon.position.set(0, S.desk.h + 0.3, 0.18);
        desk.add(mon);
        const monStand = box(0.04, 0.12, 0.04, 0x1b1d20);
        monStand.position.set(0, S.desk.h + 0.06, 0.2);
        desk.add(monStand);
        suite.add(desk);
        {
            const ch = new THREE.Group();
            ch.name = 'ceo-boss-chair';
            ch.position.set(S.bossChair.x, y, S.bossChair.z);
            ch.rotation.y = S.bossChair.facing + Math.PI;
            for(let k = 0; k < 5; k++){
                const a = k / 5 * Math.PI * 2;
                const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, 0.3), chrome);
                spoke.rotation.y = a;
                spoke.position.set(Math.sin(a) * 0.15, 0.08, Math.cos(a) * 0.15);
                ch.add(spoke);
                const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.04, 10), leather);
                wheel.rotation.z = Math.PI / 2;
                wheel.position.set(Math.sin(a) * 0.29, 0.035, Math.cos(a) * 0.29);
                ch.add(wheel);
            }
            const gas = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.3, 10), chrome);
            gas.position.y = 0.25;
            ch.add(gas);
            const seat = new THREE.Mesh(rbox(0.56, 0.1, 0.54, 0.04), leather);
            seat.position.set(0, 0.455, -0.02);
            seat.castShadow = true;
            ch.add(seat);
            const back = new THREE.Mesh(rbox(0.56, 0.78, 0.1, 0.04), leather);
            back.name = 'backrest';
            back.position.set(0, 0.92, 0.26);
            back.rotation.x = 0.08;
            back.castShadow = true;
            ch.add(back);
            const head = new THREE.Mesh(rbox(0.4, 0.18, 0.1, 0.04), leather);
            head.position.set(0, 1.4, 0.3);
            ch.add(head);
            for (const sx of [
                -1,
                1
            ]){
                const post = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.2, 0.04), chrome);
                post.position.set(sx * 0.3, 0.6, 0);
                ch.add(post);
                const pad = new THREE.Mesh(rbox(0.07, 0.04, 0.36, 0.015), leather);
                pad.position.set(sx * 0.3, 0.72, -0.02);
                ch.add(pad);
            }
            suite.add(ch);
        }
        for (const [i, g] of S.guestChairs.entries()){
            const ch = new THREE.Group();
            ch.name = `ceo-guest-chair-${i}`;
            ch.position.set(g.x, y, g.z);
            ch.rotation.y = g.facing + Math.PI;
            const seat = new THREE.Mesh(rbox(0.52, 0.09, 0.5, 0.03), guestFabric);
            seat.position.y = 0.46;
            ch.add(seat);
            const back = new THREE.Mesh(rbox(0.52, 0.42, 0.07, 0.03), guestFabric);
            back.name = 'backrest';
            back.position.set(0, 0.74, 0.24);
            ch.add(back);
            for (const [lx, lz] of [
                [
                    -0.22,
                    -0.2
                ],
                [
                    0.22,
                    -0.2
                ],
                [
                    -0.22,
                    0.2
                ],
                [
                    0.22,
                    0.2
                ]
            ]){
                const leg = box(0.04, 0.42, 0.04, 0x4a3a2c, {
                    rough: 0.6
                });
                leg.position.set(lx, 0.21, lz);
                ch.add(leg);
            }
            for (const sx of [
                -1,
                1
            ]){
                const arm = new THREE.Mesh(rbox(0.06, 0.05, 0.46, 0.02), guestFabric);
                arm.position.set(sx * 0.28, 0.66, 0.02);
                ch.add(arm);
                const post = box(0.04, 0.16, 0.04, 0x4a3a2c);
                post.position.set(sx * 0.28, 0.56, -0.16);
                ch.add(post);
            }
            suite.add(ch);
        }
        const sofa = (name, s)=>{
            const g = new THREE.Group();
            g.name = name;
            g.position.set(s.x, y, s.z);
            g.rotation.y = s.facing + Math.PI;
            const base = new THREE.Mesh(rbox(s.len, 0.24, s.depth, 0.05), fabric);
            base.position.y = 0.16;
            g.add(base);
            const cushion = new THREE.Mesh(rbox(s.len - 0.28, 0.17, s.depth - 0.26, 0.05), fabric);
            cushion.position.set(0, 0.365, -0.1);
            g.add(cushion);
            const back = new THREE.Mesh(rbox(s.len, 0.5, 0.22, 0.06), fabric);
            back.name = 'backrest';
            back.position.set(0, 0.53, s.depth / 2 - 0.11);
            back.castShadow = true;
            g.add(back);
            for (const sx of [
                -1,
                1
            ]){
                const arm = new THREE.Mesh(rbox(0.14, 0.34, s.depth, 0.05), fabric);
                arm.position.set(sx * (s.len / 2 - 0.07), 0.45, 0);
                g.add(arm);
            }
            suite.add(g);
        };
        sofa('ceo-sofa-3', S.sofa3);
        sofa('ceo-sofa-1', S.sofa1);
        {
            const t = S.coffeeTable;
            const g = new THREE.Group();
            g.name = 'ceo-coffee-table';
            g.position.set(t.x, y, t.z);
            const tt = new THREE.Mesh(rbox(t.w, 0.05, t.d, 0.02), marbleMat);
            tt.position.y = t.h - 0.025;
            tt.castShadow = true;
            g.add(tt);
            const shelf = box(t.w - 0.1, 0.03, t.d - 0.1, 0x4a3a2c, {
                rough: 0.6
            });
            shelf.position.y = 0.12;
            g.add(shelf);
            for (const sx of [
                -1,
                1
            ]){
                for (const sz of [
                    -1,
                    1
                ]){
                    const leg = box(0.05, t.h - 0.05, 0.05, 0x2b2522, {
                        rough: 0.5
                    });
                    leg.position.set(sx * (t.w / 2 - 0.06), (t.h - 0.05) / 2, sz * (t.d / 2 - 0.06));
                    g.add(leg);
                }
            }
            suite.add(g);
        }
        {
            const tv = S.tv;
            const g = new THREE.Group();
            g.name = 'ceo-tv';
            g.position.set(tv.x, y + (tv.y0 + tv.y1) / 2, tv.z);
            const frame = box(tv.t, tv.y1 - tv.y0, tv.len, 0x16181b, {
                rough: 0.4,
                metal: 0.3
            });
            g.add(frame);
            const screen = box(0.01, tv.y1 - tv.y0 - 0.08, tv.len - 0.08, 0x1f3242, {
                rough: 0.2,
                emissive: 0x0d1c28,
                ei: 0.5
            });
            screen.position.x = -tv.t / 2 - 0.004;
            g.add(screen);
            suite.add(g);
        }
        {
            const wb = S.whiteboard;
            const g = new THREE.Group();
            g.name = 'ceo-whiteboard';
            g.position.set(wb.x, y + (wb.y0 + wb.y1) / 2, wb.z);
            const frame = box(wb.len, wb.y1 - wb.y0, wb.t, 0xb8bec4, {
                metal: 0.6,
                rough: 0.35
            });
            g.add(frame);
            const surface = box(wb.len - 0.1, wb.y1 - wb.y0 - 0.1, 0.01, 0xf7f8f6, {
                rough: 0.3
            });
            surface.position.z = wb.t / 2 + 0.005;
            g.add(surface);
            const tray = box(0.9, 0.04, 0.08, 0xb8bec4, {
                metal: 0.6,
                rough: 0.35
            });
            tray.position.set(0, -(wb.y1 - wb.y0) / 2 + 0.02, wb.t / 2 + 0.04);
            g.add(tray);
            suite.add(g);
        }
        for (const [i, p] of S.plants.entries()){
            const g = new THREE.Group();
            g.name = `ceo-plant-${i}`;
            g.position.set(p.x, y, p.z);
            const pot = cyl(0.22, 0.17, 0.45, 0xa8674a, 14);
            pot.position.y = 0.225;
            g.add(pot);
            for(let k = 0; k < 3; k++){
                const r = S.plantR - k * 0.07;
                const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 0), stdMat(0x4f8b55, {
                    rough: 0.9
                }));
                bush.position.y = 0.7 + k * 0.3;
                bush.scale.set(1, 0.8, 1);
                g.add(bush);
            }
            suite.add(g);
        }
    }
    {
        const r = roomById('corridor1');
        const m = new THREE.Mesh(new THREE.PlaneGeometry(r.x2 - r.x1 - 1, 1.6), carpetMat);
        m.rotation.x = -Math.PI / 2;
        m.position.set((r.x1 + r.x2) / 2, LEVEL_H + 0.02, (r.z1 + r.z2) / 2);
        group.add(m);
    }
    {
        const g = new THREE.Group();
        g.position.set(RECEPTION.x, 0, RECEPTION.z);
        const top = new THREE.Mesh(rbox(3.6, 0.08, 0.9, 0.04), woodMat);
        top.position.y = 1.05;
        top.castShadow = true;
        g.add(top);
        const body = box(3.5, 0.98, 0.8, 0xe8e2d4, {
            rough: 0.85
        });
        body.position.y = 0.5;
        g.add(body);
        const kick = box(3.52, 0.1, 0.82, 0xc9a24a, {
            metal: 0.8,
            rough: 0.3
        });
        kick.position.y = 0.06;
        g.add(kick);
        group.add(g);
        const chair = new THREE.Group();
        chair.position.set(RECEPTION.x, 0, RECEPTION.z - 1.15);
        const seat = new THREE.Mesh(rbox(0.5, 0.08, 0.48, 0.03), stdMat(0x5f7382, {
            rough: 0.85
        }));
        seat.position.y = 0.5;
        chair.add(seat);
        const backr = new THREE.Mesh(rbox(0.48, 0.5, 0.08, 0.03), stdMat(0x5f7382, {
            rough: 0.85
        }));
        backr.position.set(0, 0.78, -0.28);
        chair.add(backr);
        group.add(chair);
        for (const bx of [
            -11.5,
            11.5
        ]){
            const bench = new THREE.Mesh(rbox(2.6, 0.4, 0.7, 0.06), stdMat(0x8f6f4a, {
                rough: 0.8
            }));
            bench.position.set(bx, 0.3, 18.5);
            bench.castShadow = true;
            group.add(bench);
        }
        for (const [px, pz] of [
            [
                -12.5,
                20.4
            ],
            [
                12.5,
                20.4
            ],
            [
                -3.5,
                17.0
            ],
            [
                3.5,
                17.0
            ]
        ]){
            const pot = cyl(0.3, 0.24, 0.6, 0xa8674a, 14);
            pot.position.set(px, 0.3, pz);
            group.add(pot);
            for(let i = 0; i < 3; i++){
                const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(0.48 - i * 0.1, 0), stdMat(0x4f8b55, {
                    rough: 0.9
                }));
                bush.position.set(px, 0.85 + i * 0.38, pz);
                bush.scale.set(1, 0.8, 1);
                group.add(bush);
            }
        }
        for (const side of [
            -1,
            1
        ]){
            const leaf = new THREE.Mesh(new THREE.BoxGeometry(1.9, 2.3, 0.06), glassMat);
            leaf.position.set(DOOR.x + side * 1.0, 1.15, HALF_D);
            group.add(leaf);
            const frame = box(2.0, 2.4, 0.09, 0x2b3f49, {
                metal: 0.4,
                rough: 0.4
            });
            frame.position.set(DOOR.x + side * 1.0, 1.2, HALF_D + 0.02);
            group.add(frame);
            const inner = new THREE.Mesh(new THREE.BoxGeometry(1.8, 2.2, 0.1), glassMat);
            inner.position.set(DOOR.x + side * 1.0, 1.2, HALF_D);
            group.add(inner);
        }
        const namePlate = box(6.2, 0.9, 0.12, 0x2a1f16, {
            rough: 0.6
        });
        namePlate.position.set(DOOR.x, 3.5, HALF_D + 0.08);
        namePlate.name = 'office-name-plate';
        group.add(namePlate);
        const nameMat = new THREE.MeshStandardMaterial({
            map: signTexture(String(opts.name ?? 'AI SOLUTIONS').toUpperCase()),
            roughness: 0.55
        });
        const nameFace = new THREE.Mesh(new THREE.PlaneGeometry(6.0, 0.8), nameMat);
        nameFace.position.set(DOOR.x, 3.5, HALF_D + 0.15);
        nameFace.name = 'office-name-face';
        group.add(nameFace);
        const canopy = box(7.0, 0.22, 2.6, 0xe8eef2, {
            rough: 0.85
        });
        canopy.position.set(DOOR.x, 3.1, HALF_D + 1.3);
        canopy.castShadow = true;
        group.add(canopy);
        for (const cx of [
            -3.2,
            3.2
        ]){
            const col = cyl(0.12, 0.12, 3.0, 0xe6e2d8, 10);
            col.position.set(DOOR.x + cx, 1.5, HALF_D + 2.4);
            col.castShadow = true;
            group.add(col);
        }
        const runner = new THREE.Mesh(new THREE.PlaneGeometry(4.0, 3.4), carpetMat);
        runner.rotation.x = -Math.PI / 2;
        runner.position.set(DOOR.x, 0.03, HALF_D - 1.8);
        runner.receiveShadow = true;
        group.add(runner);
    }
    {
        const g = new THREE.Group();
        g.position.set(PANTRY.x, 0, PANTRY.z);
        const len = PANTRY_COUNTER.z2 - PANTRY_COUNTER.z1;
        const cz = PANTRY_COUNTER.z1 + len / 2;
        const body = box(0.9, 0.9, len, 0xe8e2d4, {
            rough: 0.85
        });
        body.position.set(0, 0.45, cz - PANTRY.z);
        g.add(body);
        const top = new THREE.Mesh(rbox(1.0, 0.08, len + 0.1, 0.04), marbleMat);
        top.position.set(0, 0.94, cz - PANTRY.z);
        g.add(top);
        const sink = box(0.7, 0.14, 0.9, 0xb9c4cb, {
            metal: 0.7,
            rough: 0.3
        });
        sink.position.set(0, 0.9, PANTRY_SINK_Z - PANTRY.z);
        g.add(sink);
        const tap = cyl(0.03, 0.03, 0.4, 0xcfd6da, 8, 0.9);
        tap.position.set(-0.28, 1.15, PANTRY_SINK_Z - PANTRY.z);
        g.add(tap);
        const fridge = box(0.85, 1.9, 0.8, 0xd7dee2, {
            metal: 0.4,
            rough: 0.35
        });
        fridge.position.set(0, 0.95, FRIDGE.z - PANTRY.z);
        g.add(fridge);
        for(let i = 0; i < 3; i++){
            const shelf = box(0.4, 0.05, len - 0.4, 0x8f6f4a, {
                rough: 0.7
            });
            shelf.position.set(-0.55, 1.35 + i * 0.42, cz - PANTRY.z);
            g.add(shelf);
        }
        {
            const cg = new THREE.Group();
            cg.position.set(WATER_COOLER.x - PANTRY.x, 0, WATER_COOLER.z - PANTRY.z);
            const body = box(0.42, 1.05, 0.42, 0xe4e8ea, {
                metal: 0.3,
                rough: 0.35
            });
            body.position.y = 0.52;
            cg.add(body);
            const tap = cyl(0.035, 0.035, 0.16, 0x9aa2a8, 10, 0.8);
            tap.rotation.x = Math.PI / 2;
            tap.position.set(0, 0.72, -0.24);
            cg.add(tap);
            const collar = cyl(0.11, 0.13, 0.1, 0xcfd6da, 14, 0.3);
            collar.position.y = 1.09;
            cg.add(collar);
            const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.15, 0.44, 16), new THREE.MeshStandardMaterial({
                color: 0x6fb6d8,
                transparent: true,
                opacity: 0.55,
                roughness: 0.25
            }));
            bottle.position.y = 1.36;
            cg.add(bottle);
            const neck = cyl(0.07, 0.09, 0.09, 0x6fb6d8, 12, 0.2);
            neck.position.y = 1.12;
            cg.add(neck);
            g.add(cg);
        }
        {
            const mg = new THREE.Group();
            mg.position.set(0, 0.98, PANTRY_COFFEE_Z - PANTRY.z);
            const body = box(0.36, 0.44, 0.34, 0x2f3438, {
                metal: 0.4,
                rough: 0.4
            });
            body.position.y = 0.22;
            mg.add(body);
            const head = box(0.3, 0.1, 0.26, 0x3d4449, {
                metal: 0.5,
                rough: 0.35
            });
            head.position.set(0, 0.12, -0.14);
            mg.add(head);
            const tray = box(0.3, 0.03, 0.2, 0x9aa2a8, {
                metal: 0.7,
                rough: 0.3
            });
            tray.position.set(0, 0.03, 0.13);
            mg.add(tray);
            const plate = box(0.3, 0.02, 0.26, 0x6f767c, {
                metal: 0.6,
                rough: 0.4
            });
            plate.position.y = 0.45;
            mg.add(plate);
            for (const cx of [
                -0.08,
                0.08
            ]){
                const cup = cyl(0.035, 0.028, 0.07, 0xf2efe8, 12, 0.1);
                cup.position.set(cx, 0.49, 0);
                mg.add(cup);
            }
            g.add(mg);
        }
        group.add(g);
        for (const sz of PANTRY_STOOLS){
            const g2 = new THREE.Group();
            g2.position.set(PANTRY.x + PANTRY_STOOL_GAP, 0, sz);
            const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.07, 16), stdMat(0x8f6f4a, {
                rough: 0.7
            }));
            seat.position.y = 0.64;
            g2.add(seat);
            const stem = cyl(0.035, 0.045, 0.62, 0x8a8f95, 10, 0.6);
            stem.position.y = 0.32;
            g2.add(stem);
            const ring = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.02, 6, 16), stdMat(0x8a8f95, {
                metal: 0.6
            }));
            ring.rotation.x = Math.PI / 2;
            ring.position.y = 0.24;
            g2.add(ring);
            group.add(g2);
        }
    }
    {
        const g = new THREE.Group();
        g.position.set(LOUNGE.x, 0, LOUNGE.z);
        const seat = new THREE.Mesh(rbox(2.8, 0.34, 1.0, 0.06), stdMat(0x83a7cc, {
            rough: 0.95
        }));
        seat.position.y = 0.28;
        g.add(seat);
        const back = new THREE.Mesh(rbox(2.8, 0.52, 0.26, 0.06), stdMat(0x83a7cc, {
            rough: 0.95
        }));
        back.position.set(0, 0.62, 0.4);
        g.add(back);
        for (const ax of [
            -1.42,
            1.42
        ]){
            const arm = new THREE.Mesh(rbox(0.24, 0.4, 0.98, 0.06), stdMat(0x83a7cc, {
                rough: 0.95
            }));
            arm.position.set(ax, 0.5, 0);
            g.add(arm);
        }
        const table = new THREE.Mesh(rbox(1.2, 0.06, 0.6, 0.03), woodMat);
        table.position.set(LOUNGE_TABLE.x - LOUNGE.x, 0.42, LOUNGE_TABLE.z - LOUNGE.z);
        g.add(table);
        for (const [lx, lz] of [
            [
                -0.5,
                -0.2
            ],
            [
                0.5,
                -0.2
            ],
            [
                -0.5,
                0.2
            ],
            [
                0.5,
                0.2
            ]
        ]){
            const leg = cyl(0.03, 0.03, 0.42, 0x8a6a44, 8);
            leg.position.set(LOUNGE_TABLE.x - LOUNGE.x + lx, 0.21, LOUNGE_TABLE.z - LOUNGE.z + lz);
            g.add(leg);
        }
        group.add(g);
        const tv = box(1.8, 1.0, 0.08, 0x1b2226, {
            metal: 0.3,
            rough: 0.3
        });
        tv.position.set(LOUNGE_TV.x, LOUNGE_TV.y, LOUNGE_TV.z);
        group.add(tv);
        tvScreen = box(1.7, 0.9, 0.02, 0x24343c, {
            emissive: 0x2a4a5a,
            ei: 0.6
        });
        tvScreen.position.set(LOUNGE_TV.x, LOUNGE_TV.y, LOUNGE_TV.z + 0.06);
        tvScreen.name = 'lounge-tv-screen';
        {
            const tvMat = tvScreen.material;
            tvIdleEmissive = tvMat.emissive.getHex();
            tvIdleIntensity = tvMat.emissiveIntensity;
        }
        group.add(tvScreen);
    }
    {
        {
            const dg = new THREE.Group();
            dg.position.set(DARTBOARD.x, 0, DARTBOARD.z);
            const back = box(0.06, DARTBOARD.r * 2.4, DARTBOARD.r * 2.4, 0x1e2428, {
                rough: 0.7
            });
            back.position.y = DARTBOARD.y;
            dg.add(back);
            const rings = [
                [
                    1.0,
                    0x14100c
                ],
                [
                    0.62,
                    0xe8e0cc
                ],
                [
                    0.42,
                    0x14100c
                ],
                [
                    0.16,
                    0xe8c04a
                ],
                [
                    0.07,
                    0xc23b2f
                ]
            ];
            for (const [frac, col] of rings){
                const disc = cyl(DARTBOARD.r * frac, DARTBOARD.r * frac, 0.015, col, 24, 0.2);
                disc.rotation.z = Math.PI / 2;
                disc.position.x = -0.045;
                disc.position.y = DARTBOARD.y;
                dg.add(disc);
            }
            const sb = box(0.03, 0.24, 0.4, 0x2a2f34, {
                rough: 0.6
            });
            sb.position.set(-0.03, DARTBOARD.y + DARTBOARD.r + 0.34, 0);
            dg.add(sb);
            const sbFace = box(0.005, 0.17, 0.32, 0x0b1418, {
                emissive: 0x224a3a,
                ei: 0.5
            });
            sbFace.position.set(-0.05, DARTBOARD.y + DARTBOARD.r + 0.34, 0);
            dg.add(sbFace);
            group.add(dg);
            const oche = box(0.02, 0.004, 1.4, 0xc8b070, {
                rough: 0.6
            });
            oche.position.set(DART_THROW.x + 0.4, 0.008, DART_THROW.z);
            group.add(oche);
        }
        for (const rig of RACING_RIGS){
            const rg = new THREE.Group();
            rg.position.set(rig.x, 0, rig.z);
            rg.rotation.y = rig.facing;
            const seat = new THREE.Mesh(rbox(0.52, 0.12, 0.5, 0.04), stdMat(0x8f2f2f, {
                rough: 0.8
            }));
            seat.position.y = RACING_SEAT_H;
            rg.add(seat);
            const back = new THREE.Mesh(rbox(0.52, 0.62, 0.12, 0.04), stdMat(0x8f2f2f, {
                rough: 0.8
            }));
            back.position.set(0, RACING_SEAT_H + 0.31, 0.24);
            rg.add(back);
            for (const bx of [
                -0.24,
                0.24
            ]){
                const bolster = new THREE.Mesh(rbox(0.07, 0.4, 0.42, 0.03), stdMat(0x7a2727, {
                    rough: 0.8
                }));
                bolster.position.set(bx, RACING_SEAT_H + 0.1, 0.02);
                rg.add(bolster);
            }
            const ped = cyl(0.06, 0.09, RACING_SEAT_H, 0x3a3f45, 10, 0.7);
            ped.position.y = RACING_SEAT_H / 2;
            rg.add(ped);
            const COL_LEN = 0.6;
            const COL_TILT = 0.5;
            const COL_MID = {
                y: 0.62,
                z: -0.52
            };
            const colTop = {
                y: COL_MID.y + Math.cos(COL_TILT) * (COL_LEN / 2),
                z: COL_MID.z + Math.sin(COL_TILT) * (COL_LEN / 2)
            };
            const column = cyl(0.035, 0.035, COL_LEN, 0x3a3f45, 10, 0.7);
            column.rotation.x = COL_TILT;
            column.position.set(0, COL_MID.y, COL_MID.z);
            rg.add(column);
            const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.022, 8, 24), stdMat(0x1c1f24, {
                rough: 0.5
            }));
            wheel.rotation.x = COL_TILT - Math.PI / 2;
            wheel.position.set(0, colTop.y, colTop.z);
            rg.add(wheel);
            const hub = cyl(0.055, 0.055, 0.04, 0x2a2f34, 12, 0.5);
            hub.rotation.x = COL_TILT;
            hub.position.set(0, colTop.y, colTop.z);
            rg.add(hub);
            const pedals = box(0.34, 0.09, 0.26, 0x2a2f34, {
                metal: 0.4,
                rough: 0.5
            });
            pedals.position.set(0, 0.05, -1.02);
            rg.add(pedals);
            for (const px of [
                -0.09,
                0.09
            ]){
                const pad = box(0.1, 0.03, 0.14, 0x9aa2a8, {
                    metal: 0.7,
                    rough: 0.3
                });
                pad.position.set(px, 0.1, -1.0);
                rg.add(pad);
            }
            const post = cyl(0.03, 0.03, 1.1, 0x3a3f45, 8, 0.7);
            post.position.set(0, 0.55, -1.5);
            rg.add(post);
            const scr = box(1.1, 0.62, 0.05, 0x1b2226, {
                metal: 0.3,
                rough: 0.3
            });
            scr.position.set(0, 1.24, -1.52);
            rg.add(scr);
            const scrFace = box(1.02, 0.54, 0.02, 0x24343c, {
                emissive: 0x3a5a6a,
                ei: 0.7
            });
            scrFace.position.set(0, 1.24, -1.49);
            rg.add(scrFace);
            const mat = box(1.4, 0.01, 2.6, 0x24282c, {
                rough: 0.95
            });
            mat.position.set(0, 0.006, -0.5);
            rg.add(mat);
            group.add(rg);
        }
    }
    {
        const laneLen = BOWLING.xEnd - BOWLING.xFoul;
        const midX = (BOWLING.xFoul + BOWLING.xEnd) / 2;
        const halfW = BOWLING.w / 2;
        const laneTex = track(laneTexture());
        laneTex.repeat.set(laneLen / 2.4, 39 / 16);
        const surface = new THREE.Mesh(new THREE.BoxGeometry(laneLen, 0.06, BOWLING.w), new THREE.MeshStandardMaterial({
            map: laneTex,
            roughness: 0.22,
            metalness: 0.05
        }));
        surface.position.set(midX, BOWLING.y - 0.03, BOWLING.z);
        surface.receiveShadow = true;
        group.add(surface);
        for (const side of [
            -1,
            1
        ]){
            const floor = box(laneLen, 0.05, BOWLING.gutter, 0x4a5158, {
                rough: 0.55
            });
            floor.position.set(midX, -0.02, BOWLING.z + side * (halfW + BOWLING.gutter / 2));
            group.add(floor);
            const wall = box(laneLen, 0.18, 0.05, 0x2b3138, {
                rough: 0.5
            });
            wall.position.set(midX, -0.005, BOWLING.z + side * (halfW + BOWLING.gutter));
            group.add(wall);
        }
        const approach = box(1.4, 0.024, BOWLING.w + 2 * BOWLING.gutter, 0x9a8266, {
            rough: 0.85
        });
        approach.position.set(BOWLING.xFoul - 0.7, 0.006, BOWLING.z);
        group.add(approach);
        const foul = box(0.06, 0.014, BOWLING.w, 0x161c20, {
            rough: 0.6
        });
        foul.position.set(BOWLING.xFoul + 0.04, BOWLING.y + 0.007, BOWLING.z);
        group.add(foul);
        for (const az of [
            -0.28,
            -0.19,
            -0.09,
            0,
            0.09,
            0.19,
            0.28
        ]){
            const arrow = box(0.1, 0.012, 0.035, 0x2b3138, {
                rough: 0.6
            });
            arrow.position.set(BOWLING.xFoul + (4.9 - Math.abs(az) * 1.6), BOWLING.y + 0.006, BOWLING.z + az);
            group.add(arrow);
        }
        const deck = box(1.0, 0.014, BOWLING.w, 0x8a6a44, {
            rough: 0.5
        });
        deck.position.set(BOWLING.headPinX + 0.45, BOWLING.y + 0.005, BOWLING.z);
        group.add(deck);
        for (const [across, back] of PIN_OFFSETS){
            const pin = new THREE.Group();
            pin.position.set(BOWLING.headPinX + back * BOWLING.pinSpacing, BOWLING.y, BOWLING.z + across * BOWLING.pinSpacing);
            const body = cyl(PIN_R * 0.6, PIN_R, PIN_H * 0.72, 0xf4f1e8, 12, 0);
            body.position.y = PIN_H * 0.36;
            pin.add(body);
            const neck = cyl(PIN_R * 0.26, PIN_R * 0.6, PIN_H * 0.16, 0xf4f1e8, 12, 0);
            neck.position.y = PIN_H * 0.72 + PIN_H * 0.08;
            pin.add(neck);
            const head = new THREE.Mesh(new THREE.SphereGeometry(PIN_R * 0.3, 12, 10), stdMat(0xf4f1e8, {
                rough: 0.42
            }));
            head.position.y = PIN_H * 0.88 + PIN_R * 0.2;
            pin.add(head);
            for (const ry of [
                PIN_H * 0.62,
                PIN_H * 0.7
            ]){
                const ring = cyl(PIN_R * 0.62, PIN_R * 0.62, 0.012, 0xc0392b, 14, 0);
                ring.position.y = ry;
                pin.add(ring);
            }
            group.add(pin);
        }
        const retX = BOWLING.xFoul - 0.1;
        const retZ = BOWLING.z - (halfW + BOWLING.gutter + 0.36);
        const retBody = box(1.9, 0.9, 0.34, 0x2b3138, {
            metal: 0.35,
            rough: 0.45
        });
        retBody.position.set(retX, 0.45, retZ);
        group.add(retBody);
        const retRail = box(1.9, 0.07, 0.32, 0x3d454d, {
            metal: 0.6,
            rough: 0.3
        });
        retRail.position.set(retX, 0.935, retZ);
        group.add(retRail);
        for (const [i, rx] of [
            -0.56,
            0,
            0.56
        ].entries()){
            const ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 16, 12), stdMat([
                0x1d3f8f,
                0xb03030,
                0x2f7f4f
            ][i], {
                rough: 0.3
            }));
            ball.position.set(retX + rx, 0.97 + BALL_R, retZ);
            group.add(ball);
        }
        const scrY = BOWLING.y + 1.9;
        const scrX = BOWLING.xEnd + 0.34;
        for (const side of [
            -1,
            1
        ]){
            const post = cyl(0.04, 0.04, scrY, 0x2b3138, 8, 0.6);
            post.position.set(scrX - 0.08, scrY / 2, BOWLING.z + side * 0.55);
            group.add(post);
        }
        const scrBody = box(0.06, 0.52, 1.3, 0x141a1f, {
            metal: 0.3,
            rough: 0.35
        });
        scrBody.position.set(scrX, scrY, BOWLING.z);
        group.add(scrBody);
        const scrFace = box(0.02, 0.44, 1.2, 0x0e1620, {
            emissive: 0x2a5a8a,
            ei: 0.55
        });
        scrFace.position.set(scrX - 0.04, scrY, BOWLING.z);
        group.add(scrFace);
    }
    scene.add(new THREE.AmbientLight(0xffffff, 0.24));
    const sun = new THREE.DirectionalLight(0xfff4e2, 2.6);
    sun.position.set(30, 24, 18);
    scene.add(sun);
    const fill = new THREE.HemisphereLight(0xdfeaf7, 0x8a7a5f, 0.45);
    scene.add(fill);
    const streetGroup = new THREE.Group();
    scene.add(streetGroup);
    const asphaltTex = track(asphaltTexture('#5a5f63', '#8b9095'));
    asphaltTex.repeat.set(24, 3);
    const pavementTex = track(pavementTexture('#9aa0a4', '#7f868b'));
    const earthTex = track(earthTexture('#6b7a56', '#4d5a3e', '#8a9a6c'));
    earthTex.repeat.set(18, 18);
    const earthBump = track(bumpFrom(earthTex, 0.55));
    const asphaltBump = track(bumpFrom(asphaltTex, 0.7));
    const pavementBump = track(bumpFrom(pavementTex, 0.5));
    const GROUND_EXTENT = 220;
    const earth = new THREE.Mesh(new THREE.PlaneGeometry(GROUND_EXTENT, GROUND_EXTENT), new THREE.MeshStandardMaterial({
        color: 0x6f7a5e,
        map: earthTex,
        bumpMap: earthBump,
        bumpScale: 0.5,
        roughness: 1
    }));
    earth.rotation.x = -Math.PI / 2;
    earth.position.y = -0.12;
    earth.receiveShadow = true;
    streetGroup.add(earth);
    const pavement = new THREE.Mesh(new THREE.PlaneGeometry(150, 130), new THREE.MeshStandardMaterial({
        map: pavementTex,
        bumpMap: pavementBump,
        bumpScale: 0.25,
        roughness: 0.95
    }));
    pavement.rotation.x = -Math.PI / 2;
    pavement.position.set(0, -0.06, 0);
    pavement.receiveShadow = true;
    streetGroup.add(pavement);
    const road = new THREE.Mesh(new THREE.PlaneGeometry(150, 9), new THREE.MeshStandardMaterial({
        map: asphaltTex,
        bumpMap: asphaltBump,
        bumpScale: 0.4,
        roughness: 0.98
    }));
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, -0.05, HALF_D + 14);
    streetGroup.add(road);
    for(let i = -10; i <= 10; i++){
        const dash = new THREE.Mesh(new THREE.PlaneGeometry(3, 0.18), stdMat(0xd8d2b8, {
            rough: 0.9
        }));
        dash.rotation.x = -Math.PI / 2;
        dash.position.set(i * 7, -0.04, HALF_D + 14);
        streetGroup.add(dash);
    }
    const foliage = [];
    const tree = (x, z, scale = 1)=>{
        const t = new THREE.Group();
        t.position.set(x, 0, z);
        const trunk = cyl(0.14 * scale, 0.2 * scale, 2.0 * scale, 0x6b5138, 8);
        trunk.position.y = 1.0 * scale;
        t.add(trunk);
        const canopyMat = stdMat(0x4f8b55, {
            rough: 0.9
        });
        for (const [ox, oy, oz, r] of [
            [
                0,
                2.4,
                0,
                1.05
            ],
            [
                0.5,
                2.0,
                0.3,
                0.75
            ],
            [
                -0.45,
                2.1,
                -0.3,
                0.7
            ]
        ]){
            const leafM = new THREE.Mesh(new THREE.IcosahedronGeometry(r * scale, 0), canopyMat);
            leafM.position.set(ox * scale, oy * scale, oz * scale);
            t.add(leafM);
        }
        streetGroup.add(t);
        foliage.push({
            group: t,
            phase: Math.abs(x * 0.17 + z * 0.11)
        });
    };
    for (const [tx, tz] of [
        [
            -34,
            26
        ],
        [
            -22,
            26
        ],
        [
            22,
            26
        ],
        [
            34,
            26
        ],
        [
            -42,
            6
        ],
        [
            42,
            6
        ],
        [
            -42,
            -14
        ],
        [
            42,
            -14
        ]
    ]){
        tree(tx, tz, 1.3);
    }
    const kerb = box(FLOOR.width + 40, 0.12, 0.3, 0xb9bec2, {
        rough: 0.9
    });
    kerb.position.set(0, -0.02, HALF_D + 9.2);
    streetGroup.add(kerb);
    for (const lx of [
        -20,
        20
    ]){
        const lampZ = HALF_D + 6.4;
        const post = cyl(0.07, 0.09, 5.4, 0x6d7378, 8, 0.5);
        post.position.set(lx, 2.7, lampZ);
        streetGroup.add(post);
        const arm = box(0.14, 0.1, 1.2, 0x6d7378, {
            metal: 0.5
        });
        arm.position.set(lx, 5.3, lampZ + 0.5);
        streetGroup.add(arm);
        const head = box(0.6, 0.14, 0.34, 0x6d7378, {
            metal: 0.5
        });
        head.position.set(lx, 5.24, lampZ + 1.05);
        streetGroup.add(head);
        // P4: bỏ đèn điểm của đèn đường.
    }
    const ROW_SPEED = [
        1.55,
        1.05
    ];
    const PED_GAP = 3.2;
    const walkers = [];
    const vehicles = [];
    const makeWalker = (color)=>{
        const g = new THREE.Group();
        const body = box(0.34, 0.62, 0.22, color, {
            rough: 0.8
        });
        body.position.y = 1.05;
        g.add(body);
        const head = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.26, 0.24), stdMat(0xe4b48c, {
            rough: 0.85
        }));
        head.position.y = 1.5;
        g.add(head);
        const legs = [];
        for (const side of [
            -1,
            1
        ]){
            const hip = new THREE.Group();
            hip.position.set(side * 0.09, 0.74, 0);
            const leg = box(0.12, 0.72, 0.12, 0x39424b);
            leg.position.y = -0.36;
            hip.add(leg);
            g.add(hip);
            legs.push(hip);
        }
        const arms = [];
        for (const side of [
            -1,
            1
        ]){
            const sh = new THREE.Group();
            sh.position.set(side * 0.22, 1.32, 0);
            const arm = box(0.1, 0.5, 0.1, color);
            arm.position.y = -0.25;
            sh.add(arm);
            g.add(sh);
            arms.push(sh);
        }
        g.userData.arms = arms;
        return {
            g,
            legs
        };
    };
    const PED_COLORS = [
        0xc9553f,
        0x3f6fc9,
        0x4f9a63,
        0xd8a83f,
        0x8a5fc9,
        0x3fa8a8
    ];
    for(let i = 0; i < 6; i++){
        const { g, legs } = makeWalker(PED_COLORS[i % PED_COLORS.length]);
        const row = i % 2;
        const sidewalkZ = HALF_D + (row === 0 ? 2.5 : 5.5);
        const from = -40 + i * 13;
        g.position.set(from, 0, sidewalkZ);
        streetGroup.add(g);
        walkers.push({
            obj: g,
            legs,
            from,
            to: 44,
            z: sidewalkZ,
            speed: ROW_SPEED[row],
            row,
            t: i * 0.7
        });
    }
    const makeVehicle = (color)=>{
        const c = new THREE.Group();
        const body = box(4.0, 0.85, 1.8, color, {
            metal: 0.45,
            rough: 0.35
        });
        body.position.y = 0.75;
        c.add(body);
        const cabin = box(2.1, 0.65, 1.65, 0x9fb2bd, {
            metal: 0.3,
            rough: 0.2
        });
        cabin.position.set(-0.15, 1.45, 0);
        c.add(cabin);
        for (const [wx, wz] of [
            [
                -1.3,
                0.9
            ],
            [
                1.3,
                0.9
            ],
            [
                -1.3,
                -0.9
            ],
            [
                1.3,
                -0.9
            ]
        ]){
            const wheel = cyl(0.34, 0.34, 0.22, 0x24282b, 12, 0.2);
            wheel.rotation.z = Math.PI / 2;
            wheel.position.set(wx, 0.34, wz);
            c.add(wheel);
        }
        for (const hx of [
            -2.0,
            2.0
        ]){
            const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 0.3), stdMat(0xfff0cc, {
                emissive: 0xffe0a0,
                ei: 0.8
            }));
            lamp.position.set(hx, 0.85, 0);
            c.add(lamp);
        }
        return c;
    };
    const LANE_NORTH = HALF_D + 11.5;
    const LANE_SOUTH = HALF_D + 15.5;
    const CAR_COLORS = [
        0xb9563f,
        0x3f6fb9,
        0xd8d3c4,
        0x4f7a5f,
        0x8a8f95
    ];
    const LANE_SPEED = {
        [LANE_NORTH]: 7,
        [LANE_SOUTH]: 9
    };
    const perLane = [
        0,
        0
    ];
    for(let i = 0; i < 5; i++){
        const forward = i % 2 === 0;
        const c = makeVehicle(CAR_COLORS[i % CAR_COLORS.length]);
        const z = forward ? LANE_NORTH : LANE_SOUTH;
        c.rotation.y = forward ? 0 : Math.PI;
        const laneIdx = forward ? 0 : 1;
        const slot = perLane[laneIdx]++;
        const laneLen = 92;
        const gap = laneLen / 3;
        const startOffset = forward ? slot * gap : -slot * gap;
        const x0 = forward ? -46 + startOffset : 46 + startOffset;
        const x1 = forward ? x0 + laneLen : x0 - laneLen;
        c.position.set(x0, 0, z);
        streetGroup.add(c);
        vehicles.push({
            obj: c,
            x0,
            x1,
            z,
            speed: LANE_SPEED[z]
        });
    }
    function animateStreet(dt, t) {
        for (const { group: g, phase } of foliage){
            g.rotation.z = Math.sin(t * 0.8 + phase) * 0.018;
            g.rotation.x = Math.sin(t * 0.55 + phase) * 0.012;
        }
        const byRow = [
            [],
            []
        ];
        walkers.forEach((w, i)=>byRow[w.row].push(i));
        for (const row of byRow){
            row.sort((a, b)=>walkers[a].obj.position.x - walkers[b].obj.position.x);
            for(let k = 1; k < row.length; k++){
                const behind = walkers[row[k - 1]];
                const ahead = walkers[row[k]];
                const gap = ahead.obj.position.x - behind.obj.position.x;
                if (gap < PED_GAP) behind.obj.position.x = ahead.obj.position.x - PED_GAP;
            }
        }
        for (const w of walkers){
            const span = w.to - w.from;
            w.t += w.speed * dt / span;
            if (w.t > 1) w.t -= 1;
            if (w.t < 0) w.t += 1;
            w.obj.position.x = w.from + span * w.t;
            w.obj.position.z = w.z + Math.sin(w.obj.position.x * 0.3) * 0.14;
            w.obj.rotation.y = Math.PI / 2;
            const swing = Math.sin(t * 6.5 + w.obj.position.x * 0.9) * 0.5;
            w.legs[0].rotation.x = swing;
            w.legs[1].rotation.x = -swing;
            const arms = w.obj.userData.arms;
            arms[0].rotation.x = -swing * 0.7;
            arms[1].rotation.x = swing * 0.7;
        }
        for (const v of vehicles){
            const span = v.x1 - v.x0;
            const dir = Math.sign(span);
            v.obj.position.x += dir * v.speed * dt;
            if (dir > 0 ? v.obj.position.x > v.x1 : v.obj.position.x < v.x1) {
                v.obj.position.x = v.x0;
            }
            v.obj.position.z = v.z;
        }
    }
    streetGroup.visible = true;
    function applyPalette(h) {
        pal = paletteFor(h);
        const night = h >= 18 || h < 6;
        sun.intensity = night ? 1.2 : 2.6;
        sun.color.setHex(night ? 0xc9d8ee : 0xfff4e2);
        fill.intensity = night ? 0.35 : 0.45;
        for (const l of lamps)l.intensity = night ? 0.85 : 0.25;
        for (const s of streaks)s.material.emissiveIntensity = night ? 1.5 : 0.85;
    }
    function dispose() {
        for (const d of disposables)d.dispose();
    }
    void pal;
    void panelMat;
    void goldMat;
    void CEILING_Y;
    void CONFERENCE;
    void FOOTPRINTS;
    void KANBAN_BOARD;
    void STAIRS;
    function setRackBarVisible(visible) {
        for (const m of rackBarParts)m.visible = visible;
    }
    function animateBbq(t) {
        if (bbqFire) {
            const mat = bbqFire.material;
            mat.emissiveIntensity = 1.25 + Math.sin(t * 7.3) * 0.22 + Math.sin(t * 11.9) * 0.12;
        }
        if (bbqGlow) {
            bbqGlow.intensity = 0.45 + Math.sin(t * 7.3) * 0.12 + Math.sin(t * 11.9) * 0.07;
        }
        for (const [i, puff] of bbqSmoke.entries()){
            const cycle = ((t * 0.22 + i * 0.33) % 1 + 1) % 1;
            const base = 0.55 - i * 0.08;
            const mat = puff.material;
            const fade = cycle < 0.2 ? cycle / 0.2 : 1 - (cycle - 0.2) / 0.8;
            mat.opacity = base * Math.max(0, fade);
            puff.position.y = 1.45 + i * 0.34 + cycle * 0.9;
            puff.position.x = -0.35 + (i - 1) * 0.12 + Math.sin(t * 0.6 + i) * 0.1;
            const s = 0.8 + cycle * 0.9;
            puff.scale.set(s, s * 0.85, s);
        }
    }
    let tvFeed = null;
    let tvRacing = false;
    function setTvRacing(on) {
        if (!tvScreen || on === tvRacing) return;
        tvRacing = on;
        const mat = tvScreen.material;
        if (on) {
            if (!tvFeed) tvFeed = track(racingFeedTexture());
            mat.map = tvFeed;
            mat.emissiveMap = tvFeed;
            mat.emissive.setHex(0xffffff);
            mat.emissiveIntensity = 0.95;
        } else {
            mat.map = null;
            mat.emissiveMap = null;
            mat.emissive.setHex(tvIdleEmissive);
            mat.emissiveIntensity = tvIdleIntensity;
        }
        mat.needsUpdate = true;
    }
    function setHealth(level) {
        const c = HEALTH_COLOR[level];
        healthMat.color.setHex(c);
        healthMat.emissive.setHex(c);
        healthMat.emissiveIntensity = level === 'bad' ? 1.5 : level === 'warn' ? 1.1 : 0.55;
        healthLight.color.setHex(c);
        healthLight.intensity = level === 'bad' ? 2.4 : level === 'warn' ? 1.2 : 0.35;
    }
    // P4: vật thể có chuyển động, đổi hiển thị hoặc đổi vật liệu lúc chạy: batchStatic (batch.js) không gộp chúng.
    const dynamic = [
        ...monitors,
        healthGroup,
        boardSurface,
        tvScreen,
        bbqFire,
        ...bbqSmoke,
        ...rackBarParts,
        ...streaks,
        ...foliage.map((f)=>f.group),
        ...walkers.map((w)=>w.obj),
        ...vehicles.map((v)=>v.obj)
    ].filter(Boolean);
    // P4: nhóm di chuyển nguyên khối (cây đung đưa, xe) gộp được bên trong; người đi bộ giữ tay chân riêng.
    const rigid = [
        ...foliage.map((f)=>({
                root: f.group,
                keep: []
            })),
        ...vehicles.map((v)=>({
                root: v.obj,
                keep: []
            })),
        ...walkers.map((w)=>({
                root: w.obj,
                keep: [
                    ...w.legs,
                    ...w.obj.userData.arms
                ]
            }))
    ];
    return {
        group,
        dynamic,
        rigid,
        monitors,
        lamps,
        healthBulb: bulb,
        healthGroup,
        setHealth,
        boardSurface: boardSurface,
        streaks,
        streetGroup,
        animateStreet,
        animateBbq,
        setRackBarVisible,
        setTvRacing,
        sun,
        applyPalette,
        dispose
    };
}
