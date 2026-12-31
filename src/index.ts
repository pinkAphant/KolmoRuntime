export { Player, flipVehicleUpright, resolveVehicleSockets, setHeadlights,
    type GameVehicle, type KolmoDriverKeys, type KolmoPerspectiveMode,
    type KolmoControlMode, type PilotSessionSnapshot } from "./runtime/player.ts";
export { buildCarVehicleInput, buildFlightVehicleInput, buildFootMovementInput,
    usePilotDriver, type PilotInputSources, type PilotStick2D } from "./runtime/usePilotDriver.ts";
export { useKhrGlb } from "./runtime/useKhrGlb.ts";
export { readKolmoBundle } from "./runtime/vehicleGlb.ts";
export { TouchControls, type TouchControlsProps } from "./TouchControls.tsx";
export {
    BODY_MOVE_TUNE,
    BODY_SI,
    BODY_SOCKET_IDS,
    bodyCameraDistance,
    bodyEyeOffsetY,
    bodyRestCenterY,
    bodyStandingHeight,
    type BodyPerspective,
    type BodySiConstants,
    type BodySocketId,
} from "./people/bodySi.ts";
export {
    ACTOR_FLOAT_HEIGHT,
    ACTOR_GROUND_CLEARANCE,
    ACTOR_HALF_HEIGHT,
    ACTOR_RADIUS,
    Actor,
    FINGER_POSE_PRESETS,
    actorHalfHeightForStature,
    applyForearmRollConstraint,
    buildActorIkRig,
    createBodyFingerPoser,
    discoverHumanoidBones,
    discoverVrmHumanoidBones,
    extractWeaponIkAnchors,
    generateHumanoidDrivingClip,
    generateHumanoidLocomotionClips,
    retargetHumanoidClips,
    solveTwoBoneIk,
    stepActorIkAndFingers,
    type ActorIkRig,
    type ActorIkTargetSource,
    type ActorProps,
    type BodyFingerPoser,
    type FingerPoseTag,
    type HumanoidBoneName,
    type StepActorIkOptions,
    type VrmHumanoidBoneName,
    type WeaponIkAnchorId,
} from "./Actor.tsx";
export {
    Vehicle,
    VEHICLE_SPAWN_DAMAGE_GRACE_S,
    computeVehicleContactBounds,
    contactImpulseNs,
    ensureVehicleHeadlights,
    vehicleDamageGraceOpen,
    type VehicleContactBounds,
    type KolmoVehicleHandle,
    type VehicleJointsHandle,
    type VehicleProps,
} from "./Vehicle.tsx";
export { Prop, type PropProps } from "./Prop.tsx";
export {
    BreakableJunk,
    registerJunkStrike,
    strikeBreakableJunk,
    type BreakableJunkProps,
    type JunkStrikeImpulse,
} from "./BreakableJunk.tsx";
export { Firearm, SIDEARM_COOLDOWN_S, SIDEARM_RANGE_M, sidearmShotReady, type FirearmProps } from "./Firearm.tsx";
export {
    OCEAN_PALETTE,
    WATER_SUN,
    Water,
    createOceanGridGeometry,
    createOceanMaterial,
    type OceanMaterialUniforms,
    type WaterProps,
} from "./OceanWater.tsx";
export { Terrain, type TerrainProps } from "./Terrain.tsx";
export {
    createKolmoFacadeTexture,
    createKolmoPaverTexture,
    createKolmoRoadTexture,
    createKolmoTerrainTexture,
    preserveNearestTextures,
    writeDitheredPixel,
} from "./textures.ts";
export { GameInput } from "./gameInput.ts";
export {
    PlayContext, usePlay, usePilotSession, readKeys, useClonedKhrBundle, usePlayBuoyancy,
    useStrictModeDispose, type PlayContextValue,
} from "./playContext.ts";
export { ECCTRL_EXCLUDE_RAY_USERDATA, shatterGeometryIntoOctants, type ShatterShard } from "./shatter.ts";
export type { EcctrlHandle } from "@pinkaphant/ecctrl";
export type { EcctrlVehicleHandle } from "@pinkaphant/ecctrl/vehicle";
export type { KhrAssetBundle } from "@khr3/core/bundle";
export type { KolmoAssetBundle, KolmoBodySpec, KolmoSocketPose } from "./runtime/bundle.ts";

export { Game, type GameProps } from "./Game.tsx";

export { createTerrainResidency, terrainWindow, type ResidentCell, type TerrainCell } from "./terrainResidency.ts";
export { createTerrainWorld, type TerrainWorld, type TerrainWorldOptions, type TerrainWorldTile } from "./terrainWorld.ts";
export { StreamedTerrain, type StreamedTerrainProps } from "./StreamedTerrain.tsx";
