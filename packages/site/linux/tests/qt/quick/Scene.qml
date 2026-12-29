import QtQuick
import QtQuick.Window

Window {
    width: 320
    height: 240
    visible: true
    color: "#202830"
    Column {
        anchors.centerIn: parent
        spacing: 12
        Rectangle { width: 200; height: 48; radius: 10; color: "#3daee9"
            Text { anchors.centerIn: parent; text: "Qt Quick"; color: "white"; font.pixelSize: 20 } }
        Row {
            spacing: 8
            Repeater {
                model: 5
                Rectangle { required property int index; width: 33; height: 33; radius: index * 4; color: Qt.hsva(index / 5, 0.6, 0.9, 1) }
            }
        }
        Text { color: "#eeeeee"; text: [1, 2, 3, 4].map(n => n * n).reduce((a, b) => a + b, 0) + " = sum of squares" }
    }
}
