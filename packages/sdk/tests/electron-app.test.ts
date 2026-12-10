// What the `electron` block of `orivon.json` comes to before anything is built: the folder that is the site, the path of each
// page in it, and the folder the main process believes it runs from.
import { describe, expect, it } from 'vitest'
import { APP_PATH, entryOf, layoutOf, mainPlaceOf } from '../src/electron/app.ts'
import type { ElectronSettings, Project } from '../src/project.ts'
import { DEFAULT_SETTINGS } from '../src/project.ts'

const projectOf = (electron: ElectronSettings, packageJson: Record<string, unknown> | null): Project =>
  ({ dir: '/work/app', file: '/work/app/orivon.json', settings: { ...DEFAULT_SETTINGS, electron }, manifestSource: {}, packageJson, stateDir: '/work/app/.orivon', outDir: '/work/app/dist-orivon' })

describe('the site of an Electron app', () => {
  it('is the folder of its first page, so the tab is a page at the root of the site wherever the app builds it', () => {
    expect(layoutOf({ main: 'src/main.js', page: 'dist/index.html' })).toEqual({ folder: 'dist', pages: [{ source: 'dist/index.html', path: 'index.html' }], outside: [] })
    expect(layoutOf({ main: 'main.js', page: 'index.html' })).toEqual({ folder: '', pages: [{ source: 'index.html', path: 'index.html' }], outside: [] })
    expect(layoutOf({ main: 'main.js', page: './build/../dist/app/index.html' })).toEqual({ folder: 'dist/app', pages: [{ source: './build/../dist/app/index.html', path: 'index.html' }], outside: [] })
  })

  it('holds every other page listed as a file of that folder, and says which are listed outside it', () => {
    expect(layoutOf({ main: 'm.js', page: ['static/main.html', 'static/hidden/worker.html', 'other/about.html', 'static-more/x.html'] })).toEqual({
      folder: 'static',
      pages: [{ source: 'static/main.html', path: 'main.html' }, { source: 'static/hidden/worker.html', path: 'hidden/worker.html' }],
      outside: ['other/about.html', 'static-more/x.html']
    })
    expect(layoutOf({ main: 'm.js', page: ['index.html', 'windows/about.html', '../other/about.html'] })).toEqual({
      folder: '',
      pages: [{ source: 'index.html', path: 'index.html' }, { source: 'windows/about.html', path: 'windows/about.html' }],
      outside: ['../other/about.html']
    })
  })

  it('may be a folder of another package of the repository', () => {
    expect(layoutOf({ main: 'main.js', page: ['../renderer/dist/index.html', '../renderer/dist/about.html'] })).toEqual({
      folder: '../renderer/dist',
      pages: [{ source: '../renderer/dist/index.html', path: 'index.html' }, { source: '../renderer/dist/about.html', path: 'about.html' }],
      outside: []
    })
  })

  it('gives the manifest its entry: the first page as the site holds it', () => {
    expect(entryOf({ main: 'src/main.js', page: ['dist/index.html', 'dist/worker.html'] })).toBe('index.html')
    expect(entryOf({ main: 'm.js', page: 'static/main.html' })).toBe('main.html')
  })
})

describe('where the main process runs from', () => {
  it('is the folder of its source for an app that runs its source as it is: each module reads its own folder', () => {
    expect(mainPlaceOf(projectOf({ main: 'main.js', page: 'index.html' }, { main: 'main.js' }), { main: 'main.js', page: 'index.html' })).toEqual({ dirname: 'source-folder', mainDirname: APP_PATH })
    expect(mainPlaceOf(projectOf({ main: 'src/main/index.js', page: 'index.html' }, { main: './src/main' }), { main: 'src/main/index.js', page: 'index.html' })).toEqual({ dirname: 'source-folder', mainDirname: `${APP_PATH}/src/main` })
    expect(mainPlaceOf(projectOf({ main: 'app/main.js', page: 'index.html' }, { main: 'app/main' }), { main: 'app/main.js', page: 'index.html' }).dirname).toBe('source-folder')
    expect(mainPlaceOf(projectOf({ main: 'index.js', page: 'index.html' }, { main: '.' }), { main: 'index.js', page: 'index.html' })).toEqual({ dirname: 'source-folder', mainDirname: APP_PATH })
  })

  it('is the folder of the file package.json starts for an app its own build bundles: every module reads that one folder', () => {
    const electron = { main: 'src/main/index.js', page: 'dist/index.html' }
    expect(mainPlaceOf(projectOf(electron, { main: './dist/main.js' }), electron)).toEqual({ dirname: 'main-folder', mainDirname: `${APP_PATH}/dist` })
    expect(mainPlaceOf(projectOf(electron, { main: 'main.js' }), electron)).toEqual({ dirname: 'main-folder', mainDirname: APP_PATH })
  })

  it('is the folder of the source when package.json names no main, or there is no package.json', () => {
    const electron = { main: 'src/main.js', page: 'index.html' }
    expect(mainPlaceOf(projectOf(electron, {}), electron)).toEqual({ dirname: 'source-folder', mainDirname: `${APP_PATH}/src` })
    expect(mainPlaceOf(projectOf(electron, null), electron)).toEqual({ dirname: 'source-folder', mainDirname: `${APP_PATH}/src` })
    expect(mainPlaceOf(projectOf({ main: '../shared/main.js', page: 'index.html' }, null), { main: '../shared/main.js', page: 'index.html' }).mainDirname).toBe(`${APP_PATH}/shared`)
  })
})
