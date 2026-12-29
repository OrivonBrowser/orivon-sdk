// windows.qml [n]: n top-level windows, each drawn by a context of its own, each read back after a second of animation.
import QtQuick
import Probe

QtObject {
    id: root
    property int count: args.length ? Number(args[0]) : 5
    property var colours: ["#ff0000", "#00ff00", "#0000ff", "#ffff00", "#ff00ff", "#00ffff", "#808080", "#804000"]
    property var made: []
    // A display of 16 bits a pixel rounds a colour by a few steps.
    function near(a, b) { return [1, 3, 5].every(i => Math.abs(parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)) <= 8) }
    property Component one: Component {
        Window {
            property string tint: "#000000"
            property int frames: 0
            width: 200; height: 150; visible: true
            Rectangle { id: fill; anchors.fill: parent; color: tint }
            Rectangle { width: 20; height: 20; x: 90; y: 100; color: "white"; NumberAnimation on rotation { from: 0; to: 360; duration: 500; loops: Animation.Infinite } }
            Text { text: "window " + tint; anchors.centerIn: parent }
            onFrameSwapped: frames++
        }
    }
    property Timer timer: Timer {
        interval: 2500; running: true
        onTriggered: {
            for (let i = 0; i < root.made.length; i++) {
                const w = root.made[i]
                const seen = Probe.pixel(w, 10, 10)
                Probe.check("windows:" + (i + 1) + "of" + root.count + ":drawn", root.near(seen, root.colours[i]) && w.frames > 5, seen + " frames " + w.frames)
            }
            Probe.say("windows done")
            Qt.quit()
        }
    }
    Component.onCompleted: {
        for (let i = 0; i < count; i++)
            made.push(one.createObject(null, { tint: colours[i], x: i * 20, y: i * 20 }))
    }
}
