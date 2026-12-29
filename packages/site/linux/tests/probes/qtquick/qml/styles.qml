// styles.qml [picture]: every control of Qt Quick Controls in one window, in the style of QT_QUICK_CONTROLS_STYLE.
import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import Probe

ApplicationWindow {
    id: win
    width: 800; height: 600; visible: true
    header: ToolBar { RowLayout { anchors.fill: parent; ToolButton { text: "Tool" } ToolSeparator {} Label { text: "header"; Layout.fillWidth: true } TabBar { TabButton { text: "One" } TabButton { text: "Two" } } } }
    menuBar: MenuBar { Menu { title: "File"; Action { text: "Open" } } Menu { title: "Edit" } }
    footer: PageIndicator { count: 4; currentIndex: 1 }
    GridLayout {
        x: 8; y: 8; columns: 4; columnSpacing: 12; rowSpacing: 8
        Button { text: "Button" } Button { text: "Flat"; flat: true } Button { text: "Checked"; checkable: true; checked: true } Button { text: "Disabled"; enabled: false }
        RoundButton { text: "R" } DelayButton { text: "Delay"; progress: 0.5 } CheckBox { text: "Check"; checked: true } RadioButton { text: "Radio"; checked: true }
        Switch { text: "Switch"; checked: true } Slider { value: 0.6 } RangeSlider { first.value: 0.2; second.value: 0.8 } ProgressBar { value: 0.4 }
        TextField { text: "Field" } TextField { placeholderText: "placeholder" } TextArea { text: "Area\nsecond" } SpinBox { value: 42 }
        ComboBox { model: ["Combo", "b"] } Dial { value: 0.3; Layout.preferredHeight: 70; Layout.preferredWidth: 70 } BusyIndicator { running: false } Tumbler { model: 5; visibleItemCount: 3; Layout.preferredHeight: 80 }
        GroupBox { title: "Group"; Label { text: "inside" } } Frame { Label { text: "framed" } } Pane { Label { text: "pane" } } ItemDelegate { text: "Item" }
        CheckDelegate { text: "CheckD"; checked: true } RadioDelegate { text: "RadioD" } SwipeDelegate { text: "Swipe" } SwitchDelegate { text: "SwitchD" }
        ScrollView { Layout.preferredWidth: 150; Layout.preferredHeight: 60; TextArea { text: "l1\nl2\nl3\nl4\nl5" } ScrollBar.vertical.policy: ScrollBar.AlwaysOn }
        HorizontalHeaderView { Layout.preferredWidth: 150; model: ["A", "B"]; syncView: tv } TableView { id: tv; Layout.preferredWidth: 100; Layout.preferredHeight: 40; model: 2; delegate: Label { text: "c" } }
        SwipeView { Layout.preferredWidth: 100; Layout.preferredHeight: 40; Label { text: "page" } Label { text: "2" } }
    }
    Popup { id: pop; x: 500; y: 420; width: 200; height: 90; visible: true; closePolicy: Popup.NoAutoClose; Label { text: "Popup " + Application.styleHints.colorScheme } }
    Timer { interval: 1500; running: true; onTriggered: { if (args.length) Probe.say("saved " + Probe.save(win, args[0])); Probe.say("styles done") } }
}
