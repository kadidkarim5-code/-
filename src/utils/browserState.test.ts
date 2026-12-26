import test from 'node:test';
import assert from 'node:assert/strict';
import {
  appendBrowserHistory,
  createBrowserTab,
  extractSearchQuery,
  formatTabTitle,
  goBackTab,
  goForwardTab,
  isSearchUrl,
  navigateTab,
  NEW_TAB_URL,
  resolveOmniboxInput,
  SEARCH_PREFIX,
} from './browserState';

test('resolveOmniboxInput handles URLs, domains, search queries, YouTube embeds, and blocks unsafe schemes', () => {
  assert.equal(resolveOmniboxInput(''), NEW_TAB_URL);
  assert.equal(resolveOmniboxInput('example.com'), 'https://example.com');
  assert.equal(resolveOmniboxInput('https://archive.org'), 'https://archive.org');
  assert.equal(
    resolveOmniboxInput('https://youtu.be/aqz-KE-bpKQ'),
    'https://www.youtube-nocookie.com/embed/aqz-KE-bpKQ?rel=0&modestbranding=1',
  );
  const searchUrl = resolveOmniboxInput('تاريخ الأندلس');
  assert.ok(searchUrl.startsWith(SEARCH_PREFIX));
  assert.equal(isSearchUrl(searchUrl), true);
  assert.equal(extractSearchQuery(searchUrl), 'تاريخ الأندلس');
  assert.equal(formatTabTitle(searchUrl), 'بحث: تاريخ الأندلس');
  assert.equal(resolveOmniboxInput('javascript:alert(1)'), NEW_TAB_URL);
  assert.equal(createBrowserTab(NEW_TAB_URL, 'inc-1', true).incognito, true);
});

test('tab navigation maintains accurate back/forward history stack', () => {
  let tab = createBrowserTab(NEW_TAB_URL, 't1');
  tab = navigateTab(tab, 'https://ar.wikipedia.org');
  tab = navigateTab(tab, 'https://archive.org');
  assert.equal(tab.historyIndex, 2);
  assert.equal(tab.title, 'أرشيف الويب');

  tab = goBackTab(tab);
  assert.equal(tab.url, 'https://ar.wikipedia.org');
  assert.equal(tab.historyIndex, 1);

  // Navigating from mid-stack drops forward entries
  tab = navigateTab(tab, 'https://openlibrary.org');
  assert.equal(tab.history.length, 3);
  assert.equal(goForwardTab(tab).url, 'https://openlibrary.org');

  tab = goBackTab(tab);
  tab = goForwardTab(tab);
  assert.equal(tab.url, 'https://openlibrary.org');
});

test('formatTabTitle and appendBrowserHistory behave cleanly', () => {
  assert.equal(formatTabTitle(NEW_TAB_URL), 'علامة تبويب جديدة');
  assert.equal(formatTabTitle('https://www.example.org/docs'), 'example.org');

  let hist = appendBrowserHistory([], NEW_TAB_URL);
  assert.equal(hist.length, 0);

  hist = appendBrowserHistory(hist, 'https://archive.org');
  hist = appendBrowserHistory(hist, 'https://ar.wikipedia.org');
  hist = appendBrowserHistory(hist, 'https://archive.org');
  assert.equal(hist.length, 2);
  assert.equal(hist[0].url, 'https://archive.org');
});
