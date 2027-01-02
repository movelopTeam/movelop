export const TERMINAL_PORT = 7681;

const FOLDER = '.devcontainer/movelop';
export const DEVCONTAINER = `${FOLDER}/devcontainer.json`;

const devcontainer = {
  name: 'Movelop',
  forwardPorts: [TERMINAL_PORT],
  portsAttributes: { [TERMINAL_PORT]: { label: 'Movelop', onAutoForward: 'silent' } },
  postStartCommand: `setsid nohup python3 ${FOLDER}/terminal.py > /tmp/movelop-terminal.log 2>&1 < /dev/null & sleep 1`,
};

// Codespace 안에서 도는 터미널. 파이썬 기본 기능만 쓴다.
// 포트는 비공개라 GitHub가 주인만 들여보낸다. 브라우저는 X-Movelop 머리글을 붙일 수 없어서,
// 주인이 열어 둔 다른 웹페이지가 몰래 접속하는 것도 막힌다
const program = String.raw`# Movelop 앱이 접속하는 터미널. 앱이 끊겨도 셸은 계속 돈다.
import asyncio, base64, collections, fcntl, gzip, hashlib, json, os, pty, re, signal, struct
import subprocess, tempfile, termios, time

PORT = ${TERMINAL_PORT}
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


def git(*args):
    try:
        done = subprocess.run(
            ['git', '-C', ROOT, *args], stdin=subprocess.DEVNULL, capture_output=True, timeout=60,
            env={**os.environ, 'GIT_TERMINAL_PROMPT': '0'},
        )
    except subprocess.TimeoutExpired:
        return None
    return done.stdout if done.returncode == 0 else None


def said(*args):
    return (git(*args) or b'').decode().strip()


# 앱이 준 파일을 넣는다. 무엇을 넣었는지 .git 안에 적어 두고, 터미널에서 고친 것은 덮어쓰지 않는다
class Placer:
    def __init__(self):
        folder = os.path.join(ROOT, said('rev-parse', '--git-path', 'movelop'))
        os.makedirs(folder, mode=0o700, exist_ok=True)
        self.store = os.path.join(folder, 'placed.json')
        try:
            with open(self.store) as file:
                saved = json.load(file)
        except (OSError, ValueError):
            saved = {'files': {}}
        self.branch = saved.get('branch')
        self.env = set(saved.get('env', []))
        self.files = {p: None if d is None else base64.b64decode(d) for p, d in saved['files'].items()}

    def save(self):
        saved = {
            'branch': self.branch,
            'env': sorted(self.env),
            'files': {p: None if d is None else base64.b64encode(d).decode() for p, d in self.files.items()},
        }
        with open(os.open(self.store + '.new', os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), 'w') as file:
            json.dump(saved, file)
        os.replace(self.store + '.new', self.store)

    def where(self, path):
        parts = path.split('/')
        full = os.path.join(ROOT, path)
        inside = os.path.realpath(full) == os.path.join(os.path.realpath(ROOT), path)
        if not inside or any(part.lower() in ('', '.', '..', '.git') for part in parts):
            raise ValueError(path)
        return full

    def look(self, path):
        try:
            with open(self.where(path), 'rb') as file:
                return file.read()
        except (FileNotFoundError, NotADirectoryError):
            return None

    def write(self, path, data, mode=None):
        full = self.where(path)
        if data is not None:
            os.makedirs(os.path.dirname(full), exist_ok=True)
            with open(full, 'wb') as file:
                file.write(data)
            if mode == '100755':
                os.chmod(full, 0o755)
            return
        if os.path.exists(full):
            os.remove(full)
        folder = os.path.dirname(full)
        while folder != ROOT and os.path.isdir(folder) and not os.listdir(folder):
            os.rmdir(folder)
            folder = os.path.dirname(folder)

    # 앱이 넣은 그대로면 커밋된 내용으로 되돌린다
    def undo(self, path):
        if self.look(path) == self.files[path]:
            self.write(path, git('show', 'HEAD:' + path))
        del self.files[path]
        self.env.discard(path)

    def undo_code(self):
        for path in [path for path in self.files if path not in self.env]:
            self.undo(path)

    # GitHub에 새로 올라온 것을 받는다. 터미널에서 한 일과 부딪히면 그대로 둔다
    def catch_up(self, branch, home):
        now = said('symbolic-ref', '--short', 'HEAD')
        remote = 'refs/remotes/origin/' + branch
        if git('fetch', '-q', 'origin', f'+refs/heads/{branch}:{remote}') is None:
            return
        if now != branch:
            if now not in (home, self.branch):
                return
            self.undo_code()
            if said('status', '--porcelain', '-uno'):
                return
            if git('switch', '-q', branch) is None and git('switch', '-q', '-c', branch, '--track', 'origin/' + branch) is None:
                return
            self.branch = branch
        if said('rev-list', '--count', 'HEAD..' + remote) not in ('', '0') and said('rev-list', '--count', remote + '..HEAD') == '0':
            self.undo_code()
            git('merge', '-q', '--ff-only', remote)

    def merge(self, mine, base, theirs):
        if None in (mine, base, theirs) or any(b'\0' in data for data in (mine, base, theirs)):
            return None
        with tempfile.TemporaryDirectory() as folder:
            names = [os.path.join(folder, name) for name in ('mine', 'base', 'theirs')]
            for name, data in zip(names, (mine, base, theirs)):
                with open(name, 'wb') as file:
                    file.write(data)
            return git('merge-file', '-p', *names)

    # 넣었으면 True, 터미널에서도 같은 곳을 고쳤으면 False
    def put(self, file, data, force, keep):
        path, now = file['path'], self.look(file['path'])
        if now != data and not keep:
            if path in self.files:
                base = self.files[path]
                if base == data and not force:
                    return True  # 넣은 뒤에 터미널에서 고쳤다
            else:
                base = git('cat-file', 'blob', file['sha']) if file.get('sha') else None
            if not force and now != base:
                data_now = self.merge(now, base, data)
                if data_now is None:
                    return False
                self.write(path, data_now, file.get('mode'))
            else:
                self.write(path, data, file.get('mode'))
        self.files[path] = data
        return True

    # .env가 터미널에서 커밋되지 않게 이 Codespace에서만 무시한다
    def hide(self, paths):
        name = os.path.join(ROOT, said('rev-parse', '--git-path', 'info/exclude'))
        os.makedirs(os.path.dirname(name), exist_ok=True)
        with open(name, 'a+') as file:
            file.seek(0)
            text = file.read()
            lines = ['/' + re.sub(r'([\\*?\[\] ])', r'\\\1', path) for path in paths]
            new = [line for line in lines if line not in text.split('\n')]
            if new:
                file.write(('' if text.endswith('\n') or not text else '\n') + '\n'.join(new) + '\n')

    def run(self, sent):
        files, clashes, failed = sent['files'], [], []
        if not files and not self.files:
            return {'clashes': [], 'failed': []}
        try:
            self.catch_up(sent['branch'], sent['home'])
            paths = {file['path'] for file in files}
            for path in [path for path in self.files if path not in paths]:
                if path not in self.env or sent['env']:
                    self.undo(path)
            self.hide([file['path'] for file in files if file.get('env')])
            for file in files:
                path, text = file['path'], file['text']
                try:
                    data = text if text is None else base64.b64decode(text) if file.get('base64') else text.encode()
                    if not self.put(file, data, path in sent.get('force', []), path in sent.get('keep', [])):
                        clashes.append(path)
                    elif file.get('env'):
                        self.env.add(path)
                except (OSError, ValueError):
                    failed.append(path)
        finally:
            self.save()
        return {'clashes': clashes, 'failed': failed}


def place(data):
    try:
        return Placer().run(json.loads(gzip.decompress(base64.b64decode(data))))
    except Exception as error:
        print('place', type(error).__name__, flush=True)
        return {'clashes': [], 'failed': [], 'error': True}


async def put(data, writer):
    async with put.lock:
        result = await asyncio.get_running_loop().run_in_executor(None, place, data)
    writer.write(frame(json.dumps({'placed': result}).encode(), 1))


put.lock = asyncio.Lock()
put.tasks = set()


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
    shell, parts, sent = None, b'', []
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
            # 파일을 받을 수 있는 프로그램이라고 먼저 알린다
            writer.write(frame(b'{"places":true}', 1))
            # 첫 묶음은 비어 있어도 보낸다. 앱은 이것을 지난 출력으로 안다
            writer.write(frame(b''.join(shell.log)))
            shell.client = writer
        if 'size' in message:
            shell.resize(message['size'])
        if 'input' in message:
            used()
            await shell.write(message['input'].encode())
        if 'put' in message:
            used()
            sent.append(message['put'])
            if message['last']:
                task = asyncio.ensure_future(put(''.join(sent), writer))
                put.tasks.add(task)
                task.add_done_callback(put.tasks.discard)
                sent = []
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
`;

// 프로젝트에 올릴 설정 파일. 따로 둔 폴더라 이미 있는 .devcontainer 설정은 건드리지 않는다
export const setupFiles = [
  { path: DEVCONTAINER, text: JSON.stringify(devcontainer, null, 2) + '\n' },
  { path: `${FOLDER}/terminal.py`, text: program },
];
