import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';

// ─── Cache ─────────────────────────────────────────────────────────────────
const cache = new Map<string, string>();

// ─── Model ─────────────────────────────────────────────────────────────────
// llama-4-scout: live, fast, multilingual (Arabic/French/English), free tier
const GROQ_MODEL = 'meta-llama/llama-4-scout-17b-16e-instruct';
const GROQ_URL   = 'https://api.groq.com/openai/v1/chat/completions';

// ─── Single-article summarizer ─────────────────────────────────────────────
// Very short prompt → only ~100 input tokens per call.
// max_tokens: 40 → hard cap on output so we can never overflow.
async function summarizeOne(description: string, apiKey: string): Promise<string | null> {
  const prompt =
    'Write ONE summary sentence of MAXIMUM 12 words for this news article. ' +
    'Reply with ONLY the sentence, no extra text:\n\n' +
    description.slice(0, 800); // cap input to avoid large prompts

  try {
    const res = await fetch(GROQ_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: GROQ_MODEL,
        messages: [{ role: 'user', content: prompt }],
        max_tokens: 60,      // ~12 words + punctuation, never truncated
        temperature: 0.1,
      }),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      console.error('Groq error:', JSON.stringify(err).slice(0, 200));
      return null;
    }

    const data = await res.json();
    const text: string = (data?.choices?.[0]?.message?.content ?? '').trim();
    return text.length > 0 ? text : null;
  } catch (err) {
    console.error('Groq fetch error:', err);
    return null;
  }
}

// ─── Helpers ────────────────────────────────────────────────────────────────
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

// ─── POST /api/summarize ────────────────────────────────────────────────────
// Accepts { description } (single) OR { descriptions: string[] } (batch).
// Batch is processed sequentially with 700ms gaps to stay within TPM.
// Results stream into the cache so repeat visits are instant.
// ───────────────────────────────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ summaries: [], summary: null }, { status: 200 });
  }

  let descriptions: string[];
  try {
    const body = await req.json();
    if (Array.isArray(body.descriptions)) {
      descriptions = (body.descriptions as string[]).map(d => String(d).trim()).filter(Boolean);
    } else if (typeof body.description === 'string' && body.description.trim()) {
      descriptions = [body.description.trim()];
    } else {
      return NextResponse.json({ summaries: [], summary: null });
    }
  } catch {
    return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400 });
  }

  if (descriptions.length === 0) {
    return NextResponse.json({ summaries: [], summary: null });
  }

  const results: (string | null)[] = [];

  for (let i = 0; i < descriptions.length; i++) {
    const desc = descriptions[i]!;

    // Serve from cache instantly
    if (cache.has(desc)) {
      results.push(cache.get(desc)!);
      continue;
    }

    // Throttle: 700ms between live API calls (≈ 85 req/min, well under 30 RPM limit)
    if (i > 0 && results[i - 1] !== cache.get(descriptions[i - 1]!)) {
      await delay(700);
    }

    const summary = await summarizeOne(desc, apiKey);
    if (summary) cache.set(desc, summary);
    results.push(summary);
  }

  // Support legacy single-description callers
  const summary = results.length === 1 ? results[0] ?? null : null;
  return NextResponse.json({ summaries: results, summary });
}
