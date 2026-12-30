// focus.qml: a second window of the same program takes the keyboard, and so does each window opened after another closed.
import QtQuick
import Probe

QtObject {
    id: root
    property var first: Window { width: 300; height: 200; visible: true }
    property var second: null
    property int rounds: 0
    property int missed: 0
    property Component more: Component { Window { width: 200; height: 150; visible: true } }
    property Timer open: Timer { interval: 1500; running: true; onTriggered: { root.second = root.more.createObject(null); root.look.start() } }
    property Timer look: Timer {
        interval: 700
        onTriggered: {
            if (!root.second.active || root.first.active) root.missed++
            root.second.destroy()
            if (++root.rounds < 10) { root.second = root.more.createObject(null); root.look.start(); return }
            Probe.check("focus:new-window", root.missed === 0, root.missed + " of 10 new windows had no keyboard")
            root.back.start()
        }
    }
    property Timer back: Timer {
        interval: 700
        onTriggered: { Probe.check("focus:back-to-first", root.first.active, "first " + root.first.active); Probe.say("focus done"); Qt.quit() }
    }
}
