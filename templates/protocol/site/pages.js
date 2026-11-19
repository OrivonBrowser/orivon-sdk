// The pages this protocol serves: {{scheme}}://<name>/<path>. Each name holds its pages by path; `/` is the page a bare address opens.
export const SCHEME = '{{scheme}}'

const html = (title, body) => ({ type: 'text/html; charset=utf-8', body: `<!doctype html><meta charset="utf-8"><title>${title}</title>${body}` })

export const PAGES = {
  hello: {
    '/': html('hello', '<h1>Hello from {{scheme}}://</h1><p><a href="/about">About this page</a></p>'),
    '/about': html('about', '<p>This page is served by {{name}} from a table in pages.js.</p>')
  },
  docs: {
    '/': html('docs', '<h1>Docs</h1><p>Add a name to PAGES and open {{scheme}}://its-name.</p>')
  }
}
