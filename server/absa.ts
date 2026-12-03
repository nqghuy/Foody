/** Server adapter for the Vietnamese aspect-based sentiment analysis (ABSA) endpoint. */

// The Modal app exposes this named Gradio endpoint and returns results over SSE.
export const ABSA_API_URL = process.env.ABSA_API_URL || 'https://kwahnguyen060411--vietnamese-food-review-absa-web-app.us-east.modal.run';

export type AbsaAspect = 'food' | (string & {});

// These aspects align with the restaurant review dimensions used by the app.
export const ABSA_ASPECTS = (process.env.ABSA_ASPECTS || 'đồ_ăn,giá_cả,dịch_vụ,không_gian')
  .split(',')
  .map((aspect) => aspect.trim())
  .filter(Boolean);

const configuredInterval = Number(process.env.ABSA_INTERVAL_MINUTES);
export const ABSA_INTERVAL_MINUTES = Number.isFinite(configuredInterval) && configuredInterval > 0
  ? configuredInterval
  : 5;

export interface AbsaRequest {
  review: string;
  aspect: AbsaAspect;
}

export type AbsaSentiment = 'negative' | 'neutral' | 'positive' | 'mixed' | 'not mentioned' | string;

export interface AbsaResponse {
  aspect: string;
  sentiment: AbsaSentiment;
  confidence?: number;
  probabilities: Record<string, number>;
  segmented_text: string;
}

const GRADIO_API_NAME = 'predict_for_demo';
const ASPECT_API_NAMES: Record<string, string> = {
  'đồ_ăn': 'food',
  food: 'food',
  'giá_cả': 'price',
  price: 'price',
  'dịch_vụ': 'service',
  service: 'service',
  'không_gian': 'ambience',
  space: 'ambience',
  ambience: 'ambience',
};

function getApiUrl(path: string, base = ABSA_API_URL) {
  return `${base.replace(/\/$/, '')}${path}`;
}

function parseGradioResult(html: string, requestedAspect: string): AbsaResponse {
  const text = html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;|&#160;/g, ' ');
  const sentiment = text.match(/Sentiment:\s*(not\s+mentioned|positive|negative|neutral|mixed)\b/i)?.[1]?.toLowerCase();
  const confidencePercent = text.match(/Confidence:\s*([\d.]+)\s*%/i)?.[1];
  const aspect = text.match(/Aspect:\s*(food|price|service|location|ambience|general)\b/i)?.[1] ?? requestedAspect;
  if (!sentiment) {
    throw new AbsaApiError('Gradio returned an unrecognized prediction result.');
  }

  return {
    aspect,
    sentiment,
    ...(confidencePercent !== undefined ? { confidence: Number(confidencePercent) / 100 } : {}),
    probabilities: {},
    segmented_text: '',
  };
}

function getCompletedEvent(stream: string): string {
  const events = stream.split(/\r?\n\r?\n/);
  for (const event of events) {
    const eventName = event.match(/^event:\s*(.+)$/m)?.[1]?.trim();
    const data = event.match(/^data:\s*(.+)$/m)?.[1];
    if (!data) continue;
    if (eventName === 'error') throw new AbsaApiError(data);
    if (eventName !== 'complete') continue;

    let outputs: unknown;
    try {
      outputs = JSON.parse(data);
    } catch {
      throw new AbsaApiError('Gradio returned an invalid completion event.');
    }
    if (Array.isArray(outputs) && typeof outputs[1] === 'string') return outputs[1];
    throw new AbsaApiError('Gradio returned an unexpected completion response.');
  }
  throw new AbsaApiError('Gradio prediction stream ended before completion.');
}

export class AbsaApiError extends Error {
  readonly status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = 'AbsaApiError';
    this.status = status;
  }
}

/** Analyze the sentiment expressed toward one aspect in a review. */
export async function analyzeAspect(
  request: AbsaRequest,
  options: { signal?: AbortSignal; endpoint?: string } = {},
): Promise<AbsaResponse> {
  const signal = options.signal ?? AbortSignal.timeout(60000);
  const review = request.review.trim();
  const aspect = request.aspect.trim();

  if (!review) throw new AbsaApiError('Review text cannot be empty.');
  if (!aspect) throw new AbsaApiError('Aspect cannot be empty.');

  const base = options.endpoint ?? ABSA_API_URL;
  const aspectName = ASPECT_API_NAMES[aspect.toLowerCase()];
  if (!aspectName) throw new AbsaApiError(`Unsupported ABSA aspect: ${aspect}`);

  let response: Response;
  try {
    response = await fetch(getApiUrl(`/gradio_api/call/v2/${GRADIO_API_NAME}`, base), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        review,
        aspect: aspectName,
        model_name: 'Qwen',
        all_aspects: false,
      }),
      signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new AbsaApiError(
      error instanceof Error
        ? `Could not reach the ABSA service: ${error.message}`
        : 'Could not reach the ABSA service.',
    );
  }

  if (!response.ok) {
    const body = await response.text();
    throw new AbsaApiError(
      body || `ABSA request failed with status ${response.status}.`,
      response.status,
    );
  }

  let call: { event_id?: unknown };
  try {
    call = await response.json();
  } catch {
    throw new AbsaApiError('Gradio returned an invalid event response.', response.status);
  }
  if (typeof call.event_id !== 'string') {
    throw new AbsaApiError('Gradio did not return an event ID.', response.status);
  }

  let streamResponse: Response;
  try {
    streamResponse = await fetch(
      getApiUrl(`/gradio_api/call/${GRADIO_API_NAME}/${encodeURIComponent(call.event_id)}`, base),
      { signal },
    );
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new AbsaApiError('Could not read the ABSA prediction result.');
  }
  const stream = await streamResponse.text();
  if (!streamResponse.ok) {
    throw new AbsaApiError(stream || `ABSA result request failed with status ${streamResponse.status}.`, streamResponse.status);
  }
  return parseGradioResult(getCompletedEvent(stream), aspectName);
}

/** Analyze each review once for every configured aspect; individual failures are retained. */
export async function analyzeReviews(
  reviews: Array<{ id: string; content: string }>,
  aspects: string[] = ABSA_ASPECTS,
): Promise<Record<string, { analyzedAt: string; byAspect: Record<string, AbsaResponse | { error: string }> }>> {
  const results: Record<string, { analyzedAt: string; byAspect: Record<string, AbsaResponse | { error: string }> }> = {};
  for (const review of reviews) {
    const byAspect: Record<string, AbsaResponse | { error: string }> = {};
    for (const aspect of aspects) {
      try {
        byAspect[aspect] = await analyzeAspect({ review: review.content, aspect });
      } catch (error) {
        byAspect[aspect] = { error: error instanceof Error ? error.message : 'ABSA request failed.' };
      }
    }
    results[review.id] = { analyzedAt: new Date().toISOString(), byAspect };
  }
  return results;
}
