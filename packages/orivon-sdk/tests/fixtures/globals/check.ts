// A project that only wants the types of window.orivon, and imports nothing at run time.
/// <reference types="orivon-sdk/globals" />
export const version: number | undefined = window.orivon?.version
