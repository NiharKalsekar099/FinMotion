import {GoogleGenAI} from '@google/genai';
import {z} from 'zod';
import {
  extractSources,
  storyboardSchema,
  type LessonInput,
  type ResearchRecord,
  type Segments,
} from './lesson';
import {runWebGroundedResearch} from './webResearch';

export function required(env: Record<string, string | undefined>, name: string) {
  const value = env[name]?.trim();
  if (!value) throw Error('Missing ' + name + ' in .env');
  return value;
}

export function geminiJsonSchema(schema: unknown): object {
  const strip = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(strip);
    if (!node || typeof node !== 'object') return node;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(node)) {
      if (['$schema', 'minLength', 'maxLength', 'minimum', 'maximum', 'minItems', 'maxItems'].includes(k)) continue;
      out[k] = strip(v);
    }
    return out;
  };
  return strip(schema) as object;
}

export function gemini(env: Record<string, string | undefined>, count: () => void) {
  const model = required(env, 'GEMINI_MODEL');
  const researchModel = env.GEMINI_RESEARCH_MODEL?.trim() || model;
  const client = new GoogleGenAI({
    apiKey: required(env, 'GEMINI_API_KEY'),
    httpOptions: {timeout: 75000, retryOptions: {attempts: 3}},
  });

  const fallbackModels = Array.from(new Set([model, 'gemini-3.5-flash', 'gemini-3.5-flash-lite']));

  async function generate(instruction: string, data: unknown, schema?: object) {
    let lastStatus: number | undefined;
    for (let i = 0; i < fallbackModels.length; i += 1) {
      const candidateModel = fallbackModels[i];
      count();
      try {
        const response = await client.models.generateContent({
          model: candidateModel,
          contents: JSON.stringify(data),
          config: {
            systemInstruction: instruction,
            ...(schema ? {responseMimeType: 'application/json', responseJsonSchema: schema} : {}),
          },
        });
        return response.text?.trim() ?? '';
      } catch (e) {
        const status = (e as {status?: number}).status;
        lastStatus = status;
        if ((status === 429 || status === 503) && i < fallbackModels.length - 1) {
          continue;
        }
        throw Error(
          'Gemini ' +
            candidateModel +
            ' request failed (HTTP ' +
            (status ?? 'connection error') +
            '). Check model access, key and quota.',
        );
      }
    }
    throw Error(
      'Gemini ' + model + ' request failed (HTTP ' + (lastStatus ?? 'connection error') + '). Check model access, key and quota.',
    );
  }

  return {
    research: async (topic: string): Promise<ResearchRecord> => {
      const tavilyApiKey = env.TAVILY_API_KEY?.trim();
      const generateText = (instruction: string, data: unknown) => generate(instruction, data);
      if (tavilyApiKey) {
        return runWebGroundedResearch({topic, generateText, tavilyApiKey});
      }

      count();
      try {
        const response = await client.models.generateContent({
          model: researchModel,
          contents: JSON.stringify({topic}),
          config: {
            tools: [{googleSearch: {}}],
            systemInstruction:
              'You are a financial and economic research analyst. Research the given topic using Google Search. ' +
              'Return a concise, high-density factual brief covering: (1) verified headline figures, dollar amounts, percentages, and dates; ' +
              '(2) historical or cross-company data points suitable for a chart or comparison; and (3) the step-by-step causal mechanism. ' +
              'Do not invent statistics.',
          },
        });
        const brief = response.text?.trim() ?? '';
        if (!brief) throw Error('Empty research brief returned.');
        const {queries, sources} = extractSources(response.candidates?.[0]?.groundingMetadata);
        return {brief, queries, sources};
      } catch (e) {
        if ((e as Error).message === 'Empty research brief returned.') throw e;
        const status = (e as {status?: number}).status;
        if (status === 429) {
          return runWebGroundedResearch({topic, generateText});
        }
        throw Error(
          'Gemini search grounding on ' +
            researchModel +
            ' failed (HTTP ' +
            (status ?? 'connection error') +
            '). Pass --no-research, set GEMINI_RESEARCH_MODEL, or set TAVILY_API_KEY.',
        );
      }
    },

    script: (input: LessonInput, researchBrief: string, min: number, max: number, feedback: string) => {
      const targetWords = Math.round((min + max) / 2);
      const minSent = Math.max(2, Math.round(min / 15));
      const maxSent = Math.max(minSent + 2, Math.round(max / 11));
      const openerRule = input.skit
        ? 'Open with one relatable ~11–15 word human/market scenario hook sentence (~4–5 seconds spoken, such as a friend, shopper, or investor moment) before explaining the data. '
        : 'Open with one sharp hook sentence featuring a surprising fact, paradox, or number. ';
      return generate(
        `Write only the spoken narration for a high-retention short vertical explainer video on finance, economics, business, or data. ` +
          `STRICT LENGTH: Aim for ~${targetWords} words (must be between ${min} and ${max} words total) across ${minSent}–${maxSent} concise sentences. ` +
          openerRule +
          `Follow with clear cause-and-effect sentences backed by concrete numbers from the research brief. ` +
          `CRITICAL FACTUAL ACCURACY RULE: Every statistic, dollar figure, stock price, percentage, date, and causal reason MUST come directly from researchBrief when provided. NEVER invent or guess numbers (such as fake cash balances, fake market-cap losses, or unverified regulatory claims) to fill gaps. If an exact figure is not present in researchBrief, state the verified cause accurately without inventing a number. If the user's topic contains an imprecise rumour or premise, clarify what actually happened according to researchBrief. ` +
          `End with a memorable one-sentence takeaway. ` +
          `Write numbers, currencies, and symbols in clean spoken English so text-to-speech reads them naturally ` +
          `(for example write "4.2 billion dollars", "18 percent", "versus", and "US Treasury" rather than "$4.2B", "18%", or "vs."). ` +
          `Output plain spoken prose only: no headings, bullet points, markdown, brackets, or stage directions.`,
        {topic: input.topic, targetSeconds: input.duration, wordBudget: [min, max], researchBrief, feedback},
      );
    },

    storyboard: (topic: string, segments: Segments, researchBrief: string, skit: boolean, feedback: string) =>
      generate(
        'Direct an animated vertical financial/economic motion-graphics explainer for this locked narration script. ' +
          'Return a short uppercase category kicker (2–4 words, e.g. "UNIT ECONOMICS" or "MARKET MECHANICS") and exactly one visual scene per segment in order. ' +
          (skit
            ? 'MANDATORY OPENER: Segment s1 MUST use type "skit_hook" (a 4–5s two-stick-figure cold open). ' +
              'Write natural cause-and-effect dialogue: leftLine (<= 40 chars) MUST be leftRole taking a confident, eager, or naive action in the moment (e.g. buying a hyped stock at the peak, bragging about a deal), ' +
              'and rightLine (<= 44 chars, triggered around the midpoint wordIndex of s1 so viewers have ~2.5s to read it) MUST be rightRole delivering the sharp, ironic reality-check reply that directly answers leftLine (never skip ahead to unrelated aftermath). ' +
              'Segments s2 onward MUST NOT use skit_hook—use only the 6 infographic types: '
            : 'Do NOT use skit_hook. Choose from the 6 infographic types for all segments: ') +
          'headline_hook (hook or closing takeaway), stat_callout (single hero number with optional delta), ' +
          'bar_chart (comparing 2–5 entities/categories), line_trend (3–8 sequential time-series points), ' +
          'comparison (two-sided business/economic contrast), or process_flow (2–4 causal mechanism steps). ' +
          'Use crisp formatted figures on visual cards and charts (like "$4.2B", "+18%", "2008", "3.4x") grounded in the script and research brief. ' +
          'CRITICAL FACTUAL ACCURACY RULE: Every number, ticker, percentage, date, and label on visual cards and charts MUST come directly from the locked narration script and researchBrief—never invent extra statistics or unverified claims. ' +
          'Set wordIndex to the zero-based word within that segment where the key number, punchline, contrast, or turning point is spoken. ' +
          'Keep labels concise (titles <= 50 chars, bar labels <= 20 chars, 2–5 bars, 3–8 trend points, 2–4 flow steps). ' +
          'Vary visual layouts: use at least 3 distinct scene types when there are 4+ segments, and never repeat the same type 3 times in a row.',
        {topic, segments, researchBrief, skit, feedback},
        geminiJsonSchema(z.toJSONSchema(storyboardSchema, {target: 'draft-7'})),
      ),

    postPackage: (topic: string, narration: string, kicker: string) =>
      generate(
        'Write a concise, high-signal Instagram Reels post package for this financial/economic explainer video. ' +
          'Return JSON with: (1) title (sharp hook headline <= 70 chars), ' +
          '(2) caption (2–3 crisp sentences summarizing the key insight and numbers plus one natural save/follow call-to-action, <= 450 chars, no raw URLs), ' +
          'and (3) hashtags (5–7 relevant lowercase hashtags starting with #, such as "#uniteconomics", "#investing").',
        {topic, kicker, narration},
        {
          type: 'object',
          additionalProperties: false,
          required: ['title', 'caption', 'hashtags'],
          properties: {
            title: {type: 'string'},
            caption: {type: 'string'},
            hashtags: {type: 'array', items: {type: 'string'}},
          },
        },
      ),
  };
}

export async function timedSpeech(text: string, voice: string, model: string, key: string) {
  const url =
    'https://api.elevenlabs.io/v1/text-to-speech/' +
    encodeURIComponent(voice) +
    '/with-timestamps?output_format=mp3_44100_128';
  const res = await fetch(url, {
    method: 'POST',
    headers: {'xi-api-key': key, 'Content-Type': 'application/json'},
    redirect: 'error',
    body: JSON.stringify({text, model_id: model}),
    signal: AbortSignal.timeout(90000),
  });
  if (!res.ok) {
    const detail = (await res.json().catch(() => ({}))) as {detail?: {status?: string}};
    const reason = detail.detail?.status;
    throw Error('ElevenLabs HTTP ' + res.status + (reason && /^[a-z_]{1,60}$/.test(reason) ? ' (' + reason + ')' : ''));
  }
  return (await res.json()) as {audio_base64: string; alignment: unknown; normalized_alignment: unknown};
}
