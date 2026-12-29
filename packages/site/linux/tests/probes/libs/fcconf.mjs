// fcconf.mjs <fonts folder> <cache folder>: the fonts.conf a tab's program reads, for the same program on this computer.
import { CACHE_DIR, CONFIG, FONT_DIR } from '../../../serve/files.js'

const [fonts, cache] = process.argv.slice(2)
process.stdout.write(CONFIG.replace(`<dir>${FONT_DIR}</dir>`, `<dir>${fonts}</dir>`).replace(`<cachedir>${CACHE_DIR}</cachedir>`, `<cachedir>${cache}</cachedir>`).replace('<cachedir>/tmp/fontconfig</cachedir>', ''))
