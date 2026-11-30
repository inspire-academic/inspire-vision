// The mentor's journey review must show what a mentee actually answered
// (added 2026-11-29 — before this, mentors could see stage statuses but
// none of a mentee's Discover answers, Test logs or written reflections).
//
// Runs without test accounts: a fake signed-in MENTOR session is seeded and
// every Supabase request is intercepted with sample answers shaped exactly
// like real saved rows, so nothing reaches the real project.
const { test, expect } = require('@playwright/test');

const SB = 'https://ygtsrdwoikqnrbexjrtl.supabase.co';
const STORAGE_KEY = 'sb-ygtsrdwoikqnrbexjrtl-auth-token';
const STUDENT_ID = '00000000-0000-4000-8000-0000000000aa';
const MENTOR = {
  id: '00000000-0000-4000-8000-0000000000bb', aud: 'authenticated', role: 'authenticated', email: 'test-mentor@example.invalid',
  user_metadata: { full_name: 'Test Mentor', mentorship_role: 'mentor', mentor_status: 'approved' },
};
const ASSIGNMENT = { id: 'as-1', mentor_id: MENTOR.id, student_id: STUDENT_ID, student_name: 'Sam Sample', status: 'active' };

// Shaped like real rows: ratings/picks keyed by position as strings.
const REFLECTIONS = [
  { section_key: 'discover.alive', updated_at: '2026-09-06T19:26:00Z', payload: { ratings: { 0: 5, 1: 4, 2: 2, 3: 3, 4: 1, 5: 4 }, notes: 'I keep coming back to fixing things.' } },
  { section_key: 'discover.strengths', updated_at: '2026-09-06T19:19:00Z', payload: { selected: ['Problem solving', 'Technology confidence'] } },
  { section_key: 'discover.nominees', updated_at: '2026-09-06T19:25:00Z', payload: { count: 1 } },
  { section_key: 'discover.values', updated_at: '2026-09-06T19:20:00Z', payload: { ranked: ['Helping others', 'Stability', 'Creativity', 'Independence'] } },
  { section_key: 'discover.environment', updated_at: '2026-09-06T19:21:00Z', payload: { picks: { 0: 'b', 1: 'b', 2: 'a' } } },
  { section_key: 'discover.hard_things', updated_at: '2026-09-06T19:22:00Z', payload: { ratings: { 0: 5, 1: 2, 2: 4 } } },
  { section_key: 'discover.character', updated_at: '2026-09-06T19:27:00Z', payload: { selected: ['Discipline'], reflection: 'Someone who finishes what they start.' } },
  { section_key: 'discern.calling', updated_at: '2026-09-20T10:00:00Z', payload: { text: 'I think I am called to build things that help people.' } },
];
const NOMINEES = [{ name: 'Mrs Example', relationship: 'teacher', mentee_summary: 'Says I am patient with younger students.', created_at: '2026-09-06T19:25:00Z' }];
const CONVERSATIONS = [{ id: 'c1', person_role: 'Electrician, family friend', key_takeaways: 'Apprenticeships are competitive.', conversation_date: '2026-10-01', created_at: '2026-10-01T10:00:00Z' }];

async function openReview(page, { failReflections = false, assigned = true, reflections = REFLECTIONS, nominees = NOMINEES } = {}) {
  const session = { access_token: 'fake.jwt.token', refresh_token: 'fake-refresh', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: MENTOR };
  await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [STORAGE_KEY, JSON.stringify(session)]);
  const errors = [];
  const writes = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route(`${SB}/**`, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.pathname.startsWith('/auth/v1/user')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(MENTOR) });
    if (url.pathname.startsWith('/auth/v1/')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(session) });
    if (req.method() !== 'GET') { writes.push(`${req.method()} ${url.pathname}`); return route.fulfill({ status: 201, body: '' }); }
    const table = url.pathname.split('/rest/v1/')[1];
    const one = (req.headers()['accept'] || '').includes('vnd.pgrst.object');
    const send = rows => (one
      ? (rows.length ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows[0]) }) : route.fulfill({ status: 406, contentType: 'application/json', body: '{"code":"PGRST116"}' }))
      : route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows) }));
    switch (table) {
      case 'mentor_assignments': return send(assigned ? [ASSIGNMENT] : []);
      case 'vocation_stage_progress': return send([{ stage: 'discover', status: 'in_progress' }]);
      case 'vocation_reflections': return failReflections ? route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"outage"}' }) : send(reflections);
      case 'vocation_external_nominees': return send(nominees);
      case 'vocation_conversations': return send(CONVERSATIONS);
      default: return send([]);
    }
  });
  await page.goto(`/mentorship/mentor-portal/vocation-review.html?student=${STUDENT_ID}`);
  // Loaded = either the mentee name is filled in, or the not-assigned lock replaced the content.
  await expect(page.locator('#menteeName:not(:text-is("Journey Review")), .content .empty-state').first()).toBeVisible({ timeout: 10000 });
  return { errors, writes };
}

test.describe('Mentor journey review — shows what the mentee answered', () => {
  test('Discover answers are shown with the right labels', async ({ page }) => {
    const { errors, writes } = await openReview(page);
    await page.click('.mp-tab[data-tab="discover"]');
    const blocks = page.locator('#discoverBlocks');

    await expect(page.locator('#statDiscover')).toHaveText('7/7');
    await expect(page.locator('#discoverSummary')).toContainText('7 of 7');
    await expect(page.locator('#discoverSummary')).toContainText('In Progress');

    // 01 — position 0 rated 5, position 4 rated 1, position-based labels
    const aliveRows = blocks.locator('.voc-d-block').nth(0).locator('.voc-d-row');
    await expect(aliveRows.nth(0)).toContainText('I enjoy solving problems with a clear answer.');
    await expect(aliveRows.nth(0)).toContainText('5/5');
    await expect(aliveRows.nth(4)).toContainText('I lose track of time');
    await expect(aliveRows.nth(4)).toContainText('1/5');
    await expect(blocks).toContainText('I keep coming back to fixing things.');
    // 02 — strengths, and the no-evidence prompt
    await expect(blocks).toContainText('Technology confidence');
    await expect(blocks).toContainText('No evidence added yet');
    // 03 — what others said
    await expect(blocks).toContainText('Mrs Example');
    await expect(blocks).toContainText('Says I am patient with younger students.');
    // 04 — ranking order preserved
    await expect(blocks.locator('.voc-d-ranked li').first()).toHaveText('Helping others');
    // 05 — picks by position: 0→b Outdoors, 2→a Predictable
    await expect(blocks.locator('.voc-d-env .picked').nth(0)).toContainText('Outdoors');
    await expect(blocks.locator('.voc-d-env').nth(2).locator('.picked')).toContainText('Predictable');
    // 06 / 07
    await expect(blocks).toContainText('Years of formal study');
    await expect(blocks).toContainText('Someone who finishes what they start.');

    // Conversation starters
    const talk = page.locator('#discoverTalk');
    await expect(talk).toBeVisible();
    await expect(talk).toContainText('Comes most alive when');
    await expect(talk).toContainText('Top values right now: Helping others, Stability, Creativity');
    await expect(talk).toContainText('Less willing to carry: Physical work');
    await expect(talk).toContainText('Mark Discover Ready for Review');

    expect(errors).toEqual([]);
    expect(writes, 'viewing answers must never write anything').toEqual([]);
  });

  test('Test logs and written reflections are shown', async ({ page }) => {
    await openReview(page);
    await page.click('.mp-tab[data-tab="test"]');
    await expect(page.locator('#testConversations')).toContainText('Electrician, family friend');
    await expect(page.locator('#testConversations')).toContainText('Apprenticeships are competitive.');
    await page.click('.mp-tab[data-tab="reflections"]');
    await expect(page.locator('#reflCalling')).toContainText('called to build things that help people');
    await expect(page.locator('#reflTenYear')).toContainText('Not answered yet');
  });

  test('a mentee who has answered nothing shows "Not answered yet", not errors', async ({ page }) => {
    const { errors } = await openReview(page, { reflections: [], nominees: [] });
    await page.click('.mp-tab[data-tab="discover"]');
    await expect(page.locator('#statDiscover')).toHaveText('0/7');
    await expect(page.locator('#discoverSummary')).toContainText('Nothing answered yet');
    await expect(page.locator('#discoverBlocks .voc-empty').first()).toHaveText('Not answered yet.');
    await expect(page.locator('#discoverTalk')).toBeHidden();
    expect(errors).toEqual([]);
  });

  test('if answers fail to load, the mentor sees an error — never "not answered"', async ({ page }) => {
    await openReview(page, { failReflections: true });
    await page.click('.mp-tab[data-tab="discover"]');
    await expect(page.locator('#discoverSummary')).toContainText('Couldn’t load this');
    await expect(page.locator('#discoverBlocks')).not.toContainText('Not answered yet');
    await page.click('.mp-tab[data-tab="reflections"]');
    await expect(page.locator('#reflCalling')).toContainText('Couldn’t load this');
  });

  test('?tab=discover deep link opens on the Discover tab', async ({ page }) => {
    await openReview(page);
    await page.goto(`/mentorship/mentor-portal/vocation-review.html?student=${STUDENT_ID}&tab=discover`);
    await expect(page.locator('#section-discover')).toHaveClass(/active/, { timeout: 10000 });
  });

  test('a mentor who is not assigned to this mentee sees nothing', async ({ page }) => {
    await openReview(page, { assigned: false });
    await expect(page.locator('.content')).toContainText('isn\'t currently assigned to you');
    await expect(page.locator('body')).not.toContainText('I keep coming back to fixing things.');
  });
});
