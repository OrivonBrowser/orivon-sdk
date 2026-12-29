// The entry of a program's decoder Worker (gpu-worker.js).
/// <reference types="@webgpu/types" />
import { serveDecoder, type DecoderScope } from './serve.ts'

serveDecoder(self as unknown as DecoderScope)
