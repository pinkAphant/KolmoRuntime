import { Canvas, createPortal, useFrame, useThree } from "@react-three/fiber";
import { Physics, useRapier } from "@pinkaphant/react-three-rapier";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import * as THREE from "three";
import { Player, type KolmoDriverKeys } from "./runtime/player.ts";
import { usePilotDriver } from "./runtime/usePilotDriver.ts";
import {
    PlayContext,
    usePlay,
    type PlayContextValue,
} from "./playContext.ts";
import { TouchControls, type TouchControlsProps } from "./TouchControls.tsx";
import type { EcctrlHandle } from "@pinkaphant/ecctrl";
import type { EcctrlCameraControlsHandle } from "@pinkaphant/ecctrl/camera";
import type { BodySocketId } from "./people/bodySi.ts";
import { GameInput } from "./gameInput.ts";
import { WaterStepContext } from "./water/react.ts";
import { TimeControl, type TimeControlProps } from "@pinkaphant/ecctrl/time";
import { configureSharedKtx2Renderer } from "@khr3/core/bundle";

export interface GameProps {
    readonly children?: ReactNode;
    readonly shadows?: boolean;
    /** Suspend canvas frames while another surface completely covers the game. */
    readonly suspended?: boolean;
    readonly overlay?: ReactNode;
    /** Defaults to touch detection. Set false when the host supplies its own touch HUD. */
    readonly touchControls?: TouchControlsProps["mode"];
    /** The renderer can now decode KTX2 assets, including on a direct game launch. */
    readonly onRendererReady?: () => void;
    /** Freezes physics and keeps the session mounted, without unmounting the scene. */
    readonly paused?: boolean;
    /** Simulation multiplier, sampled each frame by ecctrl. */
    readonly timeScale?: TimeControlProps["timeScale"];
    readonly disabledKeys?: Partial<Record<keyof KolmoDriverKeys, boolean>>;
}

const MAX_DELTA = 1 / 30;

function GameBindings({ handRef, recoil }: {
    handRef: React.RefObject<THREE.Group | null>;
    recoil: React.RefObject<number>;
}): React.JSX.Element {
    const play = usePlay();
    usePilotDriver();
    const { world } = useRapier();
    const camera = useThree(s => s.camera);
    const { rapierWorldRef } = play;
    useLayoutEffect(() => {
        rapierWorldRef.current = world;
        return () => { rapierWorldRef.current = null; };
    }, [rapierWorldRef, world]);
    useFrame(() => {
        const dt = world.timestep;
        const kick = recoil.current ?? 0;
        if (kick > 0) recoil.current = Math.max(0, kick - dt * 0.55);
        const hand = handRef.current;
        if (!hand) return;
        const session = play.player.session.getState();
        hand.visible = session.perspective === "fps" && !session.vehicle;
        hand.position.z = -0.41 - (recoil.current ?? 0);
    });
    return (
        <>
        {/* The default camera is not in the scene, so its children would never draw. */}
        <primitive object={camera} dispose={null} />
        {createPortal(<group ref={handRef} name="Socket_Hand_R" position={[0.16, -0.22, -0.45]} rotation-y={Math.PI} />, camera)}
        </>
    );
}

export function Game({
    shadows = false,
    suspended = false,
    children,
    overlay,
    touchControls = "auto",
    onRendererReady,
    disabledKeys,
    paused = false,
    timeScale = 1,
}: GameProps): React.JSX.Element {
    const player = useMemo(() => new Player(), []);
    const timing = useMemo(() => ({ paused, timeScale, maxDelta: MAX_DELTA }), [paused, timeScale]);
    const actorRef = useRef<EcctrlHandle | null>(null);
    const camRef = useRef<EcctrlCameraControlsHandle | null>(null);
    const rapierWorldRef = useRef<import("@pinkaphant/rapier3d-simd-compat").World | null>(null);
    const waterRef = useRef<PlayContextValue["waterRef"]["current"]>(null);
    const cameraColliderMeshes = useMemo<THREE.Object3D[]>(() => [], []);
    const handRef = useRef<THREE.Group | null>(null);
    const recoil = useRef(0);
    const host = useRef<HTMLDivElement>(null);
    const input = useMemo(() => new GameInput(), []);
    const isSimulationActive = useCallback(
        () => !paused && (typeof timeScale === "number" ? timeScale : timeScale.current) > 0,
        [paused, timeScale],
    );
    useEffect(() => {
        if (!paused && host.current) return input.bind(host.current, isSimulationActive);
    }, [input, paused, isSimulationActive]);
    const play = useMemo<PlayContextValue>(() => ({
        paused,
        isSimulationActive,
        input,
        getKeys: input.readKeys,
        actorRef, player,
        camRef,
        rapierWorldRef,
        waterRef,
        cameraColliderMeshes,
        registerCameraCollider: (obj) => {
            if (!obj) return;
            cameraColliderMeshes.push(obj);
            return () => {
                const index = cameraColliderMeshes.indexOf(obj);
                if (index >= 0) cameraColliderMeshes.splice(index, 1);
            };
        },
        getViewModelSocket: (id: BodySocketId) => (id === "Socket_Hand_R" ? handRef.current : null),
        triggerWeaponRecoil: () => {
            recoil.current = 0.07;
        },
    }), [cameraColliderMeshes, player, paused, input, isSimulationActive]);

    return (
        <PlayContext.Provider value={play}>
            <div ref={host} style={{ position: "relative", width: "100%", height: "100%" }}>
                <Canvas
                    frameloop={suspended ? "never" : "always"}
                    renderer={{ shadows, logarithmicDepthBuffer: true }}
                    camera={{ position: [8, 6, 12], fov: 65, near: 0.025, far: 2048 }}
                    style={{ width: "100%", height: "100%" }}
                    onCreated={({ renderer }) => {
                        renderer.toneMapping = THREE.NoToneMapping;
                        configureSharedKtx2Renderer(renderer);
                        onRendererReady?.();
                    }}
                >
                    <Physics paused timeStep="vary">
                        <TimeControl {...timing} />
                        <WaterStepContext.Provider value={timing}>
                            <GameBindings handRef={handRef} recoil={recoil} />
                            {children}
                        </WaterStepContext.Provider>
                    </Physics>
                </Canvas>
                {/* TouchControls renders HTML and SVG. Keep it inside the provider, outside Fiber. */}
                {!paused && touchControls !== false && (
                    <TouchControls mode={touchControls} disabledKeys={disabledKeys} />
                )}
                {overlay}
            </div>
        </PlayContext.Provider>
    );
}
