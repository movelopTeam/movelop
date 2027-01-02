# Movelop 앱이 접속하는 터미널. 앱이 끊겨도 셸은 계속 돈다.
import asyncio, base64, collections, fcntl, hashlib, json, os, pty, signal, struct, termios, time

PORT = 7681
KEEP = 200_000  # 다시 접속했을 때 보여줄 지난 출력(바이트)
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
MAGIC = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11'
HOST_PORT = 16634  # Codespace가 쓰는 중이라는 신호를 받는 곳. GitHub CLI도 여기로 보낸다
NOTIFY = 60


def frame(data, op=2):
    size = len(data)
    if size < 126:
        head = struct.pack('>BB', 0x80 | op, size)
    elif size < 65536:
        head = struct.pack('>BBH', 0x80 | op, 126, size)
    else:
        head = struct.pack('>BBQ', 0x80 | op, 127, size)
    return head + data


async def read_frame(reader):
    first, second = await reader.readexactly(2)
    size = second & 127
    if size == 126:
        size = struct.unpack('>H', await reader.readexactly(2))[0]
    elif size == 127:
        size = struct.unpack('>Q', await reader.readexactly(8))[0]
    if size > 4_000_000:
        raise ValueError('too big')
    mask = await reader.readexactly(4) if second & 128 else bytes(4)
    data = await reader.readexactly(size)
    return first & 128, first & 15, bytes(b ^ mask[i % 4] for i, b in enumerate(data))


def h2(kind, flags, stream, data=b''):
    return struct.pack('>I', len(data))[1:] + bytes((kind, flags)) + struct.pack('>I', stream) + data


def short(text):
    return bytes((len(text),)) + text.encode()


# 터미널만 쓰면 Codespace가 쉬는 줄 알고 꺼진다. 쓰는 중이라고 알린다(gRPC 요청 하나)
async def notify():
    headers = {
        ':method': 'POST',
        ':scheme': 'http',
        ':path': '/Codespaces.Grpc.CodespaceHostService.v1.CodespaceHost/NotifyCodespaceOfClientActivity',
        ':authority': f'127.0.0.1:{HOST_PORT}',
        'content-type': 'application/grpc',
        'te': 'trailers',
        'authorization': 'Bearer token',
    }
    body = b'\x0a' + short('movelop') + b'\x12' + short('input')
    reader, writer = await asyncio.open_connection('127.0.0.1', HOST_PORT)
    try:
        writer.write(
            b'PRI * HTTP/2.0\r\n\r\nSM\r\n\r\n'
            + h2(4, 0, 0)
            + h2(1, 4, 1, b''.join(b'\0' + short(k) + short(v) for k, v in headers.items()))
            + h2(0, 1, 1, b'\0' + struct.pack('>I', len(body)) + body)
        )
        while True:
            head = await reader.readexactly(9)
            await reader.readexactly(int.from_bytes(head[:3], 'big'))
            kind, flags, stream = head[3], head[4], int.from_bytes(head[5:], 'big')
            if kind == 4 and not flags & 1:
                writer.write(h2(4, 1, 0))
            if kind in (3, 7) or (stream == 1 and flags & 1):
                return
    finally:
        writer.close()


async def quiet_notify():
    try:
        await asyncio.wait_for(notify(), 10)
    except (OSError, EOFError, asyncio.TimeoutError):
        pass


# 앱이 보고 있을 때 친 글자나 나온 출력만 쓰는 것으로 친다
def used():
    if time.monotonic() - used.last > NOTIFY:
        used.last = time.monotonic()
        used.task = asyncio.ensure_future(quiet_notify())


used.last = -NOTIFY - 1


class Shell:
    def __init__(self, size):
        self.log = collections.deque()
        self.kept = 0
        self.client = None
        self.pid, self.fd = pty.fork()
        if self.pid == 0:
            for name in ('SIGINT', 'SIGQUIT', 'SIGHUP', 'SIGTERM'):
                signal.signal(getattr(signal, name), signal.SIG_DFL)
            os.environ['TERM'] = 'xterm-256color'
            os.environ.setdefault('LANG', 'C.UTF-8')
            os.chdir(ROOT)
            os.execvp('bash', ['bash', '-l'])
        os.set_blocking(self.fd, False)
        self.resize(size)
        asyncio.get_running_loop().add_reader(self.fd, self.read)

    def resize(self, size):
        rows, cols = (max(2, min(int(n), 1000)) for n in size)
        fcntl.ioctl(self.fd, termios.TIOCSWINSZ, struct.pack('HHHH', rows, cols, 0, 0))

    def read(self):
        try:
            data = os.read(self.fd, 65536)
        except BlockingIOError:
            return
        except OSError:
            data = b''
        if not data:
            self.end()
            return
        self.log.append(data)
        self.kept += len(data)
        while self.kept > KEEP and len(self.log) > 1:
            self.kept -= len(self.log.popleft())
        if self.client:
            used()
            self.client.write(frame(data))
            if self.client.transport.get_write_buffer_size() > 500_000:
                # 휴대폰이 받는 속도에 맞춰 잠깐 멈춘다
                asyncio.get_running_loop().remove_reader(self.fd)
                asyncio.ensure_future(self.wait(self.client))

    async def wait(self, client):
        try:
            await client.drain()
        except ConnectionError:
            pass
        if Shell.now is self:
            asyncio.get_running_loop().add_reader(self.fd, self.read)

    async def write(self, data):
        while data and Shell.now is self:
            try:
                data = data[os.write(self.fd, data):]
            except BlockingIOError:
                await asyncio.sleep(0.01)
            except OSError:
                return

    def end(self):
        Shell.now = None
        asyncio.get_running_loop().remove_reader(self.fd)
        os.close(self.fd)
        try:
            os.waitpid(self.pid, 0)
        except ChildProcessError:
            pass
        if self.client:
            self.client.write(frame(b'{"exit":true}', 1) + frame(b'', 8))


Shell.now = None


async def talk(reader, writer):
    shell, parts = None, b''
    while True:
        last, op, data = await read_frame(reader)
        if op == 8:
            return
        if op == 9:
            writer.write(frame(data, 10))
            continue
        if op not in (0, 1):
            continue
        parts += data
        if not last:
            continue
        message, parts = json.loads(parts), b''
        if shell is None:
            shell = Shell.now = Shell.now or Shell(message['size'])
            if shell.client and shell.client is not writer:
                shell.client.write(frame(b'{"moved":true}', 1) + frame(b'', 8))
            # 첫 묶음은 비어 있어도 보낸다. 앱은 이것을 지난 출력으로 안다
            writer.write(frame(b''.join(shell.log)))
            shell.client = writer
        if 'size' in message:
            shell.resize(message['size'])
        if 'input' in message:
            used()
            await shell.write(message['input'].encode())
        if 'ping' in message:
            writer.write(frame(b'{"pong":true}', 1))


async def serve(reader, writer):
    try:
        lines = (await asyncio.wait_for(reader.readuntil(b'\r\n\r\n'), 10)).decode('latin1').split('\r\n')
        headers = {k.strip().lower(): v.strip() for k, _, v in (line.partition(':') for line in lines[1:])}
        key = headers.get('sec-websocket-key')
        if not key or 'x-movelop' not in headers:
            writer.write(b'HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n')
            return
        accept = base64.b64encode(hashlib.sha1((key + MAGIC).encode()).digest()).decode()
        writer.write(
            b'HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n'
            + f'Sec-WebSocket-Accept: {accept}\r\n\r\n'.encode()
        )
        await talk(reader, writer)
    except (asyncio.IncompleteReadError, asyncio.LimitOverrunError, asyncio.TimeoutError,
            ConnectionError, ValueError, KeyError, TypeError):
        pass
    finally:
        if Shell.now and Shell.now.client is writer:
            Shell.now.client = None
        writer.close()


async def main():
    server = await asyncio.start_server(serve, '127.0.0.1', PORT)
    async with server:
        await server.serve_forever()


asyncio.run(main())
