import * as T from "three";
import { compileKhrScene, type KhrParsedCollider } from "@khr3/core";
import type { KhrParsedAsset } from "@khr3/r3f";
import { groundTerrainPose, type GroundingSpec, type Heightfield } from "@khr3/world";
import { highwayX, TILE } from "./route.ts";
import type { Point } from "./wildy.ts";

/** Each solid part references its own visible mesh in KHR_physics_rigid_bodies. */
export function sceneryAsset(parts: T.Mesh[], convexHull = true): KhrParsedAsset {
    const root = parts.length === 1 ? parts[0]! : new T.Group().add(...parts);
    return compileKhrScene(root, parts.map(node => ({ node, collider: { meshNode: node, convexHull } })));
}

function part(name: string, geometry: T.BufferGeometry, position: Point, size: Point, color = "#ffffff") {
    const mesh = new T.Mesh(geometry, new T.MeshStandardMaterial({ color, flatShading: true, roughness: 0.94 }));
    mesh.name = name;
    mesh.position.fromArray(position);
    mesh.scale.fromArray(size);
    return mesh;
}

type Variation = { color?: string; rotation?: Point };
type Instance = KhrParsedCollider & { color?: T.Color };

/** Ground the whole asset by its first part, then use each placed collider pose for instancing. */
function groundedAsset(field: Heightfield, parts: T.Mesh[], options: Partial<GroundingSpec> = {}) {
    const asset = sceneryAsset(parts);
    const base = new T.Box3().setFromObject(parts[0]!);
    const grounding = {
        baseRadius: Math.max(base.max.x, base.max.z),
        skirtDepth: -base.min.y,
        ...options,
    };
    const batches = asset.bodies[0]!.colliders.map(template => ({
        template, mesh: asset.nodes.get(template.index)!.source as T.Mesh, items: [] as Instance[],
    }));

    function poseAt(x: number, z: number, scale = 1, yaw = 0) {
        return groundTerrainPose(field, x, z, yaw, grounding, scale);
    }

    function add(x: number, z: number, scale = 1, yaw = 0, variations: Variation[] = []) {
        const pose = poseAt(x, z, scale, yaw);
        if (!pose) return null;
        const orientation = new T.Quaternion().fromArray(pose.quaternion);
        const origin = new T.Vector3().fromArray(pose.position);
        batches.forEach(({ template, items }, i) => {
            const position = template.position.clone().multiplyScalar(scale).applyQuaternion(orientation).add(origin);
            const quaternion = orientation.clone();
            const { rotation, color } = variations[i] ?? {};
            if (rotation) quaternion.multiply(new T.Quaternion().setFromEuler(new T.Euler(...rotation)));
            quaternion.multiply(template.quaternion);
            items.push({
                ...template, position, quaternion, scale: template.scale.clone().multiplyScalar(scale),
                color: color ? new T.Color(color) : undefined,
            });
        });
        return pose;
    }

    function addTo(group: T.Group) {
        for (const { mesh, items } of batches) {
            const instances = new T.InstancedMesh(mesh.geometry, mesh.material, items.length);
            instances.name = mesh.name;
            instances.castShadow = instances.receiveShadow = true;
            instances.raycast = () => {};
            const matrix = new T.Matrix4();
            items.forEach(({ position, quaternion, scale, color }, index) => {
                instances.setMatrixAt(index, matrix.compose(position, quaternion, scale));
                if (color) instances.setColorAt(index, color);
            });
            group.add(instances);
        }
        return batches.map(({ items }) => ({ asset, items }));
    }

    return { poseAt, add, addTo };
}

type SceneryBatch = Pick<ReturnType<typeof groundedAsset>, "addTo">;
export function finishScenery(group: T.Group, ...assets: SceneryBatch[]) {
    return { group, batches: assets.flatMap(asset => asset.addTo(group)) };
}

export function rockBatch(field: Heightfield, kind: "Boulder" | "Roadside") {
    const boulder = kind === "Boulder";
    const rock = part(kind, new T.DodecahedronGeometry(1), [0, boulder ? 0.36 : 0.11, 0],
        boulder ? [1.16, 1, 0.97] : [1, 0.63, 0.88]);
    const batch = groundedAsset(field, [rock], { baseRadius: Math.max(rock.scale.x, rock.scale.z), alignToNormal: 0.5 });
    function add(x: number, z: number, scale: number, color: string, [pitch, yaw, roll]: Point) {
        batch.add(x, z, scale, yaw, [{ color, rotation: [pitch, 0, roll] }]);
    }
    return { add, addTo: batch.addTo };
}

const post = () => new T.CylinderGeometry(0.5, 0.5, 1, 8);

export function pineBatch(field: Heightfield) {
    const crowns = [0, 1, 2].map(n => {
        const radius = 1.74 - n * 0.29;
        return part(`Pine crown ${n + 1}`, new T.ConeGeometry(1, 1, 8), [0, 2.65 + 1.17 * n, 0], [radius, 3.35, radius]);
    });
    const batch = groundedAsset(field, [
        part("Pine trunk", post(), [0, 1.6, 0], [0.45, 4, 0.45], "#674131"),
        ...crowns,
    ]);
    function add(x: number, z: number, scale: number, random: () => number) {
        const colors = random() < 0.5 ? ["#194c3b", "#27634b", "#498154"] : ["#355b38", "#4d753f", "#719651"];
        const foliage = colors.map((color): Variation => ({ color, rotation: [0, random(), 0] }));
        batch.add(x, z, scale, 0, [{}, ...foliage]);
    }
    return { add, addTo: batch.addTo };
}

export function cactusBatch(field: Heightfield) {
    return groundedAsset(field, [
        part("Cactus stem", post(), [0, 1, 0], [0.28, 2.3, 0.28], "#477151"),
        part("Cactus arm", post(), [0.42, 1.22, 0], [0.22, 1, 0.22], "#5c8050"),
        part("Cactus elbow", new T.BoxGeometry(), [0.21, 0.83, 0], [0.45, 0.2, 0.21], "#477151"),
    ]);
}

export function powerPoles(field: Heightfield, beam: (color: string, a: Point, b: Point, width: number) => void) {
    const arm = part("Power pole crossarm", new T.BoxGeometry(), [0, 5.93, 0], [2.12, 0.16, 0.16], "#624433");
    // The first shaft sits on the tile seam. Both tiles can sample its center.
    const batch = groundedAsset(field, [
        part("Power pole", post(), [0, 3.1, 0], [0.22, 6.65, 0.22], "#69412d"),
        arm,
    ], { baseRadius: 0 });
    const wireHeight = arm.position.y + arm.scale.y / 2;
    const end = field.originZ + TILE;
    let previous: Point | undefined;
    for (let z = field.originZ; z <= end; z += 32) {
        const x = highwayX(z) - 8;
        // The next tile owns the last pole. This tile only draws the span to it.
        const pose = z < end ? batch.add(x, z) : batch.poseAt(x, z);
        if (!pose) {
            previous = undefined;
            continue;
        }
        const y = pose.position[1] + wireHeight;
        if (previous) {
            const [px, py, pz] = previous;
            for (const side of [-0.82, 0.82]) {
                const mid: Point = [(px + x) / 2 + side, (py + y) / 2 - 0.82, (pz + z) / 2];
                beam("#382f29", [px + side, py, pz], mid, 0.048);
                beam("#382f29", mid, [x + side, y, z], 0.048);
            }
        }
        previous = [x, y, z];
    }
    return batch;
}
