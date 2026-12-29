// Every type of types.js made once, inside a window that is shown: what a type gives that Linux does not is a fault.
import QtQuick
import Probe
import "types.js" as List

Window {
    id: win
    width: 800; height: 600; visible: true
    property int next: args.length ? Number(args[0]) : 0
    property var skip: args.slice(1)
    Item { id: stage; anchors.fill: parent }
    function one(row) {
        const [mod, type, how] = row
        Probe.say("# " + mod + " " + type)
        let result = "made"
        try {
            if (how === "singleton" || how === "value") {
                const o = Qt.createQmlObject("import " + mod + "\nimport QtQml\nQtObject { property var p: typeof " + type + " }", stage)
                result = "is " + o.p
                o.destroy()
            } else {
                const o = Qt.createQmlObject("import " + mod + "\n" + type + " {}", stage)
                result = o ? "made" : "null"
                if (o) o.destroy()
            }
        } catch (e) {
            result = "error " + (e.qmlErrors ? e.qmlErrors[0].message : e.message)
        }
        Probe.say("type " + mod + " " + type + " " + result)
    }
    // A turn of the event loop between types, so that what one destroys is gone before the next.
    Timer {
        interval: 1; running: true; repeat: true
        onTriggered: {
            if (win.next < List.types.length) { const row = List.types[win.next++]; if (skip.indexOf(row[0] + "/" + row[1]) < 0) win.one(row); else Probe.say("type " + row[0] + " " + row[1] + " skipped") }
            else { running = false; Probe.say("types done " + win.next); Qt.quit() }
        }
    }
}
