# Every library is linked into the program: a library a project asks to be shared, whatever BUILD_SHARED_LIBS says, is
# built static, and CMake says so in a warning of its own. Set after project(), which reads what the system can do.
set_property(GLOBAL PROPERTY TARGET_SUPPORTS_SHARED_LIBS FALSE)
# A precompiled header is put in front of each source as text: the kit's compiler compiles some files a second time with a
# flag the header was not made with, and clang then refuses it. -Xclang keeps clang from taking the one made beside it.
foreach(_orivon_lang C CXX)
  if(CMAKE_${_orivon_lang}_COMPILE_OPTIONS_USE_PCH)
    set(CMAKE_${_orivon_lang}_COMPILE_OPTIONS_USE_PCH -Xclang -include -Xclang <PCH_HEADER>)
  endif()
endforeach()
