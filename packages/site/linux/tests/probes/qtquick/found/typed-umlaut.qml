import QtQuick
import QtQuick.Controls
import QtQuick.Dialogs
import Probe
ApplicationWindow {
    width: 800; height: 600; visible: true
    TextField { id: tf; x: 20; y: 20; width: 300; onAccepted: { Probe.say("typed " + text); text = "" } }
    Button { x: 20; y: 100; width: 100; height: 40; text: "File"; onClicked: fd.open() }
    FileDialog { id: fd; onAccepted: Probe.say("accepted"); onRejected: Probe.say("rejected"); onVisibleChanged: Probe.say("visible " + visible) }
    Timer { interval: 200; running: true; onTriggered: Probe.say("ready") }
}
