import QtQuick
import QtQuick.Controls
import QtQuick.Controls.Fusion
import Probe
ApplicationWindow {
    id: win; width: 200; height: 200; visible: true
    SystemPalette { id: s }
    Component.onCompleted: {
        for (const k of ["window","windowText","base","alternateBase","text","button","buttonText","highlight","highlightedText","light","midlight","dark","mid","shadow","accent","placeholderText"]) Probe.say("pal " + k + " " + win.palette[k] + " " + s[k])
        Probe.say("style " + Qt.application.name + " font " + Qt.application.font.family + " " + Qt.application.font.pointSize + " " + Qt.application.font.pixelSize)
        Qt.quit()
    }
}
