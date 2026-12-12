import test from 'node:test';
import assert from 'node:assert/strict';
import {
  acknowledgeAutoBackupNotice,
  buildActionableStudyNotifications,
  classifySharedContent,
  DEFAULT_AUTO_BACKUP_CONFIG,
  formatAutoBackupCountsSummary,
  generatePinSalt,
  hashPinWithSalt,
  isValidPrivacyPin,
  parseDeepLinkIntent,
  parseHourMinute,
  recordAutoBackupRun,
  shouldRunDailyAutoBackup,
  shouldShowAutoBackupNoticeOnOpen,
  verifyPrivacyPin,
} from './androidPowerEngine';

test('parseDeepLinkIntent parses quick shortcuts with actions cleanly', () => {
  assert.deepEqual(parseDeepLinkIntent('beliver://brief'), { section: 'brief', action: undefined });
  assert.deepEqual(parseDeepLinkIntent('beliver://canvas?action=browser'), {
    section: 'canvas',
    action: 'browser',
  });
  assert.deepEqual(parseDeepLinkIntent('beliver://notes?action=new'), {
    section: 'notes',
    action: 'new',
  });
  assert.deepEqual(parseDeepLinkIntent('beliver://brief?action=focus'), {
    section: 'brief',
    action: 'focus',
  });
  assert.equal(parseDeepLinkIntent('https://evil.com/canvas'), null);
  assert.equal(parseDeepLinkIntent('beliver://unknown'), null);
});

test('classifySharedContent routes YouTube, Drive, Web URLs, and plain notes accurately', () => {
  const yt = classifySharedContent(
    'Watch this revision lecture https://youtu.be/dQw4w9WgXcQ!',
    'Polity Lecture'
  );
  assert.ok(yt && yt.kind === 'youtube');
  assert.equal(yt.url, 'https://youtu.be/dQw4w9WgXcQ');
  assert.equal(yt.title, 'Polity Lecture');

  const drive = classifySharedContent(
    'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/view?usp=sharing'
  );
  assert.ok(drive && drive.kind === 'drive');

  const web = classifySharedContent('Read https://en.wikipedia.org/wiki/Mitosis.');
  assert.ok(web && web.kind === 'web');
  assert.equal(web.url, 'https://en.wikipedia.org/wiki/Mitosis');

  const plain = classifySharedContent('Article 21: Protection of life and personal liberty.');
  assert.ok(plain && plain.kind === 'text');
  assert.ok(plain.title.includes('Article 21'));

  const blocked = classifySharedContent('javascript:alert(1)');
  assert.ok(blocked && blocked.kind === 'text');
});

test('parseHourMinute and daily auto-backup scheduling are deterministic', () => {
  assert.deepEqual(parseHourMinute('08:30', 9, 0), { hour: 8, minute: 30 });
  assert.deepEqual(parseHourMinute('25:99', 20, 0), { hour: 20, minute: 0 });

  assert.equal(shouldRunDailyAutoBackup(DEFAULT_AUTO_BACKUP_CONFIG, '2026-12-08'), true);
  const updated = recordAutoBackupRun(DEFAULT_AUTO_BACKUP_CONFIG, {
    dateISO: '2026-12-08',
    savedAt: 1700000000000,
    filename: 'BELIVER-AutoBackup-2026-12-08.json',
    location: 'local-vault',
  });
  assert.equal(shouldRunDailyAutoBackup(updated, '2026-12-08'), false);
  assert.equal(shouldRunDailyAutoBackup(updated, '2026-12-09'), true);
  assert.equal(updated.history.length, 1);
});

test('privacy PIN hashing and verification use salted SHA-256 cleanly', async () => {
  assert.equal(isValidPrivacyPin('1234'), true);
  assert.equal(isValidPrivacyPin('123456'), true);
  assert.equal(isValidPrivacyPin('123'), false);
  assert.equal(isValidPrivacyPin('abcd'), false);

  const salt = generatePinSalt();
  const hash = await hashPinWithSalt('2468', salt);
  assert.ok(hash.length >= 16);

  const cfg = {
    enabled: true,
    useDeviceBiometric: false,
    lockOnResume: true,
    pinHash: hash,
    pinSalt: salt,
  };
  assert.equal(await verifyPrivacyPin('2468', cfg), true);
  assert.equal(await verifyPrivacyPin('0000', cfg), false);
});

test('buildActionableStudyNotifications names concrete due revisions, study chapters, flashcards, and countdown', () => {
  const plan = buildActionableStudyNotifications({
    examName: 'CA Inter',
    nearestExamDays: 42,
    overdueRevisions: [{ title: 'Capital Gains Sec 54', subjectCode: 'TAX', cycleLabel: 'R2', isOverdue: true }],
    dueTodayRevisions: [{ title: 'AS 21 Consolidation', subjectCode: 'ACC', cycleLabel: 'R1' }],
    plannedStudyTopics: [{ title: 'Prospectus & Allotment', subjectCode: 'LAW', hours: 4 }],
    flashcardsDueCount: 15,
    streakDays: 6,
    focusMinutesToday: 95,
  });

  assert.ok(plan.morningTitle.includes('42d left'));
  assert.ok(plan.morningBody.includes('Capital Gains Sec 54'));
  assert.ok(plan.morningBody.includes('Prospectus & Allotment'));
  assert.ok(plan.morningInboxLines.some((l) => l.includes('Overdue rev:') && l.includes('[TAX]')));
  assert.ok(plan.morningInboxLines.some((l) => l.includes('Revise:') && l.includes('AS 21 Consolidation')));
  assert.ok(plan.morningInboxLines.some((l) => l.includes('Study:') && l.includes('(4h)')));
  assert.ok(plan.morningInboxLines.some((l) => l.includes('15 cards')));
  assert.ok(plan.eveningTitle.includes('3 tasks left'));
  assert.ok(plan.eveningLargeBody.includes('95m logged'));
  assert.ok(plan.eveningLargeBody.includes('6d streak'));
});

test('auto-backup next-open notice shows only in a subsequent session and clears permanently on acknowledge', () => {
  const summaryText = formatAutoBackupCountsSummary({ subjects: 4, topics: 12, notes: 3, flashcards: 2 });
  assert.equal(summaryText, '4 subjects · 12 topics · 3 notes · 2 decks');

  const afterBackup = recordAutoBackupRun(
    DEFAULT_AUTO_BACKUP_CONFIG,
    {
      dateISO: '2026-12-12',
      savedAt: 1765500000000,
      filename: 'BELIVER-AutoBackup-2026-12-12.json',
      location: 'android-documents',
      summaryText,
    },
    { sessionId: 'sess-day-1', summaryText, queueNextOpenNotice: true }
  );

  // Same session: do not interrupt user immediately
  assert.equal(shouldShowAutoBackupNoticeOnOpen(afterBackup, 'sess-day-1'), false);
  // Next time user opens app (new session): show notice!
  assert.equal(shouldShowAutoBackupNoticeOnOpen(afterBackup, 'sess-day-2'), true);

  // Once dismissed/acknowledged: never show again for the same backup
  const acked = acknowledgeAutoBackupNotice(afterBackup);
  assert.equal(shouldShowAutoBackupNoticeOnOpen(acked, 'sess-day-2'), false);
  assert.equal(shouldShowAutoBackupNoticeOnOpen(acked, 'sess-day-3'), false);
});
