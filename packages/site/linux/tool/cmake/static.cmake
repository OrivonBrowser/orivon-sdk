# Every library is linked into the program: a library a project asks to be shared, whatever BUILD_SHARED_LIBS says, is
# built static, and CMake says so in a warning of its own. Set after project(), which reads what the system can do.
set_property(GLOBAL PROPERTY TARGET_SUPPORTS_SHARED_LIBS FALSE)
