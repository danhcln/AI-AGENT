// Chuyển từ Hermes Virtual Office (MIT) src/lib/office/facing.ts @ 1d23350d7df734b551bea52167d02aeaf23158e2
// bằng scripts/port-engine.mjs (bỏ kiểu TypeScript, đổi import). Xem THIRD_PARTY_NOTICES.md.
import * as THREE from '../../vendor/three.module.js';
import { buildAvatar } from './avatar.js';
import { animate } from './anim.js';
import { IDLE_SPOTS, POOL, POOL_BENCHES, SUNBEDS, DINING_SETS, diningChairs, MEETING_ROOMS, MEETING_TABLES, MEETING_ROOM_IDS, LOUNGE, LOUNGE_TV, BBQ, PLANTING, PANTRY, ROOM_PROPS, PANTRY_COUNTER, GYM, DESKS, deskSeatWorld, faceToward, PANTRY_STOOL_GAP } from './layout.js';
const SHIN = 0.52;
const MATTRESS_Y = 0.49;
const BED_HEAD_LOCAL_Z = -0.72;
const wp = (o)=>{
    o.updateWorldMatrix(true, false);
    const e = o.matrixWorld.elements;
    return new THREE.Vector3(e[12], e[13], e[14]);
};
const wpDown = (o, dy)=>{
    o.updateWorldMatrix(true, false);
    return new THREE.Vector3(0, dy, 0).applyMatrix4(o.matrixWorld);
};
export const bodyLook = (face)=>({
        x: Math.sin(face),
        z: Math.cos(face)
    });
function posed(spot, act, frames = 12) {
    const av = buildAvatar('backend');
    av.group.position.set(spot.x, 0, spot.z);
    av.group.rotation.y = spot.face;
    const a = {
        avatar: av,
        activity: act,
        ease: 1,
        phase: 0.3,
        meetingTalking: false
    };
    for(let i = 0; i < frames; i++)animate(a, i * 0.1, 1 / 60);
    av.group.updateMatrixWorld(true);
    return av;
}
function feetDir(av) {
    const hip = wp(av.hips);
    const fL = wpDown(av.legs[0].elbow, -SHIN);
    const fR = wpDown(av.legs[1].elbow, -SHIN);
    const dx = (fL.x + fR.x) / 2 - hip.x;
    const dz = (fL.z + fR.z) / 2 - hip.z;
    const len = Math.hypot(dx, dz);
    return len < 0.05 ? null : {
        x: dx / len,
        z: dz / len
    };
}
export function facingProblems() {
    const out = [];
    const dotTo = (spot, tx, tz)=>{
        const look = bodyLook(spot.face);
        const dx = tx - spot.x;
        const dz = tz - spot.z;
        const len = Math.hypot(dx, dz);
        if (len < 0.05) return 1;
        return (look.x * dx + look.z * dz) / len;
    };
    {
        const av = posed({
            x: 0,
            z: 0,
            face: 0
        }, 'eat');
        const feet = feetDir(av);
        if (!feet || feet.z < 0.9) {
            out.push(`the CONVENTION is wrong: a body with face=0 has its feet pointing ` + `(${feet ? feet.x.toFixed(2) : '?'}, ${feet ? feet.z.toFixed(2) : '?'}), so front is not +z`);
        }
    }
    for (const [i, b] of POOL_BENCHES.entries()){
        const spot = IDLE_SPOTS.find((s)=>Math.hypot(s.x - b.x, s.z - b.z) < 0.05 && s.act === 'pool');
        if (!spot) {
            out.push(`pool bench ${i} has no idle spot`);
            continue;
        }
        const d = dotTo(spot, POOL.x, POOL.z);
        if (d < 0.9) out.push(`pool bench ${i} does not look at the water (dot ${d.toFixed(2)})`);
    }
    for (const [i, b] of SUNBEDS.entries()){
        const spot = IDLE_SPOTS.find((s)=>Math.hypot(s.x - b.x, s.z - b.z) < 0.05 && s.act === 'recline');
        if (!spot) {
            out.push(`daybed ${i} has no idle spot`);
            continue;
        }
        const av = posed(spot, 'recline', 24);
        const hip = wp(av.hips);
        const head = wp(av.head);
        const up = {
            x: head.x - hip.x,
            y: head.y - hip.y,
            z: head.z - hip.z
        };
        const horiz = Math.hypot(up.x, up.z);
        const tilt = Math.atan2(horiz, up.y) * 180 / Math.PI;
        const axis = bodyLook(b.facing);
        const along = (up.x * axis.x + up.z * axis.z) / (horiz || 1);
        const rest = {
            x: b.x + Math.sin(b.facing) * BED_HEAD_LOCAL_Z,
            z: b.z + Math.cos(b.facing) * BED_HEAD_LOCAL_Z
        };
        const headDist = Math.hypot(head.x - rest.x, head.z - rest.z);
        if (tilt < 65) out.push(`daybed ${i}: the body is not lying down (${tilt.toFixed(0)} deg from upright)`);
        if (Math.abs(along) < 0.8) out.push(`daybed ${i}: the body lies across the mattress, not along it`);
        if (Math.abs(hip.y - MATTRESS_Y) > 0.14) {
            out.push(`daybed ${i}: the hip is not on the mattress (${hip.y.toFixed(2)} vs ${MATTRESS_Y})`);
        }
        if (headDist > 0.85) out.push(`daybed ${i}: the head misses the raised rest by ${headDist.toFixed(2)} m`);
    }
    for (const [si, set] of DINING_SETS.entries()){
        const chairs = IDLE_SPOTS.filter((s)=>s.act === 'eat' && Math.hypot(s.x - set.x, s.z - set.z) < 2.2);
        if (chairs.length !== 4) out.push(`dining set ${si} has ${chairs.length} eat spots, not 4`);
        for (const [ci, s] of chairs.entries()){
            const d = dotTo(s, set.x, set.z);
            if (d < 0.9) out.push(`dining set ${si} chair ${ci} does not look at its table (dot ${d.toFixed(2)})`);
            const feet = feetDir(posed(s, 'eat'));
            if (feet) {
                const dx = set.x - s.x;
                const dz = set.z - s.z;
                const len = Math.hypot(dx, dz);
                const fd = (feet.x * dx + feet.z * dz) / len;
                if (fd < 0.9) {
                    out.push(`dining set ${si} chair ${ci}: the FEET point away from the table (dot ${fd.toFixed(2)})`);
                }
            }
        }
    }
    for (const id of MEETING_ROOM_IDS){
        const t = MEETING_TABLES[id];
        const room = MEETING_ROOMS[id];
        const c = {
            x: room.seats.reduce((a, p)=>a + p.x, 0) / room.seats.length,
            z: room.seats.reduce((a, p)=>a + p.z, 0) / room.seats.length
        };
        const spots = IDLE_SPOTS.filter((s)=>s.act === 'meeting' && Math.hypot(s.x - c.x, s.z - c.z) < 3.4);
        for (const s of spots){
            const d = dotTo(s, t.x, t.z);
            if (d < 0.85) out.push(`a ${id} meeting chair does not look at its table (dot ${d.toFixed(2)})`);
        }
    }
    for (const s of IDLE_SPOTS.filter((x)=>x.act === 'sofa' && x.x > LOUNGE.x - 4 && x.z < -15)){
        const d = dotTo(s, LOUNGE_TV.x, LOUNGE_TV.z);
        if (d < 0.9) out.push(`the lounge sofa does not look at the TV (dot ${d.toFixed(2)})`);
    }
    for (const s of IDLE_SPOTS.filter((x)=>x.act === 'sofa' && x.z > -13 && x.z < -9 && Math.abs(x.x) < 14)){
        const d = dotTo(s, POOL.x, POOL.z);
        if (d < 0.6) out.push(`a terrace sofa does not look at the pool (dot ${d.toFixed(2)})`);
    }
    for (const n of ROOM_PROPS.filter((p)=>p.kind === 'nook')){
        for (const s of IDLE_SPOTS.filter((x)=>x.act === 'sofa' && Math.hypot(x.x - n.x, x.z - n.z) < 1.6)){
            const d = dotTo(s, n.x, n.z);
            if (d < 0.85) out.push(`a nook chair does not look at its table (dot ${d.toFixed(2)})`);
        }
    }
    const pantryStools = IDLE_SPOTS.filter((x)=>x.act === 'coffee' && x.x > 24);
    for (const [i, s] of pantryStools.entries()){
        const nearZ = Math.max(PANTRY_COUNTER.z1, Math.min(PANTRY_COUNTER.z2, s.z));
        const d = dotTo(s, PANTRY.x, nearZ);
        if (d < 0.9) out.push(`pantry stool ${i} does not look at the counter (dot ${d.toFixed(2)})`);
    }
    for (const [i, s] of IDLE_SPOTS.filter((x)=>x.act === 'bbq').entries()){
        const d = dotTo(s, BBQ.x, BBQ.z);
        if (d < 0.9) out.push(`BBQ spot ${i} does not look at the grill (dot ${d.toFixed(2)})`);
    }
    for (const [i, s] of IDLE_SPOTS.filter((x)=>x.act === 'garden').entries()){
        const d = dotTo(s, s.x, (PLANTING.z1 + PLANTING.z2) / 2);
        if (d < 0.85) out.push(`garden spot ${i} does not look at the plants (dot ${d.toFixed(2)})`);
    }
    for (const s of IDLE_SPOTS.filter((x)=>x.act === 'barbell')){
        const d = dotTo(s, GYM.rack.x, GYM.rack.z);
        if (d < 0.9) out.push(`the barbell spot does not look at the rack (dot ${d.toFixed(2)})`);
    }
    for (const s of IDLE_SPOTS.filter((x)=>x.act === 'dumbbell')){
        const d = dotTo(s, GYM.dumbbells.x, GYM.dumbbells.z);
        if (d < 0.9) out.push(`a dumbbell spot does not look at the rack (dot ${d.toFixed(2)})`);
    }
    for (const d of DESKS){
        const seat = deskSeatWorld(d);
        const av = buildAvatar('backend');
        av.group.position.set(seat.x, 0, seat.z);
        av.group.rotation.y = faceToward(seat.x, seat.z, d.x, d.z);
        const a = {
            avatar: av,
            activity: 'typing',
            ease: 1,
            phase: 0.3,
            meetingTalking: false
        };
        for(let i = 0; i < 12; i++)animate(a, i * 0.1, 1 / 60);
        const look = bodyLook(av.group.rotation.y);
        const dx = d.x - seat.x;
        const dz = d.z - seat.z;
        const len = Math.hypot(dx, dz);
        const dot = (look.x * dx + look.z * dz) / len;
        if (dot < 0.9) out.push(`desk ${d.index}: a typing body does not face its desk (dot ${dot.toFixed(2)})`);
    }
    for (const [i, s] of pantryStools.entries()){
        if (s.x >= PANTRY.x - 0.3) {
            out.push(`pantry stool ${i} is not west of the counter (x=${s.x}, counter at ${PANTRY.x})`);
        }
        const look = bodyLook(s.face);
        if (look.x < 0.9) out.push(`pantry stool ${i} does not look east into the counter (look.x=${look.x.toFixed(2)})`);
    }
    return out;
}
