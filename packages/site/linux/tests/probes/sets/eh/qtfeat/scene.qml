import QtQuick
import QtQuick.VectorImage
import QtQuick.Particles

Rectangle {
    width: 420; height: 300; color: "white"; focus: true
    Keys.onPressed: (event) => { if (event.key === Qt.Key_O) probe.open(); if (event.key === Qt.Key_C) probe.check() }
    VectorImage { x: 10; y: 10; width: 100; height: 100; source: "qrc:/shape.svg" }
    ShaderEffect { x: 130; y: 10; width: 100; height: 100; property color tint: "#ff0000"; fragmentShader: "qrc:/shaders/tint.frag.qsb" }
    ParticleSystem { id: sys }
    // A source that is a data: address loads in another thread; the particles must be drawn once it is in.
    ImageParticle { system: sys; source: "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='12' height='12'><rect width='12' height='12' fill='%230000ff'/></svg>" }
    Emitter { system: sys; x: 250; y: 10; width: 100; height: 100; emitRate: 400; lifeSpan: 2000; size: 12 }
    Text { x: 10; y: 130; text: "Vector image, shader effect, particles. O opens a link, C checks."; width: 400; wrapMode: Text.Wrap }
}
