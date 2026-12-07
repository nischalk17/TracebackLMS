import { GeminiProvider } from './llm.provider';

const reply = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

describe('GeminiProvider failures', () => {
  const realFetch = global.fetch;
  let fetchMock: jest.Mock;

  beforeEach(() => {
    process.env.GEMINI_API_KEY = 'test-key';
    process.env.GEMINI_MODELS = 'model-a,model-b';
    fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;
  });
  afterEach(() => {
    global.fetch = realFetch;
    delete process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_MODELS;
  });

  it('says the key was rejected, without retrying or trying another model', async () => {
    fetchMock.mockImplementation(() =>
      reply(400, { error: { message: 'API key not valid.' } }),
    );
    await expect(new GeminiProvider().generate('s', 'u')).rejects.toThrow(
      /not set up correctly/,
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('reports a rejected key for embeddings too', async () => {
    fetchMock.mockImplementation(() =>
      reply(403, { error: { message: 'denied' } }),
    );
    await expect(new GeminiProvider().embed(['q'], 'query')).rejects.toThrow(
      /not set up correctly/,
    );
  });

  it('reports the free quota being used up', async () => {
    fetchMock.mockImplementation(() =>
      reply(429, { error: { message: 'quota' } }),
    );
    await expect(new GeminiProvider().embed(['q'], 'query')).rejects.toThrow(
      /usage limit/,
    );
  });

  it('retries an overloaded model, then falls back to the next one', async () => {
    fetchMock.mockImplementation((url: string) =>
      String(url).includes('model-a')
        ? reply(503, { error: { message: 'overloaded' } })
        : reply(200, {
            candidates: [{ content: { parts: [{ text: 'hi' }] } }],
          }),
    );
    await expect(new GeminiProvider().generate('s', 'u')).resolves.toBe('hi');
    expect(fetchMock).toHaveBeenCalledTimes(4); // 3 tries on model-a, 1 on model-b
  }, 15000);
});
