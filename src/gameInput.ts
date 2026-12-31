import { useButtonStore, useJoystickStore } from "@pinkaphant/ecctrl/input";
import { isDriverShortcut } from "./driverKeys.ts";
import type { KolmoDriverKeys } from "./runtime/player.ts";

const tapCodes = new Set(["KeyJ", "KeyK", "Digit1", "KeyL", "KeyR", "KeyV", "KeyE", "KeyF"]);

export function typingTarget(): boolean {
    if (typeof document === "undefined") return false;
    const node = document.activeElement;
    if (!node) return false;
    const tag = node.tagName;
    if (tag === "BUTTON") return !node.closest("[data-kolmo-hud]");
    return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (node instanceof HTMLElement && node.isContentEditable);
}

const neutral = {
    forward: false, backward: false, leftward: false, rightward: false,
    jump: false, run: false, brake: false, interact: false, flip: false,
    toggleView: false, toggleLights: false, yawLeft: false, yawRight: false, descend: false,
} satisfies KolmoDriverKeys;
const released = { x: 0, y: 0, jump: false, interact: false, brake: false, run: false };

// The keyboard, gamepad and ecctrl stores are physical devices shared by the page.
// Only their owner may sample them. Commands and queued events belong to one Game.
const connected = new Set<GameInput>();
let active: GameInput | undefined;

export class GameInput {
    private host: HTMLElement | null = null;
    private acceptsInput = () => true;
    private readonly pressed = new Set<string>();
    private readonly taps = new Set<string>();
    private readonly keys: KolmoDriverKeys = { ...neutral };
    private readonly touch = { ...released };
    private readonly look = { x: 0, y: 0 };

    get hasDevices(): boolean {
        return active === this && this.acceptsInput() && !typingTarget();
    }

    private readonly reset = () => {
        this.pressed.clear();
        this.taps.clear();
        this.resetTouch();
        this.clearLook();
        if (active === this) {
            const sticks = useJoystickStore.getState();
            for (const id of ["default", "left", "right"]) sticks.resetJoystick(id);
            useButtonStore.getState().resetAllButtons();
        }
    };

    owns(node: Element): boolean {
        return !!this.host?.contains(node);
    }

    bind(host: HTMLElement, acceptsInput = () => true): () => void {
        this.host = host;
        this.acceptsInput = acceptsInput;
        const activate = () => {
            if (active === this) return;
            active?.reset();
            active = this;
        };
        const down = (event: KeyboardEvent) => {
            if (!this.hasDevices || isDriverShortcut(event)) return;
            const code = event.code;
            if (event.repeat && !this.pressed.has(code)) return;
            if (!event.repeat && tapCodes.has(code)) {
                // The last window command wins even when two taps land between frames.
                if (code === "KeyJ") this.taps.delete("KeyK");
                if (code === "KeyK") this.taps.delete("KeyJ");
                this.taps.add(code === "KeyF" ? "KeyE" : code);
            }
            if (code === "Space" || code.startsWith("Arrow")) event.preventDefault();
            this.pressed.add(code);
        };
        const up = (event: KeyboardEvent) => this.pressed.delete(event.code);
        connected.add(this);
        active ??= this;
        host.addEventListener("pointerdown", activate, true);
        host.addEventListener("focusin", activate);
        window.addEventListener("keydown", down);
        window.addEventListener("keyup", up);
        window.addEventListener("blur", this.reset);
        return () => {
            host.removeEventListener("pointerdown", activate, true);
            host.removeEventListener("focusin", activate);
            window.removeEventListener("keydown", down);
            window.removeEventListener("keyup", up);
            window.removeEventListener("blur", this.reset);
            this.reset();
            this.host = null;
            connected.delete(this);
            if (active === this) active = connected.values().next().value;
        };
    }

    discardCommands(): void {
        this.taps.clear();
        this.pressed.clear();
        this.resetTouch();
        this.clearLook();
    }

    setTouchAxes = (patch: Partial<typeof released>): void => {
        if (this.acceptsInput()) Object.assign(this.touch, patch);
    };

    resetTouch = (): void => {
        Object.assign(this.touch, released);
    };

    pushLook = (dx: number, dy: number): void => {
        if (!this.acceptsInput()) return;
        this.look.x += dx;
        this.look.y += dy;
    };

    clearLook(): void {
        this.look.x = this.look.y = 0;
    }

    get touchAxes(): Readonly<{ x: number; y: number }> {
        return this.touch;
    }

    get pendingLook(): Readonly<typeof this.look> {
        return this.look;
    }

    consumeWindowTarget(): 0 | 1 | undefined {
        if (this.taps.delete("KeyJ")) return 1;
        if (this.taps.delete("KeyK")) return 0;
    }

    consumeTap(action: "interact" | "view" | "lights" | "flip" | "weapon"): boolean {
        if (action === "weapon") return this.taps.delete("Digit1");
        if (action === "flip") return this.taps.delete("KeyR");
        if (action === "view") return this.taps.delete("KeyV");
        if (action === "lights") return this.taps.delete("KeyL");
        return this.taps.delete("KeyE");
    }

    readKeys = (): KolmoDriverKeys => {
        if (!this.hasDevices && this !== standalone) {
            this.taps.clear();
            return Object.assign(this.keys, neutral);
        }
        const { keys, pressed, touch } = this;
        const buttons = useButtonStore.getState().buttons;
        keys.forward = pressed.has("KeyW") || pressed.has("ArrowUp") || !!buttons.forward;
        keys.backward = pressed.has("KeyS") || pressed.has("ArrowDown") || !!buttons.backward;
        keys.leftward = pressed.has("KeyA") || pressed.has("ArrowLeft");
        keys.rightward = pressed.has("KeyD") || pressed.has("ArrowRight");
        keys.jump = pressed.has("Space") || touch.jump || !!buttons.jump;
        keys.run = pressed.has("ShiftLeft") || pressed.has("ShiftRight") || touch.run || !!buttons.run;
        keys.brake = pressed.has("KeyC") || touch.brake || !!buttons.brake;
        keys.interact = pressed.has("KeyE") || pressed.has("KeyF") || touch.interact || !!buttons.interact;
        keys.flip = pressed.has("KeyR") || !!buttons.flip;
        keys.toggleView = pressed.has("KeyV") || !!buttons.view;
        keys.toggleLights = pressed.has("KeyL") || !!buttons.lights;
        keys.yawLeft = pressed.has("KeyQ");
        keys.yawRight = pressed.has("KeyZ");
        keys.descend = pressed.has("ControlLeft") || pressed.has("ControlRight");
        return keys;
    };
}

// Keep the public readKeys() API usable outside a Canvas, including headless tests.
const standalone = new GameInput();
export function readKeys(): KolmoDriverKeys {
    return (active ?? standalone).readKeys();
}
