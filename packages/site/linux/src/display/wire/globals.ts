// What the registry offers, and which part answers each.
import { wlCompositor, wlDataDeviceManager, wlOutput, wlSeat, wlShm, wlSubcompositor, type WlCompositorRequests } from './gen/core.js'
import { wpCursorShapeManagerV1, zwpPointerConstraintsV1, zwpPointerGesturesV1, zwpPrimarySelectionDeviceManagerV1, zwpRelativePointerManagerV1, zwpTextInputManagerV3 } from './gen/input.js'
import { orgKdeKwinServerDecorationManager, xdgActivationV1, xdgWmBase, xwaylandShellV1, zxdgDecorationManagerV1, zxdgExporterV2, zxdgImporterV2, zxdgOutputManagerV1 } from './gen/shell.js'
import { orivonFramesV1, wpFractionalScaleManagerV1, wpPresentation, wpSinglePixelBufferManagerV1, wpViewporter, zwpIdleInhibitManagerV1 } from './gen/surface.js'
import type { Interface, Resource } from './object.js'
import { cursorShape, gestures } from './pointer-extras.js'
import { Region } from './region.js'
import type { Server } from './server.js'
import { frames, shm, singlePixel } from './shm.js'
import { kdeDecoration, xdgDecoration } from './shell-extras.js'
import { subcompositor } from './subsurface.js'
import { Surface } from './surface.js'
import { viewporter } from './viewport.js'
import { wmBase } from './xdg.js'

export interface Global { iface: Interface, bind: (resource: Resource) => void }

export function globals (server: Server): Global[] {
  const compositor = (resource: Resource): void => {
    resource.implement<WlCompositorRequests>({
      createSurface: id => { new Surface(server, id) },
      createRegion: id => { new Region(id) },
    })
  }
  const list: [Interface, (resource: Resource) => void][] = [
    [wlCompositor, compositor], [wlSubcompositor, subcompositor], [wlShm, r => { shm(server, r) }], [wlOutput, r => { server.outputBound(r) }],
    [wlSeat, r => { server.seat.bind(r) }], [wlDataDeviceManager, r => { server.data.manager(r) }], [xdgWmBase, r => { wmBase(server, r) }],
    [zxdgOutputManagerV1, r => { server.output.manager(r) }], [zxdgDecorationManagerV1, xdgDecoration], [orgKdeKwinServerDecorationManager, kdeDecoration],
    [xdgActivationV1, r => { server.activation.manager(r) }], [zxdgExporterV2, r => { server.activation.exporter(r) }], [zxdgImporterV2, r => { server.activation.importer(r) }],
    [xwaylandShellV1, r => { server.xwayland.bind(() => server.programOf(r.client), r) }], [wpViewporter, viewporter], [wpFractionalScaleManagerV1, r => { server.fractional.manager(r) }],
    [wpPresentation, r => { server.output.presentation(r) }], [wpSinglePixelBufferManagerV1, singlePixel], [zwpIdleInhibitManagerV1, r => { server.idle.manager(r) }],
    [wpCursorShapeManagerV1, r => { cursorShape(server, r) }], [zwpPrimarySelectionDeviceManagerV1, r => { server.data.primaryManager(r) }],
    [zwpTextInputManagerV3, r => { server.textInput.manager(r) }], [zwpPointerConstraintsV1, r => { server.constraints.manager(r) }],
    [zwpRelativePointerManagerV1, r => { server.relative.manager(r) }], [zwpPointerGesturesV1, gestures], [orivonFramesV1, r => { frames(server, r) }],
  ]
  return list.map(([iface, bind]) => ({ iface, bind }))
}
