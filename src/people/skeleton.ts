/**
 * Stylized nasal bridge in model space (`minY = 0`, `+Z` face forward).
 * The tip is the front cap of `addNasalBridge`, not a guessed eye height.
 */
export function nasalBridgeLayout(heightM: number): {
    readonly cx: number;
    readonly cy: number;
    readonly cz: number;
    readonly w: number;
    readonly h: number;
    readonly d: number;
    readonly tip: readonly [number, number, number];
} {
    const stature = heightM;
    const cx = 0;
    const cy = 0.898 * stature;
    const cz = 0.0725 * stature;
    const w = 0.012 * stature;
    const h = 0.016 * stature;
    const d = 0.012 * stature;
    const hy = h * 0.5;
    const hz = d * 0.5;
    return {
        cx,
        cy,
        cz,
        w,
        h,
        d,
        tip: [cx, cy - hy * 0.35, cz + hz],
    };
}

/** `Socket_Nose` in the head bone's local space. Canonical head joint sits at `headY`. */
export function nasalTipHeadLocal(heightM: number, headY: number): readonly [number, number, number] {
    const [x, y, z] = nasalBridgeLayout(heightM).tip;
    return [x, y - headY, z];
}
