# A Qt Quick scene that writes one picture of itself and ends: the software renderer by default, OpenGL with
# QSG_RHI_BACKEND=opengl.
cmake_minimum_required(VERSION 3.16)
project(quickshot LANGUAGES CXX)
find_package(Qt6 REQUIRED COMPONENTS Gui Qml Quick)
qt_standard_project_setup(REQUIRES 6.8)
qt_add_executable(quickshot main.cpp)
qt_add_qml_module(quickshot URI Shot VERSION 1.0 QML_FILES Scene.qml)
target_link_libraries(quickshot PRIVATE Qt6::Gui Qt6::Qml Qt6::Quick)
qt_import_qml_plugins(quickshot)
