// sub.qml: a window inside a window (a Wayland subsurface) is exposed and drawn.
import QtQuick
import Probe

Window {
    id: root
    width: 400; height: 300; visible: true; color: "white"
    Window { id: inner; color: "red"; Rectangle { x: 10; y: 10; width: 30; height: 30; color: "blue" } }
    WindowContainer { x: 50; y: 50; width: 100; height: 100; window: inner }
    Timer {
        interval: 3000; running: true
        onTriggered: { Probe.check("sub:visible", inner.visible, "visible " + inner.visible); Probe.say("sub done") }
    }
}
