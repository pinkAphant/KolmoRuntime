import assert from "node:assert/strict";
import test from "node:test";
import { act, createElement as h, Suspense } from "react";
import { createRoot, extend } from "@react-three/fiber/legacy";
import { Physics, useRapier } from "@pinkaphant/react-three-rapier";
import * as T from "three";
import { createServer } from "vite";

globalThis.self ??= globalThis;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
extend(T);

async function loadSite(t) {
    const vite = await createServer({
        configFile: false, optimizeDeps: { noDiscovery: true },
        server: { middlewareMode: true, hmr: false, watch: null },
    });
    t.after(() => vite.close());
    return vite;
}

test("solid parts reference their own KHR mesh and the power line meets at the tile seam", async t => {
    const vite = await loadSite(t);
    const { pineBatch, cactusBatch, powerPoles } = await vite.ssrLoadModule("/site/src/sceneryAssets.ts");
    const { wildField } = await vite.ssrLoadModule("/site/src/wildy.ts");
    const field = wildField(0, 0), next = wildField(0, 1);
    const ends = [], starts = [];
    const poles = powerPoles(field, (_, a, b) => { if (b[2] === next.originZ) ends.push(b); });
    powerPoles(next, (_, a) => { if (a[2] === next.originZ) starts.push(a); });
    assert.equal(ends.length, 2);
    assert.deepEqual(starts, ends);

    for (const batch of [pineBatch(field), cactusBatch(field), poles]) {
        const group = new T.Group();
        const [{ asset }] = batch.addTo(group);
        const { nodes } = asset.parser.json;
        for (const mesh of group.children) {
            const i = nodes.findIndex(node => node.name === mesh.name);
            const { collider } = nodes[i].extensions.KHR_physics_rigid_bodies;
            assert.equal(collider.geometry.node, i);
            assert.equal(asset.nodes.get(i).source.geometry, mesh.geometry);
        }
    }
});

test("scenery parts match fixed Rapier hulls and unload with the near tile", async t => {
    const vite = await loadSite(t);
    const { IslandGrove, Badlands } = await vite.ssrLoadModule("/site/src/Scenery.tsx");
    const { wildField } = await vite.ssrLoadModule("/site/src/wildy.ts");
    const { forest } = await vite.ssrLoadModule("/site/src/landmarks.ts");
    // The grove also paints two sign textures.
    globalThis.document = { createElement: () => ({ getContext: () => ({ fillRect() {}, strokeRect() {}, fillText() {} }) }) };
    t.after(() => { delete globalThis.document; });
    const canvas = { width: 640, height: 480 };
    const gl = { domElement: canvas, render() {}, setPixelRatio() {}, setSize() {}, shadowMap: {} };
    const root = createRoot(canvas);
    t.after(() => act(() => root.unmount()));
    await root.configure({ gl, size: { ...canvas, left: 0, top: 0 }, dpr: 1, frameloop: "never" });

    let physics, store;
    function Probe() {
        physics = useRapier();
        return null;
    }
    const field = wildField(0, 0), rock = new T.MeshLambertMaterial({ vertexColors: true });
    const render = distant => act(async () => {
        store = root.render(h(Suspense, { fallback: null }, h(Physics, { paused: true },
            h(Probe), h(IslandGrove), h(Badlands, { i: 0, j: 0, field, rock, distant }))));
    });
    await render(false);
    for (let i = 0; !physics && i < 100; i++) await act(() => new Promise(r => setTimeout(r, 15)));
    assert.ok(physics);
    const { world, rapier, colliderStates } = physics;
    const { scene } = store.getState();
    const colliders = name => Array.from(colliderStates.values()).filter(s => s.object.name === name).map(s => s.collider);
    world.step();
    const pines = forest.filter(f => f.kind === "Pine").length;
    const grove = { "Pine trunk": pines, "Pine crown 1": pines, "Pine crown 2": pines, "Pine crown 3": pines,
        Boulder: forest.length - pines };
    const cacti = scene.getObjectByName("Cactus stem").count;
    const desert = { "Cactus stem": cacti, "Cactus arm": cacti, "Cactus elbow": cacti,
        "Power pole": 8, "Power pole crossarm": 8, Roadside: scene.getObjectByName("Roadside").count };
    const key = ({ x, y, z }) => [x, y, z].join(",");
    for (const [name, count] of Object.entries({ ...grove, ...desert })) {
        const instances = scene.getObjectByName(name);
        const hulls = colliders(name);
        assert.ok(instances.isInstancedMesh && instances.count > 0);
        assert.equal(hulls.length, instances.count);
        assert.equal(instances.count, count);
        const byCenter = new Map(hulls.map(hull => [key(hull.translation()), hull]));
        const visual = new T.Mesh(instances.geometry, instances.material);
        const dir = new T.Vector3(0.3, -1, 0.1).normalize();
        for (let i = 0; i < instances.count; i++) {
            instances.getMatrixAt(i, visual.matrixWorld);
            const center = new T.Vector3().setFromMatrixPosition(visual.matrixWorld);
            const hull = byCenter.get(key(center));
            assert.ok(hull?.parent().isFixed() && !hull.isSensor());
            assert.equal(hull.shapeType(), rapier.ShapeType.ConvexPolyhedron);
            const origin = center.addScaledVector(dir, -4);
            const [hit] = new T.Raycaster(origin, dir).intersectObject(visual);
            const distance = hull.castRay(new rapier.Ray(origin, dir), 8, true);
            assert.ok(Math.abs(hit.distance - distance) < 0.001, name + " " + i);
        }
        t.diagnostic(`Checked ${hulls.length} ${name} hulls`);
    }

    // Approach the stems below any branches, with no terrain to catch the ball.
    for (const name of ["Roadside", "Boulder", "Pine trunk", "Cactus stem", "Power pole"]) {
        const [target] = colliders(name);
        const { x, y, z } = target.translation();
        const matrix = new T.Matrix4();
        scene.getObjectByName(name).getMatrixAt(0, matrix);
        const height = new T.Vector3().setFromMatrixScale(matrix).y;
        const low = name === "Pine trunk" || name === "Cactus stem";
        const body = world.createRigidBody(rapier.RigidBodyDesc.dynamic().setGravityScale(0)
            .setTranslation(x, low ? y - height * 0.3 : y, z + 2.5).setLinvel(0, 0, -5));
        const ball = world.createCollider(rapier.ColliderDesc.ball(0.1), body);
        let touched = false;
        for (let i = 0; i < 60 && !touched; i++) {
            world.step();
            world.contactPair(ball, target, m => { if (m.numSolverContacts()) touched = true; });
        }
        assert.ok(touched, name);
        world.removeRigidBody(body);
    }
    const [formation] = colliders("Sandstone");
    assert.equal(formation.shapeType(), rapier.ShapeType.TriMesh);
    assert.equal(formation.indices().length, scene.getObjectByName("Sandstone").geometry.index.count);
    const total = counts => Object.values(counts).reduce((sum, count) => sum + count, 0);
    assert.equal(world.colliders.len(), total(grove) + total(desert) + 1);
    await render(true);
    assert.equal(world.colliders.len(), total(grove));
    for (const name of Object.keys(desert)) {
        assert.equal(scene.getObjectByName(name), undefined);
        assert.equal(colliders(name).length, 0);
    }
    assert.ok(scene.getObjectByName("Sandstone").isMesh);
});
