import { Suspense, useMemo, useRef } from "react";
import * as THREE from "three";
import { HomeCabins } from "./Outposts.tsx";
import { Wildy } from "./Wildy.tsx";
import { Daylight, IslandGrove } from "./Scenery.tsx";
import { useFrame } from "@react-three/fiber";
import { RigidBody, TrimeshCollider } from "@pinkaphant/react-three-rapier";
import { Water } from "../../src/OceanWater.tsx";
import { Terrain } from "../../src/Terrain.tsx";
import { Vehicle } from "../../src/Vehicle.tsx";
import { Actor } from "../../src/Actor.tsx";
import { Firearm } from "../../src/Firearm.tsx";
import { usePlay, useStrictModeDispose } from "../../src/playContext.ts";
import { DRIVING_GROUND_FRICTION } from "../../src/ground.ts";
import { createKolmoRoadTexture } from "../../src/textures.ts";

import { ISLAND, ISLAND_CENTER, ISLAND_SIZE, SEA_LEVEL_M, islandHeightsForRapier, roadOnIsland, surfaceAt } from "./island.ts";

function Road(): React.JSX.Element {
    const ribbon = useMemo(() => roadOnIsland(), []);
    const geometry = useMemo(() => {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.BufferAttribute(ribbon.positions, 3));
        geo.setAttribute("uv", new THREE.BufferAttribute(ribbon.uvs, 2));
        geo.setIndex(Array.from(ribbon.indices));
        geo.computeVertexNormals();
        return geo;
    }, [ribbon]);
    const map = useMemo(() => createKolmoRoadTexture(true), []);
    useStrictModeDispose(geometry, (geo) => geo.dispose());
    useStrictModeDispose(map, (tex) => tex.dispose());
    return (
        <RigidBody type="fixed" colliders={false} friction={DRIVING_GROUND_FRICTION}>
            <TrimeshCollider args={[ribbon.positions, ribbon.indices]} friction={DRIVING_GROUND_FRICTION} />
            <mesh geometry={geometry} dispose={null} receiveShadow>
                <meshStandardMaterial flatShading map={map} roughness={0.92} metalness={0} />
            </mesh>
        </RigidBody>
    );
}

function FaceHighway(): null {
    const play = usePlay();
    const oriented = useRef(false);
    useFrame(() => {
        if (!oriented.current && play.camRef.current && play.actorRef.current) {
            play.camRef.current.rotateTo(Math.PI - 0.39, 1.29, false);
            oriented.current = true;
        }
    });
    return null;
}

// The stock cars have 36 cm tires with their axles 36 cm below the chassis pivot.
function parkedAt(x: number, z: number, front: number, rear: number): [number, number, number] {
    let height = -Infinity;
    for (const dx of [-0.7892, 0.7892]) {
        for (const dz of [front, -rear]) height = Math.max(height, surfaceAt(x + dx, z + dz)[1]);
    }
    return [x, height + 0.74, z];
}

const sedan = parkedAt(6, 8, 1.36, 1.34);
const pickup = parkedAt(-8, 28, 1.46, 1.36);
const start = surfaceAt(7.95, 6.5, 1.6);

export function PlayWorld() {
    const heights = useMemo(() => islandHeightsForRapier(), []);
    return (
        <>
            <Daylight />
            <FaceHighway />
            <IslandGrove />
            <HomeCabins />
            <Wildy />
            <Water level={SEA_LEVEL_M} size={[640, 640]} horizon={4096} segments={96} amplitude={0.22} wavelength={22} foam={0.95} />
            <Terrain
                alternate
                heights={heights}
                segments={[ISLAND.rows - 1, ISLAND.columns - 1]}
                size={ISLAND_SIZE}
                position={[ISLAND_CENTER[0], ISLAND_CENTER[1], ISLAND_CENTER[2]]}
                friction={DRIVING_GROUND_FRICTION}
                color="#8da85a"
            />
            <Road />
            <Actor position={start} view="fps" src="/models/driver.glb" />
            <Suspense fallback={null}>
                <Vehicle src="/models/sedan.glb" id="sedan" label="Sedan" position={sedan} headlights={false} />
                <Vehicle src="/models/pickup.glb" id="pickup" label="Pickup" position={pickup} headlights={false} />
            </Suspense>
            <Firearm src="/models/pistol.glb" />
        </>
    );
}
