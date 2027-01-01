import {
  AnswerError,
  type EditRequest,
  type EditResult,
  INSTRUCTIONS,
  MAX_TOKENS,
  parseResult,
  promptOf,
} from '../../src/ai/prompt';

export const nimUrl = (base = 'https://integrate.api.nvidia.com') => `${base}/v1/chat/completions`;

// 답 형식을 강제하는 기능이 모델마다 되는지 확인하지 못해서 글로 부탁하고 아래에서 걸러 읽는다
const FORMAT = 'Reply with only one JSON object: {"code": string, "summary": string}';

export const nimBody = (model: string, edit: EditRequest) => ({
  model,
  messages: [
    { role: 'system', content: `${INSTRUCTIONS}\n\n${FORMAT}` },
    { role: 'user', content: promptOf(edit) },
  ],
  max_tokens: MAX_TOKENS,
  stream: false,
});

export function nimResult(data: any): EditResult {
  const answer = data?.choices?.[0];
  if (answer?.finish_reason !== 'stop') throw new AnswerError(answer?.finish_reason ?? 'empty');
  // 생각한 내용이나 ```json 표시를 붙여 보내는 모델이 있다
  const text = String(answer.message?.content ?? '').replace(/^[\s\S]*<\/think>/, '').trim();
  return parseResult(text.replace(/^```(?:json)?\s*/, '').replace(/\s*```$/, ''));
}
