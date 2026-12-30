/* GL_OES_standard_derivatives in an OpenGL ES 2 context, with a uniform called `texture`. Linux is the judge. */
#include "common.h"
#include "check.h"

static GLuint shader(GLenum kind, const char *src) {
    GLuint s = glCreateShader(kind);
    glShaderSource(s, 1, &src, 0);
    glCompileShader(s);
    return s;
}

int main(void) {
    start(2);
    const char *vs = "attribute vec2 pos; varying vec2 uv; void main(){ uv = pos * 0.5 + 0.5; gl_Position = vec4(pos, 0.0, 1.0); }";
    const char *fs =
        "#ifdef GL_OES_standard_derivatives\n#extension GL_OES_standard_derivatives : enable\n#endif\n"
        "precision mediump float;\nuniform sampler2D texture; uniform samplerCube cube; varying vec2 uv;\n"
        "void main(){ vec4 t = texture2D(texture, uv) + texture2D(texture, uv, 1.0) * 0.0 + textureCube(cube, vec3(uv, 1.0)) * 0.0;\n"
        "  gl_FragColor = vec4(dFdx(uv.x) * 16.0, dFdy(uv.y) * 32.0, fwidth(uv.x) * 8.0, 1.0) * t.a; }";
    CHECK("GL_OES_standard_derivatives.announced", strstr((const char *)glGetString(GL_EXTENSIONS), "GL_OES_standard_derivatives") != NULL, "not listed");
    GLuint v = shader(GL_VERTEX_SHADER, vs), f = shader(GL_FRAGMENT_SHADER, fs), p = glCreateProgram();
    GLint ok = 0; char log[1024] = "";
    glGetShaderiv(f, GL_COMPILE_STATUS, &ok); glGetShaderInfoLog(f, sizeof log, 0, log);
    CHECK("GL_OES_standard_derivatives.compiles", ok, "%s", log);
    static char back[2048]; glGetShaderSource(f, sizeof back, 0, back);
    CHECK("glGetShaderSource.derivatives", !strcmp(back, fs), "another text");
    glAttachShader(p, v); glAttachShader(p, f); glBindAttribLocation(p, 3, "pos"); glLinkProgram(p);
    glGetProgramiv(p, GL_LINK_STATUS, &ok); glGetProgramInfoLog(p, sizeof log, 0, log);
    CHECK("GL_OES_standard_derivatives.links", ok && glGetAttribLocation(p, "pos") == 3 && glGetUniformLocation(p, "texture") >= 0, "%s", log);
    unsigned white = 0xffffffffu; GLuint tex; glGenTextures(1, &tex); glBindTexture(GL_TEXTURE_2D, tex);
    glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA, 1, 1, 0, GL_RGBA, GL_UNSIGNED_BYTE, &white);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_NEAREST);
    GLuint cube; glGenTextures(1, &cube); glActiveTexture(GL_TEXTURE1); glBindTexture(GL_TEXTURE_CUBE_MAP, cube);
    for (int i = 0; i < 6; i++) glTexImage2D(GL_TEXTURE_CUBE_MAP_POSITIVE_X + i, 0, GL_RGBA, 1, 1, 0, GL_RGBA, GL_UNSIGNED_BYTE, &white);
    glTexParameteri(GL_TEXTURE_CUBE_MAP, GL_TEXTURE_MIN_FILTER, GL_NEAREST);
    glUseProgram(p); glUniform1i(glGetUniformLocation(p, "cube"), 1);
    static const float quad[] = {-1, -1, 1, -1, -1, 1, 1, 1};
    glVertexAttribPointer(3, 2, GL_FLOAT, 0, 0, quad); glEnableVertexAttribArray(3);
    glDrawArrays(GL_TRIANGLE_STRIP, 0, 4);
    unsigned char px[4]; glReadPixels(32, 32, 1, 1, GL_RGBA, GL_UNSIGNED_BYTE, px);
    /* The surface is 64 wide: dFdx(uv.x) is 1/64. */
    CHECK("dFdx.dFdy.fwidth", abs(px[0] - 64) <= 1 && abs(px[1] - 128) <= 1 && abs(px[2] - 32) <= 1 && !err(), "%d %d %d", px[0], px[1], px[2]);
    printf("end\n");
    return 0;
}
