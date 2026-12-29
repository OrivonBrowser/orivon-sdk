import QtQuick
import QtQuick.Controls.Fusion.impl
import Probe
Window { width: 800; height: 600; visible: true
  Item { id: s; anchors.fill: parent }
  Timer { interval: 300; running: true; onTriggered: { const o = Qt.createQmlObject("import QtQuick.Controls.Fusion.impl\nSliderHandle {}", s); Probe.say("made"); o.destroy(); Qt.quit() } }
}
