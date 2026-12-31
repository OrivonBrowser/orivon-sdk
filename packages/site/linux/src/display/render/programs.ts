// One shader program for each way of reading a texel: a graphics processor that runs both sides of a branch is not asked to.
import { Order } from './formats.js'

const VERTEX = `#version 300 es
uniform vec4 dest;      // x, y, width, height in device pixels, y down
uniform vec2 screen;
out vec2 local;
void main () {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  local = corner * dest.zw;
  vec2 at = (dest.xy + local) / screen * 2.0 - 1.0;
  gl_Position = vec4(at.x, -at.y, 0.0, 1.0);
}`

const SAMPLED = `uniform sampler2D content;
uniform mat3x2 map;     // destination pixel to content pixel
uniform vec4 bounds;    // the content that may be sampled: left, top, right, bottom
in vec2 local;
void main () {
  vec2 at = map * vec3(local, 1.0);
#ifdef EXACT
  vec4 texel = texelFetch(content, ivec2(at), 0);
#else
  at = clamp(at, bounds.xy + 0.5, max(bounds.xy + 0.5, bounds.zw - 0.5));
  vec4 texel = texture(content, at / vec2(textureSize(content, 0)));
#endif
  colour = SHOWN;
}`

const PLAIN = `uniform vec3 plain;
void main () { colour = vec4(plain, 1.0); }`

const SHOWN = ['texel', 'texel.bgra', 'vec4(texel.bgr, 1.0)', 'vec4(texel.rgb, 1.0)'] as const

export interface Program {
  handle: WebGLProgram
  uniforms: Record<'dest' | 'screen' | 'map' | 'bounds' | 'plain', WebGLUniformLocation | null>
}

export class Programs {
  private readonly built = new Map<string, Program>()
  private readonly gl: WebGL2RenderingContext

  constructor (gl: WebGL2RenderingContext) { this.gl = gl }

  texture (order: Order, exact: boolean): Program {
    return this.get(`${order}${exact ? 'e' : ''}`, `${exact ? '#define EXACT\n' : ''}#define SHOWN ${SHOWN[order]}\n${SAMPLED}`)
  }

  colour (): Program { return this.get('plain', PLAIN) }

  private get (key: string, body: string): Program {
    const old = this.built.get(key)
    if (old) return old
    const { gl } = this
    const handle = gl.createProgram()
    const fragment = `#version 300 es\nprecision highp float;\nout vec4 colour;\n${body}`
    for (const [kind, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(kind)
      if (!shader) continue
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      gl.attachShader(handle, shader)
    }
    gl.linkProgram(handle)
    // A card that goes while they are linked fails them with nothing to say, before the context is known to be lost: what
    // follows a loss puts it right. Shaders at fault have a log.
    const why = gl.getProgramParameter(handle, gl.LINK_STATUS) || gl.isContextLost() ? '' : gl.getProgramInfoLog(handle) ?? ''
    if (why !== '') throw new Error(`the renderer's shaders did not link: ${why}`)
    const at = (name: string): WebGLUniformLocation | null => gl.getUniformLocation(handle, name)
    const program = { handle, uniforms: { dest: at('dest'), screen: at('screen'), map: at('map'), bounds: at('bounds'), plain: at('plain') } }
    this.built.set(key, program)
    return program
  }
}
