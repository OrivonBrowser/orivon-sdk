// gfx.qml: one cell a feature of the scene graph, each sampled at fixed points; the same run on Linux is the judge.
import QtQuick
import QtQuick.Effects
import QtQuick.Shapes
import QtQuick.Particles
import Probe

Window {
    id: win
    width: 800; height: 600; visible: true; color: "white"
    property var samples: []
    function cell(n) { return Qt.point(n % 8 * 100, Math.floor(n / 8) * 150) }

    // 0: plain rectangle with a border and a gradient
    Rectangle { x: cell(0).x + 5; y: 5; width: 90; height: 140; radius: 12; border.color: "#000080"; border.width: 4
        gradient: Gradient { GradientStop { position: 0; color: "#ff0000" } GradientStop { position: 1; color: "#0000ff" } } }
    // 1: ShaderEffect with a ShaderEffectSource and a uniform
    Item { x: cell(1).x + 5; y: 5; width: 90; height: 140
        Rectangle { id: src; anchors.fill: parent; color: "#00a000" }
        ShaderEffectSource { id: ses; sourceItem: src; hideSource: true }
        ShaderEffect { anchors.fill: parent; property variant source: ses; property color tint: "#ffc000"; property real cut: 0.5
            fragmentShader: "qrc:/shaders/tint.frag.qsb" } }
    // 2: ShaderEffect with a vertex shader of its own
    ShaderEffect { x: cell(2).x + 5; y: 5; width: 90; height: 140; property color tint: "#800080"; property real cut: 2
        vertexShader: "qrc:/shaders/wave.vert.qsb"; fragmentShader: "qrc:/shaders/tint.frag.qsb"; property variant source: ses }
    // 3: a layer, drawn once into a texture, then with opacity
    Item { x: cell(3).x + 5; y: 5; width: 90; height: 140; layer.enabled: true; opacity: 0.5
        Rectangle { width: 60; height: 60; color: "#ff0000" }
        Rectangle { x: 30; y: 30; width: 60; height: 60; color: "#0000ff" } }
    // 4: MultiEffect colorization
    Item { x: cell(4).x + 5; y: 5; width: 90; height: 140
        Rectangle { id: m1; anchors.fill: parent; color: "#808080"; visible: false }
        MultiEffect { source: m1; anchors.fill: m1; colorization: 1.0; colorizationColor: "#ff0000" } }
    // 5: MultiEffect blur of a half black, half white source
    Item { x: cell(5).x + 5; y: 5; width: 90; height: 140
        Item { id: m2; anchors.fill: parent; visible: false
            Rectangle { width: 45; height: 140; color: "black" } }
        MultiEffect { source: m2; anchors.fill: m2; blurEnabled: true; blur: 1.0; blurMax: 32 } }
    // 6: MultiEffect shadow
    Item { x: cell(6).x + 5; y: 5; width: 90; height: 140
        Rectangle { id: m3; x: 10; y: 10; width: 50; height: 50; color: "#00ff00"; visible: false }
        MultiEffect { source: m3; anchors.fill: m3; shadowEnabled: true; shadowHorizontalOffset: 20; shadowVerticalOffset: 20; shadowBlur: 0 } }
    // 7: MultiEffect mask
    Item { x: cell(7).x + 5; y: 5; width: 90; height: 140
        Rectangle { id: m4; anchors.fill: parent; color: "#000000"; visible: false }
        Item { id: mask; anchors.fill: parent; layer.enabled: true; visible: false; Rectangle { width: 45; height: 140; radius: 20 } }
        MultiEffect { source: m4; anchors.fill: m4; maskEnabled: true; maskSource: mask } }
    // 8: Canvas
    Canvas { id: cv; x: cell(8).x + 5; y: 155; width: 90; height: 140
        onPaint: { const c = getContext("2d"); c.fillStyle = "#ff8000"; c.fillRect(0, 0, 90, 40)
            const g = c.createLinearGradient(0, 40, 0, 80); g.addColorStop(0, "#000000"); g.addColorStop(1, "#ffffff"); c.fillStyle = g; c.fillRect(0, 40, 90, 40)
            c.strokeStyle = "#0000ff"; c.lineWidth = 6; c.beginPath(); c.moveTo(0, 100); c.lineTo(90, 100); c.stroke()
            c.fillStyle = "#000000"; c.font = "bold 24px sans-serif"; c.fillText("Canvas", 2, 130) } }
    // 9: Canvas with an arc, clip and composite
    Canvas { x: cell(9).x + 5; y: 155; width: 90; height: 140
        onPaint: { const c = getContext("2d"); c.beginPath(); c.arc(45, 45, 40, 0, 2 * Math.PI); c.clip(); c.fillStyle = "#008000"; c.fillRect(0, 0, 90, 90)
            c.globalCompositeOperation = "xor"; c.fillStyle = "#ff0000"; c.fillRect(20, 20, 50, 50) } }
    // 10/11: Shapes, geometry and curve renderers
    Repeater { model: 2
        Shape { x: cell(10 + index).x + 5; y: 155; width: 90; height: 140
            preferredRendererType: index ? Shape.CurveRenderer : Shape.GeometryRenderer
            ShapePath { strokeColor: "#000000"; strokeWidth: 4; fillColor: "#00c0c0"
                startX: 5; startY: 5; PathQuad { x: 85; y: 5; controlX: 45; controlY: 60 } PathCubic { x: 5; y: 130; control1X: 100; control1Y: 100; control2X: 30; control2Y: 80 } PathLine { x: 5; y: 5 } }
            Component.onCompleted: Probe.say("shape " + index + " renderer " + rendererType) } }
    // 12-15: text with each render type
    Repeater { model: [Text.QtRendering, Text.NativeRendering, Text.CurveRendering, Text.QtRendering]
        Column { x: cell(12 + index).x + 5; y: 155; width: 90
            Text { text: "Abg 123"; font.pixelSize: 24; renderType: modelData; color: "black"; style: index === 3 ? Text.Outline : Text.Normal; styleColor: "red" }
            Text { text: "Ärger Ωд"; font.pixelSize: 18; renderType: modelData; color: "black" }
            Text { text: "<b>bold</b> <i>it</i>"; textFormat: Text.RichText; font.pixelSize: 14; renderType: modelData }
            Text { width: 90; text: "wrapped words over several lines here"; wrapMode: Text.WordWrap; elide: Text.ElideRight; maximumLineCount: 3; renderType: modelData; onLineCountChanged: Probe.say("lines " + index + " " + lineCount) } } }
    // 16: particles
    Item { x: cell(16).x + 5; y: 305; width: 90; height: 140
        ParticleSystem { id: ps }
        ItemParticle { system: ps; delegate: Rectangle { width: 6; height: 6; color: "red" } }
        Emitter { id: em; system: ps; anchors.centerIn: parent; emitRate: 200; lifeSpan: 1000; velocity: AngleDirection { angle: 0; angleVariation: 360; magnitude: 20 } } }
    // 17: particles with images and a painted particle
    Item { x: cell(17).x + 5; y: 305; width: 90; height: 140
        ParticleSystem { id: ps2 }
        ImageParticle { system: ps2; source: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='16' height='16'><circle cx='8' cy='8' r='7' fill='white'/></svg>"; color: "#0000ff"; id: ip }
        Emitter { system: ps2; anchors.centerIn: parent; emitRate: 100; lifeSpan: 800; size: 16; velocity: PointDirection { y: -30; xVariation: 30 } } }
    // 18: clip, rotation, scale
    Item { x: cell(18).x + 5; y: 305; width: 90; height: 140; clip: true
        Rectangle { x: 20; y: 20; width: 120; height: 60; color: "#404040"; rotation: 30 }
        Rectangle { x: 20; y: 80; width: 30; height: 30; color: "#c000c0"; scale: 1.8 } }
    // 19: an Image from a data URL and an AnimatedSprite-less BorderImage
    Image { x: cell(19).x + 5; y: 305; width: 90; height: 90; source: cvUrl; property string cvUrl: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='90' height='90'><circle cx='45' cy='45' r='40' fill='%23008080'/></svg>"; onStatusChanged: if (status === Image.Ready) Probe.say("svg image ready " + implicitWidth) }

    Timer { interval: 3000; running: true; onTriggered: {
        const at = [[50,30],[50,120],[8,8],[30,75],[70,75],[150,70],[250,60],[250,120],[330,20],[370,70],[380,30],[430,75],[450,75],[470,75],[530,30],[560,60],[610,20],[650,40],[660,60],[720,75],[760,75],
                    [50,160],[50,215],[50,255],[145,200],[165,215],[250,190],[350,190],[250,230],[350,230]]
        const flat = []; for (const p of at) flat.push(p[0], p[1])
        const seen = Probe.pixels(win, flat)
        for (let i = 0; i < at.length; i++) Probe.say("px " + at[i][0] + "," + at[i][1] + " " + seen[i])
        const d = cv.getContext("2d").getImageData(5, 5, 1, 1).data
        Probe.say("cv getImageData " + d[0] + "," + d[1] + "," + d[2] + "," + d[3])
        Probe.say("cv toDataURL " + cv.toDataURL().slice(0, 22))
        Probe.say("particles " + em.enabled + " " + ps.running + " " + ps2.running)
        if (args.length) Probe.say("saved " + Probe.save(win, args[0]))
        Probe.say("gfx done")
    } }
}
