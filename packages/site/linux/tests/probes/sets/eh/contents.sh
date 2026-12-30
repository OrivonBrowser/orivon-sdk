#!/bin/bash
# contents.sh <folder of archives>: unpacks the eh sets over one another and says for each thing a change put into a recipe
# whether it is there. Prints "ok <claim>" or "not ok <claim> <what was seen>". LLVM names the llvm bin folder (nm, ar).
set -u
here=$1; llvm=${LLVM:?the llvm bin folder of the kit}
at=$(mktemp -d); trap 'rm -rf "$at"' EXIT
for set in base gl libgl vulkan qt6; do
  if tar -xf "$here/orivon-linux-libs-$set-eh.tar.xz" -C "$at"; then echo "ok archive-$set-eh"; else echo "not ok archive-$set-eh does not unpack"; fi
done
t () { local id=$1; shift; if "$@" > /dev/null 2>&1; then echo "ok $id"; else echo "not ok $id failed: $*"; fi; }
no () { ! "$@"; }
symbol () { "$llvm/llvm-nm" "$1" | grep -E " [TtW] $2\$"; }
t base-dbus test -s "$at/lib/libdbus-1.a"
# Only the three Khronos headers: a folder of the build computer holds more on some computers than on others.
t base-egl-headers test "$(ls "$at/include/EGL" | tr '\n' ' ')" = 'egl.h eglext.h eglplatform.h '
t base-libxml2 test -s "$at/lib/libxml2.a"
t no-dead-links sh -c "test -z \"\$(find '$at' -xtype l ! -lname '/*')\""
t gl-egl test -s "$at/lib/libEGL.a"
t gl-gles test -s "$at/lib/libGLESv2.a"
t gl-epoxy-requires-egl grep -q '^Requires.private:.*egl\|^Requires:.*egl' "$at/lib/pkgconfig/epoxy.pc"
t libgl-gl test -s "$at/lib/libGL.a"
t libgl-glu-unwind grep -q -- '-lunwind' "$at/lib/pkgconfig/glu.pc"
t libgl-freeglut test -s "$at/lib/libglut.a"
t libgl-occlusion symbol "$at/lib/libGL.a" glGetQueryObjectuiv
t vulkan-wraps-dlopen grep -q -- '--wrap=dlopen' "$at/lib/pkgconfig/vulkan.pc"
t vulkan-opened sh -c "'$llvm/llvm-ar' t '$at/lib/libvulkan.a' | grep -q opened"
for m in Core Gui Widgets Network DBus OpenGL Qml Quick QuickControls2 QuickVectorImage Svg WaylandClient Sql Concurrent Xml Test PrintSupport; do
  t "qt6-lib-$m" test -s "$at/lib/libQt6$m.a"
done
t qt6-shadertools-package test -s "$at/lib/cmake/Qt6ShaderTools/Qt6ShaderToolsConfig.cmake"
t qt6-host-qsb test -x "$at/host/linux-x64/bin/qsb"
t qt6-host-moc test -x "$at/host/linux-x64/libexec/moc"
t qt6-host-lrelease test -x "$at/host/linux-x64/bin/lrelease"
t qt6-wayland-plugin sh -c "ls '$at'/plugins/platforms/libqwayland*.a"
t qt6-portal-theme test -s "$at/plugins/platformthemes/libqxdgdesktopportal.a"
t qt6-openssl test -s "$at/lib/libssl.a"
# Every protocol table but libwayland's own has a name of the library's, so that a program's own tables never meet it.
own_tables () { ! "$llvm/llvm-nm" --defined-only --extern-only "$at"/lib/libQt6WaylandClient.a "$at"/plugins/platforms/libqwayland*.a "$at"/plugins/wayland-*/*.a 2>/dev/null | awk '$2 ~ /^[DRB]$/ && $3 ~ /_interface$/ && $3 !~ /^(wl_|orivon_)/' | grep .; }
t qt6-own-tables own_tables
