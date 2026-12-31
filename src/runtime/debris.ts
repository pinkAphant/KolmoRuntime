import * as THREE from "three";

export interface DebrisTierDefinition {
    readonly tier: number;
    readonly label: string;
    readonly radiusM: number;
    readonly massKg: number;
    readonly color: string;
    readonly detail?: number;
    readonly irregularity?: number;
    readonly restitution?: number;
    readonly friction?: number;
}

export interface DebrisPolyhedronData {
    readonly geometry: THREE.BufferGeometry;
    readonly hullVertices: Float32Array;
    readonly boundingRadiusM: number;
}

export function extractConvexHullVertices(geo: THREE.BufferGeometry, quantizeScale = 2000): Float32Array {
    const pos = geo.getAttribute("position");
    if (!pos) return new Float32Array(0);
    const unique: number[] = [];
    const seen = new Set<string>();
    for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        const k = `${Math.round(x * quantizeScale)},${Math.round(y * quantizeScale)},${Math.round(z * quantizeScale)}`;
        if (!seen.has(k)) {
            seen.add(k);
            unique.push(x, y, z);
        }
    }
    return new Float32Array(unique);
}

function hashSeedUnit(seed: number, salt: number): number {
    let h = ((seed | 0) ^ Math.imul(salt | 0, 0x9e3779b1)) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function hashVertexSeed(x: number, y: number, z: number, seed: number): number {
    const qx = Math.round(x * 4096);
    const qy = Math.round(y * 4096);
    const qz = Math.round(z * 4096);
    let h = (seed | 0) ^ Math.imul(qx, 374761393) ^ Math.imul(qy, 668265263) ^ Math.imul(qz, 2147483647);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

const _polyVert = new THREE.Vector3();
const _polyDir = new THREE.Vector3();

/**
 * Builds a deterministic, faceted geological boulder / polyhedron geometry in `[1, 1, 1]` SI meters
 * using smooth multi-lobe harmonic facet relief + gentle oblate seating (zero per-vertex heap allocations)
 * alongside deduplicated `Float32Array` convex-hull vertices for Rapier `<ConvexHullCollider>`.
 */
export function buildDebrisGeometry(
    tierDef: DebrisTierDefinition,
    seed = tierDef.tier * 977 + 13,
): DebrisPolyhedronData {
    const detail = Math.max(0, Math.min(2, tierDef.detail ?? 1));
    const irreg = Math.max(0, Math.min(0.32, tierDef.irregularity ?? 0.12));
    const geo = new THREE.IcosahedronGeometry(tierDef.radiusM, detail);
    const pos = geo.getAttribute("position");
    const uniqueVerts: number[] = [];
    const seen = new Set<string>();
    let maxR = 0;

    const p1 = hashSeedUnit(seed, 1) * Math.PI * 2;
    const p2 = hashSeedUnit(seed, 2) * Math.PI * 2;
    const p3 = hashSeedUnit(seed, 3) * Math.PI * 2;
    const ax = 0.94 + hashSeedUnit(seed, 4) * 0.14;
    const ay = 0.86 + hashSeedUnit(seed, 5) * 0.10;
    const az = 0.94 + hashSeedUnit(seed, 6) * 0.14;

    for (let i = 0; i < pos.count; i++) {
        _polyVert.fromBufferAttribute(pos, i);
        _polyDir.copy(_polyVert);
        const len = _polyDir.length();
        if (len > 1e-8) _polyDir.multiplyScalar(1 / len);
        else _polyDir.set(0, 1, 0);

        // Coherent geological facet relief + subtle micro-facet variation (no spiky sea-urchin inversions)
        const lobe =
            0.55 * Math.sin(_polyDir.x * 2.4 + _polyDir.z * 1.9 + p1) +
            0.30 * Math.cos(_polyDir.y * 2.7 - _polyDir.x * 1.7 + p2) +
            0.15 * Math.sin((_polyDir.z - _polyDir.y) * 3.3 + p3);
        const micro = (hashVertexSeed(_polyDir.x, _polyDir.y, _polyDir.z, seed) * 2 - 1) * 0.28;
        const radialScale = 1 + (lobe * 0.72 + micro) * irreg;
        // Slight basal flattening on lower hemisphere so resting boulders sit naturally on terrain
        const baseFlatten = _polyDir.y < -0.45 ? 1 - (-0.45 - _polyDir.y) * 0.18 : 1;

        const vx = _polyDir.x * tierDef.radiusM * radialScale * ax;
        const vy = _polyDir.y * tierDef.radiusM * radialScale * ay * baseFlatten;
        const vz = _polyDir.z * tierDef.radiusM * radialScale * az;
        pos.setXYZ(i, vx, vy, vz);

        const r = Math.hypot(vx, vy, vz);
        if (r > maxR) maxR = r;
        const key = `${Math.round(vx * 10000)},${Math.round(vy * 10000)},${Math.round(vz * 10000)}`;
        if (!seen.has(key)) {
            seen.add(key);
            uniqueVerts.push(vx, vy, vz);
        }
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    geo.computeBoundingBox();
    geo.computeBoundingSphere();

    return {
        geometry: geo,
        hullVertices: new Float32Array(uniqueVerts),
        boundingRadiusM: maxR > 0 ? maxR : tierDef.radiusM,
    };
}
