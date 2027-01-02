// xterm은 브라우저가 아니면 process.title로 Node인지 가린다. 휴대폰에는 둘 다 없어서 멈추므로 채워 둔다
const { process } = globalThis as { process?: { title?: string } };
if (process && !('title' in process)) process.title = '';

export {};
