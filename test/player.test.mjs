import assert from "node:assert/strict";
import test from "node:test";
import { Player, buildCarVehicleInput, buildFlightVehicleInput, buildFootMovementInput } from "@pinkaphant/kolmo-runtime";

test("one player switches handles, parks the car and restores the walking view", () => {
    const player = new Player();
    const events = [];
    const actor = { resetMovement: () => events.push("actor reset") };
    const car = {
        resetMovement: () => events.push("car reset"),
        setMovement: command => events.push(command),
        body: {
            isValid: () => true,
            wakeUp: () => events.push("wake"),
            translation: () => ({ x: 3, y: 1, z: 4 }),
            rotation: () => ({ x: 0, y: 1, z: 0, w: 0 }),
            velocityAtPoint: location => {
                assert.deepEqual(location.toArray(), [1, 1, 4]);
                return { x: 0, y: 0, z: -5 };
            },
        },
    };
    const sedan = { ref: { current: car }, exitOffset: [2, 0, 0] };
    assert.equal(player.board(sedan), false);
    const unregister = player.register(sedan);
    player.bind(actor);
    player.toggleView();
    assert.ok(player.board(sedan));
    assert.equal(player.board(sedan), false);
    assert.equal(player.session.getState().mode, "car");
    player.toggleView();
    for (let i = 0; i < 60; i++) player.bind(car);
    assert.deepEqual(events, ["actor reset", "actor reset", "car reset", "wake"]);
    player.exit();
    assert.equal(player.session.getState().mode, "foot");
    assert.equal(player.session.getState().perspective, "tps");
    assert.deepEqual(player.walkingSpawn.position, [1, 1, 4]);
    assert.deepEqual(player.walkingSpawn.linearVelocity, [0, 0, -5]);
    assert.deepEqual(events.slice(-2), ["car reset", { brake: true }]);

    assert.ok(player.board(sedan));
    sedan.ref.current = null;
    unregister();
    assert.equal(player.vehicle, null);
    assert.equal(player.vehicles.size, 0);
    assert.equal(player.walkingSpawn, undefined);
});

test("reusing command objects releases keys and analog axes on the next sample", () => {
    const pressed = {
        keys: { forward: true, jump: true, run: true, leftward: true },
        joystickL: { x: -1, y: 0.5 },
        joystickR: { x: 0.5, y: 1 },
    };
    const foot = buildFootMovementInput(pressed);
    assert.equal(foot.run, true);
    const joystick = foot.joystick;
    assert.equal(buildFootMovementInput({}, foot), foot);
    assert.equal(foot.joystick, joystick);
    assert.deepEqual(foot, buildFootMovementInput({}));

    const vehicle = buildFlightVehicleInput(pressed);
    assert.equal(vehicle.pitchForward, true);
    assert.equal(vehicle.rollLeft, true);
    const right = vehicle.joystickR;
    assert.equal(buildCarVehicleInput({}, vehicle), vehicle);
    assert.equal(vehicle.joystickR, right);
    assert.deepEqual(vehicle, { ...buildCarVehicleInput({}), joystickR: { x: 0, y: 0 } });
});
