cmake_minimum_required(VERSION 3.21)
project(qmlrun LANGUAGES CXX)
find_package(Qt6 REQUIRED COMPONENTS Widgets Quick Qml QuickControls2 ShaderTools)
qt_standard_project_setup()
qt_add_executable(qmlrun main.cpp)
target_link_libraries(qmlrun PRIVATE Qt6::Widgets Qt6::Quick Qt6::Qml Qt6::QuickControls2)
# A developer's own shaders, compiled by qsb at build time.
qt_add_shaders(qmlrun "shaders" PREFIX "/" FILES shaders/tint.frag shaders/wave.vert)
if(CMAKE_SYSTEM_PROCESSOR STREQUAL "wasm32")
  qt_import_plugins(qmlrun INCLUDE Qt6::QWaylandIntegrationPlugin)
  # The scanner reads this folder's imports.qml, so every module's plugin is linked.
  qt_import_qml_plugins(qmlrun)
  set_target_properties(qmlrun PROPERTIES SUFFIX ".wasm")
endif()
