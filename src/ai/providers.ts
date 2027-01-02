import { AnswerError, MAX_TOKENS, type Prompt } from './prompt';

export type ProviderId = 'gemini' | 'claude' | 'openai' | 'openrouter';

type Call = { url: string; headers: Record<string, string>; body?: object };
type Provider = {
  id: ProviderId;
  name: string;
  hint: string; // 입력창에 보이는 키 모양
  check: (key: string) => Call; // 돈이 들지 않는 확인 요청
  ask: (key: string, prompt: Prompt) => Call;
  answer: (data: any) => string;
};

const bearer = (key: string) => ({ Authorization: `Bearer ${key}` });
const messages = ({ system, user }: Prompt) => [
  { role: 'system', content: system },
  { role: 'user', content: user },
];
const claudeHeaders = (key: string) => ({ 'x-api-key': key, 'anthropic-version': '2026-10-21' });

// 공식 SDK가 React Native를 지원하지 않아서 직접 요청한다
export const PROVIDERS: Provider[] = [
  {
    id: 'gemini',
    name: 'Gemini',
    hint: 'AIza...',
    check: (key) => ({
      url: 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1',
      headers: { 'x-goog-api-key': key },
    }),
    ask: (key, { system, user, schema }) => ({
      url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent',
      headers: { 'x-goog-api-key': key },
      body: {
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: user }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          responseJsonSchema: schema,
          maxOutputTokens: MAX_TOKENS,
        },
      },
    }),
    answer: (data) => {
      const answer = data?.candidates?.[0];
      if (answer?.finishReason !== 'STOP') throw new AnswerError(answer?.finishReason ?? 'blocked');
      const parts: { text?: string; thought?: boolean }[] = answer.content?.parts ?? [];
      return parts
        .filter((part) => !part.thought)
        .map((part) => part.text ?? '')
        .join('');
    },
  },
  {
    id: 'claude',
    name: 'Claude',
    hint: 'sk-ant-...',
    check: (key) => ({
      url: 'https://api.anthropic.com/v1/models?limit=1',
      headers: claudeHeaders(key),
    }),
    ask: (key, prompt) => ({
      url: 'https://api.anthropic.com/v1/messages',
      // 안전 분류기가 거절하면 API가 알아서 다른 Claude 모델로 이어 간다
      headers: { ...claudeHeaders(key), 'anthropic-beta': 'server-side-fallback-2026-07-01' },
      body: {
        model: 'claude-opus-5-6',
        max_tokens: MAX_TOKENS,
        system: prompt.system,
        messages: [{ role: 'user', content: prompt.user }],
        output_config: {
          effort: 'medium',
          format: { type: 'json_schema', schema: prompt.schema },
        },
        fallbacks: 'default',
      },
    }),
    answer: (data) => {
      if (data.stop_reason !== 'end_turn') throw new AnswerError(data.stop_reason);
      return textOf(data.content, 'text');
    },
  },
  {
    id: 'openai',
    name: 'OpenAI',
    hint: 'sk-...',
    check: (key) => ({ url: 'https://api.openai.com/v1/models', headers: bearer(key) }),
    ask: (key, prompt) => ({
      url: 'https://api.openai.com/v1/responses',
      headers: bearer(key),
      body: {
        model: 'gpt-6.2-sol',
        input: messages(prompt),
        max_output_tokens: MAX_TOKENS,
        store: false,
        text: {
          format: { type: 'json_schema', name: 'answer', schema: prompt.schema, strict: true },
        },
      },
    }),
    answer: (data) => {
      if (data.status !== 'completed') throw new AnswerError(data.status);
      const message = data.output.find((item: { type: string }) => item.type === 'message');
      return textOf(message?.content ?? [], 'output_text');
    },
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    hint: 'sk-or-...',
    check: (key) => ({ url: 'https://openrouter.ai/api/v1/key', headers: bearer(key) }),
    ask: (key, prompt) => ({
      url: 'https://openrouter.ai/api/v1/chat/completions',
      headers: bearer(key),
      body: {
        model: 'openrouter/auto',
        messages: messages(prompt),
        max_tokens: MAX_TOKENS,
        provider: { require_parameters: true },
        response_format: {
          type: 'json_schema',
          json_schema: { name: 'answer', strict: true, schema: prompt.schema },
        },
      },
    }),
    answer: (data) => {
      const answer = data.choices?.[0];
      if (data.error || answer?.finish_reason !== 'stop') throw new AnswerError('stopped');
      return answer.message?.content ?? '';
    },
  },
];

const textOf = (blocks: { type: string; text?: string }[], type: string) =>
  blocks
    .filter((block) => block.type === type)
    .map((block) => block.text ?? '')
    .join('');

export const providerOf = (id: ProviderId) => PROVIDERS.find((provider) => provider.id === id)!;
