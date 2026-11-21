import assert from 'node:assert/strict';
import { test } from 'node:test';
import { announcementHref, isAnnouncementDue } from '../src/lib/announcements.ts';

const NOW = 1_800_000_000_000;
const fresh = { sessionSeen: false, loadSeen: false };

test('once: shows until seen on this device', () => {
  assert.equal(isAnnouncementDue('once', fresh, NOW), true);
  assert.equal(isAnnouncementDue('once', { ...fresh, lastSeen: NOW - 90 * 86_400_000 }, NOW), false);
});

test('daily: again after 24 hours', () => {
  assert.equal(isAnnouncementDue('daily', { ...fresh, lastSeen: NOW - 3_600_000 }, NOW), false);
  assert.equal(isAnnouncementDue('daily', { ...fresh, lastSeen: NOW - 25 * 3_600_000 }, NOW), true);
});

test('session: once per browser session', () => {
  assert.equal(isAnnouncementDue('session', fresh, NOW), true);
  assert.equal(isAnnouncementDue('session', { ...fresh, sessionSeen: true }, NOW), false);
});

test('never twice in one page load, whatever the frequency', () => {
  for (const f of ['once', 'session', 'daily', 'always'] as const)
    assert.equal(isAnnouncementDue(f, { ...fresh, loadSeen: true }, NOW), false);
  assert.equal(isAnnouncementDue('always', { ...fresh, lastSeen: NOW, sessionSeen: true }, NOW), true);
});

test('links: app paths, tags, categories, shops, https only', () => {
  assert.equal(announcementHref('/explore'), '/explore');
  assert.equal(announcementHref('#dashain sale'), '/tag/dashain%20sale');
  assert.equal(announcementHref('category:sarees'), '/c/sarees');
  assert.equal(announcementHref('@patan_vintage'), '/@patan_vintage');
  assert.equal(announcementHref('https://pikzu.com/deals'), 'https://pikzu.com/deals');
  assert.equal(announcementHref('//evil.example'), null);
  assert.equal(announcementHref('javascript:alert(1)'), null);
  assert.equal(announcementHref('http://insecure.example'), null);
  assert.equal(announcementHref(null), null);
});
