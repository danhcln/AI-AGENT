// Chuyển từ Hermes Virtual Office (MIT) src/lib/office/lights.ts @ 1d23350d7df734b551bea52167d02aeaf23158e2
// bằng scripts/port-engine.mjs (bỏ kiểu TypeScript, đổi import). Xem THIRD_PARTY_NOTICES.md.
import * as THREE from '../../vendor/three.module.js';
export function setupLights(scene, hour, warmPoints = []) {
    const night = hour >= 18 || hour < 6;
    const sun = new THREE.DirectionalLight(night ? 0xc9d8ee : 0xfff2df, night ? 1.1 : 2.2);
    sun.position.set(18, 26, 12);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.radius = 4;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.02;
    const cam = sun.shadow.camera;
    cam.left = -34;
    cam.right = 34;
    cam.top = 34;
    cam.bottom = -34;
    cam.near = 1;
    cam.far = 90;
    cam.updateProjectionMatrix();
    scene.add(sun);
    const sky = new THREE.HemisphereLight(0xbfd4e6, 0x8a7a5f, night ? 0.5 : 0.9);
    scene.add(sky);
    const warm = warmPoints.map((p)=>{
        const l = new THREE.PointLight(0xffc98a, night ? 30 : 8, 12, 2);
        l.position.set(p.x, p.y, p.z);
        scene.add(l);
        return l;
    });
    return {
        sun,
        sky,
        warm
    };
}
