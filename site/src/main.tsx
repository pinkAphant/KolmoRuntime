import { useRef, type RefObject } from "react";
import { createRoot } from "react-dom/client";
import { useFrame } from "@react-three/fiber";
import { Game } from "../../src/Game.tsx";
import { usePlay, usePilotSession } from "../../src/playContext.ts";
import { PlayWorld } from "./PlayWorld.tsx";
import { useDriveSound } from "./driveSound.ts";
import "./hud.css";

type SpeedRef = { speed: RefObject<HTMLElement | null> };

function Instruments({ speed }: SpeedRef) {
    const { player } = usePlay();
    const sound = useDriveSound();
    useFrame(() => {
        const car = player.vehicle?.ref.current;
        const velocity = car?.currLinVel;
        const kmh = velocity ? Math.round(Math.hypot(velocity.x, velocity.z) * 3.6) : 0;
        if (speed.current && speed.current.textContent !== String(kmh)) speed.current.textContent = String(kmh);
        const input = car?.input;
        const throttle = Number(!!input?.forward) - Number(!!input?.backward) + (input?.joystickL?.y ?? 0);
        sound.current?.update(!!car, car?.engineRPM ?? 0, throttle, kmh);
    });
    return null;
}

function Hud({ speed }: SpeedRef) {
    const { vehicle, nearby, armed, perspective } = usePilotSession();
    return <div className="hud" data-view={perspective}>
        {!vehicle && armed && perspective === "fps" && <span className="reticle" />}
        {vehicle && <div className="speed"><strong ref={speed}>0</strong> km/h</div>}
        <div className="keys">
            <span><kbd>WASD</kbd>{vehicle ? "Drive" : "Move"}</span>
            <span><kbd>V</kbd>View</span>
            {vehicle
                ? <span><kbd>C</kbd>Brake</span>
                : <span><kbd>1</kbd>{armed ? "Holster" : "Sidearm"}</span>}
        </div>
        {(vehicle || nearby) && <div className="prompt">
            <kbd>E</kbd>{vehicle ? "Exit" : "Enter"} {(vehicle ?? nearby)?.label}
        </div>}
    </div>;
}

function WildyGame() {
    const speed = useRef<HTMLElement>(null);
    return <Game shadows overlay={<Hud speed={speed} />}>
        <PlayWorld />
        <Instruments speed={speed} />
    </Game>;
}

createRoot(document.getElementById("root")!).render(<WildyGame />);
