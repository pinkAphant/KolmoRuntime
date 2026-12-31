import assert from "node:assert/strict";
import { describe, it } from "node:test";
import * as THREE from "three";
import {
    createLaminatedGlassUniforms,
    decimateClusterMesh,
    ensureMeterTangentUv2,
    shatterGeometryIntoOctants,
    stampLaminatedGlassCrack,
} from "@pinkaphant/kolmo-runtime/shatter";

describe("Volumetric shatter", () => {
    it("shatters meshes into closed 3D volumetric octant shards and stamps analytic laminated-glass cracks", () => {
        const sphere = new THREE.SphereGeometry(0.5, 16, 12);
        const decimated = decimateClusterMesh(sphere, 0.08);
        assert.ok(decimated.getAttribute("position").count > 12);

        const shards = shatterGeometryIntoOctants(sphere, { decimateCellM: 0.05 });
        assert.equal(shards.length, 8, "Centered sphere should fracture into 8 volumetric octant shards");
        for (const shard of shards) {
            assert.ok(shard.hullVertices.length >= 12, "Shard convex hull needs >= 4 non-coplanar vertices");
            assert.ok(shard.volumeApproxM3 > 1e-4);
            shard.geometry.dispose();
        }
        decimated.dispose();
        sphere.dispose();

        const pane = new THREE.BoxGeometry(0.9, 0.55, 0.006);
        const uv2 = ensureMeterTangentUv2(pane);
        assert.equal(uv2.itemSize, 2);
        const uniforms = createLaminatedGlassUniforms();
        const slot = stampLaminatedGlassCrack(uniforms, 0.12, -0.05, 0.24, 0.9);
        assert.equal(slot, 0);
        assert.equal(uniforms.uCrackCount.value, 1);
        assert.ok(Math.abs(uniforms.uCracks.value[0].z - 0.24) < 1e-6);
        pane.dispose();
    });
});
