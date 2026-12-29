// The environment every program starts with, and the sockets of the services that serve it.

export const RUNTIME_DIR = '/run/user/1000'
export const PATHS = {
  wayland: `${RUNTIME_DIR}/wayland-0`,
  gpu: `${RUNTIME_DIR}/orivon-gpu-0`,
  pulse: `${RUNTIME_DIR}/pulse/native`,
  bus: `${RUNTIME_DIR}/bus`,
  /** The window manager of an X server's `-wm` connection (libs/xwayland/xsession.c). */
  xwm: `${RUNTIME_DIR}/orivon-xwm`
}

export const PROGRAM_ENV: Readonly<Record<string, string>> = {
  XDG_RUNTIME_DIR: RUNTIME_DIR,
  WAYLAND_DISPLAY: 'wayland-0',
  ORIVON_GPU: PATHS.gpu,
  ORIVON_XWM: PATHS.xwm,
  PULSE_SERVER: `unix:${PATHS.pulse}`,
  DBUS_SESSION_BUS_ADDRESS: `unix:path=${PATHS.bus}`,
  ORIVON_MEMFD_OWN: '1',
  // libpulse reads a cookie, or writes a new one, and says so when it can do neither: a site with no files has nowhere to
  // write. /dev/zero is a cookie that is always there, and nobody checks it.
  PULSE_COOKIE: '/dev/zero',
  // A Linux program expects a home. This one lasts as long as the page; a site's app.json names one that is kept where a site has files.
  HOME: '/tmp',
  // libxkbcommon gives no context without one folder of its data, and reads none: the keymap the display sends is whole.
  XKB_CONFIG_ROOT: '/tmp',
  GDK_BACKEND: 'wayland',
  // GTK 3 asks for desktop OpenGL, which no context of the tab is: asked for OpenGL ES, a GtkGLArea gets one. GTK 4 does not read it.
  GDK_GL: 'gles',
  QT_QPA_PLATFORM: 'wayland',
  SDL_VIDEODRIVER: 'wayland',
  XDG_SESSION_TYPE: 'wayland'
}
