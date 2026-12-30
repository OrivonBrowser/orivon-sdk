import QtQuick
import QtQuick.Particles
Window { width: 200; height: 200; visible: true
  ParticleSystem { id: s }
  ImageParticle { system: s; source: "data:image/svg+xml,<svg xmlns=%27http://www.w3.org/2000/svg%27/>"; onStatusChanged: console.log("status", status) }
  Emitter { system: s } }
