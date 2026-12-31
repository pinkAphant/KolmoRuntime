import { memo, Suspense, useMemo } from "react";
import { useLoader } from "@react-three/fiber";
import { CuboidCollider, RigidBody } from "@pinkaphant/react-three-rapier";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { stopFor } from "./route.ts";
import { cabins, stopCabin } from "./landmarks.ts";
import type { Point } from "./wildy.ts";

function Salvaged({ id, at, yaw = 0 }: { id: string; at: Point; yaw?: number }) {
    const { scene } = useLoader(GLTFLoader, "/cubicwave/" + id + ".glb");
    const instance = useMemo(() => scene.clone(true), [scene]);
    return <primitive object={instance} position={at} rotation-y={yaw} dispose={null} />;
}

// A simple fixed shell with a walk-through doorway facing the road.
function Wall({ at, size, color }: { at: Point; size: Point; color: string }) {
    return <>
        <mesh position={at} castShadow receiveShadow>
            <boxGeometry args={size} />
            <meshStandardMaterial color={color} />
        </mesh>
        <CuboidCollider position={at} args={[size[0] / 2, size[1] / 2, size[2] / 2]} />
    </>;
}

const Cabin = memo(function Cabin({ at, side, variant }: { at: Point; side: number; variant: number }) {
    const siding = variant % 2 ? "#9da9a6" : "#d7bc93";
    const color = ["#b34328", "#25736e", "#c37d2d"][variant % 3];
    return <group name="Supply cabin">
        <RigidBody type="fixed" colliders={false} position={at}>
            <Wall at={[0, -0.11, 0]} size={[6, 0.22, 6]} color="#766558" />
            <Wall at={[0, 1.5, 3]} size={[6, 3, 0.14]} color={siding} />
            <Wall at={[0, 1.5, -3]} size={[6, 3, 0.14]} color={siding} />
            <Wall at={[3 * side, 1.5, 0]} size={[0.14, 3, 6]} color={siding} />
            <Wall at={[-3 * side, 1.5, 1.05]} size={[0.14, 3, 3.9]} color={siding} />
            <Wall at={[-3 * side, 1.5, -2.55]} size={[0.14, 3, 0.9]} color={siding} />
            <Wall at={[-3 * side, 2.6, -1.5]} size={[0.16, 0.8, 1.2]} color={color} />
            <mesh position-y={3.07}><boxGeometry args={[6.45, 0.24, 6.45]} /><meshStandardMaterial color={color} /></mesh>
            <mesh position-y={-0.42}><boxGeometry args={[5.98, 0.49, 5.98]} /><meshStandardMaterial color="#766558" /></mesh>
            <mesh position={[-3.4 * side, -0.14, -1.5]}><boxGeometry args={[0.96, 0.09, 1.6]} /><meshStandardMaterial color="#94704e" /></mesh>
            <CuboidCollider args={[3.225, 0.12, 3.225]} position={[0, 3.07, 0]} />
            <CuboidCollider args={[2.99, 0.245, 2.99]} position={[0, -0.42, 0]} />
            <CuboidCollider args={[0.48, 0.045, 0.8]} position={[-3.4 * side, -0.14, -1.5]} />
            <CuboidCollider args={[0.46, 0.91, 0.44]} position={[-2.35, 0.91, 2.28]} />
            <CuboidCollider args={[0.73, 0.63, 0.41]} position={[0, 0.63, 2.36]} />
            <CuboidCollider args={[0.38, 0.22, 1.02]} position={[2.26, 0.22, 1.48]} />
            <CuboidCollider args={[0.55, 0.97, 0.26]} position={[0, 0.97, -2.5]} />
            <Suspense fallback={null}>
                <Salvaged id="c12_rustbelt_fridge" at={[-2.35, 0, 2.28]} yaw={Math.PI} />
                <Salvaged id="c12_rustbelt_repair_bench" at={[0, 0, 2.36]} yaw={Math.PI} />
                <Salvaged id="roadtrip_folding_camp_cot" at={[2.26, 0, 1.48]} />
                <Salvaged id="c12_scrap_locker" at={[0, 0, -2.5]} yaw={Math.PI / 2} />
                <Salvaged id="roadtrip_retro_steel_cooler" at={[-1.26, 0, 2.37]} />
                <Salvaged id="roadtrip_coleman_gas_lantern" at={[-1.26, 0.38, 2.37]} />
                <Salvaged id="roadtrip_canvas_duffel_pack" at={[2.27, 0.44, 1.98]} />
                <Salvaged id="roadtrip_igloo_water_jug_5gal" at={[0.97, 0, -2.45]} />
                <Salvaged id="c12_crimson_small_wood_box" at={[-0.97, 0, -2.45]} />
                {variant % 2 === 0 && <Salvaged id="roof_tar_water_tower" at={[1.8, 3.19, 1.68]} />}
            </Suspense>
        </RigidBody>
    </group>;
});

export const HomeCabins = memo(function HomeCabins() {
    return cabins.map((at, i) => <Cabin key={i} at={at} variant={i} side={Math.sign(at[0])} />);
});

export const Outpost = memo(function Outpost({ row }: { row: number }) {
    const stop = stopFor(row);
    const location = useMemo(() => stopCabin(row), [row]);
    return <>
        <Cabin at={location} side={stop.side} variant={row} />
        {stop.pump && <RigidBody type="fixed" colliders={false} name="Fuel pump" position={[stop.x + stop.side * 6, stop.y, stop.z]}>
            <mesh position-y={3.65}><boxGeometry args={[4.4, 0.32, 7]} /><meshStandardMaterial color="#c64624" /></mesh>
            <mesh position-y={3.45}><boxGeometry args={[4.28, 0.12, 6.84]} /><meshStandardMaterial color="#ffdda1" /></mesh>
            <CuboidCollider position={[0, 3.65, 0]} args={[2.2, 0.16, 3.5]} />
            {[-2.2, 2.2].map(z => <group key={z}>
                <mesh position={[0, 1.65, z]}><boxGeometry args={[0.2, 3.65, 0.2]} /><meshStandardMaterial color="#f6e7c1" /></mesh>
                <CuboidCollider position={[0, 1.7, z]} args={[0.1, 1.85, 0.1]} />
            </group>)}
            <CuboidCollider position={[0, 0.9, 0]} args={[0.34, 0.95, 0.52]} />
            <Suspense fallback={null}>
                <Salvaged id="station_digital_dual_pump" at={[0, -0.05, 0]} yaw={-stop.side * Math.PI / 2} />
                <Salvaged id="station_oil_can_trash_drum" at={[0, -0.05, 1.36]} />
            </Suspense>
        </RigidBody>}
    </>;
});
