export const BODY_RIG_SOCKET_IDS = Object.freeze([
    "Socket_Hand_R",
    "Socket_Hand_L",
    "Socket_Head",
    "Socket_Back",
    "Socket_Grip_R",
    "Socket_Grip_L",
    "Socket_Holster_Hip",
    "Socket_Back_Sling",
] as const);

export type BodyRigSocketId = (typeof BODY_RIG_SOCKET_IDS)[number];

export type WeaponIkAnchorId =
    | "IK_Palm_Primary"
    | "IK_Palm_Forend"
    | "IK_Palm_Secondary"
    | "IK_Index_Trigger"
    | "IK_Thumb_Safety"
    | "Socket_Grip_R"
    | "Socket_Grip_Offhand_L"
    | "IK_Thumb_Primary"
    | "IK_Index_Primary"
    | "IK_Middle_Primary"
    | "IK_Ring_Primary"
    | "IK_Pinky_Primary"
    | "IK_Little_Primary"
    | "IK_Thumb_Secondary"
    | "IK_Index_Secondary"
    | "IK_Middle_Secondary"
    | "IK_Ring_Secondary"
    | "IK_Pinky_Secondary"
    | "IK_Little_Secondary"
    | "Socket_Muzzle"
    | "Socket_Eject"
    | "Socket_LaserEmitter"
    | "Socket_AdsEye";

export type FingerName = "Thumb" | "Index" | "Middle" | "Ring" | "Pinky";

export type FingerPoseTag =
    | "relaxed"
    | "pistol_grip"
    | "trigger_ready"
    | "forend_pump"
    | "forend_vertical"
    | "forend_angled"
    | "launcher_grip"
    | "open_palm";

export const VRM_REQUIRED_BONES = [
    "hips",
    "spine",
    "head",
    "leftUpperArm",
    "leftLowerArm",
    "leftHand",
    "rightUpperArm",
    "rightLowerArm",
    "rightHand",
    "leftUpperLeg",
    "leftLowerLeg",
    "leftFoot",
    "rightUpperLeg",
    "rightLowerLeg",
    "rightFoot",
] as const;

export const VRM_OPTIONAL_CORE_BONES = [
    "chest",
    "upperChest",
    "neck",
    "leftEye",
    "rightEye",
    "jaw",
    "leftShoulder",
    "rightShoulder",
    "leftToes",
    "rightToes",
] as const;

export const VRM_FINGER_BONES = [
    "leftThumbMetacarpal",
    "leftThumbProximal",
    "leftThumbDistal",
    "leftIndexProximal",
    "leftIndexIntermediate",
    "leftIndexDistal",
    "leftMiddleProximal",
    "leftMiddleIntermediate",
    "leftMiddleDistal",
    "leftRingProximal",
    "leftRingIntermediate",
    "leftRingDistal",
    "leftLittleProximal",
    "leftLittleIntermediate",
    "leftLittleDistal",
    "rightThumbMetacarpal",
    "rightThumbProximal",
    "rightThumbDistal",
    "rightIndexProximal",
    "rightIndexIntermediate",
    "rightIndexDistal",
    "rightMiddleProximal",
    "rightMiddleIntermediate",
    "rightMiddleDistal",
    "rightRingProximal",
    "rightRingIntermediate",
    "rightRingDistal",
    "rightLittleProximal",
    "rightLittleIntermediate",
    "rightLittleDistal",
] as const;

export type VrmHumanoidBoneName =
    | (typeof VRM_REQUIRED_BONES)[number]
    | (typeof VRM_OPTIONAL_CORE_BONES)[number]
    | (typeof VRM_FINGER_BONES)[number];
