import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeAspect } from './absa';

test('demo Gradio contract works in Node and decodes a completed SSE prediction', async () => {
  const original = globalThis.fetch;
  const calls: string[] = [];
  globalThis.fetch = async (url, init) => {
    calls.push(String(url));
    if (init?.method === 'POST') {
      assert.deepEqual(JSON.parse(String(init.body)), { review: 'Món ăn ngon', aspect: 'food', model_name: 'Qwen', all_aspects: false });
      return Response.json({ event_id: 'prediction-1' });
    }
    return new Response('event: heartbeat\ndata: null\n\nevent: complete\ndata: ' + JSON.stringify([null, '<b>Aspect:</b> food <b>Sentiment:</b> positive <b>Confidence:</b> 95%']) + '\n\n');
  };
  try {
    const result = await analyzeAspect({ review: 'Món ăn ngon', aspect: 'đồ_ăn' }, { endpoint: 'http://example.test' });
    assert.equal(result.sentiment, 'positive');
    assert.equal(result.confidence, 0.95);
    assert.ok(calls[0].endsWith('/gradio_api/call/v2/predict_for_demo'));
    assert.ok(calls[1].endsWith('/gradio_api/call/predict_for_demo/prediction-1'));
  } finally { globalThis.fetch = original; }
});

test('upstream SSE errors are failures rather than fabricated sentiment', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async (_url, init) => init?.method === 'POST'
    ? Response.json({ event_id: 'prediction-2' })
    : new Response('event: error\ndata: model unavailable\n\n');
  try {
    await assert.rejects(analyzeAspect({ review: 'Đồ ăn ngon', aspect: 'food' }, { endpoint: 'http://example.test' }), /model unavailable/);
  } finally { globalThis.fetch = original; }
});
