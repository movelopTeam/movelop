import {
  AnswerError,
  type EditRequest,
  type EditResult,
  geminiBody,
  geminiResult,
  geminiUrl,
  INSTRUCTIONS,
  MAX_TOKENS,
  parseResult,
  promptOf,
  SCHEMA,
} from './prompt';

export type ProviderId = 'gemini' | 'claude' | 'openai' | 'openrouter';

type Call = { url: string; headers: Record<string, string>; body?: object };
type Provider = {
  id: ProviderId;
  name: string;
  hint: string; // 입력창에 보이는 키 모양
  check: (key: string) => Call; // 돈이 들지 않는 확인 요청
  edit: (key: string, edit: EditRequest) => Call;
  result: (data: any) => EditResult;
};

const bearer = (key: string) => ({ Authorization: `Bearer ${key}` });
const messages = (edit: EditRequest) => [
  { role: 'system', content: INSTRUCTIONS },
  { role: 'user', content: promptOf(edit) },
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
    edit: (key, edit) => ({
      url: geminiUrl('gemini-3.8-flash'),
      headers: { 'x-goog-api-key': key },
      body: geminiBody(edit),
    }),
    result: geminiResult,
  },
  {
    id: 'claude',
    name: 'Claude',
    hint: 'sk-ant-...',
    check: (key) => ({
      url: 'https://api.anthropic.com/v1/models?limit=1',
      headers: claudeHeaders(key),
    }),
    edit: (key, edit) => ({
      url: 'https://api.anthropic.com/v1/messages',
      // 안전 분류기가 거절하면 API가 알아서 다른 Claude 모델로 이어 간다
      headers: { ...claudeHeaders(key), 'anthropic-beta': 'server-side-fallback-2026-07-01' },
      body: {
        model: 'claude-opus-5-6',
        max_tokens: MAX_TOKENS,
        system: INSTRUCTIONS,
        messages: [{ role: 'user', content: promptOf(edit) }],
        output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA } },
        fallbacks: 'default',
      },
    }),
    result: (data) => {
      if (data.stop_reason !== 'end_turn') throw new AnswerError(data.stop_reason);
      return parseResult(textOf(data.content, 'text'));
    },
  },
  {
    id: 'openai',
    name: 'OpenAI',
    hint: 'sk-...',
    check: (key) => ({ url: 'https://api.openai.com/v1/models', headers: bearer(key) }),
    edit: (key, edit) => ({
      url: 'https://api.openai.com/v1/responses',
      headers: bearer(key),
      body: {
        model: 'gpt-6.2-sol',
        input: messages(edit),
        max_output_tokens: MAX_TOKENS,
        store: false,
        text: { format: { type: 'json_schema', name: 'edit', schema: SCHEMA, strict: true } },
      },
    }),
    result: (data) => {
      if (data.status !== 'completed') throw new AnswerError(data.status);
      const message = data.output.find((item: { type: string }) => item.type === 'message');
      return parseResult(textOf(message?.content ?? [], 'output_text'));
    },
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    hint: 'sk-or-...',
    check: (key) => ({ url: 'https://openrouter.ai/api/v1/key', headers: bearer(key) }),
    edit: (key, edit) => ({
      url: 'https://openrouter.ai/api/v1/chat/completions',
      headers: bearer(key),
      body: {
        model: 'openrouter/auto',
        messages: messages(edit),
        max_tokens: MAX_TOKENS,
        provider: { require_parameters: true },
        response_format: {
          type: 'json_schema',
          json_schema: { name: 'edit', strict: true, schema: SCHEMA },
        },
      },
    }),
    result: (data) => {
      const answer = data.choices?.[0];
      if (data.error || answer?.finish_reason !== 'stop') throw new AnswerError('stopped');
      return parseResult(answer.message?.content);
    },
  },
];

const textOf = (blocks: { type: string; text?: string }[], type: string) =>
  blocks
    .filter((block) => block.type === type)
    .map((block) => block.text ?? '')
    .join('');

export const providerOf = (id: ProviderId) => PROVIDERS.find((provider) => provider.id === id)!;
