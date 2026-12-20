// Chuyển từ Hermes Virtual Office (MIT) src/lib/office/avatar.ts @ 1d23350d7df734b551bea52167d02aeaf23158e2
// bằng scripts/port-engine.mjs (bỏ kiểu TypeScript, đổi import). Xem THIRD_PARTY_NOTICES.md.
// P4 (3D Dev): đã chỉnh cho AI Solutions; các chỗ đổi có chú thích "P4".
import * as THREE from '../../vendor/three.module.js';
import { BALL_R, ROLE_COLORS } from './layout.js';
export const HIP_STAND = 0.98;
const TORSO_H = 0.66;
const TORSO_W = 0.42;
const TORSO_D = 0.24;
export const CHEST_Y = TORSO_H;
export const SHOULDER_Y = 0.14;
export const SHOULDER_X = 0.25;
export const UPPER_ARM = 0.32;
export const FOREARM = 0.30;
export const FIST_FROM_ELBOW = FOREARM + 0.03;
const HIP_X = 0.11;
const THIGH = 0.48;
const SHIN = 0.46;
const mat = (color, rough = 0.7)=>new THREE.MeshStandardMaterial({
        color,
        roughness: rough
    });
const STEEL = new THREE.MeshStandardMaterial({
    color: 0xb9c0c6,
    metalness: 0.4,
    roughness: 0.3
});
const KNURL = new THREE.MeshStandardMaterial({
    color: 0x6f767c,
    metalness: 0.3,
    roughness: 0.9
});
const IRON = new THREE.MeshStandardMaterial({
    color: 0x24282c,
    metalness: 0.5,
    roughness: 0.55
});
const BAR_GEO = new THREE.CylinderGeometry(0.031, 0.031, 1.9, 12);
const BAR_GRIP_GEO = new THREE.CylinderGeometry(0.037, 0.037, 0.26, 12);
const COLLAR_GEO = new THREE.CylinderGeometry(0.05, 0.05, 0.05, 12);
const PLATE_GEOS = [
    new THREE.CylinderGeometry(0.21, 0.21, 0.065, 18),
    new THREE.CylinderGeometry(0.18, 0.18, 0.065, 18),
    new THREE.CylinderGeometry(0.14, 0.14, 0.065, 18)
];
const DUMBBELL_HANDLE_GEO = new THREE.CylinderGeometry(0.022, 0.022, 0.22, 8);
const DUMBBELL_HEAD_GEO = new THREE.CylinderGeometry(0.075, 0.075, 0.07, 14);
function buildBarbell() {
    const g = new THREE.Group();
    const grips = [];
    const bar = new THREE.Mesh(BAR_GEO, STEEL);
    bar.rotation.z = Math.PI / 2;
    g.add(bar);
    for (const side of [
        -1,
        1
    ]){
        const grip = new THREE.Mesh(BAR_GRIP_GEO, KNURL);
        grip.rotation.z = Math.PI / 2;
        grip.position.x = side * 0.41;
        g.add(grip);
        grips.push(grip);
        const collar = new THREE.Mesh(COLLAR_GEO, IRON);
        collar.rotation.z = Math.PI / 2;
        collar.position.x = side * 0.66;
        g.add(collar);
        for (const [i, off] of [
            0.73,
            0.82,
            0.905
        ].entries()){
            const plate = new THREE.Mesh(PLATE_GEOS[i], IRON);
            plate.rotation.z = Math.PI / 2;
            plate.position.x = side * off;
            g.add(plate);
        }
    }
    g.traverse((o)=>{
        if (o.isMesh) o.castShadow = true;
    });
    g.visible = false;
    return {
        group: g,
        grips
    };
}
function buildDumbbell() {
    const g = new THREE.Group();
    const handle = new THREE.Mesh(DUMBBELL_HANDLE_GEO, STEEL);
    handle.rotation.z = Math.PI / 2;
    g.add(handle);
    for (const side of [
        -1,
        1
    ]){
        const head = new THREE.Mesh(DUMBBELL_HEAD_GEO, IRON);
        head.rotation.z = Math.PI / 2;
        head.position.x = side * 0.115;
        g.add(head);
    }
    g.traverse((o)=>{
        if (o.isMesh) o.castShadow = true;
    });
    g.visible = false;
    return g;
}
function buildBurger() {
    const g = new THREE.Group();
    const bun = new THREE.MeshStandardMaterial({
        color: 0xc98a3e,
        roughness: 0.8
    });
    const patty = new THREE.MeshStandardMaterial({
        color: 0x5a3620,
        roughness: 0.9
    });
    const cheese = new THREE.MeshStandardMaterial({
        color: 0xe8b53a,
        roughness: 0.7
    });
    const lettuce = new THREE.MeshStandardMaterial({
        color: 0x6aa84f,
        roughness: 0.85
    });
    const discs = [
        [
            bun,
            0.075,
            0.028
        ],
        [
            patty,
            0.072,
            0.022
        ],
        [
            cheese,
            0.074,
            0.012
        ],
        [
            lettuce,
            0.078,
            0.014
        ],
        [
            bun,
            0.073,
            0.03
        ]
    ];
    let y = 0;
    for (const [m, r, h] of discs){
        const d = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 14), m);
        d.position.y = y + h / 2;
        y += h;
        g.add(d);
    }
    g.position.y = 0;
    g.traverse((o)=>{
        if (o.isMesh) o.castShadow = true;
    });
    g.visible = false;
    return g;
}
function buildPizza() {
    const g = new THREE.Group();
    const boxMat = new THREE.MeshStandardMaterial({
        color: 0xd8b98a,
        roughness: 0.9
    });
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.025, 0.3), boxMat);
    g.add(base);
    const crust = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.022, 20), new THREE.MeshStandardMaterial({
        color: 0xd9a44e,
        roughness: 0.85
    }));
    crust.position.y = 0.024;
    g.add(crust);
    const cheese = new THREE.Mesh(new THREE.CylinderGeometry(0.112, 0.112, 0.012, 20), new THREE.MeshStandardMaterial({
        color: 0xf0d27a,
        roughness: 0.6
    }));
    cheese.position.y = 0.036;
    g.add(cheese);
    for (const [px, pz] of [
        [
            -0.05,
            0.03
        ],
        [
            0.05,
            -0.04
        ],
        [
            0.02,
            0.06
        ],
        [
            -0.04,
            -0.06
        ]
    ]){
        const pep = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.01, 12), new THREE.MeshStandardMaterial({
            color: 0xb33a2a,
            roughness: 0.7
        }));
        pep.position.set(px, 0.044, pz);
        g.add(pep);
    }
    g.traverse((o)=>{
        if (o.isMesh) o.castShadow = true;
    });
    g.visible = false;
    return g;
}
function buildTongs() {
    const g = new THREE.Group();
    const steel = new THREE.MeshStandardMaterial({
        color: 0x9aa2a8,
        metalness: 0.7,
        roughness: 0.35
    });
    for (const side of [
        -1,
        1
    ]){
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.26, 0.012), steel);
        arm.position.set(side * 0.012, -0.13, 0);
        arm.rotation.z = side * 0.05;
        g.add(arm);
    }
    const pivot = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.03, 10), steel);
    pivot.rotation.z = Math.PI / 2;
    g.add(pivot);
    g.traverse((o)=>{
        if (o.isMesh) o.castShadow = true;
    });
    g.visible = false;
    return g;
}
function buildBowlingBall() {
    const g = new THREE.Group();
    const shell = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 20, 14), new THREE.MeshStandardMaterial({
        color: 0x1d3f8f,
        roughness: 0.32,
        metalness: 0.18
    }));
    shell.position.y = -BALL_R;
    g.add(shell);
    const holeMat = new THREE.MeshStandardMaterial({
        color: 0x0a1220,
        roughness: 0.95
    });
    for (const [hx, hz] of [
        [
            -0.033,
            -0.022
        ],
        [
            0.033,
            -0.022
        ],
        [
            0,
            0.042
        ]
    ]){
        const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.06, 8), holeMat);
        hole.position.set(hx, -BALL_R + 0.085, hz);
        g.add(hole);
    }
    g.traverse((o)=>{
        if (o.isMesh) o.castShadow = true;
    });
    g.visible = false;
    return g;
}
export function buildAvatar(role, skin = 0xe9c19a, color = null) {
    const group = new THREE.Group();
    // P4: màu áo theo màu agent trong roster nếu có.
    const accent = color != null ? new THREE.Color(color).getHex() : ROLE_COLORS[role] ?? 0x6f8fa8;
    const trouser = 0x46505a;
    const hips = new THREE.Group();
    hips.position.y = HIP_STAND;
    group.add(hips);
    const legMeshes = [];
    const makeLeg = (side)=>{
        const hipJoint = new THREE.Group();
        hipJoint.position.set(side * HIP_X, 0, 0);
        hips.add(hipJoint);
        const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.15, THIGH, 0.15), mat(trouser));
        thigh.position.y = -THIGH / 2;
        hipJoint.add(thigh);
        const knee = new THREE.Group();
        knee.position.y = -THIGH;
        hipJoint.add(knee);
        const shin = new THREE.Mesh(new THREE.BoxGeometry(0.13, SHIN, 0.13), mat(0x39424b));
        shin.position.y = -SHIN / 2;
        knee.add(shin);
        const foot = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.08, 0.26), mat(0x2f3438));
        foot.position.set(0, -SHIN + 0.02, 0.05);
        knee.add(foot);
        legMeshes.push(thigh, shin);
        return {
            shoulder: hipJoint,
            elbow: knee
        };
    };
    const legs = [
        makeLeg(-1),
        makeLeg(1)
    ];
    const waist = new THREE.Group();
    waist.position.y = 0;
    hips.add(waist);
    const torso = new THREE.Mesh(new THREE.BoxGeometry(TORSO_W, TORSO_H, TORSO_D), mat(accent));
    torso.position.y = TORSO_H / 2;
    waist.add(torso);
    const chest = new THREE.Group();
    chest.position.y = CHEST_Y;
    waist.add(chest);
    const neckMesh = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.09, 0.12), mat(skin, 0.85));
    neckMesh.position.y = 0.045;
    const neck = new THREE.Group();
    neck.add(neckMesh);
    chest.add(neck);
    const headMesh = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.31, 0.29), mat(skin, 0.85));
    headMesh.position.y = 0.16;
    const head = new THREE.Group();
    head.add(headMesh);
    const hair = new THREE.Mesh(new THREE.BoxGeometry(0.305, 0.1, 0.305), mat(0x2b2723, 0.9));
    hair.position.y = 0.13;
    head.add(hair);
    neck.add(head);
    const badge = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.032, 8, 20), new THREE.MeshStandardMaterial({
        color: accent,
        emissive: accent,
        emissiveIntensity: 0.5
    }));
    badge.rotation.x = Math.PI / 2;
    badge.position.y = 1.98;
    group.add(badge);
    const makeArm = (side)=>{
        const shoulder = new THREE.Group();
        shoulder.position.set(side * SHOULDER_X, SHOULDER_Y, 0);
        chest.add(shoulder);
        const upper = new THREE.Mesh(new THREE.BoxGeometry(0.12, UPPER_ARM, 0.12), mat(accent));
        upper.position.y = -UPPER_ARM / 2;
        shoulder.add(upper);
        const elbow = new THREE.Group();
        elbow.position.y = -UPPER_ARM;
        shoulder.add(elbow);
        const fore = new THREE.Mesh(new THREE.BoxGeometry(0.1, FOREARM, 0.1), mat(skin, 0.85));
        fore.position.y = -FOREARM / 2;
        elbow.add(fore);
        const hand = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.09, 0.08), mat(skin, 0.85));
        hand.position.y = -FOREARM - 0.03;
        elbow.add(hand);
        return {
            shoulder,
            elbow
        };
    };
    const arms = [
        makeArm(-1),
        makeArm(1)
    ];
    const { group: barbell, grips: barbellGrips } = buildBarbell();
    group.add(barbell);
    const dumbbells = [
        buildDumbbell(),
        buildDumbbell()
    ];
    for (const d of dumbbells)group.add(d);
    const burger = buildBurger();
    group.add(burger);
    const pizza = buildPizza();
    group.add(pizza);
    const tongs = buildTongs();
    group.add(tongs);
    const bowlingBall = buildBowlingBall();
    group.add(bowlingBall);
    const trunks = new THREE.Group();
    const trunkBody = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.3, 0.31), mat(0x1f3a5f));
    trunkBody.position.y = -0.11;
    trunks.add(trunkBody);
    const waistband = new THREE.Mesh(new THREE.BoxGeometry(0.47, 0.06, 0.32), mat(0x33639e));
    waistband.position.y = 0.03;
    trunks.add(waistband);
    trunks.visible = false;
    hips.add(trunks);
    const colorOf = (m)=>m.material.color.getHex();
    const skinnable = [
        torso,
        ...legMeshes
    ].map((m)=>({
            mesh: m,
            color: colorOf(m)
        }));
    group.traverse((o)=>{
        if (o.isMesh) {
            o.castShadow = true;
            o.receiveShadow = false;
        }
    });
    return {
        group,
        chest,
        neck,
        head,
        hips,
        waist,
        arms,
        legs,
        badge,
        held: {
            barbell,
            barbellGrips,
            dumbbells,
            burger,
            pizza,
            tongs,
            bowlingBall
        },
        skin,
        swimwear: {
            trunks,
            skinnable
        }
    };
}
