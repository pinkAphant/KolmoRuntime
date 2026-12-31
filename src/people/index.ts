export {
    ARKIT_52_BLENDSHAPE_NAMES,
    ARKIT_EXPRESSION_PRESETS,
    applyArkitBlendshapes,
    discoverArkitMorphMeshes,
    stepProceduralArkitIdle,
    type ArkitBlendshapeName,
    type ArkitBlendshapeWeights,
    type ArkitExpressionPresetId,
} from "./arkit.ts";

export {
    BODY_RIG_SOCKET_IDS,
    VRM_FINGER_BONES,
    VRM_OPTIONAL_CORE_BONES,
    VRM_REQUIRED_BONES,
    type BodyRigSocketId,
    type FingerName,
    type FingerPoseTag,
    type VrmHumanoidBoneName,
    type WeaponIkAnchorId,
} from "./types.ts";

export {
    applyForearmRollConstraint,
    solveTwoBoneIk,
} from "./ikSolver.ts";

export {
    FINGER_POSE_PRESETS,
    createBodyFingerPoser,
    discoverVrmHumanoidBones,
    extractWeaponIkAnchors,
    type BodyFingerPoser,
    type DigitJointPose,
    type HandPoseSpec,
} from "./fingerPoser.ts";
