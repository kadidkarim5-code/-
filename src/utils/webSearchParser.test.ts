import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isArabicQuery,
  parseBingRss,
  parseSuggestions,
  parseWikipediaSearch,
} from './webSearchParser.ts';

test('parseBingRss extracts safe web results, unescapes XML, and drops unsafe links', () => {
  const xml = `
    <rss><channel>
      <item>
        <title>Apple &amp; Vision Pro</title>
        <link>https://www.apple.com/vision-pro/</link>
        <description><![CDATA[Spatial <b>computer</b> guide.]]></description>
      </item>
      <item>
        <title>Bad Scheme</title>
        <link>javascript:alert(1)</link>
        <description>Should be skipped</description>
      </item>
      <item>
        <title>Duplicate Apple</title>
        <link>https://www.apple.com/vision-pro/</link>
        <description>Dup</description>
      </item>
    </channel></rss>
  `;
  const results = parseBingRss(xml, 10);
  assert.equal(results.length, 1);
  assert.equal(results[0].title, 'Apple & Vision Pro');
  assert.equal(results[0].domain, 'apple.com');
  assert.equal(results[0].snippet, 'Spatial computer guide.');
  assert.equal(results[0].source, 'web');
});

test('parseWikipediaSearch strips searchmatch HTML tags and constructs valid wiki URLs', () => {
  const payload = {
    query: {
      search: [
        {
          pageid: 9236429,
          title: 'أبل فيجن برو',
          snippet: '<span class="searchmatch">أبل</span> فيجن برو نظارة واقع هجين',
        },
      ],
    },
  };
  const results = parseWikipediaSearch(payload, 'ar', 5);
  assert.equal(results.length, 1);
  assert.equal(results[0].title, 'أبل فيجن برو');
  assert.equal(results[0].domain, 'ar.wikipedia.org');
  assert.equal(results[0].snippet, 'أبل فيجن برو نظارة واقع هجين');
  assert.ok(results[0].url.startsWith('https://ar.wikipedia.org/wiki/'));
});

test('parseSuggestions deduplicates and caps suggestion list', () => {
  const suggestions = parseSuggestions(
    ['vision', ['Vision Pro', 'vision pro', 'Vision OS', 'Apple', 'Mac', 'iPhone', 'iPad', 'Extra']],
    5,
  );
  assert.deepEqual(suggestions, ['Vision Pro', 'Vision OS', 'Apple', 'Mac', 'iPhone']);
  assert.equal(isArabicQuery('أبل فيجن برو'), true);
  assert.equal(isArabicQuery('apple vision pro'), false);
});
