import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildIdempotencyKey,
  computeAnalyticsTotals,
  computeExponentialBackoffMs,
  extractOpenGraphMeta,
  formatAnalyticsCsv,
  generateScheduleSlots,
  isAllowedPinterestUrl,
  resolveDeliveryMode,
  selectPreferredStreamQuality,
} from './publishingEngine';
import { SEED_ANALYTICS, SEED_SCHEDULE, SEED_VIDEOS } from '../data/seedData';

test('selectPreferredStreamQuality prioritizes 4K 2160p and reports fallback accurately', () => {
  assert.deepEqual(selectPreferredStreamQuality(['720p', '1080p', '2160p'], '2160p'), {
    selectedQuality: '2160p',
    fallbackApplied: false,
  });
  assert.deepEqual(selectPreferredStreamQuality(['1080p', '720p'], '2160p'), {
    selectedQuality: '1080p',
    fallbackApplied: true,
  });
  assert.deepEqual(selectPreferredStreamQuality(['2160p', '1440p', '1080p'], '1440p'), {
    selectedQuality: '1440p',
    fallbackApplied: false,
  });
});

test('buildIdempotencyKey produces stable sanitized keys', () => {
  const k1 = buildIdempotencyKey('vid_coffee_01', 'youtube', '2026-12-30');
  const k2 = buildIdempotencyKey('vid_coffee_01', 'youtube', '2026-12-30');
  assert.equal(k1, k2);
  assert.equal(k1, 'vid_coffee_01_youtube_2026-12-30');
  assert.match(k1, /^[a-zA-Z0-9_-]+$/);
});

test('computeExponentialBackoffMs scales exponentially and respects cap', () => {
  assert.equal(computeExponentialBackoffMs(1, 5000, 60000), 5000);
  assert.equal(computeExponentialBackoffMs(2, 5000, 60000), 10000);
  assert.equal(computeExponentialBackoffMs(3, 5000, 60000), 20000);
  assert.equal(computeExponentialBackoffMs(8, 5000, 60000), 60000);
});

test('resolveDeliveryMode forces TikTok draft upload while audit is pending', () => {
  const unaudited = resolveDeliveryMode('tiktok', false, true);
  assert.equal(unaudited.mode, 'draft');
  assert.ok(unaudited.reason);

  const audited = resolveDeliveryMode('tiktok', true, true);
  assert.equal(audited.mode, 'direct');

  const yt = resolveDeliveryMode('youtube', false, true);
  assert.equal(yt.mode, 'direct');
});

test('generateScheduleSlots distributes videos without duplicates and honors manual approval', () => {
  const existingKeys = new Set(['vid_coffee_01_youtube_2026-12-30']);
  const result = generateScheduleSlots({
    videos: SEED_VIDEOS.slice(0, 2),
    platforms: ['youtube', 'tiktok'],
    config: { ...SEED_SCHEDULE, videosPerDay: 2, daysOfWeek: [0, 1, 2, 3, 4, 5, 6] },
    existingKeys,
    startDateIso: '2026-12-30T00:00:00Z',
    publishingMode: 'manual',
    tiktokAudited: false,
  });

  assert.equal(result.skippedDuplicates, 1);
  assert.equal(result.jobs.length, 3);
  const tiktokJob = result.jobs.find((j) => j.platform === 'tiktok');
  assert.equal(tiktokJob?.mode, 'draft');
  const pendingVideoJob = result.jobs.find((j) => j.videoId === 'vid_desk_02');
  assert.equal(pendingVideoJob?.status, 'awaiting_approval');
});

test('computeAnalyticsTotals and formatAnalyticsCsv neutralize formula prefixes', () => {
  const totals = computeAnalyticsTotals(SEED_ANALYTICS);
  assert.equal(totals.postCount, SEED_ANALYTICS.length);
  assert.ok(totals.views > 0);
  assert.ok(totals.engagementRate > 0);

  const csv = formatAnalyticsCsv([
    { ...SEED_ANALYTICS[0], videoTitle: '=SUM(A1:A2)' },
  ]);
  assert.ok(csv.includes("'=SUM(A1:A2)"));
  assert.ok(csv.startsWith('Published Date,Platform,Video Title'));
});

test('isAllowedPinterestUrl strictly allowlists public HTTPS Pinterest hosts', () => {
  assert.ok(isAllowedPinterestUrl('https://www.pinterest.com/pin/123456789/'));
  assert.ok(isAllowedPinterestUrl('https://pin.it/abc123XYZ'));
  assert.ok(isAllowedPinterestUrl('https://in.pinterest.com/pin/98765/'));
  assert.equal(isAllowedPinterestUrl('http://www.pinterest.com/pin/123/'), null);
  assert.equal(isAllowedPinterestUrl('https://pinterest.com.evil.com/pin/123/'), null);
  assert.equal(isAllowedPinterestUrl('https://localhost:3000/pin/123/'), null);
  assert.equal(isAllowedPinterestUrl('https://169.254.169.254/latest/meta-data/'), null);
  assert.equal(isAllowedPinterestUrl('https://user:pass@www.pinterest.com/pin/123/'), null);
  assert.equal(isAllowedPinterestUrl('javascript:alert(1)'), null);
});

test('extractOpenGraphMeta parses safe OpenGraph tags and drops unsafe URLs', () => {
  const sampleHtml = `
    <html><head>
      <meta property="og:title" content="Kyoto Morning &amp; Rain" />
      <meta content="Cozy street &quot;walk&quot;" property="og:description" />
      <meta property="og:image" content="https://i.pinimg.com/originals/test.jpg" />
      <meta property="og:video" content="javascript:alert(1)" />
    </head></html>
  `;
  const parsed = extractOpenGraphMeta(sampleHtml);
  assert.equal(parsed.title, 'Kyoto Morning & Rain');
  assert.equal(parsed.description, 'Cozy street "walk"');
  assert.equal(parsed.imageUrl, 'https://i.pinimg.com/originals/test.jpg');
  assert.equal(parsed.directVideoUrl, undefined);
});

