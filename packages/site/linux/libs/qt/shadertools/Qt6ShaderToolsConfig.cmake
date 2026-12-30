# Qt Shader Tools is GPL and built for the build computer only: a program gets its build-time commands (qt_add_shaders,
# which runs the build computer's qsb) and links nothing of it.
find_package(Qt6ShaderToolsTools 6.8.6 CONFIG QUIET PATHS "${QT_HOST_PATH}/lib/cmake" NO_DEFAULT_PATH NO_CMAKE_FIND_ROOT_PATH)
set(Qt6ShaderTools_FOUND ${Qt6ShaderToolsTools_FOUND})
