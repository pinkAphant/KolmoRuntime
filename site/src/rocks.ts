import * as T from "three";
import { compileKhrScene, type KhrParsedCollider } from "@khr3/core";
import type { KhrParsedAsset } from "@khr3/r3f";
import { groundTerrainPose, type Heightfield } from "@khr3/world";
import type { Point } from "./wildy.ts";

/** Static KHR_physics_rigid_bodies asset. Its visible mesh is also its collision geometry. */
export function rockAsset(mesh: T.Mesh, convexHull: boolean) {
    const asset: KhrParsedAsset = compileKhrScene(mesh, [{ node: mesh, collider: { meshNode: mesh, convexHull } }]);
    return { asset, item: asset.bodies[0]!.colliders[0]! };
}

const rocks = {
    Boulder: { size: [1.16, 1, 0.97], lift: 0.36 },
    Roadside: { size: [1, 0.63, 0.88], lift: 0.11 },
} as const;

/** Compile once per batch. Place the parsed collider, then instance its mesh at the same pose. */
export function rockBatch(field: Heightfield, kind: keyof typeof rocks) {
    const { size, lift } = rocks[kind];
    const mesh = new T.Mesh(new T.DodecahedronGeometry(1),
        new T.MeshStandardMaterial({ flatShading: true, roughness: 0.94 }));
    mesh.name = kind;
    mesh.scale.fromArray(size);
    mesh.position.y = lift;
    const { asset, item: template } = rockAsset(mesh, true);
    const grounding = {
        baseRadius: Math.max(size[0], size[2]),
        skirtDepth: -new T.Box3().setFromObject(mesh).min.y,
        alignToNormal: 0.5,
    };
    const items: (KhrParsedCollider & { color: T.Color })[] = [];

    function add(x: number, z: number, scale: number, color: string, [pitch, yaw, roll]: Point) {
        const pose = groundTerrainPose(field, x, z, yaw, grounding, scale);
        if (!pose) return;
        const quaternion = new T.Quaternion().fromArray(pose.quaternion);
        const position = template.position.clone().multiplyScalar(scale).applyQuaternion(quaternion)
            .add(new T.Vector3().fromArray(pose.position));
        // Tumble around the rock's center, keeping its anchor on the terrain.
        quaternion.multiply(new T.Quaternion().setFromEuler(new T.Euler(pitch, 0, roll))).multiply(template.quaternion);
        items.push({ ...template, position, quaternion, scale: template.scale.clone().multiplyScalar(scale), color: new T.Color(color) });
    }

    function addTo(group: T.Group) {
        const instances = new T.InstancedMesh(mesh.geometry, mesh.material, items.length);
        instances.name = kind;
        instances.castShadow = instances.receiveShadow = true;
        instances.raycast = () => {};
        const matrix = new T.Matrix4();
        items.forEach(({ position, quaternion, scale, color }, index) => {
            instances.setMatrixAt(index, matrix.compose(position, quaternion, scale));
            instances.setColorAt(index, color);
        });
        group.add(instances);
        return { group, asset, items };
    }

    return { add, addTo };
}
