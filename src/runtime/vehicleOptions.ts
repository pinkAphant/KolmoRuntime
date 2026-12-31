import type { KhrExportNodeSpec } from "@khr3/core";
import { propellerExtras, wheelExtras } from "./vehicleGlb.ts";
import type { KolmoAssetBundle } from "./bundle.ts";

/** Rebuild the ecctrl node metadata when mounting an in-memory bundle. */
export function vehicleAssemblyOptions(bundle: KolmoAssetBundle) {
    const nodes: KhrExportNodeSpec[] = [];
    for (const w of bundle.wheels) {
        nodes.push({
            nodeName: w.nodeName,
            trigger: { shape: { type: "cylinder", height: w.width, radiusTop: w.radius, radiusBottom: w.radius } },
            extras: {
                ecctrl: {
                    ...w.object.userData.ecctrl,
                    ...wheelExtras.parse(w),
                    id: w.nodeName,
                    driveWheel: w.drive,
                    brakeWheel: w.brake,
                    ...(!w.brake && { maxBrakeTorque: 0 }),
                },
            },
        });
    }
    for (const p of bundle.propellers) {
        nodes.push({ nodeName: p.nodeName, extras: { ecctrl: { id: p.nodeName, ...propellerExtras.parse(p) } } });
    }

    const seen = new Set([...bundle.bodies.map(b => b.nodeName), ...nodes.map(n => n.nodeName)]);
    for (const [key, pose] of Object.entries(bundle.socketPoses)) {
        const node = bundle.scene.getObjectByName(pose.name) ?? bundle.scene.getObjectByName(key);
        if (!node?.name || seen.has(node.name)) continue;
        seen.add(node.name);
        nodes.push({ node, extras: { socketId: pose.name } });
    }

    const ecctrl = {
        ...bundle.scene.userData.ecctrl,
        ...(bundle.tune && { tune: bundle.tune }),
        ...(bundle.droneTune && { droneTune: bundle.droneTune }),
        ...(bundle.heliTune && { heliTune: bundle.heliTune }),
        ...(bundle.flightTune && { flightTune: bundle.flightTune }),
        sockets: bundle.sockets,
        socketPoses: bundle.socketPoses,
    };
    return { nodes, sceneExtras: { ecctrl } };
}
