import QtQuick
import QtQuick.Controls
ApplicationWindow {
  id: win
  width: 800; height: 600; visible: true
  Component.onCompleted: console.log("ready")
  Flickable {
    id: flick
    width: 400; height: 600; contentHeight: 6000; clip: true
    onMovementStarted: console.log("flick moves")
    onFlickStarted: console.log("flick flicks")
    onMovementEnded: console.log("flick ended " + Math.round(contentY))
    onDraggingChanged: if (!dragging) console.log("flick let go " + Math.round(contentY))
    Column { Repeater { model: 100; Rectangle { width: 400; height: 60; color: index % 2 ? "#dde" : "#bbc"; Text { anchors.centerIn: parent; text: "row " + index } 
      TapHandler { onTapped: console.log("tapped " + index) } } } }
  }
  Rectangle {
    x: 400; width: 400; height: 300; color: "#cec"
    PinchArea { anchors.fill: parent
      onPinchStarted: console.log("area pinch starts")
      onPinchFinished: (p) => console.log("area pinch " + p.scale.toFixed(2) + " turn " + p.rotation.toFixed(0))
    }
  }
  Rectangle {
    x: 400; y: 300; width: 400; height: 300; color: "#ecc"
    Rectangle { id: it; x: 100; y: 50; width: 200; height: 200; color: "teal"
      PinchHandler { id: h; onActiveChanged: if (!active) console.log("handler pinch " + it.scale.toFixed(2) + " turn " + it.rotation.toFixed(0)) } }
  }
}
