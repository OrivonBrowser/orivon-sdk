// input.qml: controls at fixed places, driven by the steps of qml/input.json; each says what reached it.
import QtQuick
import QtQuick.Controls
import QtQuick.Controls.Fusion
import QtQuick.Dialogs
import Probe

ApplicationWindow {
    id: win
    width: 800; height: 600; visible: true
    Button { id: b; x: 20; y: 20; width: 120; height: 40; text: "Press"; onClicked: Probe.say("button clicked"); onDoubleClicked: Probe.say("button double"); onPressAndHold: Probe.say("button hold"); ToolTip.visible: hovered; ToolTip.text: "tip"; ToolTip.onVisibleChanged: if (ToolTip.visible) Probe.say("tooltip shown") }
    TextField { id: tf; x: 20; y: 80; width: 200; height: 40; onTextChanged: Probe.say("field " + text); onAccepted: Probe.say("accepted " + text) }
    TextField { x: 240; y: 80; width: 140; height: 40; onTextChanged: Probe.say("field2 " + text); onActiveFocusChanged: Probe.say("field2 focus " + activeFocus) }
    Slider { x: 20; y: 140; width: 200; height: 30; from: 0; to: 100; onPressedChanged: if (!pressed) Probe.say("slider " + Math.round(value / 10) * 10) }
    CheckBox { x: 20; y: 180; height: 30; text: "check"; onToggled: Probe.say("check " + checked) }
    Switch { x: 140; y: 180; height: 30; onToggled: Probe.say("switch " + checked) }
    SpinBox { x: 20; y: 220; width: 140; height: 30; editable: true; to: 1000; onValueModified: Probe.say("spin " + value) }
    ComboBox { x: 20; y: 260; width: 160; height: 30; model: ["one", "two", "three", "four"]; onActivated: (i) => Probe.say("combo " + i) }
    Button { x: 20; y: 300; width: 100; height: 30; text: "Dialog"; onClicked: dlg.open() }
    Button { x: 130; y: 300; width: 100; height: 30; text: "File"; onClicked: fd.open() }
    Dialog { id: dlg; anchors.centerIn: parent; title: "T"; standardButtons: Dialog.Ok | Dialog.Cancel; onAccepted: Probe.say("dialog accepted"); onRejected: Probe.say("dialog rejected"); onOpened: Probe.say("dialog opened " + x + "," + y + " " + width + "x" + height) ; Label { text: "body" } }
    FileDialog { id: fd; onAccepted: Probe.say("file " + selectedFile); onRejected: Probe.say("file rejected"); onVisibleChanged: Probe.say("file dialog " + visible) }
    ListView { id: list; x: 400; y: 20; width: 180; height: 300; clip: true; model: 1000
        delegate: ItemDelegate { width: 180; height: 30; text: "row " + index; onClicked: Probe.say("row " + index) }
        onMovementEnded: Probe.say("list moved " + (contentY > 0 ? "down" : "top"))
        ScrollBar.vertical: ScrollBar {} }
    TableView { id: tv; x: 590; y: 20; width: 190; height: 300; clip: true; model: 100000; columnSpacing: 1; rowSpacing: 1
        delegate: Rectangle { implicitWidth: 180; implicitHeight: 24; color: row % 2 ? "#eee" : "#ccc"; Text { anchors.centerIn: parent; text: "cell " + row } }
        onContentYChanged: win.seenTable = true }
    property bool seenTable: false
    Shortcut { sequences: [StandardKey.Save]; onActivated: Probe.say("shortcut save") }
    Shortcut { sequence: "Ctrl+Q"; onActivated: Probe.say("shortcut quit") }
    Shortcut { sequence: "F5"; onActivated: Probe.say("shortcut f5") }
    Item { focus: true; x: 0; y: 0; Keys.onPressed: (e) => Probe.say("key " + e.key + " " + e.text + " " + e.modifiers) }
    Rectangle { x: 400; y: 350; width: 180; height: 100; color: "#cde"
        MouseArea { anchors.fill: parent; acceptedButtons: Qt.LeftButton | Qt.RightButton | Qt.MiddleButton; hoverEnabled: true; cursorShape: Qt.PointingHandCursor
            onClicked: (m) => { Probe.say("area click " + m.button); if (m.button === Qt.RightButton) menu.popup() }
            onDoubleClicked: Probe.say("area double"); onPressAndHold: Probe.say("area hold"); onEntered: Probe.say("area entered")
            onWheel: (w) => Probe.say("area wheel " + Math.sign(w.angleDelta.y) + " " + Math.abs(w.angleDelta.y)) } }
    Menu { id: menu; MenuItem { text: "Copy"; onTriggered: Probe.say("menu copy") } MenuItem { text: "Paste"; onTriggered: Probe.say("menu paste") } onOpened: Probe.say("menu opened " + x + "," + y) }
    Rectangle { id: drag; x: 400; y: 480; width: 40; height: 40; color: "red"
        DragHandler { onActiveChanged: if (!active) Probe.say("drag " + Math.round(drag.x) + "," + Math.round(drag.y)) } }
    TapHandler { onTapped: (p, button) => Probe.say("tap " + Math.round(p.position.x) + "," + Math.round(p.position.y)) }
    Timer { interval: 200; running: true; onTriggered: Probe.say("ready") }
}
