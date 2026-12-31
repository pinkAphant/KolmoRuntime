import {TimeControl} from "@pinkaphant/ecctrl/time";
import assert from "node:assert/strict";
import test from "node:test";
import { act, createElement as h, createRef, Suspense } from "react";
import * as THREE from "three";
import { createRoot, extend } from "@react-three/fiber/legacy";
import { Physics, RigidBody, CuboidCollider } from "@pinkaphant/react-three-rapier";
import { Vehicle, GameInput, usePilotDriver, PlayContext, Player, readKolmoBundle } from "@pinkaphant/kolmo-runtime";
import { readFileSync } from "node:fs";
import { disposeKhrBundle, loadKhrGlb } from "@khr3/core/bundle";

globalThis.self ??= globalThis;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
extend(THREE);

// Measure relative to the door, so suspension movement and door rotations cancel out.
function relativePosition(parent, child) {
    return new THREE.Vector3().copy(child.translation()).sub(parent.translation())
        .applyQuaternion(new THREE.Quaternion().copy(parent.rotation()).invert());
}

function Driver() {
    usePilotDriver();
    return null;
}

for (const name of ["sedan", "pickup"]) {
    for (const route of ["bundle", "bytes", "url"]) {
        test(`${name} ${route} drives individual and collective windows both ways`, async t => {
            const bytes = new Uint8Array(readFileSync(new URL("../site/public/models/" + name + ".glb", import.meta.url)));
            const bundle = readKolmoBundle(await loadKhrGlb(bytes));
            const expected = bundle.bodies.filter(b => b.nodeName.startsWith("window_"));
            assert.ok(expected.length >= 2);
            const source = route === "url" ? {src: URL.createObjectURL(new Blob([bytes]))} : route === "bytes" ? {bytes} : {bundle};
            if (source.src) t.after(() => URL.revokeObjectURL(source.src));
            globalThis.window = new EventTarget();
            globalThis.ProgressEvent ??= class extends Event {};
            const input = new GameInput();
            const unbind = input.bind(new EventTarget());
            const player = new Player();
            const play = { input, player, actorRef: createRef(), isSimulationActive: () => true };
            function tap(code, ctrlKey = false) {
                for (const type of ["keydown","keyup"]) window.dispatchEvent(Object.assign(new Event(type), { code, ctrlKey }));
            }
            const canvas = { width: 640, height: 480 };
            const gl = { domElement: canvas, render() {}, setPixelRatio() {}, setSize() {}, shadowMap: {} };
            const root = createRoot(canvas);
            t.after(async () => {
                await act(async () => root.unmount());
                unbind();
                delete globalThis.window;
                disposeKhrBundle(bundle);
            });
            await root.configure({ gl, size: { ...canvas, left: 0, top: 0 }, dpr: 1, frameloop: "never" });
            const vehicleRef = createRef();
            let store;
            const redraw = () => act(async () => {
                const floor = h(RigidBody, { type: "fixed", colliders: false },
                    h(CuboidCollider, { args: [60, 0.5, 60], position: [0, -0.5, 0] }));
                store = root.render(h(Suspense, { fallback: null },
                    h(Physics, { paused: true, timeStep: "vary" }, h(TimeControl), floor,
                        h(PlayContext.Provider, {value:play},
                            h(Driver),
                            h(Vehicle, { ...source, id:"test-car", position: [0, 1, 0], vehicleRef })))));
            });
            await redraw();
            for (let i = 0; !vehicleRef.current && i < 200; i++) await act(() => new Promise(r => setTimeout(r, 15)));
            const car = vehicleRef.current;
            assert.ok(car);
            const [vehicle] = player.vehicles;
            assert.equal(player.vehicles.size, 1);
            assert.equal(vehicle.ref.current, car);
            assert.deepEqual(car.windowNames.toSorted(), expected.map(b => b.nodeName).sort());
            assert.ok(player.board(vehicle));
            assert.equal(player.vehicle, vehicle);
            let clock = 0;
            async function advance(frames) {
                for (let i = 0; i < frames; i++) await act(async () => store.getState().advance(clock += 1000 / 60));
            }
            await advance(60);
            const panes = expected.map(({nodeName, joint}) => {
                const link = car.asset.joints.find(j => j.second.object.name === nodeName);
                assert.ok(link, nodeName);
                const live = link.ref.current;
                const position = () => relativePosition(live.body1(), live.body2());
                const start = position();
                const travel = joint.limits[1];
                assert.ok(travel > 0);
                const drop = () => start.y - position().y;
                return { nodeName, travel, drop };
            });
            function check(fraction, only) {
                for (const {nodeName, travel, drop} of panes) {
                    const requested = only && only !== nodeName ? 0 : fraction * travel;
                    assert.ok(Math.abs(drop() - requested) < .012, `${nodeName} dropped ${drop()} m, expected ${requested} m`);
                }
            }
            assert.throws(() => car.setWindowOpen(NaN), RangeError);
            assert.equal(car.setWindowOpen(1, "door_fl"), 0);
            assert.equal(car.setWindowOpen(.5, "window_fl"), 1);
            await advance(45);
            check(.5, "window_fl");
            tap("KeyJ", true);
            await advance(12);
            check(.5, "window_fl");
            tap("KeyJ");
            await advance(5);
            await redraw();
            await advance(55);
            check(1);
            const opened = panes.map(p => Math.round(1000*p.drop()));
            tap("KeyK");
            await advance(60);
            check(0);
            t.diagnostic(`open [${opened}] mm, returned [${panes.map(p => Math.round(1000*p.drop()))}] mm`);
        });
    }
}

