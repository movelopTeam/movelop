import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import {
  codespaceState,
  openTunnel,
  registerPort,
  startCodespace,
  stopCodespace,
  type Tunnel,
} from '../codespaces';
import { GitHubError } from '../github';
import { Display, type Line } from './display';
import { type Choice, type Files, placeMessages, type Placed } from './place';

const START_LIMIT = 10 * 60 * 1000; // 처음 만들 때는 몇 분 걸릴 수 있다
const JOIN_LIMIT = 3 * 60 * 1000; // 켜진 뒤 터미널이 뜰 때까지
const PLACE_LIMIT = 30 * 1000; // 파일을 넣는 동안 터미널을 보여주지 않고 기다리는 시간
const FRAME = 33;

// off는 Codespace가 꺼진 것, failed는 켜지 못했거나 접속하지 못한 것
export type Phase = 'starting' | 'on' | 'off' | 'failed';

type Props = {
  token: string;
  name: string;
  files: Files; // 폰에 있는 수정과 .env
  onPlaced: (result: Placed) => void;
  onOld: () => void; // 파일을 받지 못하는 예전 터미널이다
  onExit: () => void; // 셸에서 exit를 쳤다
  onGone: () => void; // Codespace가 지워졌다
  onExpired: () => void;
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const running = (state: string) => state === 'Available';
const stopped = (state: string) => ['Shutdown', 'ShuttingDown', 'Archived'].includes(state);

// React Native의 WebSocket은 세 번째 값으로 머리글을 받는다
type NativeSocket = new (
  url: string,
  protocols: string[] | undefined,
  options: { headers: Record<string, string> },
) => WebSocket;

function join({ url, key }: Tunnel): Promise<WebSocket | null> {
  return new Promise((resolve) => {
    const socket = new (WebSocket as unknown as NativeSocket)(url, undefined, {
      headers: { 'X-Tunnel-Authorization': `tunnel ${key}`, 'X-Movelop': '1' },
    });
    socket.binaryType = 'arraybuffer';
    const timer = setTimeout(() => {
      socket.close();
      resolve(null);
    }, 15000);
    const done = (result: WebSocket | null) => {
      clearTimeout(timer);
      resolve(result);
    };
    socket.onopen = () => done(socket);
    socket.onerror = () => done(null);
    socket.onclose = () => done(null);
  });
}

export function useTerminal({
  token,
  name,
  files,
  onPlaced,
  onOld,
  onExit,
  onGone,
  onExpired,
}: Props) {
  const [phase, setPhase] = useState<Phase>('starting');
  const [lines, setLines] = useState<Line[]>([]);
  const size = useRef({ rows: 24, cols: 45 });
  const socket = useRef<WebSocket | null>(null);
  const display = useRef<Display | null>(null);
  const run = useRef(0); // 새로 접속하면 커져서 앞선 접속은 그만둔다
  const callbacks = useRef({ onPlaced, onOld, onExit, onGone, onExpired });
  callbacks.current = { onPlaced, onOld, onExit, onGone, onExpired };
  const latest = useRef(files);
  latest.current = files;
  const placed = useRef<Files | null>(null); // 마지막으로 넣은 것. 다시 접속했을 때 또 보내지 않는다
  const takes = useRef(false); // 지금 접속한 터미널이 파일을 받을 수 있다

  const say = useCallback((message: object) => {
    if (socket.current?.readyState === 1) socket.current.send(JSON.stringify(message));
  }, []);

  const place = useCallback((choice: Choice = {}) => {
    const next = socket.current;
    if (next?.readyState !== 1) return;
    placed.current = latest.current;
    for (const message of placeMessages(latest.current, choice)) next.send(message);
  }, []);

  const connect = useCallback(
    // wake가 아니면 꺼져 있을 때 다시 켜지 않는다
    async (wake: boolean) => {
      const turn = ++run.current;
      const old = () => run.current !== turn;
      socket.current?.close();
      socket.current = null;
      if (wake) setPhase('starting');

      const listen = (next: WebSocket) => {
        socket.current = next;
        let first = true;
        takes.current = false;
        const show = () => {
          if (!old()) setPhase('on');
        };
        let wait: ReturnType<typeof setTimeout> | undefined;
        let heard = Date.now();
        const beat = setInterval(() => {
          if (Date.now() - heard > 45000) next.close();
          else if (next.readyState === 1) next.send('{"ping":true}');
        }, 15000);
        next.onmessage = ({ data }) => {
          heard = Date.now();
          if (old()) return;
          if (typeof data === 'string') {
            const message = JSON.parse(data);
            if (message.places) {
              takes.current = true;
              if (placed.current === latest.current) show();
              else {
                place();
                wait = setTimeout(show, PLACE_LIMIT);
              }
            } else if (message.placed) {
              clearTimeout(wait);
              if (message.placed.error) placed.current = null;
              show();
              callbacks.current.onPlaced(message.placed);
            } else if (message.exit) {
              run.current++;
              callbacks.current.onExit();
            } else if (message.moved) {
              // 다른 기기에서 열었다. 서로 빼앗지 않게 다시 접속하지 않는다
              run.current++;
              callbacks.current.onExit();
            }
            return;
          }
          const bytes = new Uint8Array(data);
          if (first) display.current?.replay(bytes);
          else display.current?.write(bytes);
          if (first && !takes.current) {
            show();
            callbacks.current.onOld();
          }
          first = false;
        };
        next.onerror = () => {};
        next.onclose = () => {
          clearInterval(beat);
          clearTimeout(wait);
          if (!old()) connect(false);
        };
        next.send(JSON.stringify({ size: [size.current.rows, size.current.cols] }));
      };

      const began = Date.now();
      let joining = 0;
      let asked = false;
      let tries = 0;
      while (!old()) {
        try {
          const state = await codespaceState(token, name);
          if (old()) return;
          if (running(state)) {
            joining ||= Date.now();
            const tunnel = await openTunnel(token, name);
            const next = tunnel && (await join(tunnel));
            if (old()) {
              next?.close();
              return;
            }
            if (next) {
              listen(next);
              return;
            }
            // 켜진 직후에는 터미널이 아직 없다. 계속 안 되면 포트가 등록되지 않은 것일 수 있다
            if (tunnel && ++tries % 5 === 0) await registerPort(tunnel).catch(() => {});
          } else if (stopped(state)) {
            joining = 0;
            if (!wake) {
              setPhase('off');
              return;
            }
            // 꺼지는 중에는 켤 수 없어서 다 꺼진 뒤에 켠다
            if (state !== 'ShuttingDown' && !asked) {
              asked = true;
              await startCodespace(token, name);
            }
          } else if (state === 'Failed' || state === 'Deleted') {
            setPhase('failed');
            return;
          }
        } catch (error) {
          if (old()) return;
          const status = error instanceof GitHubError ? error.status : 0;
          if (status === 401) {
            callbacks.current.onExpired();
            return;
          }
          if (status === 404) {
            callbacks.current.onGone();
            return;
          }
          // 무료 사용량을 다 썼거나 켤 수 없는 상태
          if (status === 402 || status === 403) {
            setPhase('failed');
            return;
          }
          asked = false;
        }
        if (Date.now() - began > START_LIMIT || (joining && Date.now() - joining > JOIN_LIMIT)) {
          if (!old()) setPhase('failed');
          return;
        }
        await sleep(2000);
      }
    },
    [token, name, place],
  );

  // 터미널을 보는 동안 .env를 받았으면 이어서 넣는다
  useEffect(() => {
    if (takes.current && placed.current !== files) place();
  }, [files, place]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const screen = new Display(
      size.current.rows,
      size.current.cols,
      () => {
        timer ??= setTimeout(() => {
          timer = null;
          setLines(screen.read());
        }, FRAME);
      },
      (input) => say({ input }),
    );
    display.current = screen;
    connect(true);
    return () => {
      run.current++;
      if (timer) clearTimeout(timer);
      socket.current?.close();
      socket.current = null;
      display.current = null;
    };
  }, [connect, say]);

  // 앱이 뒤로 가 있는 동안 끊긴 접속을 돌아오자마자 잇는다
  useEffect(() => {
    const listener = AppState.addEventListener('change', (state) => {
      if (state === 'active' && socket.current && socket.current.readyState > 1) connect(false);
    });
    return () => listener.remove();
  }, [connect]);

  const resize = useCallback(
    (rows: number, cols: number) => {
      if (rows === size.current.rows && cols === size.current.cols) return;
      size.current = { rows, cols };
      display.current?.resize(rows, cols);
      if (display.current) setLines(display.current.read());
      say({ size: [rows, cols] });
    },
    [say],
  );

  const send = useCallback((input: string) => say({ input }), [say]);
  const paste = useCallback(
    (text: string) => send(display.current?.paste(text) ?? text),
    [send],
  );
  const arrow = useCallback((letter: string) => (display.current?.arrowPrefix ?? '\x1b[') + letter, []);

  const stop = useCallback(async () => {
    await stopCodespace(token, name);
    run.current++;
    socket.current?.close();
    socket.current = null;
    setPhase('off');
  }, [token, name]);

  return { phase, lines, resize, send, paste, arrow, stop, place, start: () => connect(true) };
}
