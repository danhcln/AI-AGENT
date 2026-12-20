// Chuyển từ Hermes Virtual Office (MIT) src/lib/office/bevel.ts @ 1d23350d7df734b551bea52167d02aeaf23158e2
// bằng scripts/port-engine.mjs (bỏ kiểu TypeScript, đổi import). Xem THIRD_PARTY_NOTICES.md.
import * as THREE from '../../vendor/three.module.js';
import { RoundedBoxGeometry } from '../../vendor/addons/geometries/RoundedBoxGeometry.js';
export function rbox(w, h, d, radius = 0.04) {
    const r = Math.min(radius, Math.min(w, h, d) / 2.1);
    return new RoundedBoxGeometry(w, h, d, 2, Math.max(0.005, r));
}
