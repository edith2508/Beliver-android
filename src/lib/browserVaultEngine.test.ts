import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  addConnectedSiteToAccount,
  addShieldCustomBlockedHost,
  applyShieldModePreset,
  auditPasswordVault,
  batchDeleteBookmarks,
  batchMoveBookmarksToGroup,
  classifyBrowserDownload,
  createBookmarkGroup,
  decryptPasswordEntries,
  DEFAULT_SHIELD_CONFIG,
  deleteAccountRecord,
  deleteBookmarkGroup,
  deletePasswordEntry,
  encryptPasswordEntries,
  evaluatePasswordStrength,
  evaluateShieldUrl,
  exportBookmarksPayload,
  generateSecurePassword,
  isShieldEffectiveForSite,
  markPasswordUsed,
  matchAccountsForUrl,
  matchPasswordsForUrl,
  removeConnectedSiteFromAccount,
  removeShieldCustomBlockedHost,
  toggleShieldHostAllowlist,
  updateBookmarkGroup,
  upsertAccountRecord,
  upsertBookmarkWithGroup,
  upsertPasswordEntry,
} from './browserVaultEngine';
import { isDedicatedBrowserCanvasTab, isGoogleDriveUrl, type BrowserBookmark } from './canvasBrowserEngine';

describe('Bookmark Groups & Batch Actions', () => {
  it('creates groups inline, saves bookmarks to a group, edits them freely, and runs batch move/delete', () => {
    const g1 = createBookmarkGroup([], 'Taxation Research', 'emerald');
    assert.ok(g1.created);
    assert.equal(g1.groups.length, 1);

    const g2 = createBookmarkGroup(g1.groups, 'Audit Standards', 'sky');
    assert.ok(g2.created);
    assert.equal(g2.groups.length, 2);

    // Duplicate group name reuses existing group
    const dup = createBookmarkGroup(g2.groups, 'taxation research', 'rose');
    assert.equal(dup.groups.length, 2);
    assert.equal(dup.created?.id, g1.created.id);

    let bookmarks: BrowserBookmark[] = [];
    bookmarks = upsertBookmarkWithGroup(bookmarks, {
      url: 'https://incometaxindia.gov.in/pages/acts',
      title: 'Income Tax Act',
      groupId: g1.created.id,
      notes: 'Section 115BAC reference',
    });
    bookmarks = upsertBookmarkWithGroup(bookmarks, {
      url: 'https://icai.org/post/standards-on-auditing',
      title: 'ICAI Auditing Standards',
      groupId: g1.created.id,
    });
    assert.equal(bookmarks.length, 2);
    assert.equal(bookmarks[0].groupId, g1.created.id);

    // Rejects javascript: XSS URLs
    const afterXss = upsertBookmarkWithGroup(bookmarks, {
      url: 'javascript:alert(1)',
      title: 'Bad',
    });
    assert.equal(afterXss.length, 2);

    // Batch move both bookmarks to Audit Standards
    const moved = batchMoveBookmarksToGroup(
      bookmarks,
      bookmarks.map((b) => b.id),
      g2.created.id
    );
    assert.ok(moved.every((b) => b.groupId === g2.created?.id));

    // Rename group
    const renamedGroups = updateBookmarkGroup(g2.groups, g2.created.id, {
      name: 'ICAI Audit',
      color: 'amber',
    });
    assert.equal(renamedGroups.find((g) => g.id === g2.created?.id)?.name, 'ICAI Audit');

    // Export selected bookmarks JSON
    const exported = JSON.parse(exportBookmarksPayload(moved, renamedGroups, [moved[0].id]));
    assert.equal(exported.bookmarks.length, 1);
    assert.equal(exported.bookmarks[0].group, 'ICAI Audit');

    // Delete group keeping bookmarks ungrouped
    const afterGroupDel = deleteBookmarkGroup(renamedGroups, moved, g2.created.id, false);
    assert.equal(afterGroupDel.groups.length, 1);
    assert.equal(afterGroupDel.bookmarks.length, 2);
    assert.equal(afterGroupDel.bookmarks[0].groupId, undefined);

    // Batch delete 1 bookmark
    const afterBatchDel = batchDeleteBookmarks(afterGroupDel.bookmarks, [afterGroupDel.bookmarks[0].id]);
    assert.equal(afterBatchDel.length, 1);
  });
});

describe('Expanded Ad & Tracker Shield', () => {
  it('evaluates modes, categories, per-site allowlist, and custom blocklist accurately', () => {
    const standard = applyShieldModePreset(DEFAULT_SHIELD_CONFIG, 'standard');
    assert.equal(evaluateShieldUrl(standard, 'https://doubleclick.net/ad.js').blocked, true);
    assert.equal(evaluateShieldUrl(standard, 'https://google-analytics.com/ga.js').blocked, false);

    const strict = applyShieldModePreset(standard, 'strict');
    assert.equal(evaluateShieldUrl(strict, 'https://google-analytics.com/ga.js').blocked, true);
    assert.equal(evaluateShieldUrl(strict, 'https://instagram.com/reel/1').blocked, false);

    const studyFocus = applyShieldModePreset(strict, 'study-focus');
    assert.equal(evaluateShieldUrl(studyFocus, 'https://instagram.com/reel/1').blocked, true);
    assert.equal(evaluateShieldUrl(studyFocus, 'https://instagram.com/reel/1').reason, 'distraction');

    // Per-site allowlist bypasses blocking on that site
    const allowlisted = toggleShieldHostAllowlist(studyFocus, 'https://www.instagram.com/study');
    assert.equal(isShieldEffectiveForSite(allowlisted, 'https://instagram.com/feed'), false);
    assert.equal(evaluateShieldUrl(allowlisted, 'https://doubleclick.net/ad.js', 'https://instagram.com').blocked, false);

    // Custom blocklist blocks user-specified domain
    const custom = addShieldCustomBlockedHost(strict, 'https://distracting-news.example/home');
    assert.equal(evaluateShieldUrl(custom, 'https://sub.distracting-news.example/article').blocked, true);
    assert.equal(evaluateShieldUrl(custom, 'https://sub.distracting-news.example/article').reason, 'custom-block');

    const cleaned = removeShieldCustomBlockedHost(custom, 'distracting-news.example');
    assert.equal(evaluateShieldUrl(cleaned, 'https://sub.distracting-news.example/article').blocked, false);
  });
});

describe('Password Manager & Web Crypto AES-GCM Vault Lock', () => {
  it('generates strong passwords, audits reuse/weakness, matches domains, and encrypts/decrypts with AES-GCM', async () => {
    const generated = generateSecurePassword({
      length: 18,
      uppercase: true,
      lowercase: true,
      numbers: true,
      symbols: true,
    });
    assert.equal(generated.length, 18);
    assert.equal(evaluatePasswordStrength(generated).score, 4);

    let entries = upsertPasswordEntry([], {
      siteName: 'NPTEL Portal',
      url: 'https://onlinecourses.nptel.ac.in/login',
      username: 'student@uni.edu',
      password: generated,
      category: 'study',
    });
    entries = upsertPasswordEntry(entries, {
      siteName: 'Exam Portal',
      url: 'https://icaiexam.icai.org',
      username: 'ca_candidate',
      password: '123',
      category: 'study',
    });
    entries = upsertPasswordEntry(entries, {
      siteName: 'Backup Portal',
      url: 'https://backup.icai.org',
      username: 'ca_candidate2',
      password: '123',
      category: 'study',
    });

    const audit = auditPasswordVault(entries);
    assert.equal(audit.total, 3);
    assert.equal(audit.weakCount, 2);
    assert.equal(audit.reusedCount, 2);
    assert.equal(audit.strongCount, 1);

    // Domain matching for Quick Login
    const matches = matchPasswordsForUrl(entries, 'https://portal.nptel.ac.in/dashboard');
    assert.equal(matches.length, 1);
    assert.equal(matches[0].siteName, 'NPTEL Portal');

    // Mark used & delete
    entries = markPasswordUsed(entries, matches[0].id);
    assert.ok(entries.find((e) => e.id === matches[0].id)?.lastUsedAt);

    // AES-GCM encryption round-trip
    const envelope = await encryptPasswordEntries(entries, 'StudyVault#2026');
    assert.equal(envelope.cipher, 'AES-GCM-256');
    const decrypted = await decryptPasswordEntries(envelope, 'StudyVault#2026');
    assert.equal(decrypted.length, 3);
    assert.equal(decrypted[0].username, entries[0].username);

    // Wrong passcode fails cleanly
    await assert.rejects(() => decryptPasswordEntries(envelope, 'WrongPasscode'));

    entries = deletePasswordEntry(entries, entries[0].id);
    assert.equal(entries.length, 2);
  });
});

describe('Account Manager & Connected Websites Hub', () => {
  it('manages provider accounts, connected sites, and domain matching', () => {
    let accounts = upsertAccountRecord([], {
      provider: 'google',
      displayName: 'Personal Study Google',
      emailOrHandle: 'alex.study@gmail.com',
      roleLabel: 'Primary Student',
      twoFactorEnabled: true,
    });
    assert.equal(accounts.length, 1);
    const accId = accounts[0].id;

    accounts = addConnectedSiteToAccount(accounts, accId, {
      siteName: 'Coursera',
      url: 'https://www.coursera.org/learn',
      authMethod: 'sso',
    });
    accounts = addConnectedSiteToAccount(accounts, accId, {
      siteName: 'Google Drive',
      url: 'https://drive.google.com/drive/my-drive',
      authMethod: 'sso',
    });
    assert.equal(accounts[0].connectedSites.length, 2);

    const matched = matchAccountsForUrl(accounts, 'https://coursera.org/courses');
    assert.equal(matched.length, 1);
    assert.equal(matched[0].emailOrHandle, 'alex.study@gmail.com');

    accounts = removeConnectedSiteFromAccount(accounts, accId, accounts[0].connectedSites[0].id);
    assert.equal(accounts[0].connectedSites.length, 1);

    accounts = deleteAccountRecord(accounts, accId);
    assert.equal(accounts.length, 0);
  });
});

describe('Download Classifier & Drive Routing Helpers', () => {
  it('classifies images to Gallery/image and PDFs/docs to Files/pdf|doc', () => {
    const img = classifyBrowserDownload({
      filename: 'diagram-cell.png',
      url: 'https://example.com/diagram-cell.png',
      mimeType: 'image/png',
    });
    assert.equal(img.deviceTarget, 'gallery');
    assert.equal(img.libraryKind, 'image');

    const pdf = classifyBrowserDownload({
      filename: 'taxation-notes.pdf',
      url: 'https://example.com/taxation-notes.pdf',
      mimeType: 'application/pdf',
    });
    assert.equal(pdf.deviceTarget, 'files');
    assert.equal(pdf.libraryKind, 'pdf');

    assert.equal(isGoogleDriveUrl('https://drive.google.com/drive/folders/abc123'), true);
    assert.equal(isGoogleDriveUrl('https://docs.google.com/document/d/xyz/edit'), true);
    assert.equal(isGoogleDriveUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), false);

    assert.equal(
      isDedicatedBrowserCanvasTab({ kind: 'web', entityId: 'drive-viewer-1', url: 'https://drive.google.com/file/d/abc/view' }),
      false
    );
    assert.equal(
      isDedicatedBrowserCanvasTab({ kind: 'web', entityId: 'browser-home-1', url: 'https://drive.google.com/file/d/abc/view' }),
      true
    );
  });
});
