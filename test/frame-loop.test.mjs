import assert from "node:assert/strict";
import test from "node:test";
import { act, createElement as h, createRef, Suspense } from "react";
import { createRoot, extend, useFrame } from "@react-three/fiber/legacy";
import { CuboidCollider, Physics, RigidBody, useAfterPhysicsStep, useBeforePhysicsStep } from "@pinkaphant/react-three-rapier";
import { TimeControl } from "@pinkaphant/ecctrl/time";
import * as THREE from "three";
import { createFlatSurface } from "@pinkaphant/kolmo-runtime/water";
import { useBuoyancy, usePhysicsClock, WaterStepContext } from "@pinkaphant/kolmo-runtime/water/react";

globalThis.self ??= globalThis;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
extend(THREE);

test("runs one wet solve per active frame and releases its force before rendering", async t => {
    const canvas = { width: 640, height: 480 };
    const renderer = { domElement: canvas, render() {}, setPixelRatio() {}, setSize() {}, shadowMap: {} };
    const root = createRoot(canvas);
    t.after(() => act(() => root.unmount()));
    await root.configure({ gl: renderer, size: { ...canvas, left: 0, top: 0 }, dpr: 1, frameloop: "never" });

    const body = createRef();
    const scale = { current: 1 };
    const surface = createFlatSurface({ level: 0 });
    const trace = [];
    const solves = [];
    let clock;
    function Probe() {
        clock = usePhysicsClock();
        // A host-provided positive duration used to leak into zero-scale frames.
        useBuoyancy(body, { surface, clock, timeStep: 1 / 60 });
        useBeforePhysicsStep(() => trace.push("handoff"));
        useAfterPhysicsStep(world => {
            trace.push("solve");
            solves.push(world.timestep);
        });
        useFrame(() => {
            assert.equal(body.current.userForce().y, 0);
            trace.push("input");
        });
        useFrame(() => trace.push("pose"));
        useFrame(() => trace.push("camera"));
        useFrame(() => trace.push("pick"), { after: "update" });
        useFrame(() => trace.push("world"), { phase: "render", id: "test/world" });
        useFrame(() => trace.push("hud"), { phase: "render", after: "test/world" });
        return h(RigidBody, { ref: body, colliders: false }, h(CuboidCollider, { args: [0.5, 0.5, 0.5], density: 500 }));
    }
    let store;
    const draw = paused => act(async () => {
        store = root.render(h(Suspense, { fallback: null },
            h(Physics, { paused: true, timeStep: "vary" },
                h(TimeControl, { paused, timeScale: scale }),
                h(WaterStepContext.Provider, {value: {paused, timeScale: scale}}, h(Probe)))));
    });
    await draw(false);
    for (let i = 0; !body.current && i < 100; i++) await act(() => new Promise(r => setTimeout(r, 15)));
    assert.ok(body.current);

    let timestamp = 0;
    const frame = async expected => {
        trace.length = 0;
        await act(async () => store.getState().advance(timestamp += 1000 / 60));
        assert.deepEqual(trace, expected);
    };
    const active = ["handoff", "solve", "input", "pose", "camera", "pick", "world", "hud"];
    const inactive = active.slice(2);
    await frame(inactive); // The first manual frame establishes the clock.
    await frame(active);
    const unit = solves.at(-1);
    assert.ok(unit > 0);
    for (const multiplier of [0.5, 2]) {
        scale.current = multiplier;
        await frame(active);
        assert.ok(Math.abs(solves.at(-1) - unit * multiplier) < 1e-6);
    }
    const timeBeforePause = clock.time;
    scale.current = 0;
    await frame(inactive);
    scale.current = 1;
    await draw(true);
    await frame(inactive);
    assert.equal(clock.time, timeBeforePause);
    await draw(false);
    await frame(active);
    assert.equal(solves.length, 4);
    assert.equal(clock.time, solves.reduce((total, dt) => total + dt, 0));
    t.diagnostic(`solve intervals ${solves.map(dt => (dt * 1000).toFixed(2)).join(", ")} ms`);
    t.diagnostic(active.join(" → "));
});
