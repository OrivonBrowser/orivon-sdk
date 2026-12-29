// life.qml with steps life.json: an animating window while the tab is hidden, shown again and resized; a Flickable
// dragged with the pointer.
import QtQuick
import Probe

Window {
    id: win
    width: 800; height: 600; visible: true; color: "white"
    property int frames: 0
    onFrameSwapped: frames++
    onWidthChanged: Probe.say("size " + width + "x" + height)
    Rectangle { x: 700; y: 10; width: 60; height: 60; color: "red"; NumberAnimation on rotation { from: 0; to: 360; duration: 1000; loops: Animation.Infinite } }
    Flickable { id: fl; x: 20; y: 100; width: 200; height: 300; contentHeight: 3000; clip: true; onMovementEnded: Probe.say("flick ended moved " + (contentY > 100))
        Rectangle { width: 200; height: 3000; gradient: Gradient { GradientStop { position: 0; color: "black" } GradientStop { position: 1; color: "white" } } } }
    Rectangle { id: corner; anchors.right: parent.right; anchors.bottom: parent.bottom; width: 50; height: 50; color: "blue" }
    Timer { interval: 1000; running: true; repeat: true; property int last: 0; property int n: 0; onTriggered: { n++; Probe.say("second " + n + " frames " + (win.frames - last)); last = win.frames } }
    Timer { interval: 200; running: true; onTriggered: Probe.say("ready") }
}
