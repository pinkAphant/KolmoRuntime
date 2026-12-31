import { makeTerrain, sampleRapierHeightfield } from "@khr3/world";

export interface TerrainWorldOptions {
    /** Unsigned 32-bit seed passed directly to the KHR3 terrain kernel. */
    seed: number;
    tileSize?: number;
    /** Power-of-two cells per side, 1 through 256. */
    segments?: number;
    amplitude?: number;
    wavelength?: number;
    /** Number of tiles to keep on either side of the focus tile. */
    radius?: number;
}

export interface TerrainWorldTile {
    readonly id: string;
    readonly position: [number, number, number];
    readonly size: [number, number];
    readonly segments: number;
    /** Column-major heights shared by Three's Terrain and Rapier. */
    readonly heights: Float32Array;
}

export interface TerrainWorld {
    readonly key: string;
    setFocus(x: number, z: number): void;
    getSnapshot(): readonly TerrainWorldTile[];
    subscribe(listener: () => void): () => void;
    dispose(): void;
}

/** Stream a moving window of KHR3 terrain around the active player. */
export function createTerrainWorld(options: TerrainWorldOptions): TerrainWorld {
    const { seed, tileSize = 128, segments = 64, amplitude = 10, wavelength = 64, radius = 1 } = options;
    if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff ||
        !Number.isInteger(tileSize) || tileSize <= 0 || tileSize > 4096 ||
        !Number.isInteger(segments) || segments < 1 || segments > 256 || (segments & (segments - 1)) !== 0 ||
        !Number.isInteger(radius) || radius < 0 || radius > 4 ||
        !Number.isFinite(amplitude) || amplitude < 0 || !Number.isFinite(wavelength) || wavelength <= 0) {
        throw new RangeError("Invalid terrain world options");
    }
    const key = `terrain-v1:${seed}:${tileSize}:${segments}:${amplitude}:${wavelength}`;
    const active = new Map<string, TerrainWorldTile>();
    const listeners = new Set<() => void>();
    let snapshot: readonly TerrainWorldTile[] = [];
    let centerX = NaN, centerZ = NaN;
    let disposed = false;

    function publish() {
        snapshot = Array.from(active.values());
        for (const listener of listeners) listener();
    }
    function setFocus(x: number, z: number) {
        if (disposed) throw new Error("Terrain world is disposed");
        if (![x, z].every(Number.isFinite)) throw new RangeError("Invalid terrain focus");
        const cx = Math.floor(x / tileSize), cz = Math.floor(z / tileSize);
        if (![cx, cz].every(n => Number.isSafeInteger(n) && Number.isSafeInteger((Math.abs(n) + radius + 1) * tileSize * segments))) {
            throw new RangeError("Terrain focus is outside the supported grid");
        }
        if (cx === centerX && cz === centerZ) return;
        const next = new Map<string, TerrainWorldTile>();
        for (let j = cz - radius; j <= cz + radius; j++) {
            for (let i = cx - radius; i <= cx + radius; i++) {
                const id = `${key}/${i},${j}`;
                const existing = active.get(id);
                if (existing) { next.set(id, existing); continue; }
                const map = makeTerrain(seed, { columns: segments + 1, rows: segments + 1,
                    originX: i * tileSize, originZ: j * tileSize, spacing: tileSize / segments, amplitude, wavelength });
                const tile: TerrainWorldTile = { id, position: [(i + 0.5) * tileSize, 0, (j + 0.5) * tileSize],
                    size: [tileSize, tileSize], segments, heights: sampleRapierHeightfield(map) };
                next.set(id, tile);
            }
        }
        active.clear();
        for (const [id, entry] of next) active.set(id, entry);
        centerX = cx; centerZ = cz;
        publish();
    }
    setFocus(0, 0);
    return {
        key, setFocus,
        getSnapshot: () => snapshot,
        subscribe(listener: () => void) {
            if (disposed) throw new Error("Terrain world is disposed");
            listeners.add(listener);
            return () => { listeners.delete(listener); };
        },
        dispose() {
            if (disposed) return;
            disposed = true;
            active.clear();
            publish();
            listeners.clear();
        },
    };
}
