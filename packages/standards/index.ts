// The package's entry: what a tool needs of the synced standards, named once.
// `src/` is copied from Orivon and never edited here.
export { runConformance } from './src/conformance.ts'
export type { ConformanceFailure, ConformanceInvoke, ConformanceOptions, ConformanceReport, ConformanceTimer } from './src/conformance.ts'
export { validateModule } from './src/validate-module.ts'
export type { ModuleValidation } from './src/validate-module.ts'
export { checkArgs, checkResult } from './src/call-shape.ts'
export type { ShapeCheck } from './src/call-shape.ts'
export * from './src/official/index.ts'
export * from './src/standard-code.ts'
export { MAX_NET_NEEDS, MAX_NET_SERVER, MAX_NET_WHY, parseNetServer, protocolReachOf } from './src/net-need.ts'
export type { ProtocolReach } from './src/net-need.ts'
export type { StandardModule, FunctionSpec, BehaviourVector } from './src/module-format.ts'
export type { TypeSpec } from './src/type-spec.ts'
