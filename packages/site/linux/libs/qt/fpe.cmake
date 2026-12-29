# tst_qpainter runs its floating point exception tests only where it knows the C library's <fenv.h>, which it takes to be
# glibc's. This one names the same flags, so the tests are turned on.
add_compile_definitions(TEST_FPE_EXCEPTIONS)
