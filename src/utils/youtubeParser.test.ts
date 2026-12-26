import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractYoutubeVideosFromHtml,
  parseYoutubeInitialData,
} from './youtubeParser';

test('parseYoutubeInitialData extracts valid videos, deduplicates, and rejects invalid IDs', () => {
  const sampleData = {
    contents: {
      twoColumnSearchResultsRenderer: {
        primaryContents: {
          sectionListRenderer: {
            contents: [
              {
                itemSectionRenderer: {
                  contents: [
                    {
                      videoRenderer: {
                        videoId: 'aqz-KE-bpKQ',
                        title: { runs: [{ text: 'Big Buck Bunny 4K' }] },
                        ownerText: { runs: [{ text: 'Blender' }] },
                        shortViewCountText: { simpleText: '1.2M views' },
                        lengthText: { simpleText: '10:35' },
                        publishedTimeText: { simpleText: '2 years ago' },
                      },
                    },
                    {
                      videoRenderer: {
                        videoId: 'aqz-KE-bpKQ', // duplicate
                        title: { simpleText: 'Duplicate Entry' },
                      },
                    },
                    {
                      videoRenderer: {
                        videoId: 'bad-id', // invalid length
                        title: { simpleText: 'Should Ignore' },
                      },
                    },
                  ],
                },
              },
            ],
          },
        },
      },
    },
  };

  const videos = parseYoutubeInitialData(sampleData);
  assert.equal(videos.length, 1);
  assert.equal(videos[0].id, 'aqz-KE-bpKQ');
  assert.equal(videos[0].title, 'Big Buck Bunny 4K');
  assert.equal(videos[0].channel, 'Blender');
  assert.equal(videos[0].duration, '10:35');
  assert.equal(videos[0].thumbnail, 'https://i.ytimg.com/vi/aqz-KE-bpKQ/hqdefault.jpg');
});

test('extractYoutubeVideosFromHtml parses ytInitialData script block cleanly', () => {
  const fakePayload = {
    items: [
      {
        videoRenderer: {
          videoId: 'YE7VzlLtp-4',
          title: { simpleText: 'Nature Relax 4K' },
          ownerText: { simpleText: 'Earth Channel' },
          lengthText: { simpleText: '15:00' },
        },
      },
    ],
  };
  const html = `<html><script>var ytInitialData = ${JSON.stringify(fakePayload)};</script></html>`;
  const videos = extractYoutubeVideosFromHtml(html);
  assert.equal(videos.length, 1);
  assert.equal(videos[0].id, 'YE7VzlLtp-4');
  assert.equal(videos[0].title, 'Nature Relax 4K');
});
