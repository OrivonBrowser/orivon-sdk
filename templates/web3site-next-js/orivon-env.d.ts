/// <reference types="orivon-sdk/globals" />
/// <reference types="orivon-sdk/types/electron" />

// The types of the global orivon, which the page has with nothing to import, and of the electron module, which a page imports with
// no electron installed. Next.js writes next-env.d.ts again on each run, so they are named in a file of their own, which
// tsconfig.json includes as it includes every .ts file.
