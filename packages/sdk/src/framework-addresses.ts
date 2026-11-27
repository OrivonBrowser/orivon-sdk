// The addresses the runtime of a framework or library writes at the start of a string, in a message or a constant, that no site fetches from.
// `check` reads the strings of a built script for the servers a site reaches (`rules/reach-net.ts`) and skips these: the address is the
// library's, so the site's manifest has nothing to declare for it. A row is the host, the start of the path the library writes (empty for
// any path), and the builds it was found in. Each is an address of a library's own, never a host a site may fetch from: an entry is added
// when a build of a framework shows another, and only then.

export interface LibraryAddress {
  host: string
  /** The path the address starts with, such as `/errors/`; an address of the host with another path is not the library's. */
  path: string
  /** The builds that held it: the framework and the version of the project nobody had edited. */
  builds: readonly string[]
}

export const LIBRARY_ADDRESSES: readonly LibraryAddress[] = [
  { host: 'react.dev', path: '/errors/', builds: ['Vite React 19.3.1', 'Next.js 16.4.6'] },
  { host: 'vuejs.org', path: '/error-reference/', builds: ['Vite Vue 3.5.46', 'Nuxt 4.7.0'] },
  { host: 'svelte.dev', path: '/e/', builds: ['SvelteKit 3.4.1'] },
  { host: 'angular.dev', path: '/best-practices/security', builds: ['Angular 22.3.0'] },
  { host: 'nuxt.com', path: '/docs/4.x/errors/', builds: ['Nuxt 4.7.0'] },
  { host: 'github.com', path: '/zloirock/core-js', builds: ['Next.js 16.4.6'] },
  { host: 'a.invalid', path: '', builds: ['Nuxt 4.7.0'] }
]

/** Whether an address of `host` whose text after the host is `rest` (a port, a path) is one a library writes in its own messages. */
export const libraryWrites = (host: string, rest: string): boolean =>
  LIBRARY_ADDRESSES.some((entry) => entry.host === host && rest.startsWith(entry.path))
