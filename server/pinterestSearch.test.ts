import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampSearchLimit,
  getPinterestProviderStatus,
  isSafeHttpUrl,
  isSafePinimgUrl,
  isSafeProviderEndpoint,
  mapPinterestBaseSearchResults,
  mapProviderResults,
  parseRawConsoleJson,
} from './pinterestSearch';

test('isSafeProviderEndpoint allows HTTPS public hosts and blocks private/HTTP endpoints', () => {
  assert.ok(isSafeProviderEndpoint('https://api.example-provider.com/v1/pins/search'));
  assert.equal(isSafeProviderEndpoint('http://api.example-provider.com/search'), null);
  assert.equal(isSafeProviderEndpoint('https://localhost:8080/search'), null);
  assert.equal(isSafeProviderEndpoint('https://127.0.0.1/search'), null);
  assert.equal(isSafeProviderEndpoint('https://169.254.169.254/latest/meta-data'), null);
  assert.equal(isSafeProviderEndpoint('https://10.0.0.5/api'), null);
  assert.equal(isSafeProviderEndpoint('https://user:pass@api.example.com/search'), null);
});

test('isSafeHttpUrl and isSafePinimgUrl block unsafe schemes and non-pinimg hosts', () => {
  assert.equal(isSafeHttpUrl('https://www.pinterest.com/pin/123/'), 'https://www.pinterest.com/pin/123/');
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), undefined);
  assert.equal(isSafeHttpUrl('data:text/html,<script>alert(1)</script>'), undefined);
  assert.equal(
    isSafePinimgUrl('https://v1.pinimg.com/videos/iht/hls/aa/bb/cc.m3u8'),
    'https://v1.pinimg.com/videos/iht/hls/aa/bb/cc.m3u8',
  );
  assert.equal(isSafePinimgUrl('https://evil.example.com/video.m3u8'), undefined);
  assert.equal(isSafePinimgUrl('http://v1.pinimg.com/videos/insecure.m3u8'), undefined);
});

test('clampSearchLimit clamps between 1 and 50', () => {
  assert.equal(clampSearchLimit(0), 1);
  assert.equal(clampSearchLimit(500), 50);
  assert.equal(clampSearchLimit(10), 10);
  assert.equal(clampSearchLimit('abc', 10), 10);
});

test('mapPinterestBaseSearchResults extracts real HLS video pins and skips non-video or unsafe items', () => {
  const sample = {
    resource_response: {
      data: {
        results: [
          {
            id: '123456789012345',
            title: 'Roblox Obby Fail',
            description: '#roblox #funny',
            seo_alt_text: 'A Roblox character jumping across blocks',
            pinner: { username: 'roblox_creator' },
            images: {
              '736x': { url: 'https://i.pinimg.com/736x/aa/bb/thumb.jpg' },
            },
            videos: {
              video_list: {
                V_HLSV4: {
                  url: 'https://v1.pinimg.com/videos/iht/hls/8a/56/37/test.m3u8',
                  width: 1080,
                  height: 1920,
                  duration: 8167,
                },
              },
            },
          },
          {
            id: '999',
            title: 'Evil host',
            videos: {
              video_list: {
                V_HLSV4: { url: 'https://evil.com/video.m3u8' },
              },
            },
          },
        ],
      },
    },
  };

  const results = mapPinterestBaseSearchResults(sample, 10, 'roblox');
  assert.equal(results.length, 1);
  assert.equal(results[0].title, 'Roblox Obby Fail');
  assert.equal(results[0].creator, 'roblox_creator');
  assert.equal(results[0].width, 1080);
  assert.equal(results[0].pinUrl, 'https://www.pinterest.com/pin/123456789012345/');
  assert.equal(results[0].videoUrl, 'https://v1.pinimg.com/videos/iht/hls/8a/56/37/test.m3u8');
});

test('parseRawConsoleJson parses both JSON payloads and raw v1.pinimg.com URL text', () => {
  const rawText = `
    console output:
    https://v1.pinimg.com/videos/iht/hls/11/22/33/clip1.m3u8
    https://v1.pinimg.com/videos/mc/720p/44/55/66/clip2.mp4
    https://evil.example.com/fake.mp4
  `;
  const fromUrls = parseRawConsoleJson(rawText, 10);
  assert.equal(fromUrls.length, 2);
  assert.equal(fromUrls[0].source, 'console_json');

  const mapped = mapProviderResults(
    { results: [{ id: '1', title: 'Clip', pin_url: 'https://www.pinterest.com/pin/1/', video_url: 'https://v1.pinimg.com/videos/a.m3u8' }] },
    5,
  );
  assert.equal(mapped.length, 1);
});

test('getPinterestProviderStatus reports builtin_public when custom provider env vars are unset', () => {
  const prevUrl = process.env['PINTEREST_PROVIDER_URL'];
  const prevKey = process.env['PINTEREST_PROVIDER_KEY'];
  delete process.env['PINTEREST_PROVIDER_URL'];
  delete process.env['PINTEREST_PROVIDER_KEY'];
  try {
    const status = getPinterestProviderStatus();
    assert.equal(status.configured, true);
    assert.equal(status.mode, 'builtin_public');
  } finally {
    if (prevUrl !== undefined) process.env['PINTEREST_PROVIDER_URL'] = prevUrl;
    if (prevKey !== undefined) process.env['PINTEREST_PROVIDER_KEY'] = prevKey;
  }
});
