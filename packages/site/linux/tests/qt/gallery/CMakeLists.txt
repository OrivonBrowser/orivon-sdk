# The widgets gallery of qtbase's examples, unchanged, with a main that writes one picture of it and ends. The same
# sources give the picture on Linux and on the host. GALLERY names the example's folder.
cmake_minimum_required(VERSION 3.16)
project(galleryshot LANGUAGES CXX)
find_package(Qt6 REQUIRED COMPONENTS Core Gui Widgets)
qt_standard_project_setup()
qt_add_executable(galleryshot main.cpp ${GALLERY}/widgetgallery.cpp ${GALLERY}/widgetgallery.h)
target_include_directories(galleryshot PRIVATE ${GALLERY})
target_link_libraries(galleryshot PRIVATE Qt6::Core Qt6::Gui Qt6::Widgets)
