#!/usr/bin/env python3
"""Stands in for the program host on Linux: a Unix socket whose connections, bytes and descriptors
are passed to the display server on stdin and stdout. A frame is two little endian uint32 (the
lengths), a JSON head and the bytes."""
import json, os, selectors, socket, stat, struct, sys

sel = selectors.DefaultSelector()
clients, reads, writes, files = {}, {}, {}, [0]

def emit(head, body=b''):
    text = json.dumps(head).encode()
    sys.stdout.buffer.write(struct.pack('<II', len(text), len(body)) + text + body)
    sys.stdout.buffer.flush()

def describe(fd):
    files[0] += 1
    number, mode = files[0], os.fstat(fd).st_mode
    if stat.S_ISREG(mode):
        size = os.fstat(fd).st_size
        os.close(fd)
        return {'file': number, 'kind': 'memory', 'size': size}
    if stat.S_ISFIFO(mode):
        import fcntl
        if fcntl.fcntl(fd, fcntl.F_GETFL) & os.O_ACCMODE == os.O_RDONLY:
            reads[number] = fd
            sel.register(fd, selectors.EVENT_READ, ('pipe', number))
            return {'file': number, 'kind': 'pipe', 'end': 'read'}
        writes[number] = fd
        return {'file': number, 'kind': 'pipe', 'end': 'write'}
    os.close(fd)
    return {'file': number, 'kind': 'other'}

def drop(connection):
    sock = clients.pop(connection, None)
    if sock:
        sel.unregister(sock)
        sock.close()

def from_server(head, body):
    if head['type'] == 'data':
        sock, send, close = clients.get(head['connection']), [], []
        at = 0
        for f in head['files']:
            if f['kind'] == 'memory':
                fd = os.memfd_create('server')
                os.write(fd, body[len(body) - sum(g.get('length', 0) for g in head['files']) + at:][:f['length']])
                at += f['length']
                send.append(fd)
                close.append(fd)
            else:
                r, w = os.pipe()
                reads[f['pipe']] = r
                sel.register(r, selectors.EVENT_READ, ('pipe', f['pipe']))
                send.append(w)
                close.append(w)
        if sock:
            data = body[:head['bytes']]
            try:
                sent = socket.send_fds(sock, [data], send) if send else 0
                sock.sendall(data[sent:])
            except OSError:
                pass
        for fd in close:
            os.close(fd)
    elif head['type'] == 'close':
        drop(head['connection'])
    elif head['type'] == 'pipe':
        fd = writes.get(head['pipe'])
        if fd is None:
            return
        if head['end']:
            os.close(writes.pop(head['pipe']))
        else:
            os.write(fd, body)

listener = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
listener.bind(sys.argv[1])
os.chmod(sys.argv[1], 0o777)
listener.listen()
sel.register(listener, selectors.EVENT_READ, ('listen', 0))
sel.register(0, selectors.EVENT_READ, ('server', 0))
emit({'type': 'ready'})
buffered, number = b'', 0
while True:
    for key, _ in sel.select():
        kind, which = key.data
        if kind == 'listen':
            sock, _ = listener.accept()
            number += 1
            clients[number] = sock
            sel.register(sock, selectors.EVENT_READ, ('client', number))
            pid = struct.unpack('3i', sock.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, 12))[0]
            emit({'type': 'open', 'connection': number, 'pid': pid})
        elif kind == 'client':
            if which not in clients:
                continue
            try:
                data, fds, _, _ = socket.recv_fds(clients[which], 4096, 28)
            except OSError:
                data, fds = b'', []
            if not data:
                drop(which)
                emit({'type': 'close', 'connection': which})
            else:
                emit({'type': 'data', 'connection': which, 'files': [describe(fd) for fd in fds]}, data)
        elif kind == 'pipe':
            if which not in reads:
                continue
            data = os.read(reads[which], 65536)
            emit({'type': 'pipe', 'pipe': which, 'end': not data}, data)
            if not data:
                sel.unregister(reads[which])
                os.close(reads.pop(which))
        else:
            chunk = os.read(0, 1 << 20)
            if not chunk:
                sys.exit(0)
            buffered += chunk
            while len(buffered) >= 8:
                head_length, body_length = struct.unpack_from('<II', buffered)
                end = 8 + head_length + body_length
                if len(buffered) < end:
                    break
                from_server(json.loads(buffered[8:8 + head_length]), buffered[8 + head_length:end])
                buffered = buffered[end:]
