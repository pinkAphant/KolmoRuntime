import React, { useCallback, useMemo, useRef } from "react";
import type { RapierRigidBody } from "@pinkaphant/react-three-rapier";
import type { KolmoAssetBundle } from "./runtime/bundle.ts";
import { useKhrGlb } from "./runtime/useKhrGlb.ts";
import { KhrAssembly } from "@khr3/r3f/assembly";
import { readKolmoBundle } from "./runtime/vehicleGlb.ts";
import {
    KolmoAssetBoundary,
    useClonedKhrBundle,
    usePlayBuoyancy,
} from "./playContext.ts";
import { Vehicle } from "./Vehicle.tsx";

const DEFAULT_ORIGIN: [number, number, number] = Object.freeze([0, 0, 0]) as [number, number, number];

export interface PropProps {
    readonly src?: string;
    readonly bundle?: KolmoAssetBundle;
    readonly position?: [number, number, number];
    readonly rotation?: [number, number, number];
    readonly quaternion?: [number, number, number, number];
    readonly fixed?: boolean;
    readonly buoyant?: boolean;
    readonly id?: string;
}

function MountedProp({
    bundle,
    position = DEFAULT_ORIGIN,
    rotation,
    quaternion,
    fixed = false,
    buoyant = false,
    id,
}: Omit<PropProps, "src" | "bundle"> & { readonly bundle: KolmoAssetBundle }): React.JSX.Element {
    const assemblyRef = useRef<RapierRigidBody | null>(null);
    const px = position[0];
    const py = position[1];
    const pz = position[2];
    const stablePos = useMemo<[number, number, number]>(() => [px, py, pz], [px, py, pz]);
    const rx = rotation?.[0];
    const ry = rotation?.[1];
    const rz = rotation?.[2];
    const stableRot = useMemo<[number, number, number] | undefined>(
        () => (rx !== undefined && ry !== undefined && rz !== undefined ? [rx, ry, rz] : undefined),
        [rx, ry, rz],
    );
    const qx = quaternion?.[0];
    const qy = quaternion?.[1];
    const qz = quaternion?.[2];
    const qw = quaternion?.[3];
    const stableQuat = useMemo<[number, number, number, number] | undefined>(
        () => (qx !== undefined && qy !== undefined && qz !== undefined && qw !== undefined ? [qx, qy, qz, qw] : undefined),
        [qx, qy, qz, qw],
    );
    const rootBodyName = useMemo(
        () => bundle.bodies.find((b) => b.joint === null)?.nodeName ?? bundle.bodies[0]?.nodeName ?? "body",
        [bundle],
    );
    const getRootBody = useCallback(() => assemblyRef.current, []);
    usePlayBuoyancy(buoyant && !fixed, getRootBody);

    // Rapier may create the root after the assembly imperative handle commits.
    const onBody = useCallback((name: string, body: RapierRigidBody | null) => {
        if (name !== rootBodyName) return;
        assemblyRef.current = body;
    }, [rootBodyName]);

    return (
        <group name={id ?? rootBodyName}>
            <KhrAssembly
                onBody={onBody}
                bundle={bundle}
                position={stablePos}
                {...(stableRot ? { rotation: stableRot } : {})}
                {...(stableQuat ? { quaternion: stableQuat } : {})}
                fixedRoot={fixed}
            />
        </group>
    );
}

function ClonedBundleProp(props: Omit<PropProps, "src" | "bundle"> & { readonly raw: KolmoAssetBundle }): React.JSX.Element {
    const { raw, ...rest } = props;
    const bundle = useClonedKhrBundle(raw);
    return <MountedProp {...rest} bundle={bundle} />;
}

function LoadedProp({ src, id, ...rest }: Omit<PropProps, "bundle"> & { readonly src: string }): React.JSX.Element {
    const asset = useKhrGlb(src);
    const bundle = useMemo(() => readKolmoBundle(asset), [asset]);
    return <ResolvedProp {...rest} id={id ?? src} bundle={bundle} loaded />;
}

function ResolvedProp({ bundle, loaded, ...props }: Omit<PropProps, "src" | "bundle"> & {
    bundle: KolmoAssetBundle;
    loaded?: boolean;
}) {
    if (!props.fixed && (bundle.wheels.length || bundle.propellers.length)) {
        return <Vehicle id={props.id ?? "prop-vehicle"} label={props.id ?? "Powered prop"}
            bundle={bundle} position={props.position} rotation={props.rotation}
            quaternion={props.quaternion} buoyant={props.buoyant} />;
    }
    return loaded ? <MountedProp {...props} bundle={bundle} /> : <ClonedBundleProp {...props} raw={bundle} />;
}

export function Prop(props: PropProps): React.JSX.Element {
    if (props.bundle) return <ResolvedProp {...props} bundle={props.bundle} />;
    if (!props.src) {
        throw new Error(`Kolmo <Prop id="${props.id ?? ""}"> requires either "src" or "bundle".`);
    }
    const { src, bundle: _bundle, ...rest } = props;
    return (
        <KolmoAssetBoundary key={src}>
            <LoadedProp {...rest} src={src} />
        </KolmoAssetBoundary>
    );
}
