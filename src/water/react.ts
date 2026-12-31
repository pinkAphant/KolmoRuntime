import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import type { TimeControlProps } from "@pinkaphant/ecctrl/time";
import { useRapier, type RapierRigidBody } from "@pinkaphant/react-three-rapier";
import { useCustomGravity } from "@pinkaphant/ecctrl/gravity";
import type { EcctrlVehicleHandle } from "@pinkaphant/ecctrl/vehicle";
import { isLiveRapierBody } from "@khr3/r3f/assembly";
import type { KolmoVehicleHandle } from "../vehicleMount.tsx";
import { BuoyancyController, submergedDiskFraction, type BuoyancyControllerOptions } from "@khr3/cad/hydro";
import { WaterSurfaceSample } from "@khr3/cad/hydro";
import type { GravityFn } from "@khr3/cad/hydro";

// Buoyancy acts over the upcoming solve, so use the same clamp and scale as TimeControl.
export const WaterStepContext = createContext<TimeControlProps>({});

function readValue(value: number | RefObject<number>) {
    return typeof value === "number" ? value : value.current;
}

/** The physics clock: water time as the sum of the `world.timestep` intervals taken. */
export interface PhysicsClock {
    time: number;
}

/** TimeControl publishes the solved interval, including zero while paused. */
export function usePhysicsClock(start = 0): PhysicsClock {
    const { world } = useRapier();
    const clock = useRef({ time: start });
    useFrame(() => {
        clock.current.time += world.timestep;
    });
    return clock.current;
}

export interface UseBuoyancyOptions extends Omit<BuoyancyControllerOptions, "time" | "gravity"> {
    /** Water time: a clock from `usePhysicsClock`, or a function that returns seconds. */
    clock: { readonly time: number } | (() => number);
    /**
     * `"world"` (default): the physics world's own gravity. `"custom"`: `ecctrl`'s `useCustomGravity` field.
     */
    gravity?: "world" | "custom" | GravityFn;
    /** Enable or disable buoyancy evaluation (`default: true`). */
    enabled?: boolean;
    /** Optional `EcctrlVehicleHandle` ref/getter to receive hull + per-propeller `setWaterState` immersion. */
    vehicle?: RefObject<EcctrlVehicleHandle | null> | (() => EcctrlVehicleHandle | null);
}

const _probe = new THREE.Vector3();
const _propWorldPos = new THREE.Vector3();
const _vehQuat = new THREE.Quaternion();
const _surfaceSample = new WaterSurfaceSample();

interface MutableWaterState {
    submergedFraction: number;
    nozzleSubmerged: number;
    nozzleSubmergedByName?: Record<string, number>;
}

const customGravity: GravityFn = (x, y, z, out) => {
    const g = useCustomGravity.getState().gravityField(_probe.set(x, y, z));
    out.x = g.x;
    out.y = g.y;
    out.z = g.z;
};

function toControllerOptions(options: UseBuoyancyOptions): BuoyancyControllerOptions {
    const { clock, gravity, enabled: _enabled, vehicle: _vehicle, ...rest } = options;
    return {
        ...rest,
        time: typeof clock === "function" ? clock : () => clock.time,
        gravity: gravity === "custom" ? customGravity : gravity,
    };
}

function syncVehicleWaterState(
    vh: EcctrlVehicleHandle,
    body: RapierRigidBody,
    submergedFraction: number,
    surface: BuoyancyControllerOptions["surface"],
    waterTime: number,
    nozzleMap: Record<string, number>,
    waterState: MutableWaterState,
): void {
    if (typeof vh.setWaterState !== "function") return;
    if (vh.propellersInfo.size === 0) {
        waterState.submergedFraction = submergedFraction;
        waterState.nozzleSubmerged = submergedFraction;
        waterState.nozzleSubmergedByName = undefined;
        vh.setWaterState(waterState);
        return;
    }

    const t = body.translation();
    const r = body.rotation();
    _vehQuat.set(r.x, r.y, r.z, r.w).normalize();

    const radii = (vh as Partial<KolmoVehicleHandle>).asset?.scene.userData.ecctrl?.diskRadiiM;
    let sumImmersion = 0;
    let count = 0;
    for (const [mapKey, propRef] of vh.propellersInfo.entries()) {
        const p = propRef.current;
        if (!p) continue;
        if (p.worldThrustPos && p.worldThrustPos.lengthSq() > 1e-12) {
            _propWorldPos.copy(p.worldThrustPos);
        } else {
            _propWorldPos.copy(p.thrustPos).applyQuaternion(_vehQuat);
            _propWorldPos.x += t.x;
            _propWorldPos.y += t.y;
            _propWorldPos.z += t.z;
        }
        let diskImmersion = submergedFraction;
        if (surface.sample(_propWorldPos.x, _propWorldPos.y, _propWorldPos.z, waterTime, _surfaceSample)) {
            const distAbove =
                _surfaceSample.nx * _propWorldPos.x +
                _surfaceSample.ny * _propWorldPos.y +
                _surfaceSample.nz * _propWorldPos.z -
                _surfaceSample.offset;
            const radius = radii?.[p.name || p.id || mapKey] ?? 0.25;
            const {nx,ny,nz} = _surfaceSample;
            const axis = p.worldThrustDir;
            const dot = nx * axis.x + ny * axis.y + nz * axis.z;
            diskImmersion = submergedDiskFraction(-distAbove, radius, Math.max(-1, Math.min(1, dot)));
        }
        const key = p.name || p.id || mapKey;
        nozzleMap[key] = diskImmersion;
        if (p.id && p.id !== key) nozzleMap[p.id] = diskImmersion;
        sumImmersion += diskImmersion;
        count += 1;
    }

    waterState.submergedFraction = submergedFraction;
    waterState.nozzleSubmerged = count > 0 ? sumImmersion / count : submergedFraction;
    waterState.nozzleSubmergedByName = nozzleMap;
    vh.setWaterState(waterState);
}

/**
 * Apply buoyancy for exactly one Rapier solve and release it afterward.
 */
export function useBuoyancy(
    bodyOrGetter: RefObject<RapierRigidBody | null> | (() => RapierRigidBody | null),
    options: UseBuoyancyOptions,
): BuoyancyController {
    const { world } = useRapier();
    const { paused, timeScale = 1, maxDelta = 1 / 30 } = useContext(WaterStepContext);
    const enabled = options.enabled ?? true;
    const config = useMemo(
        () => toControllerOptions(options),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [
            options.surface,
            options.clock,
            options.gravity,
            options.timeStep,
            options.fluidDensity,
            options.drag?.linear,
            options.drag?.quadratic,
            options.drag?.angular,
            options.slamming,
            options.addedMass,
            options.buoyancyDirection,
            options.implicit,
            options.cells?.sides,
            options.cells?.capRings,
            options.cells?.slices,
        ],
    );
    const ref = useRef<BuoyancyController | null>(null);
    const controller = (ref.current ??= new BuoyancyController(config));
    const heldBodyRef = useRef<RapierRigidBody | null>(null);
    const nozzleMapRef = useRef<Record<string, number>>({});
    const nozzleVehicleRef = useRef<EcctrlVehicleHandle | null>(null);
    const nozzlePropCountRef = useRef(-1);
    const waterStateRef = useRef<MutableWaterState>({
        submergedFraction: 0,
        nozzleSubmerged: 0,
        nozzleSubmergedByName: undefined,
    });

    useLayoutEffect(() => {
        controller.configure(config);
    }, [controller, config]);

    useFrame(() => {
        const prevBody = heldBodyRef.current;
        if (!prevBody) return;
        heldBodyRef.current = null;
        if (isLiveRapierBody(world, prevBody)) controller.afterStep(world, prevBody);
    });

    useEffect(() => {
        return () => {
            const prev = heldBodyRef.current;
            heldBodyRef.current = null;
            if (prev && isLiveRapierBody(world, prev)) {
                controller.solver?.release(prev);
            }
        };
    }, [world, controller]);

    // The only callback ahead of TimeControl. KHR3 sizes this force for the coming step and throws if the
    // step has any other length, so with timeStep="vary" it cannot use the last step's world.timestep.
    useFrame((_, delta) => {
        if (!enabled || paused) return;
        const dt = Math.min(delta, readValue(maxDelta)) * readValue(timeScale);
        if (!(dt > 0)) return;
        const body = typeof bodyOrGetter === "function" ? bodyOrGetter() : bodyOrGetter.current;
        if (!body || !isLiveRapierBody(world, body) || !body.isDynamic()) return;

        controller.beforeStep(world, body, dt);
        heldBodyRef.current = body;

        const vh =
            typeof options.vehicle === "function"
                ? options.vehicle()
                : options.vehicle?.current ?? null;
        if (vh) {
            if (nozzleVehicleRef.current !== vh || nozzlePropCountRef.current !== vh.propellersInfo.size) {
                nozzleMapRef.current = {};
                nozzleVehicleRef.current = vh;
                nozzlePropCountRef.current = vh.propellersInfo.size;
            }
            const tNow = typeof options.clock === "function" ? options.clock() : options.clock.time;
            syncVehicleWaterState(
                vh,
                body,
                controller.stats.submergedFraction,
                options.surface,
                tNow,
                nozzleMapRef.current,
                waterStateRef.current,
            );
        }
    }, { phase: "input" });

    return controller;
}
