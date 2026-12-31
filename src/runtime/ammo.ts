import * as THREE from "three";

export const GRAVITY_MPS2 = 9.81;

function lathe(points: number[][], sides: number) {
    return new THREE.LatheGeometry(points.map(([r, z]) => new THREE.Vector2(r, z)), sides)
        .rotateX(Math.PI / 2);
}

export type ArmorySupportedArchetypeId =
  | "pistol"
  | "revolver"
  | "smg"
  | "bolt-rifle"
  | "shotgun"
  | "rotary-gl"
  | "rpg";

export type AmmoPayloadId =
  | "service-9mm"
  | "heavy-45"
  | "magnum-44"
  | "spire-556"
  | "rifle-762"
  | "hull-12ga"
  | "grenade-40mm"
  | "warhead-85mm";

export interface AmmoCrafterSpec {
  payload: AmmoPayloadId;
  radialSides: number; // 4..20 N-gon for hero LOD0 (chains down to 2-gon billboard)
  caliberScale: number; // 0.65..1.75 radial multiplier
  lengthScale: number; // 0.70..1.65 length multiplier
}

export interface AmmoLodGeometrySet {
  projectileLod0: THREE.BufferGeometry;
  projectileLod1: THREE.BufferGeometry;
  projectileLod2: THREE.BufferGeometry;
  casingLod0: THREE.BufferGeometry;
  casingLod1: THREE.BufferGeometry;
  casingLod2: THREE.BufferGeometry;
  /** Exact casing base-to-mouth height in SI meters so upright cartridges stand flush on Y=0 */
  caseLengthM: number;
  /** Local Z offset for upright casing center above pedestal (`caseLengthM * 0.5`) */
  uprightCaseZ: number;
  /** Local Z offset for upright projectile seated cleanly into the casing mouth */
  uprightProjZ: number;
  /** Total assembled cartridge height in SI meters */
  totalHeightM: number;
  triCounts: { lod0: number; lod1: number; lod2: number };
  dispose: () => void;
}

function countGeoTris(g: THREE.BufferGeometry): number {
  if (g.index) return Math.round(g.index.count / 3);
  return Math.round((g.attributes.position?.count ?? 0) / 3);
}

function computeAmmoDimensionsAndBuilders(
  archetypeId: ArmorySupportedArchetypeId,
  crafterSpec: AmmoCrafterSpec,
) {
  const rScale = Math.max(0.65, Math.min(1.75, crafterSpec.caliberScale));
  const lScale = Math.max(0.7, Math.min(1.65, crafterSpec.lengthScale));
  const payload = crafterSpec.payload;

  let baseR = 0.0046;
  let projL = 0.015;
  let caseL = 0.019;

  if (payload === "warhead-85mm") {
    baseR = 0.024;
    projL = 0.096;
    caseL = 0.072;
  } else if (payload === "grenade-40mm") {
    baseR = 0.0195;
    projL = 0.052;
    caseL = 0.046;
  } else if (payload === "hull-12ga") {
    baseR = 0.0094;
    projL = 0.02;
    caseL = 0.056;
  } else if (payload === "rifle-762") {
    baseR = 0.006;
    projL = 0.026;
    caseL = 0.051;
  } else if (payload === "spire-556") {
    baseR = 0.0048;
    projL = 0.019;
    caseL = 0.042;
  } else if (payload === "magnum-44") {
    baseR = 0.0056;
    projL = 0.018;
    caseL = 0.0326;
  } else if (payload === "heavy-45") {
    baseR = 0.0058;
    projL = 0.0165;
    caseL = 0.0228;
  } else if (archetypeId === "rpg" && payload === "service-9mm") {
    baseR = 0.0046;
    projL = 0.015;
    caseL = 0.019;
  }

  const R = baseR * rScale;
  const L = projL * lScale;
  const cL = caseL * lScale;
  const maxRadiusM = payload === "warhead-85mm" ? R * 1.25 : R * 1.22;

  const makeProjectile = (sides: number): THREE.BufferGeometry => {
    let pts: [number, number][];
    if (payload === "warhead-85mm") {
      pts = [
        [0.0001, -L * 0.5],
        [R * 0.46, -L * 0.5],
        [R * 0.52, -L * 0.22],
        [R * 1.25, L * 0.08],
        [R * 1.18, L * 0.28],
        [R * 0.36, L * 0.62],
        [R * 0.14, L * 0.72],
        [0.0001, L * 0.75],
      ];
    } else if (payload === "grenade-40mm") {
      pts = [
        [0.0001, -L * 0.48],
        [R * 0.96, -L * 0.48],
        [R * 0.98, L * 0.08],
        [R * 0.84, L * 0.36],
        [R * 0.48, L * 0.54],
        [0.0001, L * 0.6],
      ];
    } else if (payload === "spire-556" || payload === "rifle-762") {
      const neckR = R * 0.64;
      pts = [
        [0.0001, -L * 0.5],
        [neckR * 0.84, -L * 0.5],
        [neckR, -L * 0.34],
        [neckR, L * 0.02],
        [neckR * 0.68, L * 0.36],
        [0.0001, L * 0.66],
      ];
    } else if (payload === "hull-12ga") {
      pts = [
        [0.0001, -L * 0.45],
        [R * 0.92, -L * 0.45],
        [R * 0.92, L * 0.18],
        [R * 0.72, L * 0.42],
        [0.0001, L * 0.5],
      ];
    } else if (payload === "heavy-45" || payload === "magnum-44") {
      pts = [
        [0.0001, -L * 0.46],
        [R, -L * 0.46],
        [R, L * 0.08],
        [R * 0.78, L * 0.38],
        [R * 0.42, L * 0.46],
        [R * 0.26, L * 0.34],
        [0.0001, L * 0.34],
      ];
    } else {
      pts = [
        [0.0001, -L * 0.46],
        [R, -L * 0.46],
        [R, L * 0.06],
        [R * 0.78, L * 0.38],
        [0.0001, L * 0.56],
      ];
    }
    return lathe(pts, sides);
  };

  const makeCasing = (sides: number): THREE.BufferGeometry => {
    const cR = R * 1.06;
    if (payload === "spire-556" || payload === "rifle-762") {
      const neckR = R * 0.7;
      const pts: [number, number][] = [
        [0.0001, -cL * 0.5],
        [cR * 1.04, -cL * 0.5],
        [cR * 1.04, -cL * 0.44],
        [cR * 0.88, -cL * 0.4],
        [cR, -cL * 0.34],
        [cR * 0.96, cL * 0.18],
        [neckR, cL * 0.32],
        [neckR, cL * 0.5],
        [neckR * 0.84, cL * 0.5],
        [neckR * 0.84, cL * 0.24],
        [0.0001, cL * 0.24],
      ];
      return lathe(pts, sides);
    }
    if (payload === "hull-12ga" || payload === "grenade-40mm") {
      const pts: [number, number][] = [
        [0.0001, -cL * 0.5],
        [cR * 1.12, -cL * 0.5],
        [cR * 1.12, -cL * 0.45],
        [cR * 1.02, -cL * 0.44],
        [cR, cL * 0.5],
        [cR * 0.88, cL * 0.5],
        [cR * 0.88, cL * 0.28],
        [0.0001, cL * 0.28],
      ];
      return lathe(pts, sides);
    }
    if (payload === "warhead-85mm") {
      const stemR = R * 0.48;
      const pts: [number, number][] = [
        [0.0001, -cL * 0.5],
        [stemR * 1.18, -cL * 0.5],
        [stemR * 0.94, -cL * 0.32],
        [stemR, cL * 0.5],
        [stemR * 0.82, cL * 0.5],
        [0.0001, cL * 0.25],
      ];
      return lathe(pts, sides);
    }
    const rimMul = payload === "magnum-44" ? 1.16 : 1.06;
    const pts: [number, number][] = [
      [0.0001, -cL * 0.5],
      [cR * rimMul, -cL * 0.5],
      [cR * rimMul, -cL * 0.42],
      [cR * 0.9, -cL * 0.36],
      [cR, -cL * 0.28],
      [cR * 0.98, cL * 0.5],
      [cR * 0.84, cL * 0.5],
      [cR * 0.84, cL * 0.2],
      [0.0001, cL * 0.2],
    ];
    return lathe(pts, sides);
  };

  const uprightCaseZ = cL * 0.5;
  const uprightProjZ = cL + L * 0.24;
  const totalHeightM =
    cL + L * (payload === "warhead-85mm" ? 0.99 : payload === "spire-556" ? 0.9 : 0.78);

  return {
    cL,
    uprightCaseZ,
    uprightProjZ,
    totalHeightM,
    maxRadiusM,
    makeProjectile,
    makeCasing,
  };
}

/**
 * Parametric cartridge generator (`LOD0` N-gon up to 20-gon, `LOD1` 6-gon, `LOD2` 3-gon).
 */
export function buildAmmoLodSet(
  archetypeId: ArmorySupportedArchetypeId,
  radialSides: number,
  crafterSpec: AmmoCrafterSpec,
): AmmoLodGeometrySet {
  const n0 = Math.max(3, Math.min(20, Math.round(radialSides)));
  const { cL, uprightCaseZ, uprightProjZ, totalHeightM, makeProjectile, makeCasing } =
    computeAmmoDimensionsAndBuilders(archetypeId, crafterSpec);

  const projectileLod0 = makeProjectile(n0);
  const projectileLod1 = makeProjectile(6);
  const projectileLod2 = makeProjectile(3);

  const casingLod0 = makeCasing(n0);
  const casingLod1 = makeCasing(6);
  const casingLod2 = makeCasing(3);

  return {
    projectileLod0,
    projectileLod1,
    projectileLod2,
    casingLod0,
    casingLod1,
    casingLod2,
    caseLengthM: cL,
    uprightCaseZ,
    uprightProjZ,
    totalHeightM,
    triCounts: {
      lod0: countGeoTris(projectileLod0) + countGeoTris(casingLod0),
      lod1: countGeoTris(projectileLod1) + countGeoTris(casingLod1),
      lod2: countGeoTris(projectileLod2) + countGeoTris(casingLod2),
    },
    dispose: () => {
      projectileLod0.dispose();
      projectileLod1.dispose();
      projectileLod2.dispose();
      casingLod0.dispose();
      casingLod1.dispose();
      casingLod2.dispose();
    },
  };
}
