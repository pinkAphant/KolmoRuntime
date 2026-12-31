import React, { useCallback, useContext, useImperativeHandle, useLayoutEffect, useMemo, useRef, type Ref } from "react";
import * as THREE from "three";
import { type RapierRigidBody } from "@pinkaphant/react-three-rapier";
import type { ImpulseJoint } from "@pinkaphant/rapier3d-simd-compat";
import type { KolmoAssetBundle } from "./runtime/bundle.ts";
import { makeHeadlight } from "./runtime/headlight.ts";
import { PlayContext, assignHandle, usePlayBuoyancy } from "./playContext.ts";
import { readScene } from "@khr3/r3f";
import { createKhrGltfPlugin, KHR_BUNDLE_USERDATA_KEY } from "@khr3/core/bundle";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { useKhrGltf } from "./runtime/useKhrGlb.ts";
import { readKolmoBundle } from "./runtime/vehicleGlb.ts";
import {
    BundleVehicle,
    parseVehicleGltf,
    MountedVehicle,
    type KolmoVehicleHandle,
    type VehicleMountProps,
    type VehicleSeat,
} from "./vehicleMount.tsx";
import { resolveVehicleSockets, setHeadlights, type GameVehicle } from "./runtime/player.ts";

export { contactImpulseNs } from "./impact.ts";

export const VEHICLE_SPAWN_DAMAGE_GRACE_S = 1.15;

export function vehicleDamageGraceOpen(ageS: number, graceS: number): boolean {
    return !(graceS > 0) || ageS >= graceS;
}

export function ensureVehicleHeadlights(bundle: KolmoAssetBundle): THREE.SpotLight[] {
    const existing: THREE.SpotLight[] = [];
    bundle.scene.traverse((node) => {
        if (!(node instanceof THREE.SpotLight)) return;
        if (!node.userData.kolmoHeadlight && !/headlight|headlamp/i.test(node.name)) return;
        // SpotLight.copy clones target separately even when it is already a child.
        // Rebind the mounted child without changing its aim in world coordinates.
        if (!node.target.parent) {
            const child = node.children.find((c) => c.name === node.target.name && c.position.z === -1);
            if (child) node.target = child;
            else {
                node.target.position.set(0, 0, -1);
                node.add(node.target);
            }
        }
        existing.push(node);
    });
    if (existing.length) return existing;

    const socketL =
        bundle.socketPoses?.Socket_Headlight_L?.position ??
        bundle.socketPoses?.Socket_Headlight_FL?.position ??
        bundle.sockets?.Socket_Headlight_L ??
        bundle.sockets?.Socket_Headlight_FL ??
        bundle.sockets?.Headlight_FL ??
        bundle.sockets?.Headlight_L;
    const socketR =
        bundle.socketPoses?.Socket_Headlight_R?.position ??
        bundle.socketPoses?.Socket_Headlight_FR?.position ??
        bundle.sockets?.Socket_Headlight_R ??
        bundle.sockets?.Socket_Headlight_FR ??
        bundle.sockets?.Headlight_FR ??
        bundle.sockets?.Headlight_R;

    // Only add lights at authored sockets. Work lights and unrelated spots stay independent.
    for (const [side, socket] of [["L", socketL], ["R", socketR]] as const) {
        if (!socket) continue;
        const spot = makeHeadlight(`Kolmo_Headlight_${side}`);
        spot.userData.__kolmoRuntimeHeadlight = true;
        spot.position.fromArray(socket);
        spot.position.z += 0.035;
        bundle.scene.add(spot);
        existing.push(spot);
    }
    return existing;
}

export interface VehicleContactBounds {
    readonly minX: number;
    readonly maxX: number;
    readonly minY: number;
    readonly maxY: number;
    readonly minZ: number;
    readonly maxZ: number;
}

const DEFAULT_CONTACT_BOUNDS: VehicleContactBounds = {
    minX: -1.1, maxX: 1.1, minY: -0.5, maxY: 1.3, minZ: -2.35, maxZ: 2.35,
};

export function computeVehicleContactBounds(bundle: KolmoAssetBundle): VehicleContactBounds {
    bundle.scene.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(bundle.scene);
    if (box.isEmpty()) return DEFAULT_CONTACT_BOUNDS;
    const com = bundle.centerOfMass ?? [0, 0, 0];
    return {
        minX: box.min.x - com[0], maxX: box.max.x - com[0],
        minY: box.min.y - com[1], maxY: box.max.y - com[1],
        minZ: box.min.z - com[2], maxZ: box.max.z - com[2],
    };
}

export interface VehicleJointsHandle {
    readonly jointNames: readonly string[];
    getJoint(name: string): ImpulseJoint | null;
}

export interface VehicleProps extends VehicleMountProps {
    readonly id?: string;
    readonly label?: string;
    readonly buoyant?: boolean;
    readonly headlights?: boolean;
    readonly defaultPiloted?: boolean;
    readonly jointsRef?: Ref<VehicleJointsHandle | null>;
    readonly damageGraceS?: number;
}

function VehicleBuoyancy({ enabled, getHandle }: { enabled: boolean; getHandle: () => KolmoVehicleHandle | null }): React.JSX.Element | null {
    const play = useContext(PlayContext);
    if (!play || !enabled) return null;
    return <BuoyancyOn getHandle={getHandle} />;
}

function BuoyancyOn({ getHandle }: { getHandle: () => KolmoVehicleHandle | null }): null {
    // Passing the handle lets buoyancy report submersion through ecctrl's `setWaterState`.
    usePlayBuoyancy(true, () => getHandle()?.body ?? null, getHandle);
    return null;
}

const bytesLoader = new GLTFLoader().register(createKhrGltfPlugin());

function UrlVehicle({ source, ...props }: VehicleProps & { source: string }) {
    return <ImportedVehicle {...props} gltf={useKhrGltf(source)} />;
}

function ImportedVehicle({ gltf, ...props }: VehicleProps & { gltf: GLTF }) {
    const bundle = useMemo(() => readKolmoBundle(gltf.userData[KHR_BUNDLE_USERDATA_KEY]), [gltf]);
    const asset = useMemo(() => readScene<RapierRigidBody, ImpulseJoint>(gltf, props.src ?? "vehicle-bytes"), [gltf, props.src]);
    return <VehicleInstance {...props} asset={asset} bundle={bundle} />;
}

export function Vehicle(props: VehicleProps): React.JSX.Element {
    if (!props.asset && props.bytes) {
        const gltf = React.use(parseVehicleGltf(props.bytes, bytesLoader));
        return <ImportedVehicle {...props} gltf={gltf} />;
    }
    if (!props.asset && !props.bundle && props.src) return <UrlVehicle {...props} source={props.src} />;
    return <VehicleInstance {...props} />;
}

function VehicleInstance(props: VehicleProps): React.JSX.Element {
    const { buoyant = false, jointsRef, damageGraceS = VEHICLE_SPAWN_DAMAGE_GRACE_S, headlights = true, defaultPiloted = false, id, label, ...mount } = props;
    const play = useContext(PlayContext);
    const player = play?.player;
    const paused = play?.paused;
    const internalRef = useRef<KolmoVehicleHandle | null>(null);
    const vehicle = useMemo<GameVehicle | null>(() => {
        const { bundle } = props;
        if (!player || !bundle) return null;
        const size = new THREE.Box3().setFromObject(bundle.scene).getSize(new THREE.Vector3());
        return {
            id: id ?? (bundle.scene.name || "vehicle"),
            label: label ?? id ?? (bundle.scene.name || "Vehicle"),
            ref: internalRef, bundle, defaultPiloted, headlightsOn: true,
            chaseM: Math.max(8, 1.75 * Math.max(size.x, size.y, size.z)),
            ...resolveVehicleSockets(bundle),
        };
    }, [player, id, label, props.bundle, defaultPiloted]);
    useLayoutEffect(() => {
        if (player && vehicle) return player.register(vehicle);
    }, [player, vehicle]);
    useLayoutEffect(() => {
        if (vehicle) setHeadlights(vehicle, headlights);
    }, [vehicle, headlights]);
    const getHandle = useCallback(() => internalRef.current, []);
    useImperativeHandle(jointsRef, () => ({
        get jointNames() {
            return internalRef.current?.asset.joints.map((joint) => joint.name) ?? [];
        },
        getJoint(name) {
            return internalRef.current?.asset.joints.find((joint) => joint.name === name)?.ref.current ?? null;
        },
    }), []);
    const bindRef = useCallback((handle: KolmoVehicleHandle | null) => {
        if (!handle) return;
        internalRef.current = handle;
        if (vehicle) {
            setHeadlights(vehicle, vehicle.headlightsOn);
            if (player?.vehicle !== vehicle) handle.setMovement({ brake: true });
        }
        const forwarded = assignHandle(props.vehicleRef, handle);
        return () => {
            if (internalRef.current === handle) internalRef.current = null;
            if (typeof forwarded === "function") forwarded();
            else assignHandle(props.vehicleRef, null);
        };
    }, [props.vehicleRef, vehicle, player]);
    const shared = { ...mount, damageGraceS, enable: !paused && props.enable !== false, vehicleRef: bindRef };
    if (!props.asset && !props.bundle) throw new Error("Kolmo <Vehicle> requires src, bytes, asset, or bundle");
    return (
        <>
            {props.asset
                ? <MountedVehicle {...shared} asset={props.asset} />
                : <BundleVehicle {...shared} bundle={props.bundle!} />}
            <VehicleBuoyancy enabled={buoyant} getHandle={getHandle} />
        </>
    );
}

export type { KolmoVehicleHandle, VehicleSeat };
