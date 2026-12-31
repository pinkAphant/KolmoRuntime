import { useFrame } from "@react-three/fiber";
import { useLayoutEffect, useRef } from "react";
import { useRapier } from "@pinkaphant/react-three-rapier";
import { Quaternion } from "three";
import type { MovementInput } from "@pinkaphant/ecctrl";
import type { VehicleInput } from "@pinkaphant/ecctrl/vehicle";
import { usePlay, type PlayContextValue } from "../playContext.ts";
import { DoorTransition } from "./doorTransition.ts";
import { flipVehicleUpright, setHeadlights, type GameVehicle, type KolmoDriverKeys } from "./player.ts";
import {
    createGamepadSnapshot,
    isGamepadButtonDown,
    pollStandardGamepad,
    useJoystickStore,
    type StandardGamepadSnapshot,
} from "@pinkaphant/ecctrl/input";

export interface PilotStick2D {
    readonly x: number;
    readonly y: number;
}

export interface PilotInputSources {
    keys?: Partial<KolmoDriverKeys>;
    gamepad?: Partial<StandardGamepadSnapshot> | null;
    joystickL?: PilotStick2D | null;
    joystickR?: PilotStick2D | null;
}

function pressed(keys: Partial<KolmoDriverKeys> | undefined, name: keyof KolmoDriverKeys): boolean {
    return keys?.[name] === true;
}

function brakePressed({ keys, gamepad }: PilotInputSources): boolean {
    return pressed(keys, "brake") || (!!gamepad && isGamepadButtonDown(gamepad as StandardGamepadSnapshot, "B"));
}

function readStick(
    stick: PilotStick2D | null | undefined,
    gpStick: PilotStick2D | undefined,
): PilotStick2D | undefined {
    if (gpStick && (gpStick.x !== 0 || gpStick.y !== 0)) return gpStick;
    if (stick && (stick.x !== 0 || stick.y !== 0)) return stick;
    return undefined;
}

/** Maps keyboard, touch sticks, and gamepad state onto one ecctrl vehicle input object. */
export function buildCarVehicleInput(sources: PilotInputSources, out: VehicleInput = {}): VehicleInput {
    const throttle = sources.gamepad?.throttle;
    const trigger = typeof throttle === "number" && Math.abs(throttle) > 1e-4 ? throttle : undefined;
    const leftStick = readStick(sources.joystickL, sources.gamepad?.leftStick);
    out.forward = pressed(sources.keys, "forward");
    out.backward = pressed(sources.keys, "backward");
    out.steerLeft = pressed(sources.keys, "leftward");
    out.steerRight = pressed(sources.keys, "rightward");
    out.brake = brakePressed(sources);
    out.boost =
        pressed(sources.keys, "run") ||
        (sources.gamepad ? isGamepadButtonDown(sources.gamepad as StandardGamepadSnapshot, "X") : false);
    out.yawLeft = pressed(sources.keys, "yawLeft");
    out.yawRight = pressed(sources.keys, "yawRight");
    out.throttleUp = pressed(sources.keys, "jump");
    out.throttleDown = pressed(sources.keys, "descend");
    // ecctrl merges input. Explicitly release the axes owned by flight on a mode change.
    out.pitchForward = out.pitchBackward = out.rollLeft = out.rollRight = false;
    const stickX = leftStick?.x ?? 0;
    const stickY = trigger !== undefined ? trigger : (leftStick?.y ?? 0);
    out.joystickL ??= { x: 0, y: 0 };
    out.joystickL.x = stickX;
    out.joystickL.y = stickY;
    if (out.joystickR) {
        out.joystickR.x = 0;
        out.joystickR.y = 0;
    }
    return out;
}

export function buildFlightVehicleInput(sources: PilotInputSources, out: VehicleInput = {}): VehicleInput {
    buildCarVehicleInput(sources, out);
    out.pitchForward = pressed(sources.keys, "forward");
    out.pitchBackward = pressed(sources.keys, "backward");
    out.rollLeft = pressed(sources.keys, "leftward");
    out.rollRight = pressed(sources.keys, "rightward");
    const rightStick = readStick(sources.joystickR, sources.gamepad?.rightStick);
    if (rightStick) {
        out.joystickR ??= { x: 0, y: 0 };
        out.joystickR.x = rightStick.x;
        out.joystickR.y = rightStick.y;
    }
    return out;
}

export function buildFootMovementInput(
    sources: PilotInputSources,
    foot: MovementInput = {},
    canRun = true,
): MovementInput {
    const { keys, gamepad } = sources;
    const analog = readStick(sources.joystickL, gamepad?.leftStick);
    foot.joystick ??= { x: 0, y: 0 };
    foot.forward = !!keys?.forward;
    foot.backward = !!keys?.backward;
    foot.leftward = !!keys?.leftward;
    foot.rightward = !!keys?.rightward;
    foot.jump = !!keys?.jump || (!!gamepad && isGamepadButtonDown(gamepad as StandardGamepadSnapshot, "A"));
    foot.run =
        canRun &&
        (!!keys?.run || (!!gamepad && isGamepadButtonDown(gamepad as StandardGamepadSnapshot, "LS")));
    foot.joystick.x = analog?.x ?? 0;
    foot.joystick.y = analog?.y ?? 0;
    return foot;
}

function nearestVehicle({ player, actorRef }: PlayContextValue) {
    const here = actorRef.current?.body?.translation();
    let nearest: GameVehicle | null = null;
    let distance = 3.6;
    if (!here) return null;
    for (const vehicle of player.vehicles) {
        const body = vehicle.ref.current?.body;
        if (!body?.isValid()) continue;
        const p = body.translation();
        const d = Math.hypot(p.x - here.x, p.y - here.y, p.z - here.z);
        if (d < distance) {
            nearest = vehicle;
            distance = d;
        }
    }
    return nearest;
}

function transition(vehicle: GameVehicle, direction: "enter" | "exit") {
    const { sockets } = vehicle.bundle;
    return new DoorTransition(direction, vehicle.exitOffset, vehicle.seatOffset,
        sockets.Socket_Handle_FL ?? sockets.IK_DoorHandle_FL, sockets.Socket_Step_FL);
}

function changeSeat({ player, actorRef }: PlayContextValue, nearby: GameVehicle | null) {
    const current = player.vehicle;
    if (current) {
        player.bind(null);
        current.ref.current?.setMovement({ brake: true });
        player.door = transition(current, "exit");
        return;
    }
    const actor = actorRef.current?.body;
    const car = nearby?.ref.current?.body;
    if (!nearby || !actor || !car) return;
    const door = transition(nearby, "enter");
    const inv = new Quaternion().copy(car.rotation()).invert();
    door.outside.copy(actor.translation()).sub(car.translation()).applyQuaternion(inv);
    door.facing.copy(actor.rotation()).premultiply(inv);
    player.board(nearby, door);
}

/** Runs after TimeControl and before the ecctrl controllers in the same frame. */
export function usePilotDriver() {
    const play = usePlay();
    const { player, input, paused, actorRef } = play;
    const { world } = useRapier();
    const held = useRef({ interact: false, flip: false, view: false, lights: false });
    const sources = useRef<PilotInputSources>({});
    const footInput = useRef<MovementInput>({ joystick: { x: 0, y: 0 } });
    const vehicleInput = useRef<VehicleInput>({ joystickL: { x: 0, y: 0 }, joystickR: { x: 0, y: 0 } });
    const pad = useRef<StandardGamepadSnapshot | null>(null);
    const windowRequest = useRef<{ vehicle: GameVehicle; fraction: 0 | 1; expires: number } | null>(null);
    const started = useRef(false);

    useLayoutEffect(() => {
        if (paused) player.bind(null);
        return () => player.bind(null);
    }, [player, paused]);

    useFrame(() => {
        if (!play.isSimulationActive()) {
            input.discardCommands();
            player.bind(null);
            windowRequest.current = null;
            held.current.interact = held.current.flip = held.current.view = held.current.lights = false;
            return;
        }
        if (!started.current && actorRef.current) {
            for (const car of player.vehicles) {
                if (car.defaultPiloted && player.board(car)) {
                    started.current = true;
                    break;
                }
            }
        }
        const keys = input.readKeys();
        const interact = input.consumeTap("interact") || (keys.interact && !held.current.interact);
        const flip = input.consumeTap("flip") || (keys.flip && !held.current.flip);
        const view = input.consumeTap("view") || (keys.toggleView && !held.current.view);
        const lights = input.consumeTap("lights") || (keys.toggleLights && !held.current.lights);
        const weapon = input.consumeTap("weapon");
        const windows = input.consumeWindowTarget();
        held.current.interact = keys.interact;
        held.current.flip = keys.flip;
        held.current.view = keys.toggleView;
        held.current.lights = keys.toggleLights;

        const car = player.vehicle;
        const handle = car?.ref.current;
        if (car && !handle?.body?.isValid()) {
            player.exit();
            return;
        }
        if (player.door && handle) {
            const door = player.door;
            door.advance(world.timestep);
            handle.setDriverDoor(door.target, door.done);
            if (door.done) {
                if (door.direction === "exit") player.exit();
                else player.door = undefined;
            }
            return;
        }
        const nearby = car ? null : nearestVehicle(play);
        if (nearby !== player.session.getState().nearby) player.session.setState({ nearby });
        if (interact && (car || nearby)) {
            started.current = true;
            windowRequest.current = null;
            changeSeat(play, nearby);
            return;
        }

        if (view) player.toggleView();
        if (weapon && !car) player.toggleWeapon();
        if (car && handle) {
            if (flip) flipVehicleUpright(world, handle);
            if (lights) setHeadlights(car, !car.headlightsOn);
            if (windows !== undefined) windowRequest.current = { vehicle: car, fraction: windows, expires: performance.now() + 500 };
            const request = windowRequest.current;
            if (request && (request.vehicle !== car || performance.now() >= request.expires ||
                handle.setWindowOpen(request.fraction) > 0 || !handle.hasPendingWindowBinding?.())) {
                windowRequest.current = null;
            }
        }

        const local = input.hasDevices;
        const sticks = useJoystickStore.getState().joysticks;
        const left = sticks.left ?? sticks.default;
        const gp = local && typeof navigator !== "undefined" && typeof navigator.getGamepads === "function"
            ? pollStandardGamepad(pad.current ??= createGamepadSnapshot()) : null;
        const sample = sources.current;
        sample.keys = keys;
        sample.gamepad = gp?.connected ? gp : null;
        sample.joystickL = local ? (left?.active ? left : input.touchAxes) : null;
        sample.joystickR = local && sticks.right?.active ? sticks.right : null;

        player.bind(handle ?? actorRef.current);
        if (handle && car) {
            handle.setMovement(car.isFlight
                ? buildFlightVehicleInput(sample, vehicleInput.current)
                : buildCarVehicleInput(sample, vehicleInput.current));
        } else {
            actorRef.current?.setMovement(buildFootMovementInput(sample, footInput.current));
        }
    });
}
