import assert from 'node:assert/strict';
import test from 'node:test';
import {
  extractArticleParagraphs,
  parseGoogleNewsRss,
  runWebGroundedResearch,
} from '../src/pipeline/webResearch';

test('extractArticleParagraphs strips script/style noise and keeps article prose', () => {
  const html = `
    <html>
      <head><style>.ad { display: none; }</style></head>
      <body>
        <p>Subscribe now to unlock full access across all devices.</p>
        <article>
          <script>window.__DATA__ = {"secret": 1};</script>
          <p>Short.</p>
          <p>Tesla shares dropped 10.17 percent to $368.12 on Monday after weekend SpaceX merger talks hit a valuation standoff.</p>
          <p>The decline wiped roughly $168 billion from Tesla&apos;s market capitalization while SpaceX closed near $128.20.</p>
        </article>
      </body>
    </html>
  `;
  const paragraphs = extractArticleParagraphs(html);
  assert.equal(paragraphs.length, 2);
  assert.match(paragraphs[0], /Tesla shares dropped 10\.17 percent to \$368\.12/);
  assert.match(paragraphs[1], /\$168 billion from Tesla's market capitalization/);
});

test('parseGoogleNewsRss extracts and deduplicates dated headlines', () => {
  const xml = `
    <rss version="2.0">
      <channel>
        <item>
          <title>Tesla stock tumbles 10% after SpaceX valuation impasse - Yahoo Finance</title>
          <link>https://news.google.com/rss/articles/item-1</link>
          <pubDate>Mon, 07 Dec 2026 16:00:00 GMT</pubDate>
          <source url="https://finance.yahoo.com">Yahoo Finance</source>
        </item>
        <item>
          <title>Tesla stock tumbles 10% after SpaceX valuation impasse - Yahoo Finance</title>
          <link>https://news.google.com/rss/articles/item-1</link>
          <pubDate>Mon, 07 Dec 2026 16:00:00 GMT</pubDate>
          <source url="https://finance.yahoo.com">Yahoo Finance</source>
        </item>
        <item>
          <title>SpaceX shares hold $128.20 after weekend merger talks stall</title>
          <link>https://news.google.com/rss/articles/item-2</link>
          <pubDate>Mon, 07 Dec 2026 15:30:00 GMT</pubDate>
          <source url="https://www.tipranks.com">TipRanks</source>
        </item>
      </channel>
    </rss>
  `;
  const items = parseGoogleNewsRss(xml, 10);
  assert.equal(items.length, 2);
  assert.equal(items[0].source, 'Yahoo Finance');
  assert.equal(items[1].link, 'https://news.google.com/rss/articles/item-2');
});

test('runWebGroundedResearch retrieves Yahoo Finance, RSS, and Wikipedia into a cited ResearchRecord', async () => {
  const mockFetch: typeof fetch = async input => {
    const url = String(input);
    if (url.includes('query2.finance.yahoo.com')) {
      return new Response(
        JSON.stringify({
          news: [
            {
              title: 'Tesla drops 10.17% as SpaceX merger talks stall over valuation',
              link: 'https://finance.yahoo.com/markets/stocks/articles/tesla-spacex-standoff-123.html',
              publisher: 'Yahoo Finance',
              providerPublishTime: 1796659200,
            },
          ],
        }),
        {status: 200, headers: {'Content-Type': 'application/json'}},
      );
    }
    if (url.includes('finance.yahoo.com/markets/stocks/articles/tesla-spacex-standoff-123.html')) {
      return new Response(
        `<article><p>Tesla fell 10.17% to $368.12 on Monday, erasing $168 billion in market value after weekend valuation talks with SpaceX stalled.</p></article>`,
        {status: 200, headers: {'Content-Type': 'text/html'}},
      );
    }
    if (url.includes('news.google.com/rss/search')) {
      return new Response(
        `<rss><channel><item><title>Tesla slides 10% on SpaceX deal pause</title><link>https://news.google.com/rss/articles/abc</link><pubDate>Mon, 07 Dec 2026 16:00:00 GMT</pubDate><source>TheStreet</source></item></channel></rss>`,
        {status: 200, headers: {'Content-Type': 'application/xml'}},
      );
    }
    if (url.includes('en.wikipedia.org/w/api.php') && url.includes('list=search')) {
      return new Response(
        JSON.stringify({query: {search: [{title: 'Tesla, Inc.'}]}}),
        {status: 200, headers: {'Content-Type': 'application/json'}},
      );
    }
    if (url.includes('en.wikipedia.org/w/api.php') && url.includes('prop=extracts')) {
      return new Response(
        JSON.stringify({
          query: {
            pages: {
              '1': {title: 'Tesla, Inc.', extract: 'Tesla, Inc. is an American electric vehicle and clean energy company.'},
            },
          },
        }),
        {status: 200, headers: {'Content-Type': 'application/json'}},
      );
    }
    return new Response('Not Found', {status: 404});
  };

  let calls = 0;
  const record = await runWebGroundedResearch({
    topic: 'Why Tesla and SpaceX merger failed and Tesla stock dropped today by 10%',
    fetchFn: mockFetch,
    generateText: async () => {
      calls += 1;
      if (calls === 1) {
        return JSON.stringify({
          entities: ['Tesla', 'SpaceX'],
          queries: ['Tesla SpaceX merger valuation standoff'],
        });
      }
      return 'Tesla fell 10.17% to $368.12 on Monday, wiping roughly $168 billion in market value after weekend valuation talks with SpaceX stalled.';
    },
  });

  assert.match(record.brief, /10\.17%/);
  assert.match(record.brief, /\$168 billion/);
  assert.ok(record.sources.some(s => s.uri.includes('finance.yahoo.com')));
  assert.ok(record.sources.some(s => s.uri.includes('news.google.com')));
  assert.ok(record.sources.some(s => s.uri.includes('en.wikipedia.org')));
});
