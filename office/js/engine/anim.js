// Chuyển từ Hermes Virtual Office (MIT) src/lib/office/anim.ts @ 1d23350d7df734b551bea52167d02aeaf23158e2
// bằng scripts/port-engine.mjs (bỏ kiểu TypeScript, đổi import). Xem THIRD_PARTY_NOTICES.md.
import * as THREE from '../../vendor/three.module.js';
import { CHEST_Y, FIST_FROM_ELBOW, HIP_STAND, SHOULDER_X, SHOULDER_Y, UPPER_ARM } from './avatar.js';
import { GYM, RACING_SEAT_H, SEATS, WATER_Y } from './layout.js';
const D = Math.PI / 180;
const BENCH_TOP = GYM.rack.benchTop;
export { HIP_STAND };
const _fistA = new THREE.Vector3();
const _fistB = new THREE.Vector3();
function fistInAvatar(av, side, out) {
    const arm = av.arms[side];
    out.set(0, -FIST_FROM_ELBOW, 0);
    out.applyEuler(arm.elbow.rotation);
    out.y -= UPPER_ARM;
    out.applyEuler(arm.shoulder.rotation);
    out.x += side === 0 ? -SHOULDER_X : SHOULDER_X;
    out.y += SHOULDER_Y;
    out.applyEuler(av.chest.rotation);
    out.y += CHEST_Y;
    out.applyEuler(av.waist.rotation);
    out.y += av.hips.position.y;
    return out;
}
function holdBarbell(a) {
    const av = a.avatar;
    const L = fistInAvatar(av, 0, _fistA);
    const R = fistInAvatar(av, 1, _fistB);
    const bar = av.held.barbell;
    bar.visible = true;
    bar.position.set((L.x + R.x) / 2, (L.y + R.y) / 2, (L.z + R.z) / 2);
    bar.rotation.set(0, 0, 0);
    const grips = av.held.barbellGrips;
    const half = L.distanceTo(R) / 2;
    const at = Math.max(0.28, Math.min(0.72, half));
    for (const [i, g] of grips.entries()){
        g.position.x = i === 0 ? -at : at;
    }
}
function holdDumbbells(a) {
    const av = a.avatar;
    for (const side of [
        0,
        1
    ]){
        const f = fistInAvatar(av, side, side === 0 ? _fistA : _fistB);
        const d = av.held.dumbbells[side];
        d.visible = true;
        d.position.copy(f);
        d.rotation.set(0, 0, 0);
    }
}
function mealFor(a) {
    return Math.floor(a.phase * 7) % 2 === 0 ? 'burger' : 'pizza';
}
function holdBurger(a, lift) {
    const av = a.avatar;
    const f = fistInAvatar(av, 1, _fistB);
    const b = av.held.burger;
    b.visible = true;
    b.position.copy(f);
    b.position.y += 0.02;
    b.rotation.set(-lift * 0.5, 0, 0);
}
function holdPizza(a) {
    const av = a.avatar;
    const L = fistInAvatar(av, 0, _fistA);
    const R = fistInAvatar(av, 1, _fistB);
    const p = av.held.pizza;
    p.visible = true;
    p.position.set((L.x + R.x) / 2, (L.y + R.y) / 2, (L.z + R.z) / 2);
    p.rotation.set(0, 0, 0);
}
function holdTongs(a, grip) {
    const av = a.avatar;
    const f = fistInAvatar(av, 1, _fistB);
    const t = av.held.tongs;
    t.visible = true;
    t.position.copy(f);
    t.rotation.set(0, 0, 0);
    const arms = t.children.slice(0, 2);
    for (const [i, arm] of arms.entries()){
        arm.rotation.z = (i === 0 ? -1 : 1) * (0.05 + grip * 0.12);
    }
}
export const HIP_SIT = SEATS.chair.hip;
export function wave(t, freq, phase = 0) {
    return Math.sin(t * freq + phase);
}
function sit(a, hipY, thigh, knee) {
    const av = a.avatar;
    av.hips.position.y = hipY;
    const [L, R] = av.legs;
    for (const [leg, sign] of [
        [
            L,
            -1
        ],
        [
            R,
            1
        ]
    ]){
        leg.shoulder.rotation.x = thigh * D;
        leg.shoulder.rotation.z = sign * 5 * D;
        leg.elbow.rotation.x = knee * D;
    }
}
function standLegs(a, t) {
    const av = a.avatar;
    av.hips.position.y = HIP_STAND;
    const [L, R] = av.legs;
    L.shoulder.rotation.x = wave(t, 4.2, 0) * 3 * D;
    R.shoulder.rotation.x = wave(t, 4.2, Math.PI) * 3 * D;
    L.shoulder.rotation.z = 0;
    R.shoulder.rotation.z = 0;
    L.elbow.rotation.x = -4 * D;
    R.elbow.rotation.x = -4 * D;
}
function walkLegs(a, t, speed) {
    const av = a.avatar;
    const sw = 34 * D * speed;
    av.hips.position.y = HIP_STAND - 0.03 + Math.abs(wave(t, 9, a.phase)) * 0.05;
    av.chest.rotation.x = 0;
    av.chest.rotation.y = 0;
    const [L, R] = av.legs;
    L.shoulder.rotation.x = wave(t, 9, a.phase) * sw;
    R.shoulder.rotation.x = wave(t, 9, a.phase + Math.PI) * sw;
    L.elbow.rotation.x = Math.max(0, -wave(t, 9, a.phase)) * 40 * D;
    R.elbow.rotation.x = Math.max(0, -wave(t, 9, a.phase + Math.PI)) * 40 * D;
    av.arms[0].shoulder.rotation.x = -wave(t, 9, a.phase + Math.PI) * 22 * D;
    av.arms[1].shoulder.rotation.x = -wave(t, 9, a.phase) * 22 * D;
    av.arms[0].elbow.rotation.x = -18 * D;
    av.arms[1].elbow.rotation.x = -18 * D;
}
function typing(a, t) {
    const av = a.avatar;
    sit(a, HIP_SIT, SEATS.chair.thigh, SEATS.chair.knee);
    av.chest.rotation.x = -7 * D;
    av.chest.rotation.y = 0;
    av.neck.rotation.x = 4 * D;
    av.head.rotation.x = 6 * D;
    av.head.rotation.y = wave(t, 0.7, a.phase) * 4 * D;
    const [L, R] = av.arms;
    for (const [arm, sign] of [
        [
            L,
            -1
        ],
        [
            R,
            1
        ]
    ]){
        arm.shoulder.rotation.x = -38 * D;
        arm.shoulder.rotation.z = sign * 9 * D;
        arm.elbow.rotation.x = -62 * D + wave(t, 7.5, a.phase + (sign > 0 ? 1.3 : 0)) * 4 * D;
    }
}
function meeting(a, t) {
    const av = a.avatar;
    sit(a, HIP_SIT, SEATS.chair.thigh, SEATS.chair.knee);
    const talking = !!a.meetingTalking;
    av.chest.rotation.x = (talking ? -5 : 9) * D;
    av.chest.rotation.y = talking ? 0 : wave(t, 0.35, a.phase) * 9 * D;
    av.neck.rotation.x = (talking ? -5 : 5) * D;
    av.head.rotation.x = (talking ? 1 : 7) * D;
    av.head.rotation.y = (talking ? wave(t, 0.6, a.phase) * 5 : wave(t, 0.4, a.phase) * 18) * D;
    const [L, R] = av.arms;
    const k = talking ? 1 : 0.2;
    R.shoulder.rotation.x = (-42 - k * 36) * D;
    R.shoulder.rotation.z = (10 + k * 14) * D;
    R.elbow.rotation.x = (-58 + k * 26) * D;
    L.shoulder.rotation.x = (-34 - (1 - k) * 10) * D;
    L.shoulder.rotation.z = -14 * D;
    L.elbow.rotation.x = (-62 - (1 - k) * 14) * D;
    av.hips.position.y = HIP_SIT + wave(t, 1.5, a.phase) * 0.012;
}
function gaming(a, t) {
    const av = a.avatar;
    sit(a, SEATS.sofa.hip, SEATS.sofa.thigh, SEATS.sofa.knee);
    av.chest.rotation.x = -12 * D;
    av.chest.rotation.y = wave(t, 0.4, a.phase) * 6 * D;
    av.head.rotation.x = 10 * D;
    av.head.rotation.y = wave(t, 1.4, a.phase) * 8 * D;
    const [L, R] = av.arms;
    L.shoulder.rotation.x = -46 * D;
    R.shoulder.rotation.x = -46 * D;
    L.shoulder.rotation.z = -16 * D;
    R.shoulder.rotation.z = 16 * D;
    L.elbow.rotation.x = -70 * D + wave(t, 6, a.phase) * 4 * D;
    R.elbow.rotation.x = -70 * D + wave(t, 6, a.phase + 2) * 4 * D;
}
function dart(a, t) {
    const av = a.avatar;
    standLegs(a, t);
    const c = (t * 0.42 + a.phase) % 1;
    const raise = c < 0.5 ? c * 2 : Math.max(0, 1 - (c - 0.5) * 4);
    av.chest.rotation.y = -8 * D;
    av.head.rotation.x = -6 * D;
    const [L, R] = av.arms;
    R.shoulder.rotation.x = (-24 - raise * 78) * D;
    R.shoulder.rotation.z = (10 + raise * 10) * D;
    R.elbow.rotation.x = (-40 + raise * 20) * D;
    L.shoulder.rotation.x = -20 * D;
    L.elbow.rotation.x = -30 * D;
}
function garden(a, t) {
    const av = a.avatar;
    const k = Math.min(1, a.ease);
    const m = (v)=>v * k;
    for (const [leg, sign] of [
        [
            av.legs[0],
            -1
        ],
        [
            av.legs[1],
            1
        ]
    ]){
        leg.shoulder.rotation.x = m(-50 * D);
        leg.shoulder.rotation.z = sign * m(9 * D);
        leg.elbow.rotation.x = m(115 * D);
    }
    av.hips.position.y = HIP_STAND - (HIP_STAND - 0.634) * k;
    av.chest.rotation.x = m(35 * D);
    av.chest.rotation.y = wave(t, 0.5, a.phase) * 8 * D;
    av.neck.rotation.x = m(12 * D);
    av.head.rotation.x = m(16 * D);
    av.head.rotation.y = wave(t, 0.65, a.phase) * 14 * D;
    const [L, R] = av.arms;
    const work = wave(t, 2.1, a.phase);
    L.shoulder.rotation.x = m(-30 * D) + work * 4 * D;
    L.shoulder.rotation.z = m(-12 * D);
    L.elbow.rotation.x = m(-40 * D) + work * 6 * D;
    R.shoulder.rotation.x = m(-32 * D) - work * 5 * D;
    R.shoulder.rotation.z = m(12 * D);
    R.elbow.rotation.x = m(-42 * D) - work * 7 * D;
}
function read(a, t) {
    const av = a.avatar;
    sit(a, SEATS.bench.hip, SEATS.bench.thigh, SEATS.bench.knee);
    av.chest.rotation.x = -14 * D;
    av.chest.rotation.y = wave(t, 0.28, a.phase) * 5 * D;
    av.neck.rotation.x = 14 * D;
    av.head.rotation.x = 12 * D;
    av.head.rotation.y = wave(t, 0.22, a.phase) * 12 * D;
    const [L, R] = av.arms;
    L.shoulder.rotation.x = -34 * D;
    L.shoulder.rotation.z = -22 * D;
    L.elbow.rotation.x = -78 * D;
    R.shoulder.rotation.x = -34 * D;
    R.shoulder.rotation.z = 22 * D;
    R.elbow.rotation.x = -78 * D;
    const turn = (t * 0.14 + a.phase) % 1 < 0.12 ? 1 : 0;
    R.elbow.rotation.x += turn * -10 * D;
    R.shoulder.rotation.z += turn * -8 * D;
}
function coffee(a, t) {
    const av = a.avatar;
    sit(a, SEATS.stool.hip, SEATS.stool.thigh, SEATS.stool.knee);
    const sip = Math.max(0, wave(t, 0.55, a.phase));
    av.chest.rotation.x = (-4 - sip * 5) * D;
    av.chest.rotation.y = wave(t, 0.3, a.phase) * 7 * D;
    av.neck.rotation.x = (-2 - sip * 6) * D;
    av.head.rotation.x = (5 - sip * 10) * D;
    av.head.rotation.y = wave(t, 0.4, a.phase) * 16 * D;
    const [L, R] = av.arms;
    R.shoulder.rotation.x = (-40 - sip * 34) * D;
    R.shoulder.rotation.z = (12 + sip * 4) * D;
    R.elbow.rotation.x = (-64 + sip * 46) * D;
    L.shoulder.rotation.x = -28 * D;
    L.shoulder.rotation.z = -16 * D;
    L.elbow.rotation.x = -52 * D;
}
function sofa(a, t) {
    const av = a.avatar;
    sit(a, SEATS.sofa.hip, SEATS.sofa.thigh, SEATS.sofa.knee);
    av.chest.rotation.x = 10 * D;
    av.chest.rotation.y = wave(t, 0.3, a.phase) * 5 * D;
    av.neck.rotation.x = -6 * D;
    av.head.rotation.y = wave(t, 0.45, a.phase) * 22 * D;
    const [L, R] = av.arms;
    L.shoulder.rotation.x = -30 * D;
    L.shoulder.rotation.z = -18 * D;
    L.elbow.rotation.x = -46 * D;
    R.shoulder.rotation.x = -30 * D;
    R.shoulder.rotation.z = 18 * D;
    R.elbow.rotation.x = -46 * D;
    av.hips.position.y = 0.54 + wave(t, 1.1, a.phase) * 0.01;
}
function benchpress(a, t) {
    const av = a.avatar;
    const k = Math.min(1, a.ease);
    const m = (v)=>v * k;
    av.waist.rotation.x = m(-88 * D);
    av.waist.rotation.y = 0;
    av.hips.position.y = BENCH_TOP * k + HIP_STAND * (1 - k);
    for (const [leg, sign] of [
        [
            av.legs[0],
            -1
        ],
        [
            av.legs[1],
            1
        ]
    ]){
        leg.shoulder.rotation.x = m(-74 * D);
        leg.shoulder.rotation.z = sign * m(12 * D);
        leg.elbow.rotation.x = m(112 * D);
    }
    av.chest.rotation.x = m(6 * D);
    av.chest.rotation.y = 0;
    av.neck.rotation.x = m(-14 * D);
    av.head.rotation.x = m(-6 * D);
    av.head.rotation.y = wave(t, 0.3, a.phase) * 5 * D;
    const press = (Math.sin(t * 0.95 + a.phase) + 1) / 2;
    const [L, R] = av.arms;
    for (const [arm, sign] of [
        [
            L,
            -1
        ],
        [
            R,
            1
        ]
    ]){
        arm.shoulder.rotation.x = m(-88 * D) + press * 46 * D;
        arm.shoulder.rotation.z = sign * m(36 * D);
        arm.elbow.rotation.x = m(-96 * D) + press * 92 * D;
    }
    holdBarbell(a);
}
function dressForSwim(a, on) {
    const sw = a.avatar.swimwear;
    sw.trunks.visible = on;
    for (const s of sw.skinnable){
        ;
        s.mesh.material.color.setHex(on ? a.avatar.skin : s.color);
    }
}
function swim(a, t) {
    const av = a.avatar;
    dressForSwim(a, true);
    const k = Math.min(1, a.ease);
    const m = (v)=>v * k;
    const stroke = (off)=>Math.sin(t * 2.85 + a.phase + off);
    av.waist.rotation.x = m(90 * D);
    av.waist.rotation.y = 0;
    av.hips.position.y = (WATER_Y + 0.03) * k + HIP_STAND * (1 - k);
    av.chest.rotation.x = m(-16 * D) + wave(t, 1.4, a.phase) * 5 * D;
    av.chest.rotation.y = wave(t, 1.4, a.phase) * 8 * D;
    av.neck.rotation.x = m(-38 * D);
    av.head.rotation.x = m(-26 * D);
    av.head.rotation.y = wave(t, 1.4, a.phase) * 24 * D;
    for (const [leg, sign] of [
        [
            av.legs[0],
            -1
        ],
        [
            av.legs[1],
            1
        ]
    ]){
        leg.shoulder.rotation.x = m(90 * D) + wave(t, 5.5, a.phase + (sign > 0 ? Math.PI : 0)) * 12 * D;
        leg.shoulder.rotation.z = sign * m(3 * D);
        leg.elbow.rotation.x = m(6 * D);
    }
    const [L, R] = av.arms;
    for (const [arm, off] of [
        [
            L,
            0
        ],
        [
            R,
            Math.PI
        ]
    ]){
        const s = stroke(off);
        arm.shoulder.rotation.x = m(-135 * D) + s * 80 * D;
        const u = (1 - s) / 2;
        const fold = Math.max(0, Math.sin(Math.PI * Math.min(1, Math.max(0, (u - 0.30) / 0.55))));
        const side = arm === L ? -1 : 1;
        const deep = Math.exp(-Math.pow((u - 0.62) / 0.22, 2));
        arm.shoulder.rotation.z = side * m(18 * D) + side * m(60 * D) * deep;
        arm.elbow.rotation.x = m(-30 * D) + fold * m(120 * D);
    }
}
function recline(a, t) {
    const av = a.avatar;
    const k = Math.min(1, a.ease);
    const m = (v)=>v * k;
    const HIP_LIE = 0.54;
    av.hips.position.y = HIP_LIE * k + HIP_STAND * (1 - k);
    av.waist.rotation.x = m(-76 * D);
    av.waist.rotation.y = 0;
    for (const [leg, sign] of [
        [
            av.legs[0],
            -1
        ],
        [
            av.legs[1],
            1
        ]
    ]){
        leg.shoulder.rotation.x = m(-84 * D) + (sign > 0 ? m(14 * D) : 0);
        leg.shoulder.rotation.z = sign * m(6 * D);
        leg.elbow.rotation.x = m(sign > 0 ? 30 * D : 8 * D);
    }
    av.chest.rotation.x = m(6 * D);
    av.chest.rotation.y = wave(t, 0.25, a.phase) * 4 * D;
    av.neck.rotation.x = m(8 * D);
    av.head.rotation.x = m(6 * D);
    av.head.rotation.y = wave(t, 0.2, a.phase) * 20 * D;
    const [L, R] = av.arms;
    for (const [arm, sign] of [
        [
            L,
            -1
        ],
        [
            R,
            1
        ]
    ]){
        arm.shoulder.rotation.x = m(-118 * D);
        arm.shoulder.rotation.z = sign * m(52 * D);
        arm.elbow.rotation.x = m(-112 * D);
    }
}
function eat(a, t) {
    const av = a.avatar;
    const k = Math.min(1, a.ease);
    const m = (v)=>v * k;
    sit(a, HIP_SIT, SEATS.chair.thigh, SEATS.chair.knee);
    const chew = wave(t, 3.2, a.phase);
    av.chest.rotation.x = m(-6 * D);
    av.chest.rotation.y = wave(t, 0.35, a.phase) * 5 * D;
    av.neck.rotation.x = m(8 * D) + chew * 3 * D;
    av.head.rotation.x = m(10 * D) + chew * 5 * D;
    av.head.rotation.y = wave(t, 0.4, a.phase) * 8 * D;
    const [L, R] = av.arms;
    if (mealFor(a) === 'burger') {
        const lift = (Math.sin(t * 0.9 + a.phase) + 1) / 2;
        R.shoulder.rotation.x = m(-34 * D) - lift * 46 * D;
        R.shoulder.rotation.z = m(14 * D);
        R.elbow.rotation.x = m(-58 * D) - lift * 46 * D;
        L.shoulder.rotation.x = m(-30 * D);
        L.shoulder.rotation.z = m(-16 * D);
        L.elbow.rotation.x = m(-56 * D);
        holdBurger(a, lift);
    } else {
        for (const [arm, sign] of [
            [
                L,
                -1
            ],
            [
                R,
                1
            ]
        ]){
            arm.shoulder.rotation.x = m(-52 * D) + chew * 5 * D;
            arm.shoulder.rotation.z = sign * m(20 * D);
            arm.elbow.rotation.x = m(-78 * D);
        }
        holdPizza(a);
    }
}
function muscleup(a, t) {
    const av = a.avatar;
    const k = Math.min(1, a.ease);
    const m = (v)=>v * k;
    const up = (Math.sin(t * 0.62 + a.phase) + 1) / 2;
    const swing = wave(t, 0.7, a.phase);
    for (const [leg, sign] of [
        [
            av.legs[0],
            -1
        ],
        [
            av.legs[1],
            1
        ]
    ]){
        leg.shoulder.rotation.x = m(4 * D) + swing * 6 * D + up * 96 * D;
        leg.shoulder.rotation.z = sign * m(5 * D);
        leg.elbow.rotation.x = m(10 * D) + up * 78 * D;
    }
    av.chest.rotation.x = m(4 * D) - up * 14 * D;
    av.chest.rotation.y = swing * 3 * D;
    av.neck.rotation.x = m(-6 * D);
    av.head.rotation.x = m(-8 * D) - up * 10 * D;
    av.head.rotation.y = wave(t, 0.3, a.phase) * 7 * D;
    const [L, R] = av.arms;
    for (const [arm, sign] of [
        [
            L,
            -1
        ],
        [
            R,
            1
        ]
    ]){
        arm.shoulder.rotation.x = m(-170 * D) + up * 118 * D;
        arm.shoulder.rotation.z = sign * m(9 * D);
        arm.elbow.rotation.x = m(-4 * D) - up * 118 * D;
    }
    av.hips.position.y = HIP_STAND;
    const f = fistInAvatar(av, 0, _fistA);
    av.hips.position.y += GYM.rig.barY - f.y;
}
function barbell(a, t) {
    const av = a.avatar;
    const k = Math.min(1, a.ease);
    const m = (v)=>v * k;
    standLegs(a, t);
    for (const [leg, sign] of [
        [
            av.legs[0],
            -1
        ],
        [
            av.legs[1],
            1
        ]
    ]){
        leg.shoulder.rotation.z = sign * m(7 * D);
        leg.elbow.rotation.x = m(16 * D);
    }
    av.hips.position.y = HIP_STAND - 0.05 * k;
    av.chest.rotation.x = m(-8 * D);
    av.chest.rotation.y = 0;
    av.neck.rotation.x = m(-6 * D);
    av.head.rotation.x = m(-10 * D);
    av.head.rotation.y = wave(t, 0.4, a.phase) * 6 * D;
    const [L, R] = av.arms;
    const press = (Math.sin(t * 1.15 + a.phase) + 1) / 2;
    L.shoulder.rotation.x = m(-96 * D) + press * 62 * D;
    L.shoulder.rotation.z = m(-16 * D);
    L.elbow.rotation.x = m(-52 * D) + press * 44 * D;
    R.shoulder.rotation.x = m(-96 * D) + press * 62 * D;
    R.shoulder.rotation.z = m(16 * D);
    R.elbow.rotation.x = m(-52 * D) + press * 44 * D;
    holdBarbell(a);
}
function dumbbell(a, t) {
    const av = a.avatar;
    const k = Math.min(1, a.ease);
    const m = (v)=>v * k;
    standLegs(a, t);
    av.hips.position.y = HIP_STAND - 0.02 * k;
    av.chest.rotation.x = m(-4 * D);
    av.chest.rotation.y = wave(t, 0.5, a.phase) * 5 * D;
    av.neck.rotation.x = m(4 * D);
    av.head.rotation.x = m(6 * D);
    av.head.rotation.y = wave(t, 0.5, a.phase) * 8 * D;
    const [L, R] = av.arms;
    for (const [arm, sign, off] of [
        [
            L,
            -1,
            0
        ],
        [
            R,
            1,
            Math.PI
        ]
    ]){
        const c = (Math.sin(t * 1.5 + a.phase + off) + 1) / 2;
        arm.shoulder.rotation.x = m(-14 * D);
        arm.shoulder.rotation.z = sign * m(11 * D);
        arm.elbow.rotation.x = m(-14 * D) - c * 90 * D;
    }
    holdDumbbells(a);
}
function pullup(a, t) {
    const av = a.avatar;
    const k = Math.min(1, a.ease);
    const m = (v)=>v * k;
    const pull = (Math.sin(t * 0.8 + a.phase) + 1) / 2;
    const swing = wave(t, 0.8, a.phase);
    for (const [leg, sign] of [
        [
            av.legs[0],
            -1
        ],
        [
            av.legs[1],
            1
        ]
    ]){
        leg.shoulder.rotation.x = m(6 * D) + swing * 7 * D + pull * 12 * D;
        leg.shoulder.rotation.z = sign * m(4 * D);
        leg.elbow.rotation.x = m(14 * D) + pull * 26 * D;
    }
    av.chest.rotation.x = m(2 * D) - pull * 6 * D;
    av.chest.rotation.y = swing * 3 * D;
    av.neck.rotation.x = m(-8 * D);
    av.head.rotation.x = m(-10 * D) - pull * 6 * D;
    av.head.rotation.y = wave(t, 0.35, a.phase) * 8 * D;
    const [L, R] = av.arms;
    for (const [arm, sign] of [
        [
            L,
            -1
        ],
        [
            R,
            1
        ]
    ]){
        arm.shoulder.rotation.x = m(-168 * D);
        arm.shoulder.rotation.z = sign * m(8 * D);
        arm.elbow.rotation.x = m(-2 * D) - pull * 103 * D;
    }
    av.hips.position.y = HIP_STAND;
    const f = fistInAvatar(av, 0, _fistA);
    av.hips.position.y += GYM.rig.barY - f.y;
}
function bbq(a, t) {
    const av = a.avatar;
    const k = Math.min(1, a.ease);
    const m = (v)=>v * k;
    standLegs(a, t);
    av.hips.position.y = HIP_STAND;
    av.chest.rotation.x = m(16 * D);
    av.chest.rotation.y = wave(t, 0.3, a.phase) * 4 * D;
    av.neck.rotation.x = m(10 * D);
    av.head.rotation.x = m(14 * D);
    av.head.rotation.y = wave(t, 0.45, a.phase) * 10 * D;
    const [L, R] = av.arms;
    L.shoulder.rotation.x = m(-52 * D);
    L.shoulder.rotation.z = m(-14 * D);
    L.elbow.rotation.x = m(-58 * D);
    const turn = Math.sin(t * 1.9 + a.phase);
    const grip = (Math.sin(t * 3.1 + a.phase) + 1) / 2;
    R.shoulder.rotation.x = m(-58 * D) + turn * 10 * D;
    R.shoulder.rotation.z = m(12 * D);
    R.elbow.rotation.x = m(-64 * D) + turn * 18 * D;
    holdTongs(a, grip);
}
function pool(a, t) {
    const av = a.avatar;
    sit(a, SEATS.bench.hip, SEATS.bench.thigh, SEATS.bench.knee);
    av.chest.rotation.x = 6 * D;
    av.chest.rotation.y = wave(t, 0.22, a.phase) * 4 * D;
    av.neck.rotation.x = -4 * D;
    av.head.rotation.x = 4 * D;
    av.head.rotation.y = wave(t, 0.18, a.phase) * 16 * D;
    const [L, R] = av.arms;
    for (const [arm, sign] of [
        [
            L,
            -1
        ],
        [
            R,
            1
        ]
    ]){
        arm.shoulder.rotation.x = -18 * D;
        arm.shoulder.rotation.z = sign * 14 * D;
        arm.elbow.rotation.x = -46 * D;
    }
}
function racing(a, t) {
    const av = a.avatar;
    const k = Math.min(1, a.ease);
    av.hips.position.y = RACING_SEAT_H * k + HIP_STAND * (1 - k);
    const [L, R] = av.legs;
    for (const [leg, sign] of [
        [
            L,
            -1
        ],
        [
            R,
            1
        ]
    ]){
        leg.shoulder.rotation.x = -78 * D;
        leg.shoulder.rotation.z = sign * 6 * D;
        leg.elbow.rotation.x = 74 * D;
    }
    av.chest.rotation.x = 8 * D;
    av.chest.rotation.y = 0;
    av.head.rotation.x = -8 * D;
    av.head.rotation.y = 0;
    const [LA, RA] = av.arms;
    const turn = Math.sin(t * 2.1 + a.phase) * 18 * D;
    LA.shoulder.rotation.x = -45 * D;
    LA.shoulder.rotation.z = (38.6 + turn) * D;
    LA.elbow.rotation.x = -10 * D;
    RA.shoulder.rotation.x = -45 * D;
    RA.shoulder.rotation.z = (-38.6 + turn) * D;
    RA.elbow.rotation.x = -10 * D;
}
function holdBowlingBall(a) {
    const av = a.avatar;
    const f = fistInAvatar(av, 1, _fistB);
    const b = av.held.bowlingBall;
    b.visible = true;
    b.position.copy(f);
    b.rotation.set(0, 0, 0);
}
function bowling(a, t) {
    const av = a.avatar;
    const c = (t * 0.31 + a.phase) % 1;
    const ph = c * Math.PI * 2;
    const s = Math.sin(ph);
    const carry = (1 - Math.cos(ph)) / 2;
    const [L, R] = av.legs;
    L.shoulder.rotation.x = (-8 - carry * 10) * D;
    R.shoulder.rotation.x = (-16 - carry * 8) * D;
    L.elbow.rotation.x = (12 + carry * 6) * D;
    R.elbow.rotation.x = (26 - carry * 10) * D;
    av.hips.position.y = HIP_STAND - carry * 0.07;
    av.chest.rotation.x = (-4 - carry * 22) * D;
    av.chest.rotation.y = (6 - carry * 12) * D;
    av.head.rotation.x = (2 + carry * 12) * D;
    av.head.rotation.y = (-4 + carry * 8) * D;
    const [LA, RA] = av.arms;
    RA.shoulder.rotation.x = (14 + s * 52 - carry * 22) * D;
    RA.shoulder.rotation.z = (10 + carry * 8) * D;
    RA.elbow.rotation.x = (-18 - carry * 14) * D;
    LA.shoulder.rotation.x = (-30 - s * 26) * D;
    LA.shoulder.rotation.z = (-16 - carry * 10) * D;
    LA.elbow.rotation.x = (-36 - carry * 10) * D;
    if (c < 0.56) holdBowlingBall(a);
}
const TABLE = {
    idle: (a, t)=>{
        standLegs(a, t);
        const av = a.avatar;
        av.chest.rotation.x = 0;
        av.chest.rotation.y = 0;
        av.head.rotation.y = wave(t, 0.35, a.phase) * 16 * D;
        const [L, R] = av.arms;
        L.shoulder.rotation.x = -6 * D;
        R.shoulder.rotation.x = -6 * D;
        L.shoulder.rotation.z = -4 * D;
        R.shoulder.rotation.z = 4 * D;
        L.elbow.rotation.x = -12 * D;
        R.elbow.rotation.x = -12 * D;
    },
    walking: (a, t)=>walkLegs(a, t, 1),
    typing,
    meeting,
    gaming,
    dart,
    sofa,
    garden,
    read,
    coffee,
    pool,
    swim,
    eat,
    recline,
    barbell,
    benchpress,
    pullup,
    muscleup,
    dumbbell,
    bbq,
    racing,
    bowling
};
export function animate(a, t, dt) {
    a.ease = Math.min(1, a.ease + dt * 3.5);
    const held = a.avatar.held;
    held.barbell.visible = false;
    held.dumbbells[0].visible = false;
    held.dumbbells[1].visible = false;
    held.burger.visible = false;
    held.pizza.visible = false;
    held.tongs.visible = false;
    held.bowlingBall.visible = false;
    dressForSwim(a, false);
    a.avatar.waist.rotation.set(0, 0, 0);
    const fn = TABLE[a.activity] || TABLE.idle;
    fn(a, t);
    const e = a.ease;
    if (e < 1) {
        const av = a.avatar;
        av.chest.rotation.x *= e;
        av.chest.rotation.y *= e;
        av.head.rotation.x *= e;
        av.head.rotation.y *= e;
    }
}
export const ACTIVITIES = Object.keys(TABLE);
