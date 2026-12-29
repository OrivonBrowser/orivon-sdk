// data.qml: what QML does without a screen: storage, settings, workers, XML, XMLHttpRequest, locale, timers, clipboard
// text. A second run (args: again) reads what the first one stored.
import QtQuick
import QtQuick.LocalStorage
import QtCore
import QtQml.WorkerScript
import QtQml.XmlListModel
import Qt.labs.folderlistmodel
import Probe

Window {
    id: win
    width: 400; height: 300; visible: true
    property bool again: args.indexOf("again") >= 0
    Settings { id: settings; category: "probe"; property int visits: 0; property string note: "" }
    WorkerScript { id: worker; source: "w.js"; onMessage: (m) => Probe.say("worker answered " + m.sum + " " + m.kind) }
    XmlListModel { id: xml; source: "list.xml"; query: "/root/item"; XmlListModelRole { name: "title"; elementName: "title" } XmlListModelRole { name: "n"; attributeName: "n" }
        onStatusChanged: if (status === XmlListModel.Ready) Probe.say("xml " + count + " " + get(0).title + " " + get(count - 1).n) ; else if (status === XmlListModel.Error) Probe.say("xml error " + errorString()) }
    FolderListModel { id: folder; folder: "file:" + ""; nameFilters: ["*.xml", "*.js"]; showDirs: false }
    TextEdit { id: clip; text: "from the program" }
    function db() {
        const d = LocalStorage.openDatabaseSync("probe", "1.0", "a probe", 100000)
        d.transaction((tx) => {
            tx.executeSql("CREATE TABLE IF NOT EXISTS visits(n INTEGER, name TEXT)")
            tx.executeSql("INSERT INTO visits VALUES(?, ?)", [again ? 2 : 1, "Ärger"])
            const r = tx.executeSql("SELECT count(*) AS c, max(n) AS m, max(name) AS s FROM visits")
            Probe.say("sql " + r.rows.item(0).c + " " + r.rows.item(0).m + " " + r.rows.item(0).s)
        })
        let rolled = false
        try { d.transaction((tx) => { tx.executeSql("INSERT INTO visits VALUES(9, 'x')"); throw new Error("no") }) } catch (e) { rolled = true }
        d.readTransaction((tx) => Probe.say("sql rollback " + rolled + " " + tx.executeSql("SELECT count(*) AS c FROM visits WHERE n = 9").rows.item(0).c))
    }
    Component.onCompleted: {
        db()
        settings.visits += 1
        Probe.say("settings visits " + settings.visits + " note " + settings.note)
        settings.note = "kept"
        worker.sendMessage({ n: 1000000 })
        const x = new XMLHttpRequest
        x.onreadystatechange = () => { if (x.readyState === XMLHttpRequest.DONE) Probe.say("xhr file " + x.status + " " + x.responseText.length) }
        x.open("GET", "list.xml"); x.send()
        const y = new XMLHttpRequest
        y.onreadystatechange = () => { if (y.readyState === XMLHttpRequest.DONE) Probe.say("xhr data " + y.status + " " + y.responseText) }
        y.open("GET", "data:text/plain,hello"); y.send()
        clip.selectAll(); clip.copy()
        const paste = Qt.createQmlObject("import QtQuick\nTextEdit {}", win)
        paste.paste()
        Probe.say("clipboard " + paste.text)
        Probe.say("locale " + Qt.locale("de_DE").monthName(0) + " " + Number(1234.5).toLocaleString(Qt.locale("de_DE"), "f", 2))
        Probe.say("date " + Qt.formatDateTime(new Date(2024, 1, 29, 13, 5), "ddd d MMMM yyyy hh:mm"))
        Probe.say("platform " + Qt.platform.os + " " + Qt.platform.pluginName)
        Probe.say("paths " + [StandardPaths.writableLocation(StandardPaths.AppDataLocation), StandardPaths.writableLocation(StandardPaths.HomeLocation), StandardPaths.writableLocation(StandardPaths.TempLocation)].join(" "))
        Probe.say("md5 " + Qt.md5("orivon") + " b64 " + Qt.btoa("Ärger"))
        Probe.say("regexp " + "a1b22c333".match(/\d+/g).join("|") + " " + JSON.stringify([..."über"]))
    }
    property var ticks: ({ at: 0, n: 0 })
    Timer { interval: 100; running: true; repeat: true; property double from: Date.now(); onTriggered: { if (++win.ticks.n === 20) Probe.say("timer 20 in " + (Math.abs(Date.now() - from - 2000) < 700 ? "time" : (Date.now() - from) + " ms")) } }
    Timer { interval: 3500; running: true; onTriggered: { Probe.say("folder " + folder.count); Probe.say("data done"); Qt.quit() } }
}
