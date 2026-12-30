#!/usr/bin/env python3
# reduce.py <VK-GL-CTS tree>: leaves what builds deqp-egl, deqp-gles2 and deqp-gles3 (no Vulkan, no SPIR-V). Tests are unchanged.
import pathlib, re, sys

root = pathlib.Path(sys.argv[1])


def edit(path, old, new, count=1):
    file = root / path
    text = file.read_text()
    assert text.count(old) >= 1, (path, old)
    file.write_text(text.replace(old, new, count))


top = root / "CMakeLists.txt"
text = top.read_text()
start = text.index("# vulkan-validationlayers.")
end = text.index("include_directories(${PNG_INCLUDE_PATH})", start)
text = text[:start] + text[end:]
for gone in ["external/vulkancts/framework/vulkan", "external/vulkancts/modules/vulkan", "external/vulkancts/vkscserver",
             "external/vulkancts/vkscpc", "external/openglcts"]:
    text = re.sub(r"^add_subdirectory\(%s .*\n" % gone, "", text, flags=re.M)
top.write_text(text)

edit("modules/CMakeLists.txt", "add_subdirectory(gles31)\n", "")
edit("modules/CMakeLists.txt", "add_subdirectory(internal)\n", "")

lnx = "framework/platform/lnx/tcuLnxPlatform.cpp"
text = (root / lnx).read_text()
text = text.replace('#include "tcuLnxVulkanPlatform.hpp"\n', "").replace('#include "vkPlatform.hpp"\n', "")
text = re.sub(r"\n    const vk::Platform &getVulkanPlatform\(void\) const\n    \{.*?\n    \}\n", "\n", text, flags=re.S)
text = re.sub(r"\n +VulkanPlatform m_vkPlatform;", "", text)
text = text.replace("m_vkPlatform(m_eventState), ", "")
(root / lnx).write_text(text)

platform = root / "framework/platform/CMakeLists.txt"
text = platform.read_text()
text = re.sub(r" *lnx/tcuLnxVulkanPlatform\.[hc]pp\n", "", text)
start = text.index("# Add similar library for Vulkan SC")
end = text.index("if (DEQP_USE_X11)", start) if "if (DEQP_USE_X11)" in text[start:] else len(text)
text = text[:start]
text = text.replace("target_link_libraries(tcutil-platform vkutil)\n", "")
platform.write_text(text)

# A tab has no fork and no library to load: the program is linked with what it uses.
edit("framework/delibs/deutil/deProcess.c", "    pid = fork();\n", "#if defined(__wasm__)\n    pid = -1;\n    errno = ENOSYS;\n#else\n    pid = fork();\n#endif\n")
edit("framework/delibs/deutil/deDynamicLibrary.c", "#include <dlfcn.h>\n",
     "#if defined(__wasm__)\n#define dlopen(name, flags) NULL\n#define dlclose(handle) ((void)(handle))\n#define dlsym(handle, name) NULL\n#define RTLD_LAZY 0\n#else\n#include <dlfcn.h>\n#endif\n")
# EGL is linked in (GLES_ALLOW_DIRECT_LINK), so its library is not opened by name.
edit("framework/egl/wrapper/eglwLibrary.cpp", "    if (dynamicLibraryName)\n        m_dynLib", "#if defined(__wasm__)\n    dynamicLibraryName = nullptr;\n#endif\n    if (dynamicLibraryName)\n        m_dynLib")
