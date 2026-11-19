// The package's entry: the synced contracts, and the ambient declarations that
// go with them, which a consumer's compiler reads through the reference below (`preserve` keeps it in the emitted
// declaration file, where the compiler would otherwise drop it).
/// <reference path="./globals.d.ts" preserve="true" />
export * from './src/index.ts'
