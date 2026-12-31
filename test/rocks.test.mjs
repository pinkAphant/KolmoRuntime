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

test("rock instances match fixed Rapier hulls and unload with the near tile", async t => {
    const vite = await createServer({
        configFile: false, optimizeDeps: { noDiscovery: true },
        server: { middlewareMode: true, hmr: false, watch: null },
    });
    t.after(() => vite.close());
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
    const field = wildField(1, 0), rock = new T.MeshLambertMaterial({ vertexColors: true });
    const render = distant => act(async () => {
        store = root.render(h(Suspense, { fallback: null }, h(Physics, { paused: true },
            h(Probe), h(IslandGrove), h(Badlands, { i: 1, j: 0, field, rock, distant }))));
    });
    await render(false);
    for (let i = 0; !physics && i < 100; i++) await act(() => new Promise(r => setTimeout(r, 15)));
    assert.ok(physics);
    const { world, rapier, colliderStates } = physics;
    const { scene } = store.getState();
    const colliders = name => Array.from(colliderStates.values()).filter(s => s.object.name === name).map(s => s.collider);
    world.step();
    for (const name of ["Roadside", "Boulder"]) {
        const instances = scene.getObjectByName(name);
        const hulls = colliders(name);
        assert.ok(instances.isInstancedMesh && instances.count > 0);
        assert.equal(hulls.length, instances.count);
        if (name === "Boulder") assert.equal(instances.count, forest.filter(f => f.kind === name).length);
        const visual = new T.Mesh(instances.geometry, instances.material);
        const dir = new T.Vector3(0.3, -1, 0.1).normalize();
        for (let i = 0; i < instances.count; i++) {
            instances.getMatrixAt(i, visual.matrixWorld);
            const center = new T.Vector3().setFromMatrixPosition(visual.matrixWorld);
            const hull = hulls.find(c => center.distanceTo(c.translation()) < 0.001);
            assert.ok(hull?.parent().isFixed() && !hull.isSensor());
            assert.equal(hull.shapeType(), rapier.ShapeType.ConvexPolyhedron);
            const origin = center.addScaledVector(dir, -4);
            const [hit] = new T.Raycaster(origin, dir).intersectObject(visual);
            const distance = hull.castRay(new rapier.Ray(origin, dir), 8, true);
            assert.ok(Math.abs(hit.distance - distance) < 0.001, name + " " + i);
        }
        // A falling body must make solver contact, even with no terrain mounted.
        const { x, y, z } = hulls[0].translation();
        const body = world.createRigidBody(rapier.RigidBodyDesc.dynamic().setTranslation(x, y + 3, z));
        const ball = world.createCollider(rapier.ColliderDesc.ball(0.2), body);
        let touched = false;
        for (let i = 0; i < 60 && !touched; i++) {
            world.step();
            world.contactPair(ball, hulls[0], m => { if (m.numSolverContacts()) touched = true; });
        }
        assert.ok(touched, name);
        world.removeRigidBody(body);
        t.diagnostic(`Checked ${hulls.length} ${name} hulls`);
    }
    const [formation] = colliders("Sandstone");
    assert.equal(formation.shapeType(), rapier.ShapeType.TriMesh);
    assert.equal(formation.indices().length, scene.getObjectByName("Sandstone").geometry.index.count);
    assert.equal(world.colliders.len(), forest.length + colliders("Roadside").length + 1);
    await render(true);
    assert.equal(world.colliders.len(), forest.length);
    assert.equal(scene.getObjectByName("Roadside"), undefined);
    assert.ok(scene.getObjectByName("Sandstone").isMesh);
});
