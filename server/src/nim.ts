import { AnswerError, type Ask, MAX_TOKENS, parseAnswer, promptOf } from '../../src/ai/prompt';

export const nimUrl = (base = 'https://integrate.api.nvidia.com') => `${base}/v1/chat/completions`;

// 답 형식을 강제하는 기능이 모델마다 되는지 확인하지 못해서 글로 부탁하고 아래에서 걸러 읽는다
export function nimBody(model: string, ask: Ask) {
  const { system, user, shape } = promptOf(ask);
  const format = `Reply with only one JSON object: ${shape}`;
  return {
    model,
    messages: [
      { role: 'system', content: `${system}\n\n${format}` },
      { role: 'user', content: `${user}\n\n${format}` },
    ],
    max_tokens: MAX_TOKENS,
    stream: false,
  };
}

export function nimResult(ask: Ask, data: any) {
  const answer = data?.choices?.[0];
  if (answer?.finish_reason !== 'stop') throw new AnswerError(answer?.finish_reason ?? 'empty');
  // 생각한 내용이나 ```json 표시를 붙여 보내는 모델이 있다
  const text = String(answer.message?.content ?? '').replace(/^[\s\S]*<\/think>/, '').trim();
  // 질문에는 형식을 잊고 글로만 답할 때가 많다. 그 글을 답으로 쓴다
  if (ask.kind !== 'pick' && text && !/^(```(json)?\s*)?\{|"(type|edits|code)"\s*:/.test(text)) {
    const told = { type: 'answer', answer: text, summary: '' };
    return parseAnswer(ask.kind, JSON.stringify({ ...told, code: '', edits: [] }));
  }
  return parseAnswer(ask.kind, text.replace(/^```(?:json)?\s*/, '').replace(/\s*```$/, ''));
}
