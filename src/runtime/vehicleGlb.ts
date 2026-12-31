import type { CurveData } from "@pinkaphant/ecctrl/curves";
import { z } from "zod";
import { computeAssemblyMassAndCom } from "@khr3/cad/mechanics";
import { type EcctrlPropellerTag, type EcctrlWheelTag, type KolmoAssetBundle, type KolmoSocketPose } from "./bundle.ts";
import { collectCanonicalSockets } from "@khr3/core/bundle";
import { type KhrAssetBundle } from "@khr3/core/bundle";

const vec3 = z.tuple([z.number(), z.number(), z.number()]);
const quat = z.tuple([z.number(), z.number(), z.number(), z.number()]);

/** Serializable wheel tuning stored on the wheel node as `extras.ecctrl`. */
export const wheelExtras = z.object({
    radius: z.number().positive(),
    width: z.number().positive(),
    steer: z.boolean().default(false),
    drive: z.boolean().default(false),
    brake: z.boolean().default(true),
    travel: z.number().positive(),
    staticSag: z.number().positive().optional(),
    position: vec3.optional(),
    quaternion: quat.optional(),
    groundDetection: z.enum(["shapeCast", "rayCast"]).optional(),
    maxSteeringAngle: z.number().optional(),
    springK: z.number().optional(),
    dampingC: z.number().optional(),
    driveTorqueWeight: z.number().optional(),
    lowVelThreshold: z.number().optional(),
    tireGripFactor: z.number().optional(),
    rollingResistanceCoef: z.number().optional(),
    steerInvert: z.boolean().optional(),
    driveInvert: z.boolean().optional(),
    maxBrakeTorque: z.number().optional(),
    wheelDensity: z.number().optional(),
    lngFrictionEllipseScale: z.number().optional(),
    latFrictionEllipseScale: z.number().optional(),
    relaxLngRate: z.number().optional(),
    relaxLatRate: z.number().optional(),
    minLngRelaxCoeff: z.number().optional(),
    minLatRelaxCoeff: z.number().optional(),
    lngSlipRatioCurveData: z.custom<CurveData>().optional(),
    latSlipRatioCurveData: z.custom<CurveData>().optional(),
    followPlatform: z.boolean().optional(),
    massRatioFallOffCurveData: z.custom<CurveData>().optional(),
    applyCounterMass: z.boolean().optional(),
    applyCounterFriction: z.boolean().optional(),
    wheelModelLerpPosRate: z.number().optional(),
    wheelModelReversRotation: z.boolean().optional(),
});

/** Accept the public ShapeCastWheel props as well as Kolmo's serialized shorthand.
 * rayShapeH is a half-height. Preserve explicit false and zero values. */
export function readWheelExtras(raw: Record<string, unknown>) {
    return wheelExtras.safeParse({
        ...raw, radius: raw.radius ?? raw.rayShapeR, travel: raw.travel ?? raw.rayLength,
        width: raw.width ?? (typeof raw.rayShapeH === "number" ? 2 * raw.rayShapeH : undefined),
        drive: raw.drive ?? raw.driveWheel, steer: raw.steer ?? raw.steerWheel, brake: raw.brake ?? raw.brakeWheel,
        wheelDensity: raw.wheelDensity ?? raw.wheelModelDensity,
    });
}

export const propellerExtras = z.object({
    maxThrust: z.number().positive(),
    maxGimbalAngle: z.number().optional(),
    torqueRatio: z.number().optional(),
    invertThrust: z.boolean().optional(),
    invertTorque: z.boolean().optional(),
    spinVisual: z.boolean().optional(),
    boostMultiplier: z.number().optional(),
    idleSpin: z.number().optional(),
});

function asRecord(value: unknown): Record<string, unknown> | null {
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    return value as Record<string, unknown>;
}

function ecctrlOf(object: { userData: Record<string, unknown> }): Record<string, unknown> | null {
    return asRecord(object.userData.ecctrl);
}

/**
 * Reads a parsed KHR bundle plus root and node `extras.ecctrl` into a `KolmoAssetBundle`.
 * Wheel and propeller tables are taken from `userData.ecctrl` on the scene graph.
 */
export function readKolmoBundle(asset: KhrAssetBundle): KolmoAssetBundle {
    const wheels: EcctrlWheelTag[] = [];
    const propellers: EcctrlPropellerTag[] = [];
    const bodyNodes = new Set(asset.bodies.map((b) => b.object));
    const discovered = collectCanonicalSockets(asset.scene, null, bodyNodes);
    const sockets: Record<string, [number, number, number]> = { ...discovered.sockets };
    const socketPoses: Record<string, KolmoSocketPose> = { ...discovered.socketPoses };
    asset.scene.traverse((object) => {
        const ecctrl = ecctrlOf(object);
        if (!ecctrl || !object.name) return;
        const wheel = readWheelExtras(ecctrl);
        if (wheel.success && object !== asset.scene) {
            wheels.push({
                ...wheel.data,
                nodeName: object.name,
                object,
                position: wheel.data.position ?? [object.position.x, object.position.y, object.position.z],
            });
            return;
        }
        const propeller = propellerExtras.safeParse(ecctrl);
        if (propeller.success && object !== asset.scene) {
            propellers.push({
                nodeName: object.name,
                object,
                position: [object.position.x, object.position.y, object.position.z],
                maxThrust: propeller.data.maxThrust,
                maxGimbalAngle: propeller.data.maxGimbalAngle,
                torqueRatio: propeller.data.torqueRatio,
                invertThrust: propeller.data.invertThrust,
                invertTorque: propeller.data.invertTorque,
                spinVisual: propeller.data.spinVisual,
                boostMultiplier: propeller.data.boostMultiplier,
                idleSpin: propeller.data.idleSpin,
            });
        }
    });
    const root = ecctrlOf(asset.scene) ?? {};
    const rootSockets = asRecord(root.sockets);
    if (rootSockets) {
        for (const [name, value] of Object.entries(rootSockets)) {
            const parsed = vec3.safeParse(value);
            if (parsed.success) sockets[name] = parsed.data;
        }
    }
    const rootPoses = asRecord(root.socketPoses);
    if (rootPoses) {
        for (const [name, value] of Object.entries(rootPoses)) {
            const rec = asRecord(value);
            const position = vec3.safeParse(rec?.position);
            const quaternion = quat.safeParse(rec?.quaternion);
            if (position.success && quaternion.success) {
                socketPoses[name] = {
                    name,
                    position: position.data,
                    quaternion: quaternion.data,
                    parentPartName: typeof rec?.parentPartName === "string" ? rec.parentPartName : null,
                };
            }
        }
    }
    const bodies = asset.bodies.map(body => {
        const {cadDensityKgM3, role, breakaway} = body.object.userData;
        const density = z.number().positive().safeParse(cadDensityKgM3);
        const panel = z.object({breakImpulseNs:z.number().positive(), latchImpulseNs:z.number().positive().optional()}).safeParse(breakaway);
        return {...body, ...(typeof role === "string" && {role}), ...(panel.success && {breakaway:panel.data}),
            colliders: density.success ? body.colliders.map(c => ({ density: density.data, ...c })) : body.colliders};
    });
    const mass = computeAssemblyMassAndCom(bodies, wheels);
    return {
        ...asset,
        bodies, wheels,
        propellers,
        sockets,
        socketPoses,
        totalDynamicMass: mass.totalDynamicMass,
        centerOfMass: mass.centerOfMass,
        tune: asRecord(root.tune ?? root.carConfig) as KolmoAssetBundle["tune"],
        droneTune: asRecord(root.droneTune ?? root.droneConfig) as KolmoAssetBundle["droneTune"],
        heliTune: asRecord(root.heliTune ?? root.heliConfig) as KolmoAssetBundle["heliTune"],
        flightTune: asRecord(root.flightTune) as KolmoAssetBundle["flightTune"],
    };
}
