# What the OpenGL seam costs

Headless Chromium on 4 cores with no graphics card (WebGL2 on SwiftShader), so a time that is mostly drawing is an upper bound. `tests/gl/measure.mjs` gives these; medians.

| What | Time |
|---|---|
| `transferToImageBitmap`, 1920x1080, after a clear and a triangle | 8 to 9 ms |
| `texImage2D` of that bitmap into another context, to the first pixel read | 4 ms |
| 10,000 draws (`uniform4f` and `drawArrays` each) called directly in a Worker | 2.0 ms of calls, 2.9 ms to drawn |
| The same as 20,000 records through a ring, another Worker calling WebGL | 0.8 ms in the sender, 2.5 ms to drawn |
| A call with an answer through the ring, there and back | 0.07 ms |

So the ring adds nothing to the time of a frame, and the program's thread is free of the driver's work.
