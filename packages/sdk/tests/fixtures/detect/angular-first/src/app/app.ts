import { Component, OnDestroy, OnInit, signal } from '@angular/core'
import http from 'node:http'

@Component({
  selector: 'app-root',
  template: `
    @if (url()) {
      <p>Your server is running. Open <a [href]="url()" target="_blank">{{ url() }}</a> to see it.</p>
    } @else {
      <p>Starting the server…</p>
    }
  `
})
export class App implements OnInit, OnDestroy {
  url = signal('')

  private server = http.createServer((request, response) => {
    response.end(`Hello from my Web3site. You asked for ${request.url}`)
  })

  ngOnInit() {
    this.server.listen(8080, '127.0.0.1', () => {
      this.url.set('http://127.0.0.1:8080')
    })
  }

  ngOnDestroy() {
    this.server.close()
  }
}
