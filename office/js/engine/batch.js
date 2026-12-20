// P4 (3D Dev): gộp mesh tĩnh để giảm lệnh vẽ. Mã riêng của dự án, không chép từ nguồn ngoài.
// Văn phòng dựng ra khoảng 2.900 mesh, gần như mỗi mesh một vật liệu riêng, nên mỗi khung có hơn 4.600 lệnh vẽ
// và máy nghẽn ở CPU. Sau khi dựng xong: (1) gom các vật liệu giống hệt nhau về một bản, (2) nối hình học của
// mọi mesh tĩnh cùng vật liệu và cùng cờ bóng thành một mesh. Vật thể có chuyển động, đổi hiển thị, đổi vật liệu
// hoặc được bấm chọn (danh sách `keep`, tên trong PICK_NAMES, userData.kind) giữ nguyên như cũ.
import * as THREE from '../../vendor/three.module.js';

const PICK_NAMES = new Set(['kanban-board', 'office-name-face', 'office-name-plate']);
const SKIP_KEYS = new Set(['uuid', 'id', 'name', 'version', 'userData', 'type', '_listeners', 'uniforms', 'defines']);

// Khóa so sánh vật liệu: mọi thuộc tính giá trị đơn, màu, kết cấu (theo uuid). Khác bất kỳ thứ gì thì không gộp.
// omitColor: bỏ màu chính khỏi khóa, để gộp các vật liệu chỉ khác màu (màu chuyển vào màu đỉnh).
export function materialKey(m, omitColor = false) {
  if (m.onBeforeCompile && m.onBeforeCompile.toString() !== THREE.Material.prototype.onBeforeCompile.toString()) return null;
  const parts = [m.type];
  for (const k of Object.keys(m).sort()) {
    if (SKIP_KEYS.has(k) || k.startsWith('_') || (omitColor && k === 'color')) continue;
    const v = m[k];
    if (v === null || v === undefined) parts.push(`${k}:-`);
    else if (typeof v === 'number' || typeof v === 'boolean' || typeof v === 'string') parts.push(`${k}:${v}`);
    else if (v.isColor) parts.push(`${k}:#${v.getHexString()}`);
    else if (v.isTexture) parts.push(`${k}:${v.uuid}`);
    else if (v.isVector2 || v.isVector3 || v.isEuler) parts.push(`${k}:${v.toArray().join(',')}`);
    else if (Array.isArray(v)) parts.push(`${k}:[${v.length ? 'x' : ''}]`);
    else if (typeof v === 'function') continue;
    else return null; // kiểu lạ: không đoán, giữ riêng
  }
  return parts.join('|');
}

function visibleChain(o, root) {
  for (let p = o; p && p !== root.parent; p = p.parent) if (!p.visible) return false;
  return true;
}

// Mesh có được gộp không. Bỏ qua mọi thứ đặc biệt để chắc chắn không đổi hình ảnh hay hành vi.
function mergeable(o, root, kept) {
  if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh) return false;
  if (kept.has(o) || PICK_NAMES.has(o.name) || o.userData?.kind) return false;
  if (o.children.length) return false; // có con (nhãn, đèn...) thì giữ nguyên cây
  if (Array.isArray(o.material) || !o.material || o.material.isShaderMaterial) return false;
  if (o.renderOrder !== 0 || o.layers.mask !== 1 || !o.frustumCulled) return false;
  if (o.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender) return false;
  const g = o.geometry;
  if (!g?.isBufferGeometry || !g.attributes.position) return false; // groups chỉ có nghĩa với mảng vật liệu, đã loại ở trên
  if (Object.keys(g.morphAttributes).length) return false;
  if (g.drawRange.start !== 0 || g.drawRange.count !== Infinity) return false;
  for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(name)) return false;
  if (g.attributes.position.isInterleavedBufferAttribute) return false;
  return visibleChain(o, root);
}

// colors: màu của từng mesh (gộp nhiều màu vào một vật liệu bằng màu đỉnh), hoặc null.
function mergeBucket(items, rootInv, colors = null) {
  let vCount = 0, iCount = 0;
  const hasUv = items.some((it) => it.geometry.attributes.uv);
  const hasColor = !!colors;
  for (const it of items) {
    const g = it.geometry;
    vCount += g.attributes.position.count;
    iCount += g.index ? g.index.count : g.attributes.position.count;
  }
  const pos = new Float32Array(vCount * 3), nor = new Float32Array(vCount * 3);
  const uv = hasUv ? new Float32Array(vCount * 2) : null;
  const col = hasColor ? new Float32Array(vCount * 3) : null;
  const index = vCount > 65535 ? new Uint32Array(iCount) : new Uint16Array(iCount);
  const m = new THREE.Matrix4(), nm = new THREE.Matrix3(), v = new THREE.Vector3();
  let vo = 0, io = 0;
  for (const [k, it] of items.entries()) {
    const g = it.geometry;
    const tint = colors?.[k];
    m.multiplyMatrices(rootInv, it.matrixWorld);
    nm.getNormalMatrix(m);
    const flip = m.determinant() < 0;
    const p = g.attributes.position, n = g.attributes.normal, t = g.attributes.uv, c = g.attributes.color;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m);
      pos[(vo + i) * 3] = v.x; pos[(vo + i) * 3 + 1] = v.y; pos[(vo + i) * 3 + 2] = v.z;
      if (n) { v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); nor[(vo + i) * 3] = v.x; nor[(vo + i) * 3 + 1] = v.y; nor[(vo + i) * 3 + 2] = v.z; }
      if (uv && t) { uv[(vo + i) * 2] = t.getX(i); uv[(vo + i) * 2 + 1] = t.getY(i); }
      if (col) { col[(vo + i) * 3] = tint.r; col[(vo + i) * 3 + 1] = tint.g; col[(vo + i) * 3 + 2] = tint.b; }
    }
    const count = g.index ? g.index.count : p.count;
    for (let i = 0; i < count; i += 3) {
      const a = g.index ? g.index.getX(i) : i, b = g.index ? g.index.getX(i + 1) : i + 1, d = g.index ? g.index.getX(i + 2) : i + 2;
      index[io++] = vo + a;
      index[io++] = vo + (flip ? d : b);
      index[io++] = vo + (flip ? b : d);
    }
    vo += p.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  if (uv) out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (col) out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.setIndex(new THREE.BufferAttribute(index, 1));
  // Mesh không có normal thì tính lại cho cả khối (hiếm, chỉ để không ra màu đen).
  if (items.some((it) => !it.geometry.attributes.normal)) out.computeVertexNormals();
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

// Gộp mesh tĩnh dưới `root`. `keep`: các vật thể (cả cây con) phải giữ nguyên. Trả số liệu trước/sau.
export function batchStatic(root, keep = []) {
  root.updateMatrixWorld(true);
  const kept = new Set();
  for (const k of keep) k?.traverse?.((o) => kept.add(o));
  // Vật liệu của vật thể giữ nguyên có thể bị đổi lúc chạy: không dùng làm bản chung cho mesh khác.
  const liveMats = new Set();
  root.traverse((o) => { if (o.isMesh && !mergeable(o, root, kept)) [].concat(o.material).forEach((m) => m && liveMats.add(m)); });

  const canon = new Map();
  const buckets = new Map();
  const items = [];
  root.traverse((o) => { if (mergeable(o, root, kept)) items.push(o); });
  for (const o of items) {
    let mat = o.material;
    if (!liveMats.has(mat)) {
      const key = materialKey(mat);
      if (key) { if (!canon.has(key)) canon.set(key, mat); mat = canon.get(key); }
    }
    // Vật liệu chung (không bị đổi lúc chạy) chỉ khác màu: cùng một thùng, màu đi vào thuộc tính màu đỉnh.
    const fold = !liveMats.has(mat) && !mat.vertexColors && mat.color?.isColor ? materialKey(mat, true) : null;
    // Cờ bóng không tách thùng: sau khi gộp, một mesh đổ bóng chỉ tốn một lệnh vẽ ở lượt bóng, nên vật nhỏ
    // (trước đây tắt bóng để bớt lệnh vẽ) đi chung khối với vật lớn và cũng đổ/nhận bóng.
    const bk = fold ?? mat.uuid;
    if (!buckets.has(bk)) buckets.set(bk, { mat, fold: !!fold, cast: false, receive: false, list: [], mats: [] });
    buckets.get(bk).cast ||= o.castShadow;
    buckets.get(bk).receive ||= o.receiveShadow;
    buckets.get(bk).list.push(o);
    buckets.get(bk).mats.push(mat);
  }

  const rootInv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const usedMats = new Set(liveMats), usedGeos = new Set();
  const oldMats = new Set(), oldGeos = new Set();
  let merged = 0;
  for (const b of buckets.values()) {
    if (b.list.length < 2 && b.list[0].material === b.mat) { usedMats.add(b.mat); usedGeos.add(b.list[0].geometry); continue; }
    let mat = b.mat, colors = null;
    if (b.fold && b.mats.some((x) => !x.color.equals(b.mat.color))) {
      colors = b.mats.map((x) => x.color);
      mat = b.mat.clone();
      mat.color.setRGB(1, 1, 1);
      mat.vertexColors = true;
    }
    b.mat = mat;
    const mesh = new THREE.Mesh(mergeBucket(b.list, rootInv, colors), mat);
    mesh.name = 'static-batch';
    mesh.castShadow = b.cast;
    mesh.receiveShadow = b.receive;
    mesh.matrixAutoUpdate = false;
    root.add(mesh);
    mesh.updateMatrixWorld(true);
    usedMats.add(b.mat);
    for (const o of b.list) { oldMats.add(o.material); oldGeos.add(o.geometry); o.removeFromParent(); merged++; }
  }
  // Giải phóng bộ nhớ GPU/CPU của hình học, vật liệu không còn mesh nào dùng (kết cấu dùng chung, không đụng).
  root.traverse((o) => { if (o.isMesh) { usedGeos.add(o.geometry); [].concat(o.material).forEach((m) => usedMats.add(m)); } });
  for (const g of oldGeos) if (!usedGeos.has(g)) g.dispose();
  for (const m of oldMats) if (!usedMats.has(m)) m.dispose();
  // Bỏ các nhóm rỗng còn lại: ít đối tượng hơn thì cập nhật ma trận mỗi khung nhanh hơn.
  const empty = [];
  root.traverse((o) => { if (o !== root && !o.isMesh && !o.isLight && !o.isCamera && !kept.has(o) && o.type === 'Group' && !o.children.length) empty.push(o); });
  for (let o of empty) {
    while (o && o !== root && !kept.has(o) && o.type === 'Group' && !o.children.length) { const p = o.parent; o.removeFromParent(); o = p; }
  }
  return { meshes: items.length, merged, batches: [...buckets.values()].length, materials: canon.size };
}

// Màn hình ở 38 bàn: cùng hình, cùng vật liệu, chỉ khác độ sáng (theo trạng thái agent ngồi bàn đó).
// Thay bằng một InstancedMesh; độ sáng từng màn hình đi qua thuộc tính `glow` (một lệnh vẽ thay cho 38).
export function instanceMonitors(root, monitors) {
  const list = monitors.map((m, deskIndex) => ({ m, deskIndex })).filter((x) => x.m?.isMesh);
  if (!list.length) return null;
  root.updateMatrixWorld(true);
  const first = list[0].m;
  const geometry = first.geometry.clone();
  const glow = new Float32Array(list.length);
  const glowAttr = new THREE.InstancedBufferAttribute(glow, 1);
  glowAttr.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('glow', glowAttr);
  const material = first.material.clone();
  material.emissiveIntensity = 1;
  material.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', 'attribute float glow;\nvarying float vGlow;\n#include <common>')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvGlow = glow;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', 'varying float vGlow;\n#include <common>')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance *= vGlow;');
  };
  material.customProgramCacheKey = () => 'office-monitor-glow';
  const mesh = new THREE.InstancedMesh(geometry, material, list.length);
  mesh.name = 'monitor-bank';
  mesh.userData = { kind: 'monitor-bank' };
  mesh.castShadow = first.castShadow;
  mesh.receiveShadow = first.receiveShadow;
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const m4 = new THREE.Matrix4();
  const slot = new Map();
  list.forEach(({ m, deskIndex }, i) => {
    mesh.setMatrixAt(i, m4.multiplyMatrices(inv, m.matrixWorld));
    glow[i] = m.material.emissiveIntensity;
    slot.set(deskIndex, i);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  for (const { m } of list) { m.removeFromParent(); m.geometry.dispose(); m.material.dispose(); }
  root.add(mesh);
  mesh.updateMatrixWorld(true);
  const desks = list.map((x) => x.deskIndex);
  return {
    mesh,
    has: (deskIndex) => slot.has(deskIndex),
    get: (deskIndex) => glow[slot.get(deskIndex)] ?? 0,
    set(deskIndex, value) {
      const i = slot.get(deskIndex);
      if (i === undefined || glow[i] === value) return;
      glow[i] = value;
      glowAttr.needsUpdate = true;
    },
    deskAt: (instanceId) => desks[instanceId]
  };
}
