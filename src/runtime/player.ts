import * as THREE from "three";
import { createStore } from "zustand/vanilla";
import { isLiveRapierBody } from "@khr3/r3f/assembly";
import type RAPIER from "@pinkaphant/rapier3d-simd-compat";
import type { EcctrlHandle } from "@pinkaphant/ecctrl";
import type { RefObject } from "react";
import type { KolmoVehicleHandle } from "../vehicleMount.tsx";
import type { KolmoAssetBundle } from "./bundle.ts";
import { DoorTransition } from "./doorTransition.ts";

export type KolmoControlMode = "foot" | "car" | "flight";
export type KolmoPerspectiveMode = "fps" | "tps";

export interface KolmoDriverKeys {
    forward: boolean;
    backward: boolean;
    leftward: boolean;
    rightward: boolean;
    jump: boolean;
    run: boolean;
    brake: boolean;
    interact: boolean;
    flip: boolean;
    toggleView: boolean;
    toggleLights: boolean;
    yawLeft: boolean;
    yawRight: boolean;
    descend: boolean;
}

const SEAT_SOCKET_KEYS = ["Socket_Seat_Driver", "Socket_DriverSeat", "driverSeat", "Hips_Driver", "IK_Hips_Driver"] as const;
const EXIT_SOCKET_KEYS = ["Socket_DriverExit", "driverExit"] as const;

function readTypedSocket(
    bundle: KolmoAssetBundle,
    keys: readonly string[],
): readonly [number, number, number] | null {
    for (let i = 0; i < keys.length; i++) {
        const key = keys[i]!;
        const pose = bundle.socketPoses?.[key];
        if (pose) return pose.position;
        const pos = bundle.sockets?.[key];
        if (pos) return pos;
    }
    return null;
}

export interface ResolvedVehicleSockets {
    readonly seatOffset: [number, number, number];
    readonly exitOffset: [number, number, number];
    readonly isFlight: boolean;
}

/** Offsets are relative to the chassis pivot, independent of Rapier mass properties. */
export function resolveVehicleSockets(bundle: KolmoAssetBundle): ResolvedVehicleSockets {
    const seat = readTypedSocket(bundle, SEAT_SOCKET_KEYS) ?? [0.37, -0.14, 0.2];
    const exit = readTypedSocket(bundle, EXIT_SOCKET_KEYS) ?? [1.8, 0.32, -0.65];
    // Boats use the ground vehicle controls.
    const isWatercraft = Boolean((bundle as { water?: unknown }).water || bundle.scene?.userData?.ecctrl?.water);
    const isFlight =
        !isWatercraft &&
        Boolean(
            bundle.flightTune ||
                (bundle as { heliTune?: unknown }).heliTune ||
                bundle.droneTune ||
                (bundle.wheels.length === 0 && bundle.propellers.length > 0),
        );
    return {
        seatOffset: [seat[0], seat[1], seat[2]],
        exitOffset: [exit[0], exit[1], exit[2]],
        isFlight,
    };
}

export interface GameVehicle extends ResolvedVehicleSockets {
    readonly id: string;
    readonly label: string;
    readonly bundle: KolmoAssetBundle;
    readonly chaseM: number;
    readonly defaultPiloted: boolean;
    readonly ref: RefObject<KolmoVehicleHandle | null>;
    headlightsOn: boolean;
}

export interface PilotSessionSnapshot {
    readonly mode: KolmoControlMode;
    readonly perspective: KolmoPerspectiveMode;
    readonly nearby: GameVehicle | null;
    readonly vehicle: GameVehicle | null;
    readonly armed: boolean;
    readonly hasWeapon: boolean;
}

interface WalkingSpawn {
    position: THREE.Vector3Tuple;
    quaternion: THREE.QuaternionTuple;
    linearVelocity: THREE.Vector3Tuple;
}

/** One per Game. Only discrete changes go through React. */
export class Player {
    readonly session = createStore<PilotSessionSnapshot>(() => ({
        mode: "foot", perspective: "fps", nearby: null, vehicle: null, armed: false, hasWeapon: false,
    }));
    readonly vehicles = new Set<GameVehicle>();
    door?: DoorTransition;
    walkingSpawn?: WalkingSpawn;
    private walkingView: KolmoPerspectiveMode = "fps";
    private controller: EcctrlHandle | KolmoVehicleHandle | null = null;

    get vehicle() {
        return this.session.getState().vehicle;
    }

    register(vehicle: GameVehicle) {
        this.vehicles.add(vehicle);
        return () => {
            this.vehicles.delete(vehicle);
            if (this.vehicle === vehicle) this.exit();
            if (this.session.getState().nearby === vehicle) this.session.setState({ nearby: null });
        };
    }

    // ecctrl merges commands. Reset both handles synchronously before handing over.
    bind(next: EcctrlHandle | KolmoVehicleHandle | null) {
        if (this.controller === next) return;
        this.controller?.resetMovement();
        next?.resetMovement();
        this.controller = next;
    }

    board(vehicle: GameVehicle, door?: DoorTransition) {
        if (this.vehicle || !vehicle.ref.current || !this.vehicles.has(vehicle)) return false;
        this.walkingView = this.session.getState().perspective;
        this.bind(vehicle.ref.current);
        this.door = door;
        if (door) vehicle.ref.current.setMovement({ brake: true });
        vehicle.ref.current.body.wakeUp();
        this.session.setState({
            vehicle, nearby: null, mode: vehicle.isFlight ? "flight" : "car", perspective: "tps",
        });
        return true;
    }

    exit() {
        const vehicle = this.vehicle;
        if (!vehicle) return;
        const handle = vehicle.ref.current;
        const body = handle?.body;
        this.bind(null);
        handle?.setMovement({ brake: true });
        this.door = undefined;
        this.walkingSpawn = undefined;
        if (body?.isValid()) {
            const rotation = new THREE.Quaternion().copy(body.rotation());
            const outside = new THREE.Vector3().fromArray(vehicle.exitOffset).applyQuaternion(rotation).add(body.translation());
            const velocity = body.velocityAtPoint(outside);
            this.walkingSpawn = {
                position: outside.toArray(), quaternion: rotation.toArray(),
                linearVelocity: [velocity.x, velocity.y, velocity.z],
            };
        }
        this.session.setState({ mode: "foot", vehicle: null, perspective: this.walkingView });
    }

    toggleView() {
        this.session.setState(({ perspective }) => ({ perspective: perspective === "fps" ? "tps" : "fps" }));
    }

    toggleWeapon() {
        if (!this.session.getState().hasWeapon) return;
        this.session.setState(({ armed }) => ({ armed: !armed }));
    }
}

export function setHeadlights(vehicle: GameVehicle, on: boolean) {
    vehicle.headlightsOn = on;
    for (const light of vehicle.ref.current?.headlights ?? []) light.visible = on;
}

const RECOVERY_ROLL_RATE = 14;

export function flipVehicleUpright(rapierWorld: RAPIER.World, vehicle: KolmoVehicleHandle): boolean {
    const body = vehicle?.body;
    if (!body || !isLiveRapierBody(rapierWorld, body) || !body.isDynamic()) return false;

    // One recovery request, one angular impulse. Rapier resolves the contacts and hinges.
    const rotation = new THREE.Quaternion().copy(body.rotation());
    const roof = new THREE.Vector3(0, 1, 0).applyQuaternion(rotation);
    const up = vehicle.upAxis;
    const spin = body.angvel();
    if (!up.lengthSq() || roof.dot(up) > 0.25 || Math.hypot(spin.x, spin.y, spin.z) > 1) return false;
    let grounded = false;
    for (let i = 0; i < body.numColliders() && !grounded; i++) {
        const collider = body.collider(i);
        rapierWorld.contactPairsWith(collider, other => {
            if (other.parent()?.isDynamic()) return;
            rapierWorld.contactPair(collider, other, manifold => {
                if (manifold.numSolverContacts() > 0) grounded = true;
            });
        });
    }
    if (!grounded) return false;
    const axis = roof.cross(up);
    // Near inversion, a small pitch error must not turn a roll into an end-over-end flip.
    if (axis.lengthSq() < 0.1) axis.set(0, 0, 1).applyQuaternion(rotation);
    axis.normalize();
    // J = I Δω in world coordinates, including off-diagonal inertia.
    const delta = RECOVERY_ROLL_RATE - axis.dot(spin);
    const { x, y, z } = axis.multiplyScalar(delta);
    const inertia = body.effectiveAngularInertia();
    body.applyTorqueImpulse({
        x: inertia.m11 * x + inertia.m12 * y + inertia.m13 * z,
        y: inertia.m21 * x + inertia.m22 * y + inertia.m23 * z,
        z: inertia.m31 * x + inertia.m32 * y + inertia.m33 * z,
    }, true);
    return true;
}
