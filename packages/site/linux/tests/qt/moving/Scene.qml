import QtQuick
import QtQuick.Window

// Much that moves at once: 150 turning rectangles, a sliding bar and a gradient, so that every frame is drawn anew.
Window {
    id: window
    width: 800
    height: 600
    visible: true
    color: "#202830"
    // The number of turning squares: a number among the arguments, else 150.
    readonly property int squares: Number(Qt.application.arguments.slice(1).find(a => /^\d+$/.test(a)) ?? 150)
    Repeater {
        model: window.squares
        Rectangle {
            required property int index
            x: 20 + (index % 15) * 51
            y: 20 + Math.floor(index / 15) * 52
            width: 40
            height: 40
            radius: 8
            antialiasing: true
            color: Qt.hsva((index % 30) / 30, 0.6, 0.9, 1)
            RotationAnimation on rotation { from: 0; to: 360; duration: 2000 + (index % 7) * 300; loops: Animation.Infinite }
            Text { anchors.centerIn: parent; text: index; color: "white" }
        }
    }
    Rectangle {
        y: 560
        width: 200
        height: 24
        gradient: Gradient { GradientStop { position: 0; color: "#3daee9" } GradientStop { position: 1; color: "#1d6e99" } }
        SequentialAnimation on x {
            loops: Animation.Infinite
            NumberAnimation { from: 0; to: 600; duration: 2000 }
            NumberAnimation { from: 600; to: 0; duration: 2000 }
        }
    }
}
