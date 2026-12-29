// particles.qml: each way ImageParticle draws (its shaders change with what is asked of it), the same cell of particles
// counted on Linux and in the tab.
import QtQuick
import QtQuick.Particles
import Probe

Window {
    id: win
    width: 800; height: 600; visible: true; color: "white"
    readonly property string dot: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='16' height='16'><circle cx='8' cy='8' r='7' fill='white'/></svg>"
    component Cell: Item {
        id: c
        property alias particle: holder.data
        property alias system: sys
        width: 200; height: 200
        ParticleSystem { id: sys }
        Item { id: holder }
        Emitter { system: sys; anchors.centerIn: parent; emitRate: 200; lifeSpan: 1000; size: 16; velocity: AngleDirection { angleVariation: 360; magnitude: 30 } }
    }
    Cell { id: a; x: 0; particle: ImageParticle { system: a.system; source: win.dot } }
    Cell { id: b; x: 200; particle: ImageParticle { system: b.system; source: win.dot; color: "blue" } }
    Cell { id: c; x: 400; particle: ImageParticle { system: c.system; source: win.dot; color: "red"; rotationVariation: 180 } }
    Cell { id: d; x: 600; particle: ImageParticle { system: d.system; source: win.dot; colorTable: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='64' height='4'><rect width='64' height='4' fill='green'/></svg>" } }
    Cell { id: e; x: 0; y: 200; particle: ImageParticle { system: e.system; source: "dot.png" } }
    Cell { id: f; x: 200; y: 200; particle: ImageParticle { system: f.system; sprites: Sprite { source: "dot.png"; frameCount: 1; frameWidth: 16; frameHeight: 16 } } }
    Cell { id: g; x: 400; y: 200; particle: ImageParticle { system: g.system; source: "dot.png"; color: "black"; sizeTable: "dot.png"; opacityTable: "dot.png" } }
    Timer { interval: 3000; running: true; onTriggered: {
        const names = ["plain", "colour", "rotated", "colorTable", "pngfile", "sprite", "tables"]
        const at = [[0, 0], [200, 0], [400, 0], [600, 0], [0, 200], [200, 200], [400, 200]]
        for (let i = 0; i < names.length; i++) {
            const n = Probe.inked(win, at[i][0], at[i][1], 200, 200)
            Probe.say((n > 300 ? "ok " : "not ok ") + "particles:" + names[i] + " " + n)
        }
        Probe.say("particles done")
    } }
}
