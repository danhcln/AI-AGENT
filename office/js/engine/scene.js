// Chuyển từ Hermes Virtual Office (MIT) src/lib/office/scene.ts @ 1d23350d7df734b551bea52167d02aeaf23158e2
// bằng scripts/port-engine.mjs (bỏ kiểu TypeScript, đổi import). Xem THIRD_PARTY_NOTICES.md.
// P4 (3D Dev): đã chỉnh cho AI Solutions; các chỗ đổi có chú thích "P4".
import * as THREE from '../../vendor/three.module.js';
import { OrbitControls } from '../../vendor/addons/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from '../../vendor/addons/renderers/CSS2DRenderer.js';
import { buildOffice } from './build.js';
import { buildAvatar } from './avatar.js';
import { animate } from './anim.js';
import { blocked, onStairArea, planRoute, stairCentre, BODY_R } from './nav.js';
import { CONFERENCE_CHAIRS, DOOR, DESKS, deskByIndex, deskSeatWorld, MEETING_ROOMS, MEETING_ROOM_IDS, meetingRoomFor, visitorSpot, IDLE_SPOTS as OFFICE_IDLE_SPOTS, LEVEL_H, stairHeightAt, insideCeoRoom, mayEnterCeoRoom, wrapAngle, POOL } from './layout.js';
import { dutyOf, a2aTarget } from './duty.js';
import { batchStatic, instanceMonitors } from './batch.js';
const SHADOW_MIN = 0.6;
function selectiveShadow(root, light) {
    const bb = new THREE.Box3();
    const size = new THREE.Vector3();
    root.traverse((o)=>{
        const m = o;
        if (!m.isMesh || !m.geometry) return;
        bb.setFromObject(m);
        bb.getSize(size);
        const big = Math.max(size.x, size.y, size.z) >= SHADOW_MIN;
        m.castShadow = big;
        m.receiveShadow = big;
    });
    light.castShadow = true;
    const cam = light.shadow.camera;
    cam.left = -34;
    cam.right = 34;
    cam.top = 30;
    cam.bottom = -30;
    cam.near = 1;
    cam.far = 110;
    cam.updateProjectionMatrix();
    light.shadow.mapSize.set(2048, 2048);
    light.shadow.bias = -0.0004;
    light.shadow.normalBias = 0.02;
}
function skyGradientTexture(stops = [
    '#9dc4e8',
    '#c6dcef',
    '#e2edf6',
    '#eef4f8'
]) {
    const c = document.createElement('canvas');
    c.width = 2;
    c.height = 256;
    const g = c.getContext('2d');
    const grad = g.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, stops[0]);
    grad.addColorStop(0.45, stops[1]);
    grad.addColorStop(0.75, stops[2]);
    grad.addColorStop(1, stops[3]);
    g.fillStyle = grad;
    g.fillRect(0, 0, 2, 256);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.mapping = THREE.EquirectangularReflectionMapping;
    return t;
}
function envContrastTexture() {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 256;
    const g = c.getContext('2d');
    const grad = g.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#dfefff');
    grad.addColorStop(0.42, '#bcd6ea');
    grad.addColorStop(0.5, '#f4e6cf');
    grad.addColorStop(0.62, '#6a6152');
    grad.addColorStop(1, '#241f1a');
    g.fillStyle = grad;
    g.fillRect(0, 0, 512, 256);
    const panels = [
        [
            40,
            30,
            70,
            26
        ],
        [
            190,
            22,
            90,
            30
        ],
        [
            360,
            36,
            64,
            24
        ],
        [
            110,
            62,
            48,
            18
        ],
        [
            300,
            70,
            56,
            20
        ]
    ];
    for (const [x, y, w, h] of panels){
        const rg = g.createRadialGradient(x + w / 2, y + h / 2, 1, x + w / 2, y + h / 2, Math.max(w, h));
        rg.addColorStop(0, '#ffffff');
        rg.addColorStop(0.5, 'rgba(255,246,224,0.85)');
        rg.addColorStop(1, 'rgba(255,246,224,0)');
        g.fillStyle = rg;
        g.fillRect(x - w, y - h, w * 3, h * 3);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.mapping = THREE.EquirectangularReflectionMapping;
    return t;
}
export function createScene(canvas, labelHost, events = {}) {
    const renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true
    });
    // P4: tối đa 1.5 để giữ ≥ 30 khung hình/giây trên máy Windows thường.
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // P4: bóng không vẽ lại mỗi khung; frame() bật needsUpdate mỗi SHADOW_EVERY khung (nhân vật vẫn có bóng đi theo).
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envRT = pmrem.fromEquirectangular(envContrastTexture());
    envRT.texture.mapping = THREE.EquirectangularReflectionMapping;
    const labelRenderer = new CSS2DRenderer({
        element: labelHost
    });
    labelRenderer.domElement.style.position = 'absolute';
    labelRenderer.domElement.style.top = '0';
    labelRenderer.domElement.style.pointerEvents = 'none';
    const scene = new THREE.Scene();
    scene.environment = envRT.texture;
    scene.environmentIntensity = 1.0;
    pmrem.dispose();
    scene.background = skyGradientTexture();
    scene.fog = new THREE.Fog(0xd3e2ef, 80, 220);
    let hour = new Date().getHours();
    const office = buildOffice(scene, hour, {
        name: events.officeName
    });
    office.sun.shadow.radius = 4;
    selectiveShadow(office.group, office.sun);
    selectiveShadow(office.streetGroup, office.sun);
    // P4: gộp mesh tĩnh theo vật liệu (4.600 → vài trăm lệnh vẽ). Vật thể động trong office.dynamic giữ nguyên.
    const batchInfo = [
        batchStatic(office.group, office.dynamic),
        batchStatic(office.streetGroup, office.dynamic)
    ];
    for (const r of office.rigid)batchStatic(r.root, r.keep);
    // P4: 38 màn hình thành một InstancedMesh; độ sáng từng màn hình qua monitorBank.set().
    const monitorBank = instanceMonitors(office.group, office.monitors);
    office.monitors.length = 0;
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 400);
    camera.position.set(14, 34, 40);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 1.5, -2);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI / 2.35;
    controls.minDistance = 6;
    controls.maxDistance = 95;
    controls.enablePan = true;
    controls.screenSpacePanning = false;
    const avatars = [];
    const byName = new Map();
    const divisionOf = new Map();
    let avatarRows = [];
    let agentRows = [];
    let restored = false;
    const DUMMY_ROLES = {
        tech: 'backend',
        growth: 'marketing',
        content: 'content',
        exec: 'orchestrator'
    };
    function dummyAgent(row) {
        return {
            name: row.name,
            displayName: row.name,
            role: DUMMY_ROLES[row.division] ?? 'backend',
            division: row.division,
            soulExists: false,
            deskIndex: null,
            status: 'idle'
        };
    }
    function makeAvatar(row, data) {
        const av = buildAvatar(data.role, undefined, data.color);
        av.group.userData.agentName = row.name;
        av.group.userData.avatarId = row.avatarId;
        av.group.userData.kind = row.kind;
        // P4: cẳng tay + bàn tay, đầu + tóc gắn cứng với nhau: gộp để bớt 3 lệnh vẽ mỗi nhân vật (cả lượt bóng).
        for (const arm of av.arms)batchStatic(arm.elbow);
        batchStatic(av.head);
        scene.add(av.group);
        const bubbleEl = document.createElement('div');
        bubbleEl.className = 'vp-bubble';
        const bubble = new CSS2DObject(bubbleEl);
        bubble.position.set(0, 2.35, 0);
        av.group.add(bubble);
        bubble.visible = false;
        const iconEl = document.createElement('div');
        iconEl.className = 'vp-icon';
        const icon = new CSS2DObject(iconEl);
        icon.position.set(0, 2.25, 0);
        av.group.add(icon);
        icon.visible = false;
        const labelEl = document.createElement('div');
        labelEl.className = 'vp-label';
        const label = new CSS2DObject(labelEl);
        label.position.set(0, 2.25, 0);
        av.group.add(label);
        const a = {
            data,
            avatarId: row.avatarId,
            kind: row.kind,
            level: row.level,
            avatar: av,
            activity: row.activity || 'idle',
            ease: 0,
            phase: Math.random() * Math.PI * 2,
            target: null,
            targetLevel: 0,
            spotKey: '',
            path: [],
            destKey: '',
            face: wrapAngle(row.facing ?? 0),
            walking: 0,
            meetingTalking: false,
            bubble,
            icon,
            label,
            bubbleTimer: 0,
            spawnGate: 0,
            leaving: false,
            anchored: row.anchored,
            anchorActivity: row.activity || 'typing',
            anchorFacing: wrapAngle(row.facing ?? 0),
            wanderIndex: Math.floor(Math.random() * OFFICE_IDLE_SPOTS.length),
            restUntil: 0
        };
        avatars.push(a);
        byName.set(row.name, a);
        divisionOf.set(row.name, row.division);
        setLabel(a);
        av.group.position.set(row.x, row.level * LEVEL_H, row.z);
        av.group.rotation.y = wrapAngle(row.facing ?? 0);
        return a;
    }
    function setLabel(a) {
        const el = a.label.element;
        el.textContent = a.data.displayName;
        el.dataset.status = a.data.status;
        el.dataset.role = a.data.role;
        el.dataset.kind = a.kind;
    }
    function removeAvatar(a) {
        for (const c of [
            a.label,
            a.bubble,
            a.icon
        ]){
            c.removeFromParent();
            const el = c.element;
            el.remove();
        }
        scene.remove(a.avatar.group);
        const i = avatars.indexOf(a);
        if (i >= 0) avatars.splice(i, 1);
        byName.delete(a.data.name);
    }
    function syncAvatars(rows, agents) {
        avatarRows = rows;
        agentRows = agents;
        const agentByName = new Map(agents.map((a)=>[
                a.name,
                a
            ]));
        const known = new Set(rows.map((r)=>r.name));
        const missing = agents.filter((a)=>!known.has(a.name)).map((a)=>({
                avatarId: `agent:${a.name}`,
                name: a.name,
                division: a.division ?? 'exec',
                kind: 'agent',
                x: DOOR.x,
                z: DOOR.z - 1.2,
                level: 0,
                activity: 'idle',
                facing: Math.PI,
                spawned: true,
                anchored: false,
                updatedAt: new Date().toISOString()
            }));
        const all = missing.length ? [
            ...rows,
            ...missing
        ] : rows;
        for (const [name, a] of [
            ...byName
        ]){
            const stillThere = all.some((r)=>r.name === name);
            if (!stillThere && a.kind === 'agent' && !a.leaving) {
                a.leaving = true;
                a.path = [];
                a.destKey = '';
            } else if (!stillThere && a.kind === 'dummy') {
                removeAvatar(a);
            }
        }
        for (const row of all){
            const existing = byName.get(row.name);
            const data = agentByName.get(row.name) ?? dummyAgent(row);
            const kind = agentByName.has(row.name) ? 'agent' : 'dummy';
            if (existing) {
                if (existing.leaving) existing.leaving = false;
                const changed = existing.data.status !== data.status || existing.data.deskIndex !== data.deskIndex || existing.data.currentTaskId !== data.currentTaskId || existing.kind !== kind;
                existing.data = data;
                existing.kind = kind;
                existing.avatar.group.userData.kind = kind;
                if (changed) {
                    existing.ease = 0;
                    setLabel(existing);
                }
            } else {
                const fresh = makeAvatar(row, data);
                if (missing.some((m)=>m.name === row.name)) {
                    fresh.spawnGate = 0.6;
                    fresh.leaving = false;
                }
            }
        }
        restored = true;
    }
    let chatLive = new Set();
    let cronLive = false;
    let a2aLive = new Map();
    function setWork(w) {
        chatLive = new Set(w.chatLive);
        cronLive = !!w.cron;
        a2aLive = new Map((w.a2a || []).map((p)=>[
                p.agent,
                {
                    peer: p.peer,
                    peerDesk: p.peerDesk
                }
            ]));
    }
    function deskTarget(desk) {
        const seat = deskSeatWorld(desk);
        return new THREE.Vector3(seat.x, 0, seat.z);
    }
    function deskSeatYaw(desk) {
        const chair = deskSeatWorld(desk);
        const mx = desk.x + -0.28 * Math.sin(desk.facing);
        const mz = desk.z + -0.28 * Math.cos(desk.facing);
        return Math.atan2(mx - chair.x, mz - chair.z);
    }
    let meetingRoom = 'meeting';
    function meetingSeat(i) {
        const room = MEETING_ROOMS[meetingRoom];
        const s = room.seats[i % room.seats.length];
        return new THREE.Vector3(s.x, 0, s.z);
    }
    function meetingSeatYaw(i) {
        const room = MEETING_ROOMS[meetingRoom];
        return room.seats[i % room.seats.length].facing;
    }
    const IDLE_SPOTS = OFFICE_IDLE_SPOTS.filter((p)=>!blocked(p.x, p.z, BODY_R, {
            allowSeat: p.seated,
            settling: p.seated || p.bench,
            allowWater: p.water,
            level: p.level
        }));
    const droppedSpots = OFFICE_IDLE_SPOTS.filter((p)=>!IDLE_SPOTS.includes(p)).map((p)=>`${p.act}@${p.x.toFixed(1)},${p.z.toFixed(1)}`);
    if (droppedSpots.length && typeof console !== 'undefined') {
        console.warn(`[office] ${droppedSpots.length} idle spot(s) dropped as unreachable:`, droppedSpots.join(', '));
    }
    function retarget(a, meeting, index) {
        a.seatYaw = undefined;
        a.arrivalFace = undefined;
        a.targetWater = undefined;
        if (a.anchored) {
            a.target = null;
            a.spotKey = '';
            a.activity = a.anchorActivity;
            a.arrivalFace = a.anchorFacing;
            a.face = a.anchorFacing;
            a.holdFace = a.anchorFacing;
            a.holdSeat = true;
            return;
        }
        if (a.spawnGate && a.spawnGate > 0) {
            a.target = null;
            a.activity = 'idle';
            a.arrivalFace = Math.PI;
            a.face = Math.PI;
            return;
        }
        if (a.leaving) {
            a.target = new THREE.Vector3(DOOR.x, 0, DOOR.z);
            a.targetLevel = 0;
            a.spotKey = '';
            a.activity = 'idle';
            return;
        }
        const st = a.data.status;
        const isDummy = a.kind === 'dummy';
        const meetingLive = meeting?.state === 'queued' || meeting?.state === 'running';
        const inMeeting = !!(meeting && meetingLive && meeting.participants.includes(a.data.name));
        const myDesk = a.data.deskIndex != null ? deskByIndex(a.data.deskIndex) ?? null : null;
        const a2a = a2aLive.get(a.data.name) ?? null;
        const duty = dutyOf({
            inMeeting,
            status: st,
            hasDesk: !!myDesk,
            isDummy,
            chatLive: chatLive.has(a.data.name),
            a2aPeer: a2a ? a2a.peer ?? a.data.name : null,
            cronLive
        });
        if (duty !== a.duty) {
            if (duty !== 'idle') {
                a.target = null;
                a.path = [];
                a.destKey = '';
                a.restUntil = 0;
                a.spotKey = '';
            }
            a.duty = duty;
        }
        if (a.restUntil > t && !a.path.length) {
            a.target = null;
            if (a.holdFace !== undefined) {
                a.arrivalFace = a.holdFace;
                a.face = a.holdFace;
                if (a.holdSeat) a.seatYaw = a.holdFace;
            }
            return;
        }
        if (meeting && duty === 'meeting') {
            const idx = meeting.participants.indexOf(a.data.name);
            a.target = meetingSeat(idx);
            a.targetLevel = 1;
            a.seatYaw = meetingSeatYaw(idx);
            a.arrivalFace = meetingSeatYaw(idx);
            a.holdFace = a.arrivalFace;
            a.holdSeat = true;
            a.activity = 'meeting';
            a.meetingTalking = meeting.currentSpeaker === a.data.name;
            return;
        }
        if (duty === 'a2a') {
            const pair = a2aLive.get(a.data.name);
            const ownIdx = a.data.deskIndex ?? null;
            const t = a2aTarget(ownIdx, pair?.peerDesk ?? null, !!pair?.peer && pair.peer === a.data.name);
            const desk = t ? deskByIndex(t.deskIndex) ?? null : null;
            if (t && desk) {
                if (t.visit) {
                    const v = visitorSpot(desk);
                    a.target = new THREE.Vector3(v.x, 0, v.z);
                    a.targetLevel = desk.level;
                    a.activity = 'idle';
                    a.arrivalFace = Math.atan2(desk.x - v.x, desk.z - v.z);
                    a.holdFace = a.arrivalFace;
                    a.holdSeat = false;
                } else {
                    a.target = deskTarget(desk);
                    a.targetLevel = desk.level;
                    a.spotKey = `${a.target.x.toFixed(1)},${a.target.z.toFixed(1)}`;
                    a.seatYaw = deskSeatYaw(desk);
                    a.arrivalFace = deskSeatYaw(desk);
                    a.holdFace = a.arrivalFace;
                    a.holdSeat = true;
                    a.activity = 'typing';
                }
                return;
            }
            a.target = null;
            a.activity = 'idle';
            return;
        }
        if (duty === 'desk' && myDesk) {
            const desk = myDesk;
            a.target = deskTarget(desk);
            a.targetLevel = desk.level;
            a.spotKey = `${a.target.x.toFixed(1)},${a.target.z.toFixed(1)}`;
            a.seatYaw = deskSeatYaw(desk);
            a.arrivalFace = deskSeatYaw(desk);
            a.holdFace = a.arrivalFace;
            a.holdSeat = true;
            a.activity = 'typing';
            return;
        }
        if (duty === 'review' && myDesk) {
            const desk = myDesk;
            {
                const v = visitorSpot(desk);
                a.target = new THREE.Vector3(v.x, 0, v.z);
                a.targetLevel = desk.level;
                a.activity = 'idle';
                a.arrivalFace = Math.atan2(desk.x - v.x, desk.z - v.z);
                a.holdFace = a.arrivalFace;
                a.holdSeat = false;
                return;
            }
        }
        if (a.target && a.path.length) return;
        if (!IDLE_SPOTS.length) {
            a.target = null;
            a.activity = isDummy ? 'typing' : 'idle';
            return;
        }
        const taken = new Set();
        for (const x of avatars){
            if (x === a) continue;
            if (x.target) taken.add(`${x.target.x.toFixed(1)},${x.target.z.toFixed(1)}`);
            if (x.spotKey) taken.add(x.spotKey);
        }
        let spot = null;
        for(let k = 0; k < IDLE_SPOTS.length; k++){
            const cand = IDLE_SPOTS[(a.wanderIndex + k) % IDLE_SPOTS.length];
            if (taken.has(`${cand.x.toFixed(1)},${cand.z.toFixed(1)}`)) continue;
            if (cand.level === 1 && insideCeoRoom(cand.x, cand.z) && !mayEnterCeoRoom(a.data.role)) continue;
            spot = cand;
            a.wanderIndex = (a.wanderIndex + k + 1) % IDLE_SPOTS.length;
            break;
        }
        if (!spot) {
            a.target = null;
            a.spotKey = '';
            a.activity = isDummy ? 'typing' : 'idle';
            return;
        }
        a.target = new THREE.Vector3(spot.x, 0, spot.z);
        a.targetLevel = spot.level;
        a.spotKey = `${spot.x.toFixed(1)},${spot.z.toFixed(1)}`;
        a.activity = spot.act;
        a.arrivalFace = spot.face;
        a.seatYaw = spot.seated || spot.bench ? spot.face : undefined;
        a.targetWater = spot.water;
        a.holdFace = spot.face;
        a.holdSeat = !!(spot.seated || spot.bench);
    }
    const tmp = new THREE.Vector3();
    let t = 0;
    let raf = 0;
    let last = performance.now();
    const stats = {
        frames: 0,
        lastDt: 0,
        fps: 0,
        fpsAt: performance.now(),
        fpsFrames: 0,
        // P4: số đo để so sánh (renderer.info của khung vừa vẽ, gồm cả lượt vẽ bóng).
        calls: 0,
        triangles: 0,
        renderMs: 0,
        batch: batchInfo
    };
    let quality = 2;
    let lastQualityDrop = 0;
    let skipRender = false;
    const qualityLocked = false;
    function setQuality(q) {
        quality = Math.max(0, Math.min(2, q));
        renderer.setPixelRatio(q === 2 ? Math.min(devicePixelRatio || 1, 1.5) : q === 1 ? 1 : 0.75);
        renderer.shadowMap.enabled = q > 0;
        renderer.shadowMap.needsUpdate = true;
        office.sun.shadow.mapSize.set(q === 2 ? 2048 : 1024, q === 2 ? 2048 : 1024);
        office.sun.shadow.map?.dispose();
        office.sun.shadow.map = null;
        if (q < 2) {
            const parent = renderer.domElement.parentElement;
            if (parent) renderer.setSize(parent.clientWidth, parent.clientHeight, false);
        }
    }
    void setQuality;
    void qualityLocked;
    let currentMeeting = null;
    const SAVE_EVERY = 5;
    let lastSave = performance.now();
    const lastSaved = new Map();
    function shownActivity(a, g) {
        if (a.walking <= 0.5) return a.activity;
        const inWater = Math.abs(g.position.x - POOL.x) < POOL.w / 2 && Math.abs(g.position.z - POOL.z) < POOL.d / 2;
        return inWater ? 'swim' : 'walking';
    }
    function flushPositions() {
        if (!events.onSaveAvatars) return;
        const out = [];
        for (const a of avatars){
            const g = a.avatar.group;
            const shown = shownActivity(a, g);
            const key = `${g.position.x.toFixed(1)},${g.position.z.toFixed(1)},${a.level},${shown}`;
            if (lastSaved.get(a.avatarId) === key) continue;
            lastSaved.set(a.avatarId, key);
            out.push({
                avatarId: a.avatarId,
                name: a.data.name,
                division: divisionOf.get(a.data.name) ?? 'tech',
                kind: a.kind,
                x: Number(g.position.x.toFixed(2)),
                z: Number(g.position.z.toFixed(2)),
                level: a.level,
                activity: shown,
                facing: Number(g.rotation.y.toFixed(2)),
                spawned: a.kind === 'agent',
                anchored: a.anchored,
                updatedAt: new Date().toISOString()
            });
        }
        if (out.length) events.onSaveAvatars(out);
    }
    function frame(now, forcedDt) {
        // P4: bước giả lập (stepForTest) không xếp thêm vòng vẽ, tránh hàng trăm vòng rAF chạy song song.
        if (forcedDt === undefined) raf = requestAnimationFrame(frame);
        const dt = forcedDt !== undefined ? forcedDt : Math.min(0.25, (now - last) / 1000);
        last = now;
        t += dt;
        stats.frames++;
        stats.lastDt = dt;
        stats.fpsFrames++;
        if (now - stats.fpsAt >= 1000) {
            stats.fps = stats.fpsFrames * 1000 / (now - stats.fpsAt);
            stats.fpsAt = now;
            stats.fpsFrames = 0;
            // P4: dưới 30 khung hình/giây thì hạ chất lượng từng bậc (2 → 1 → 0), mỗi lần cách nhau ít nhất 3 giây.
            if (!qualityLocked && stats.fps < 30 && quality > 0 && now - lastQualityDrop > 3000 && stats.frames > 120) {
                lastQualityDrop = now;
                setQuality(quality - 1);
            }
        }
        if (now - lastPaletteUpdate >= 60_000) {
            const nextHour = new Date().getHours();
            if (nextHour !== hour) setHour(nextHour);
            lastPaletteUpdate = now;
        }
        if (now - lastSave >= SAVE_EVERY * 1000) {
            lastSave = now;
            flushPositions();
        }
        avatars.forEach((a, i)=>{
            retarget(a, currentMeeting, i);
            const g = a.avatar.group;
            if (a.target) {
                const destKey = `${a.target.x.toFixed(1)},${a.target.z.toFixed(1)}`;
                if (destKey !== a.destKey || !a.path.length) {
                    a.destKey = destKey;
                    a.path = planRoute({
                        x: g.position.x,
                        z: g.position.z,
                        level: a.level,
                        targetLevel: a.targetLevel
                    }, {
                        x: a.target.x,
                        z: a.target.z
                    });
                }
                const leg = a.path[0];
                tmp.set(leg.x - g.position.x, 0, leg.z - g.position.z);
                const dist = tmp.length();
                if (dist < 0.18) {
                    a.path.shift();
                    if (leg.level !== a.level) {
                        a.level = leg.level;
                    }
                    if (!a.path.length) {
                        g.position.set(a.target.x, a.level * LEVEL_H, a.target.z);
                        a.walking = 0;
                        a.restUntil = t + 6 + Math.random() * 8;
                    }
                } else {
                    tmp.normalize();
                    const SPEED = 3.4;
                    const step = Math.min(SPEED * dt, dist);
                    const nx = g.position.x + tmp.x * step;
                    const nz = g.position.z + tmp.z * step;
                    const climbing = onStairArea(g.position.x, g.position.z);
                    const goingToSeat = a.seatYaw !== undefined;
                    const settling = goingToSeat && dist < 1.3;
                    const goingToWater = !!a.targetWater && dist < 2.2;
                    if (!blocked(nx, nz, BODY_R * 0.9, {
                        level: a.level,
                        onStair: climbing,
                        allowSeat: goingToSeat,
                        settling,
                        allowWater: goingToWater
                    })) {
                        g.position.set(nx, g.position.y, nz);
                    } else {
                        g.position.x += tmp.x * Math.min(0.05, step);
                        g.position.z += tmp.z * Math.min(0.05, step);
                    }
                    a.face = Math.atan2(tmp.x, tmp.z);
                    a.walking = 1;
                }
                {
                    const h = onStairArea(g.position.x, g.position.z) ? stairHeightAt(g.position.x, g.position.z) : null;
                    g.position.y = h ?? a.level * LEVEL_H;
                }
            } else {
                a.walking = 0;
            }
            if (a.spawnGate && a.spawnGate > 0) {
                a.spawnGate = Math.max(0, a.spawnGate - dt);
                a.walking = 0;
            }
            if (a.leaving && !a.path.length) {
                const dd = Math.hypot(g.position.x - DOOR.x, g.position.z - DOOR.z);
                if (dd < 0.6) {
                    removeAvatar(a);
                    return;
                }
            }
            const TAU = Math.PI * 2;
            let diff = a.face - g.rotation.y;
            while(diff > Math.PI)diff -= TAU;
            while(diff < -Math.PI)diff += TAU;
            g.rotation.y += diff * Math.min(1, dt * 6);
            g.rotation.y = wrapAngle(g.rotation.y);
            if (a.walking < 0.5 && a.arrivalFace !== undefined) {
                a.face = a.arrivalFace;
            }
            const activity = shownActivity(a, g);
            const anim = {
                avatar: a.avatar,
                activity,
                ease: a.ease,
                phase: a.phase,
                meetingTalking: a.meetingTalking
            };
            animate(anim, t, dt);
            a.ease = anim.ease;
            if (a.data.deskIndex != null && monitorBank?.has(a.data.deskIndex)) {
                const st = a.data.status;
                const target = st === 'working' ? 1.9 : st === 'review' ? 1.35 : 0.55;
                const cur = monitorBank.get(a.data.deskIndex);
                const next = cur + (target - cur) * Math.min(1, dt * 4);
                // Bỏ qua thay đổi rất nhỏ để không tải lại thuộc tính mỗi khung khi đã sáng đúng mức.
                if (Math.abs(next - cur) > 0.002) monitorBank.set(a.data.deskIndex, next);
            }
            a.avatar.badge.rotation.z = t * 0.8 + a.phase;
            a.avatar.badge.position.y = 1.85 + Math.sin(t * 1.6 + a.phase) * 0.03;
            if (a.bubbleTimer > 0) {
                a.bubbleTimer -= dt * 1000;
                if (a.bubbleTimer <= 0) a.bubble.visible = false;
            }
            if (a.meetingTalking && a.bubbleTimer <= 0) {
                a.bubbleTimer = 1200;
                a.bubble.visible = true;
            }
        });
        office.animateStreet(dt, t);
        office.animateBbq(t);
        office.setRackBarVisible(!avatars.some((a)=>a.activity === 'benchpress' && a.walking < 0.5));
        office.setTvRacing(avatars.some((a)=>a.activity === 'racing' && a.walking < 0.5));
        controls.update();
        if (!skipRender) renderOnce();
    }
    const SHADOW_EVERY = 3;
    let shadowTick = 0;
    function renderOnce() {
        if (shadowTick++ % SHADOW_EVERY === 0) renderer.shadowMap.needsUpdate = true;
        const t0 = performance.now();
        renderer.render(scene, camera);
        stats.calls = renderer.info.render.calls;
        stats.triangles = renderer.info.render.triangles;
        labelRenderer.render(scene, camera);
        stats.renderMs = performance.now() - t0;
    }
    const ray = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    function pick(clientX, clientY) {
        const r = renderer.domElement.getBoundingClientRect();
        pointer.x = (clientX - r.left) / r.width * 2 - 1;
        pointer.y = -((clientY - r.top) / r.height) * 2 + 1;
        ray.setFromCamera(pointer, camera);
        const hits = ray.intersectObjects(scene.children, true);
        for (const h of hits){
            const ud = h.object.userData;
            if (ud?.kind === 'whiteboard' || h.object.name === 'kanban-board') {
                events.onBoardClick?.();
                return;
            }
            if (h.object.name === 'office-name-face' || h.object.name === 'office-name-plate') {
                events.onNameClick?.();
                return;
            }
            if (ud?.kind === 'monitor-bank' && h.instanceId != null) {
                events.onMonitorClick?.(monitorBank.deskAt(h.instanceId));
                return;
            }
            if (ud?.kind === 'monitor' && typeof ud.deskIndex === 'number') {
                events.onMonitorClick?.(ud.deskIndex);
                return;
            }
            let o = h.object;
            while(o && !o.userData?.agentName)o = o.parent;
            if (o?.userData?.agentName) {
                const name = o.userData.agentName;
                const kind = o.userData.kind;
                if (kind === 'dummy') {
                    events.onDummyClick?.(o.userData.avatarId ?? '', divisionOf.get(name) ?? 'tech');
                } else {
                    events.onAvatarClick?.(name);
                }
                return;
            }
        }
    }
    let pending = null;
    const onDown = (e)=>{
        pending = {
            x: e.clientX,
            y: e.clientY,
            t: performance.now()
        };
    };
    const onUp = (e)=>{
        if (!pending) return;
        const moved = Math.hypot(e.clientX - pending.x, e.clientY - pending.y);
        const held = performance.now() - pending.t;
        if (moved < 5 && held < 400) pick(e.clientX, e.clientY);
        pending = null;
    };
    renderer.domElement.addEventListener('mousedown', onDown);
    renderer.domElement.addEventListener('mouseup', onUp);
    function resize(w, h) {
        renderer.setSize(w, h, false);
        labelRenderer.setSize(w, h);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
    }
    function setTasks(_tasks) {
        void _tasks;
    }
    function setMeeting(m) {
        const live = m && (m.state === 'queued' || m.state === 'running') ? m : null;
        currentMeeting = live;
        if (live) {
            meetingRoom = meetingRoomFor(live.participants, divisionOf);
        } else {
            for (const a of avatars){
                a.meetingTalking = false;
                a.bubble.visible = false;
                a.bubbleTimer = 0;
            }
        }
    }
    // P4: biểu tượng trạng thái cố định trên đầu (chờ duyệt, hết hạn mức, lỗi). text rỗng thì ẩn.
    function setIcon(name, text, kind = '') {
        const a = byName.get(name);
        if (!a) return;
        const el = a.icon.element;
        el.textContent = text || '';
        el.dataset.kind = kind;
        a.icon.visible = !!text;
    }
    function say(name, text, ms = 8000) {
        const a = byName.get(name);
        if (!a) return;
        const el = a.bubble.element;
        el.textContent = text;
        a.bubble.visible = true;
        a.bubbleTimer = ms;
    }
    const skyDay = skyGradientTexture();
    const skyNight = skyGradientTexture([
        '#20344d',
        '#31465f',
        '#4a6076',
        '#63798c'
    ]);
    function setHour(h) {
        hour = h;
        office.applyPalette(h);
        scene.background = h >= 18 || h < 6 ? skyNight : skyDay;
        scene.fog = new THREE.Fog(h >= 18 || h < 6 ? 0x54697d : 0xd3e2ef, 80, 220);
    }
    setHour(hour);
    let lastPaletteUpdate = performance.now();
    function start() {
        if (!raf) {
            last = performance.now();
            lastPaletteUpdate = last;
            raf = requestAnimationFrame(frame);
        }
    }
    function stop() {
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        flushPositions();
    }
    function dispose() {
        stop();
        controls.dispose();
        renderer.domElement.removeEventListener('mousedown', onDown);
        renderer.domElement.removeEventListener('mouseup', onUp);
        renderer.dispose();
    }
    function avatarSnapshot() {
        return avatars.map((a)=>({
                avatarId: a.avatarId,
                name: a.data.name,
                kind: a.kind,
                division: divisionOf.get(a.data.name) ?? 'tech',
                x: a.avatar.group.position.x,
                z: a.avatar.group.position.z,
                level: a.level,
                activity: a.activity,
                rotation: a.avatar.group.rotation.y,
                shown: shownActivity(a, a.avatar.group),
                walking: a.walking,
                seated: a.seatYaw !== undefined,
                face: a.face,
                arrivalFace: a.arrivalFace,
                target: a.target ? {
                    x: a.target.x,
                    z: a.target.z
                } : null,
                spotKey: a.spotKey,
                hasPath: a.path.length > 0
            }));
    }
    return {
        scene,
        camera,
        stats,
        controls,
        office,
        monitorBank,
        agents: avatars,
        byName,
        syncAvatars,
        setTasks,
        setMeeting,
        setWork,
        say,
        setIcon,
        setHour,
        get quality () {
            return quality;
        },
        setQuality,
        setHealth (level) {
            office.setHealth(level);
        },
        start,
        stop,
        resize,
        dispose,
        avatarSnapshot,
        renderForTest () {
            renderOnce();
            return stats.calls;
        },
        stepForTest (dtSeconds = 1 / 60, steps = 1) {
            skipRender = true;
            try {
                for(let i = 0; i < steps; i++){
                    frame(performance.now(), dtSeconds);
                }
            } finally{
                skipRender = false;
            }
            return t;
        },
        get meetingRoom () {
            return meetingRoom;
        },
        get restored () {
            return restored;
        },
        get hour () {
            return hour;
        },
        stairCentre,
        meetingRoomIds: MEETING_ROOM_IDS,
        conferenceChairs: CONFERENCE_CHAIRS,
        desks: DESKS
    };
}
