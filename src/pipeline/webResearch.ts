import {researchRecordSchema, type ResearchRecord, type Source} from './lesson';

export interface RssHeadline {
  title: string;
  link: string;
  pubDate: string;
  source: string;
}

export interface RetrievedArticle {
  title: string;
  uri: string;
  publishedAt?: string;
  publisher?: string;
  paragraphs: string[];
}

export interface PublicEvidenceBundle {
  articles: RetrievedArticle[];
  headlines: RssHeadline[];
  wikiSummaries: Array<{title: string; uri: string; extract: string}>;
  sources: Source[];
}

const REQUEST_TIMEOUT_MS = 8000;
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) FinMotionStudio/1.0';

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, code) => {
      const n = Number(code);
      return Number.isFinite(n) && n > 0 ? String.fromCharCode(n) : '';
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const n = parseInt(hex, 16);
      return Number.isFinite(n) && n > 0 ? String.fromCharCode(n) : '';
    });
}

function stripTags(html: string): string {
  return decodeHtmlEntities(html.replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Extracts clean body paragraphs from an HTML document, preferring `<article>` content
 * and stripping scripts, styles, and short boilerplate lines.
 */
export function extractArticleParagraphs(html: string): string[] {
  const cleaned = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, ' ');

  const articleMatch = cleaned.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i);
  const scope = articleMatch?.[1] ?? cleaned;

  const paragraphs: string[] = [];
  const seen = new Set<string>();
  const pRegex = /<p\b[^>]*>([\s\S]*?)<\/p>/gi;
  let match: RegExpExecArray | null;
  while ((match = pRegex.exec(scope)) !== null) {
    const text = stripTags(match[1]);
    if (text.length < 40) continue;
    if (/^(sign in|subscribe|advertisement|cookie|read more|terms of service)/i.test(text)) continue;
    if (seen.has(text)) continue;
    seen.add(text);
    paragraphs.push(text);
    if (paragraphs.length >= 24) break;
  }
  return paragraphs;
}

/**
 * Parses `<item>` entries from Google News RSS XML into deduplicated headline records.
 */
export function parseGoogleNewsRss(xml: string, limit = 12): RssHeadline[] {
  const items: RssHeadline[] = [];
  const seen = new Set<string>();
  const itemRegex = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  let match: RegExpExecArray | null;
  while ((match = itemRegex.exec(xml)) !== null) {
    const block = match[1];
    const title = stripTags(block.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '');
    const link = stripTags(block.match(/<link\b[^>]*>([\s\S]*?)<\/link>/i)?.[1] ?? '');
    const pubDate = stripTags(block.match(/<pubDate\b[^>]*>([\s\S]*?)<\/pubDate>/i)?.[1] ?? '');
    const source = stripTags(block.match(/<source\b[^>]*>([\s\S]*?)<\/source>/i)?.[1] ?? '');
    if (!title || !link || seen.has(link) || seen.has(title)) continue;
    seen.add(link);
    seen.add(title);
    items.push({title, link, pubDate, source});
    if (items.length >= limit) break;
  }
  return items;
}

function addSource(sources: Source[], seenUris: Set<string>, title: string, rawUri: string) {
  const uri = rawUri.trim();
  if (!uri || seenUris.has(uri) || uri.length > 2000) return;
  let hostname = 'Web Source';
  try {
    const parsed = new URL(uri);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return;
    hostname = parsed.hostname.replace(/^www\./, '') || hostname;
  } catch {
    return;
  }
  seenUris.add(uri);
  const cleanTitle = (title.trim() || hostname).slice(0, 240);
  sources.push({title: cleanTitle, uri});
}

function fallbackPlanFromTopic(topic: string): {entities: string[]; queries: string[]} {
  const cleaned = topic.replace(/[^\w\s$%-]/g, ' ').replace(/\s+/g, ' ').trim();
  const stopWords = new Set([
    'why',
    'how',
    'what',
    'when',
    'where',
    'and',
    'the',
    'for',
    'with',
    'from',
    'that',
    'this',
    'today',
    'stock',
    'dropped',
    'failed',
    'by',
    'to',
    'of',
    'in',
    'on',
  ]);
  const tokens = cleaned
    .split(' ')
    .filter(w => w.length > 2 && !stopWords.has(w.toLowerCase()));
  const entities = Array.from(new Set(tokens.slice(0, 3)));
  const queries = [cleaned.slice(0, 120)];
  if (entities.length >= 2) {
    queries.push(`${entities[0]} ${entities[1]} news`);
  }
  return {entities: entities.length > 0 ? entities : [cleaned.slice(0, 40)], queries};
}

export async function planSearchQueries(
  topic: string,
  generateText: (instruction: string, data: unknown) => Promise<string>,
): Promise<{entities: string[]; queries: string[]}> {
  const today = new Date().toISOString().slice(0, 10);
  try {
    const raw = await generateText(
      'Extract search terms for financial and news research. ' +
        'Return ONLY valid JSON with keys "entities" (1 to 3 company names, tickers, or institutions) ' +
        'and "queries" (2 to 3 concise web/news search queries). No markdown fences.',
      {topic, currentDate: today},
    );
    const jsonText = raw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    const parsed = JSON.parse(jsonText) as {entities?: unknown; queries?: unknown};
    const entities = Array.isArray(parsed.entities)
      ? parsed.entities.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).map(x => x.trim()).slice(0, 3)
      : [];
    const queries = Array.isArray(parsed.queries)
      ? parsed.queries.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).map(x => x.trim()).slice(0, 3)
      : [];
    if (entities.length > 0 || queries.length > 0) {
      return {
        entities: entities.length > 0 ? entities : fallbackPlanFromTopic(topic).entities,
        queries: queries.length > 0 ? queries : [topic.slice(0, 120)],
      };
    }
  } catch {
    // Fall back to deterministic keyword extraction
  }
  return fallbackPlanFromTopic(topic);
}

async function fetchWithTimeout(
  fetchFn: typeof fetch,
  url: string,
  init: RequestInit = {},
): Promise<Response | null> {
  try {
    return await fetchFn(url, {
      ...init,
      headers: {
        'User-Agent': USER_AGENT,
        ...(init.headers ?? {}),
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    return null;
  }
}

export async function gatherPublicFinancialEvidence(opts: {
  entities: string[];
  queries: string[];
  tavilyApiKey?: string;
  fetchFn?: typeof fetch;
}): Promise<PublicEvidenceBundle> {
  const fetchFn = opts.fetchFn ?? fetch;
  const articles: RetrievedArticle[] = [];
  const headlines: RssHeadline[] = [];
  const wikiSummaries: Array<{title: string; uri: string; extract: string}> = [];
  const sources: Source[] = [];
  const seenUris = new Set<string>();

  const yahooCandidateUrls = new Map<string, {title: string; publisher?: string; publishedAt?: string}>();

  // 1. Optional Tier 1: Tavily Deep Search if configured
  const tavilyKey = opts.tavilyApiKey?.trim();
  const tavilyQueries = Array.from(new Set(opts.queries.slice(0, 2).filter(Boolean)));
  const tavilyPromise = tavilyKey
    ? Promise.all(
        (tavilyQueries.length > 0 ? tavilyQueries : [opts.entities.join(' ')]).map(async query => {
          const res = await fetchWithTimeout(fetchFn, 'https://api.tavily.com/search', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({
              api_key: tavilyKey,
              query,
              search_depth: 'advanced',
              max_results: 5,
              include_raw_content: false,
            }),
          });
          if (!res?.ok) return;
          const data = (await res.json().catch(() => null)) as {
            results?: Array<{title?: string; url?: string; content?: string; published_date?: string}>;
          } | null;
          for (const r of data?.results ?? []) {
            if (!r.url || !r.content || seenUris.has(r.url)) continue;
            const title = (r.title ?? r.url).trim();
            articles.push({
              title,
              uri: r.url,
              publishedAt: r.published_date,
              paragraphs: [r.content.trim()],
            });
            addSource(sources, seenUris, title, r.url);
          }
        }),
      )
    : Promise.resolve();

  // 2. Yahoo Finance Search (topic queries first so broad entity names don't pull off-topic press releases)
  const yahooSearchTerms = Array.from(
    new Set((opts.queries.length > 0 ? opts.queries.slice(0, 2) : opts.entities.slice(0, 2)).filter(Boolean)),
  );
  const yahooSearchPromise = Promise.all(
    yahooSearchTerms.map(async term => {
      const url = `https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(term)}&quotesCount=2&newsCount=4`;
      const res = await fetchWithTimeout(fetchFn, url);
      if (!res?.ok) return;
      const data = (await res.json().catch(() => null)) as {
        news?: Array<{title?: string; link?: string; publisher?: string; providerPublishTime?: number}>;
      } | null;
      for (const item of data?.news ?? []) {
        if (!item.link || !item.link.includes('finance.yahoo.com')) continue;
        if (!yahooCandidateUrls.has(item.link)) {
          yahooCandidateUrls.set(item.link, {
            title: item.title?.trim() || 'Yahoo Finance Report',
            publisher: item.publisher?.trim(),
            publishedAt: item.providerPublishTime
              ? new Date(item.providerPublishTime * 1000).toISOString().slice(0, 10)
              : undefined,
          });
        }
      }
    }),
  );

  // 3. Google News RSS Search
  const rssQueries = opts.queries.slice(0, 2);
  const rssPromise = Promise.all(
    rssQueries.map(async q => {
      const url = `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=en-US&gl=US&ceid=US:en`;
      const res = await fetchWithTimeout(fetchFn, url);
      if (!res?.ok) return;
      const xml = await res.text();
      for (const item of parseGoogleNewsRss(xml, 8)) {
        if (headlines.some(h => h.title === item.title)) continue;
        headlines.push(item);
        addSource(sources, seenUris, item.source ? `${item.title} (${item.source})` : item.title, item.link);
        if (headlines.length >= 12) break;
      }
    }),
  );

  // 4. Wikipedia REST API context
  const wikiPromise = Promise.all(
    opts.entities.slice(0, 2).map(async entity => {
      const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(entity)}&srlimit=1&format=json`;
      const searchRes = await fetchWithTimeout(fetchFn, searchUrl);
      if (!searchRes?.ok) return;
      const searchData = (await searchRes.json().catch(() => null)) as {
        query?: {search?: Array<{title?: string}>};
      } | null;
      const pageTitle = searchData?.query?.search?.[0]?.title?.trim();
      if (!pageTitle) return;

      const extractUrl = `https://en.wikipedia.org/w/api.php?action=query&prop=extracts&exintro=1&explaintext=1&titles=${encodeURIComponent(pageTitle)}&format=json`;
      const extractRes = await fetchWithTimeout(fetchFn, extractUrl);
      if (!extractRes?.ok) return;
      const extractData = (await extractRes.json().catch(() => null)) as {
        query?: {pages?: Record<string, {title?: string; extract?: string}>};
      } | null;
      const page = Object.values(extractData?.query?.pages ?? {})[0];
      const extract = page?.extract?.trim();
      if (!extract) return;
      const uri = `https://en.wikipedia.org/wiki/${encodeURIComponent(pageTitle.replace(/ /g, '_'))}`;
      wikiSummaries.push({title: pageTitle, uri, extract: extract.slice(0, 900)});
      addSource(sources, seenUris, `Wikipedia: ${pageTitle}`, uri);
    }),
  );

  await Promise.all([tavilyPromise, yahooSearchPromise, rssPromise, wikiPromise]);

  // Fetch top 3 Yahoo Finance full articles in parallel
  const topYahooLinks = Array.from(yahooCandidateUrls.entries()).slice(0, 3);
  await Promise.all(
    topYahooLinks.map(async ([url, meta]) => {
      const res = await fetchWithTimeout(fetchFn, url);
      if (!res?.ok) return;
      const html = await res.text();
      const paragraphs = extractArticleParagraphs(html).slice(0, 18);
      if (paragraphs.length === 0) return;
      articles.push({
        title: meta.title,
        uri: url,
        publisher: meta.publisher,
        publishedAt: meta.publishedAt,
        paragraphs,
      });
      addSource(sources, seenUris, meta.title, url);
    }),
  );

  return {
    articles,
    headlines: headlines.slice(0, 12),
    wikiSummaries,
    sources: sources.slice(0, 14),
  };
}

export async function runWebGroundedResearch(opts: {
  topic: string;
  generateText: (instruction: string, data: unknown) => Promise<string>;
  tavilyApiKey?: string;
  fetchFn?: typeof fetch;
}): Promise<ResearchRecord> {
  const {entities, queries} = await planSearchQueries(opts.topic, opts.generateText);
  const evidence = await gatherPublicFinancialEvidence({
    entities,
    queries,
    tavilyApiKey: opts.tavilyApiKey,
    fetchFn: opts.fetchFn,
  });

  if (
    evidence.articles.length === 0 &&
    evidence.headlines.length === 0 &&
    evidence.wikiSummaries.length === 0
  ) {
    throw Error(
      'Unable to retrieve live web evidence for this topic. Check internet connectivity or set TAVILY_API_KEY.',
    );
  }

  const today = new Date().toISOString().slice(0, 10);
  const brief = await opts.generateText(
    'You are a strict financial and economic research analyst. Synthesize ONLY the retrieved evidence below into a dense, accurate factual brief for the given topic. ' +
      'Rules: (1) Include exact verified figures, stock prices, percentages, market-cap numbers, dates, and causal reasons found in the retrieved articles/headlines. ' +
      '(2) NEVER invent or extrapolate numbers, dollar figures, or causes not explicitly supported by the retrieved evidence. ' +
      '(3) If the topic contains an imprecise premise compared to the retrieved reporting, explicitly clarify what actually happened. ' +
      '(4) SCOPE & RELEVANCE FILTER: Ignore tangential articles or press releases about unrelated products or markets (e.g., a crypto-futures rule from an exchange parent company when the topic is US equity trading hours). Focus strictly on the core consensus across multiple sources.',
    {
      topic: opts.topic,
      currentDate: today,
      retrievedArticles: evidence.articles.map(a => ({
        title: a.title,
        publisher: a.publisher,
        publishedAt: a.publishedAt,
        uri: a.uri,
        paragraphs: a.paragraphs,
      })),
      recentHeadlines: evidence.headlines,
      backgroundContext: evidence.wikiSummaries,
    },
  );

  if (!brief.trim()) {
    throw Error('Empty research brief returned from evidence synthesis.');
  }

  return researchRecordSchema.parse({
    brief: brief.trim(),
    queries,
    sources: evidence.sources,
  });
}
