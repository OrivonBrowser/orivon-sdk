#!/usr/bin/env python3
"""serve.py <folder for cert.pem/key.pem>: HTTP 47831, HTTPS 47832 and a TCP echo on 47833, all on 127.0.0.1."""
import http.server, socketserver, ssl, sys, threading, time


class Page(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        body = b"x" * 3000000 if self.path == "/big" else b"hello from the server\n"
        self.send_response(404 if self.path == "/missing" else 200)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Set-Cookie", "a=b")
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        body = self.rfile.read(int(self.headers["Content-Length"]))
        self.send_response(201)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass


class Echo(socketserver.BaseRequestHandler):
    def handle(self):
        while data := self.request.recv(4096):
            self.request.sendall(data)


def run(server):
    threading.Thread(target=server.serve_forever, daemon=True).start()


socketserver.ThreadingTCPServer.allow_reuse_address = True
run(http.server.ThreadingHTTPServer(("127.0.0.1", 47831), Page))
secure = http.server.ThreadingHTTPServer(("127.0.0.1", 47832), Page)
context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
context.minimum_version = ssl.TLSVersion.TLSv1_2
context.load_cert_chain(sys.argv[1] + "/cert.pem", sys.argv[1] + "/key.pem")
secure.socket = context.wrap_socket(secure.socket, server_side=True)
run(secure)
run(socketserver.ThreadingTCPServer(("127.0.0.1", 47833), Echo))
while True:
    time.sleep(3600)
