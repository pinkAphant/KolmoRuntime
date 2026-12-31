import { useEffect, useRef } from "react";
/** Replace individual recordings without touching the simulation or its UI. */
export const fieldSounds = {
    drive: "/audio/drive.mp3",
    wind: "/audio/wind.mp3",
    latch: "/audio/latch.mp3",
};

type Voice = { gain: GainNode; source: AudioBufferSourceNode };
function createMix(context: AudioContext, signal: AbortSignal) {
    const master = context.createGain();
    master.gain.value = 0;
    master.connect(context.destination);
    let motor: Voice | undefined, wind: Voice | undefined, latch: AudioBuffer | undefined;
    let previous: boolean | undefined;
    function play(buffer: AudioBuffer, volume: number, loop: boolean) {
        const gain = context.createGain();
        gain.gain.value = volume;
        const source = context.createBufferSource();
        source.buffer = buffer;
        source.loop = loop;
        source.connect(gain).connect(master);
        source.onended = () => { source.disconnect(); gain.disconnect(); };
        source.start();
        return { source, gain };
    }
    async function load(key: keyof typeof fieldSounds) {
        const response = await fetch(fieldSounds[key], { signal });
        if (!response.ok) throw Error("Could not load " + fieldSounds[key]);
        const audio = await context.decodeAudioData(await response.arrayBuffer());
        if (signal.aborted) return;
        if (key === "drive") motor = play(audio, 0, true);
        if (key === "wind") wind = play(audio, 0, true);
        if (key === "latch") latch = audio;
    }
    for (const key of ["wind", "drive", "latch"] as const)
        void load(key).catch(error => { if (!signal.aborted) console.warn(error); });
    const targets = new Map<AudioParam, number>();
    function ramp(param: AudioParam, value: number) {
        const target = Math.round(value * 100) / 100;
        if (targets.get(param) === target) return;
        targets.set(param, target);
        param.setTargetAtTime(target, context.currentTime, 0.055);
    }
    return {
        audible(on: boolean) { ramp(master.gain, on ? 0.8 : 0); },
        update(driving: boolean, rpm: number, throttle: number, speed: number) {
            if (previous !== undefined && previous !== driving && latch) play(latch, 0.75, false);
            previous = driving;
            if (wind) ramp(wind.gain.gain, 0.14 + Math.min(0.31, speed / 360));
            if (!motor) return;
            ramp(motor.gain.gain, driving ? 0.4 + 0.4 * Math.abs(throttle) : 0);
            ramp(motor.source.playbackRate, Math.max(0.52, Math.min(2.5, rpm / 2400)));
        },
    };
}

/** Initialize audio only after a user gesture. */
export function useDriveSound() {
    const mix = useRef<ReturnType<typeof createMix> | null>(null);
    useEffect(() => {
        if (typeof AudioContext === "undefined") return;
        let context: AudioContext | undefined;
        const controller = new AbortController();
        const start = () => {
            if (document.hidden) return;
            if (!context) {
                context = new AudioContext();
                mix.current = createMix(context, controller.signal);
            }
            if (context.state === "suspended") void context.resume();
            mix.current?.audible(true);
        };
        const options = { signal: controller.signal };
        window.addEventListener("pointerdown", start, options);
        window.addEventListener("keydown", start, options);
        return () => {
            controller.abort();
            mix.current = null;
            void context?.close();
        };
    }, []);
    useEffect(() => {
        const sync = () => mix.current?.audible(!document.hidden);
        sync();
        document.addEventListener("visibilitychange", sync);
        return () => document.removeEventListener("visibilitychange", sync);
    }, []);
    return mix;
}
