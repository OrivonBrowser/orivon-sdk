// The session around a program: the bus, the portal and the notification service on it.

import { Bus, type BusOptions } from './bus/bus.js'
import type { SessionHost } from './host.js'
import { Notices } from './notices.js'
import { notifications, NOTIFICATIONS, NOTIFICATIONS_PATH } from './notifications.js'
import { fileChooser } from './portal/files.js'
import { notification } from './portal/notification.js'
import { email, openUri } from './portal/openuri.js'
import { PORTAL_PATH, Requests } from './portal/request.js'
import { inhibit, networkMonitor, print, proxyResolver, screenshot } from './portal/rest.js'
import { settings } from './portal/settings.js'

export const PORTAL = 'org.freedesktop.portal.Desktop'

/** The socket's path, as `DBUS_SESSION_BUS_ADDRESS` names it. */
export const BUS_SOCKET = '/run/user/1000/bus'

/**
 * What a program's environment says of the session: where the bus is, to ask the portal for dialogs, to keep settings
 * in a file (there is no dconf), and that there is no accessibility bus to wait for. Qt opens addresses by the portal
 * only where `SNAP` is set; GLib takes it for a snap only with a `meta/snap.yaml` under it, which there is none of.
 */
export function sessionEnvironment (portal = true): Record<string, string> {
  return {
    DBUS_SESSION_BUS_ADDRESS: `unix:path=${BUS_SOCKET}`,
    GSETTINGS_BACKEND: 'keyfile',
    NO_AT_BRIDGE: '1',
    GTK_A11Y: 'none',
    ...(portal ? { GTK_USE_PORTAL: '1', GIO_USE_PORTALS: '1', GDK_DEBUG: 'portals', QT_QPA_PLATFORMTHEME: 'xdgdesktopportal', SNAP: '' } : {})
  }
}

export interface SessionOptions extends BusOptions {
  /** `false`: no portal on the bus, and a toolkit shows its own dialogs over the site's files. */
  portal?: boolean
}

export function createSession (host: SessionHost, options: SessionOptions = {}): Bus {
  const report = options.report ?? ((line: string) => console.warn(line))
  const bus = new Bus({ ...options, report })
  const notices = new Notices(host, report)
  const desktop = bus.addService(options.portal === false ? [NOTIFICATIONS] : [PORTAL, NOTIFICATIONS])
  desktop.objects.add(NOTIFICATIONS_PATH, notifications(desktop, notices))
  if (options.portal !== false) {
    const requests = new Requests(desktop, report)
    desktop.objects.add(PORTAL_PATH, fileChooser(requests, host, (unique) => bus.programOf(unique), report), openUri(requests, host, report, (unique) => bus.programOf(unique)),
      email(requests, host, (unique) => bus.programOf(unique)), settings(desktop, host),
      notification(desktop, notices, (unique) => bus.names.ownedBy(unique)), inhibit(requests, host), screenshot(requests, report), print(report), proxyResolver(), networkMonitor(desktop, host))
    bus.onGone((unique) => requests.drop(unique))
  }
  return bus
}
