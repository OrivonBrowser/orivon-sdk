# A Qt Quick scene that never stands still, to measure the frames a renderer reaches.
cmake_minimum_required(VERSION 3.16)
project(moving LANGUAGES CXX)
find_package(Qt6 REQUIRED COMPONENTS Gui Qml Quick)
qt_standard_project_setup(REQUIRES 6.8)
qt_add_executable(moving main.cpp)
qt_add_qml_module(moving URI Moving VERSION 1.0 QML_FILES Scene.qml)
target_link_libraries(moving PRIVATE Qt6::Gui Qt6::Qml Qt6::Quick)
qt_import_qml_plugins(moving)
