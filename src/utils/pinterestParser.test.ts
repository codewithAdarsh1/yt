import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFfmpegCommand,
  buildKeywordScraperSnippet,
  buildMetadataScrubFfmpegArgs,
  buildSmartPinterestSearchUrl,
  inferPinterestAudioUrl,
  inferQualityFromUrl,
  isAllowedPinimgHlsUrl,
  isAllowedPinimgMediaUrl,
  isAllowedPinterestPageUrl,
  parsePastedStreamUrls,
  parsePinterestMediaFromHtml,
  sanitizeDownloadFilename,
} from './pinterestParser';

test('isAllowedPinterestPageUrl and isAllowedPinimgMediaUrl strictly block unsafe URLs', () => {
  assert.ok(isAllowedPinterestPageUrl('https://www.pinterest.com/pin/123456/'));
  assert.ok(isAllowedPinterestPageUrl('https://pin.it/AbCdEf'));
  assert.equal(isAllowedPinterestPageUrl('http://www.pinterest.com/pin/123/'), null);
  assert.equal(isAllowedPinterestPageUrl('https://pinterest.com.evil.com/pin/123/'), null);
  assert.equal(isAllowedPinterestPageUrl('https://127.0.0.1/pin/123/'), null);

  assert.ok(isAllowedPinimgMediaUrl('https://v1.pinimg.com/videos/mc/hls/aa/bb/test_720w.m3u8'));
  assert.ok(isAllowedPinimgMediaUrl('https://i.pinimg.com/originals/ab/cd/ef/pic.jpg'));
  assert.ok(isAllowedPinimgHlsUrl('https://v1.pinimg.com/videos/mc/hls/aa/bb/test_1080w.m3u8'));
  assert.equal(isAllowedPinimgHlsUrl('https://i.pinimg.com/originals/ab/cd/ef/pic.jpg'), null);
  assert.equal(isAllowedPinimgMediaUrl('https://evil.com/video.mp4'), null);
  assert.equal(isAllowedPinimgMediaUrl('https://user:pass@v1.pinimg.com/videos/test.mp4'), null);
});

test('inferQualityFromUrl parses _1080w / _720w / _360w and originals', () => {
  assert.deepEqual(
    inferQualityFromUrl('https://v1.pinimg.com/videos/hls/clip_720w.m3u8', 'm3u8'),
    { qualityLabel: '720w', widthScore: 720 },
  );
  assert.deepEqual(
    inferQualityFromUrl('https://v1.pinimg.com/videos/hls/clip_1080w.m3u8', 'm3u8'),
    { qualityLabel: 'HD (1080w)', widthScore: 1080 },
  );
  assert.deepEqual(
    inferQualityFromUrl('https://i.pinimg.com/originals/ab/cd.png', 'png'),
    { qualityLabel: 'Original HD', widthScore: 2000 },
  );
});

test('parsePastedStreamUrls extracts and sorts highest quality first', () => {
  const raw = `
    console.table output:
    360w https://v1.pinimg.com/videos/mc/hls/12/34/clip_360w.m3u8
    1080w https://v1.pinimg.com/videos/mc/hls/12/34/clip_1080w.m3u8
    720w https://v1.pinimg.com/videos/mc/hls/12/34/clip_720w.m3u8
    noise https://evil.com/bad_4000w.m3u8
  `;
  const list = parsePastedStreamUrls(raw);
  assert.equal(list.length, 3);
  assert.equal(list[0].widthScore, 1080);
  assert.equal(list[1].widthScore, 720);
  assert.equal(list[2].widthScore, 360);
});

test('parsePinterestMediaFromHtml extracts escaped JSON video and image links', () => {
  const html = `
    <html><head>
      <meta property="og:title" content="Warm Desk Setup - Pinterest" />
      <meta property="og:image" content="https://i.pinimg.com/originals/11/22/desk.jpg" />
      <script>
        const data = {"url":"https:\\/\\/v1.pinimg.com\\/videos\\/mc\\/720p\\/aa\\/bb\\/clip.mp4","hls":"https:\\u002F\\u002Fv1.pinimg.com\\u002Fvideos\\u002Fmc\\u002Fhls\\u002Faa\\u002Fbb\\u002Fclip_720w.m3u8"};
      </script>
    </head></html>
  `;
  const parsed = parsePinterestMediaFromHtml(html, 'https://www.pinterest.com/pin/123/');
  assert.equal(parsed.title, 'Warm Desk Setup');
  assert.equal(parsed.mediaType, 'video');
  assert.ok(parsed.variants.some((v) => v.format === 'mp4'));
  assert.ok(parsed.variants.some((v) => v.format === 'm3u8'));
  assert.ok(parsed.variants.some((v) => v.format === 'jpg'));
});

test('sanitizeDownloadFilename and buildFfmpegCommand are safe and strip metadata', () => {
  assert.equal(sanitizeDownloadFilename('My Reel! #4K/../../etc', 'mp4'), 'my-reel-4k-etc.mp4');
  const cmd = buildFfmpegCommand('https://v1.pinimg.com/videos/clip_720w.m3u8', 'Cozy Desk', '#desk #setup');
  assert.ok(cmd.includes('ffmpeg -headers'));
  assert.ok(cmd.includes('-map_metadata -1'));
  assert.ok(cmd.includes("-metadata title='Cozy Desk'"));
  assert.ok(cmd.includes("-metadata comment='#desk #setup'"));
  assert.ok(cmd.includes('cozy-desk.mp4'));
});

test('buildMetadataScrubFfmpegArgs strips old metadata and sanitizes newlines/nulls', () => {
  const remoteArgs = buildMetadataScrubFfmpegArgs({
    input: 'https://v1.pinimg.com/videos/iht/hls/aa/bb/clip_720w.m3u8',
    outputPath: '/tmp/out.mp4',
    isRemoteUrl: true,
    metadata: {
      title: 'Viral Roblox\r\nObby\0',
      description: 'Watch till the end\nCrazy shortcut',
      tags: 'roblox, obby, viral',
      artist: '@mychannel',
      genre: 'Gaming',
    },
  });
  assert.ok(remoteArgs.includes('-protocol_whitelist'));
  assert.ok(remoteArgs.includes('-map_metadata'));
  assert.ok(remoteArgs.includes('-1'));
  assert.ok(remoteArgs.includes('title=Viral Roblox Obby'));
  assert.ok(remoteArgs.includes('description=Watch till the end Crazy shortcut'));
  assert.ok(remoteArgs.includes('keywords=roblox, obby, viral'));
  assert.ok(remoteArgs.includes('artist=@mychannel'));
  assert.ok(remoteArgs.includes('genre=Gaming'));
  assert.ok(remoteArgs.includes('https,httpproxy,tls,tcp'));
  assert.ok(!remoteArgs.includes('-bsf:a'));
  assert.equal(remoteArgs[remoteArgs.length - 1], '/tmp/out.mp4');

  const localArgs = buildMetadataScrubFfmpegArgs({
    input: '/tmp/in.mp4',
    outputPath: '/tmp/clean.mp4',
    isRemoteUrl: false,
    metadata: { title: 'Clean Upload' },
  });
  assert.ok(!localArgs.includes('-protocol_whitelist'));
  assert.ok(!localArgs.includes('-bsf:a'));
  assert.ok(localArgs.includes('-map_metadata'));
});

test('buildSmartPinterestSearchUrl and inferPinterestAudioUrl handle valid and invalid inputs', () => {
  assert.equal(
    buildSmartPinterestSearchUrl('AI Roblox trending'),
    'https://www.pinterest.com/search/videos/?q=AI%20Roblox%20trending&rs=typed',
  );
  assert.equal(
    inferPinterestAudioUrl('https://v1.pinimg.com/videos/iht/hls/ab/cd/hash_720w.m3u8'),
    'https://v1.pinimg.com/videos/iht/hls/ab/cd/hash_audio.cmfa',
  );
  assert.equal(inferPinterestAudioUrl('https://evil.com/videos/hash_720w.m3u8'), null);
  assert.equal(inferPinterestAudioUrl('https://v1.pinimg.com/videos/clip.mp4'), null);
});

test('buildKeywordScraperSnippet safely serializes keywords into JS array', () => {
  const snippet = buildKeywordScraperSnippet(`Roblox, "AI"; viral\nObby`);
  assert.ok(snippet.includes('const keywords = ["roblox","\\"ai\\"","viral","obby"];'));
  assert.ok(snippet.includes('v1.pinimg.com/videos'));
});
