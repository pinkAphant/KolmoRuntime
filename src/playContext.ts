import React, { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, type Ref } from "react";
import * as THREE from "three";
import type { GameInput } from "./gameInput.ts";
export { readKeys, typingTarget } from "./gameInput.ts";
import type { RapierRigidBody } from "@pinkaphant/react-three-rapier";
import { cloneKolmoScene, type KolmoAssetBundle } from "./runtime/bundle.ts";
import { useBundleLifetime } from "./runtime/useKhrGlb.ts";
import { useStore } from "zustand";
import type { BodySocketId } from "./people/bodySi.ts";
import type { EcctrlHandle } from "@pinkaphant/ecctrl";
import type { EcctrlCameraControlsHandle } from "@pinkaphant/ecctrl/camera";
import type { EcctrlVehicleHandle } from "@pinkaphant/ecctrl/vehicle";
import type { Player, KolmoDriverKeys } from "./runtime/player.ts";
import type { WaterSurface } from "./water/index.ts";
import { useBuoyancy, type PhysicsClock } from "./water/react.ts";

export interface ActiveWaterState {
    readonly surface: WaterSurface;
    readonly clock: PhysicsClock;
}

export interface PlayContextValue {
    readonly paused?: boolean;
    readonly isSimulationActive: () => boolean;
    readonly input: GameInput;
    readonly getKeys: () => KolmoDriverKeys;
    readonly player: Player;
    readonly actorRef: React.MutableRefObject<EcctrlHandle | null>;
    readonly camRef: React.RefObject<EcctrlCameraControlsHandle | null>;
    readonly rapierWorldRef: React.MutableRefObject<import("@pinkaphant/rapier3d-simd-compat").World | null>;
    readonly waterRef: React.RefObject<ActiveWaterState | null>;
    /** Mutable array passed directly to `<EcctrlCameraControls colliderMeshes={...} />` so terrain/roads block camera ground-clipping. */
    readonly cameraColliderMeshes: THREE.Object3D[];
    readonly registerCameraCollider: (obj: THREE.Object3D | null) => (() => void) | void;
    readonly getViewModelSocket: (id: BodySocketId) => THREE.Group | null;
    readonly triggerWeaponRecoil: () => void;
}

export const PlayContext = createContext<PlayContextValue | null>(null);

export function usePlay(): PlayContextValue {
    const play = useContext(PlayContext);
    if (!play) {
        throw new Error("usePlay requires a <Game> above the scene.");
    }
    return play;
}

export function usePilotSession() {
    return useStore(usePlay().player.session);
}

export function assignHandle<T>(ref: Ref<T> | undefined, value: T | null): (() => void) | void {
    if (!ref) return;
    if (typeof ref === "function") return ref(value);
    (ref as React.MutableRefObject<T | null>).current = value;
}

/**
 * Isolates individual `<Actor src>` / `<Vehicle src>` / `<Prop src>` streaming boundaries so a slow
 * or offline remote `.glb` never suspends or crashes the surrounding `<Game>` / `<PhysicsWorld>`.
 */
export class KolmoAssetBoundary extends React.Component<
    { readonly children: React.ReactNode },
    { readonly failed: boolean }
> {
    override state = { failed: false };
    static getDerivedStateFromError(): { readonly failed: boolean } {
        return { failed: true };
    }
    override render(): React.ReactNode {
        if (this.state.failed) return null;
        return React.createElement(React.Suspense, { fallback: null }, this.props.children);
    }
}

/**
 * StrictMode-safe per-resource disposal hook: tracks the exact live resource reference
 * so React 19 StrictMode's synchronous unmount-remount preserves the live instance, while
 * dependency changes and real unmounts dispose the superseded resource (zero VRAM leak).
 */
export function useStrictModeDispose<T>(
    resource: T | null | undefined,
    dispose: (resource: T) => void,
): void {
    const pending = useRef(new Map<T,ReturnType<typeof setTimeout>>());
    const disposeRef = useRef(dispose);
    useLayoutEffect(() => { disposeRef.current = dispose; }, [dispose]);

    useEffect(() => {
        if (resource == null) return;
        const tasks=pending.current;
        clearTimeout(tasks.get(resource));
        tasks.delete(resource);
        const release=disposeRef.current;
        return () => {
            tasks.set(resource,setTimeout(()=>{
                tasks.delete(resource);
                release(resource);
            },0));
        };
    }, [resource]);
}

export function useClonedKhrBundle(raw: KolmoAssetBundle): KolmoAssetBundle {
    const bundle = useMemo(() => cloneKolmoScene(raw), [raw]);
    useBundleLifetime(bundle);
    return bundle;
}

/**
 * Thin `PlayContext` adapter around the single canonical `useBuoyancy` hook.
 */
export function usePlayBuoyancy(
    enabled: boolean,
    getBody: () => RapierRigidBody | null,
    getVehicleHandle?: () => EcctrlVehicleHandle | null,
): void {
    const play = usePlay();
    const proxySurface = useMemo<WaterSurface>(
        () => ({
            sample(x, y, z, t, out) {
                const active = play.waterRef.current;
                if (!active) return false;
                return active.surface.sample(x, y, z, t, out);
            },
        }),
        [play],
    );
    const readTime = useMemo(() => () => play.waterRef.current?.clock.time ?? 0, [play]);
    useBuoyancy(getBody, {
        enabled,
        surface: proxySurface,
        clock: readTime,
        vehicle: getVehicleHandle,
    });
}
