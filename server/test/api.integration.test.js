import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

// Keep this suite isolated from both the developer's .env and any real database.
process.env.MONGODB_URI = '';
process.env.ALLOW_EPHEMERAL_DB = 'true';
process.env.ADMIN_PASSWORD = 'Test-Only-Admin-Password-2026!';
process.env.JWT_SECRET = 'test-only-jwt-secret-for-local-integration-tests';
process.env.NODE_ENV = 'test';

const { connectDb, getAdminPasswordDiagnostics } = await import('../db.js');
const { app, assertJwtSecret } = await import('../index.js');
let server;
let origin;
let adminToken;

before(async () => {
  await connectDb();
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  origin = `http://127.0.0.1:${server.address().port}`;

  const response = await fetch(`${origin}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: process.env.ADMIN_PASSWORD })
  });
  assert.equal(response.status, 200);
  adminToken = (await response.json()).token;
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
});

function adminHeaders() {
  return { Authorization: `Bearer ${adminToken}` };
}

test('health endpoint reports the explicitly isolated test store', async () => {
  const response = await fetch(`${origin}/api/health`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: 'ok', persistence: 'ephemeral' });
});

test('production refuses missing or weak JWT secrets', () => {
  assert.throws(() => assertJwtSecret('', 'production'), /at least 32 characters/);
  assert.throws(() => assertJwtSecret('too-short', 'production'), /at least 32 characters/);
  assert.doesNotThrow(() => assertJwtSecret('random-secret-with-at-least-32-characters', 'production'));
});

test('admin password diagnostics reveal presence and character count only', () => {
  assert.deepEqual(getAdminPasswordDiagnostics(null), { configured: false, characterLength: 0 });
  assert.deepEqual(getAdminPasswordDiagnostics(''), { configured: true, characterLength: 0 });
  assert.deepEqual(getAdminPasswordDiagnostics('short'), { configured: true, characterLength: 5 });
  assert.deepEqual(getAdminPasswordDiagnostics('🔐'.repeat(12)), { configured: true, characterLength: 12 });
});

test('backend refuses to start without MongoDB unless temporary storage is explicitly allowed', async () => {
  const priorSetting = process.env.ALLOW_EPHEMERAL_DB;
  try {
    process.env.ALLOW_EPHEMERAL_DB = 'false';
    await assert.rejects(connectDb(), /MONGODB_URI is required/);
  } finally {
    process.env.ALLOW_EPHEMERAL_DB = priorSetting;
  }
});

test('production cannot enable temporary database storage', async () => {
  const priorEnvironment = process.env.NODE_ENV;
  try {
    process.env.NODE_ENV = 'production';
    await assert.rejects(connectDb(), /MONGODB_URI is required/);
  } finally {
    process.env.NODE_ENV = priorEnvironment;
  }
});

test('published content is initialized and returned without cache', async () => {
  const response = await fetch(`${origin}/api/content/published`);
  const data = await response.json();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store, no-cache, must-revalidate, proxy-revalidate');
  assert.ok(data.homepage);
  assert.ok(data.homestays.length > 0);
  assert.equal(data.navigation.ctaText, 'Plan Your Stay');
  assert.equal(data.homepage.hero.primaryButtonText, 'Plan Your Stay');
  assert.equal(
    data.homepage.welcomePopup.description,
    'Escape to the quiet hills of Kalimpong. Enjoy warm local hospitality, restful rooms, and unhurried days surrounded by mountain scenery.'
  );
  assert.deepEqual(data.homepage.welcomePopup.highlights, [
    'Thoughtfully hosted stays in the hills',
    'Peaceful rooms with scenic surroundings',
    'Warm hospitality from local hosts',
    'Regional meals and local experiences',
    'Village trails and nearby viewpoints',
    'Comfortable for couples, families, and friends',
  ]);
});

test('draft updates publish to the public content endpoint', async () => {
  const contentResponse = await fetch(`${origin}/api/content/published`);
  const data = await contentResponse.json();
  data.seo.siteTitle = 'Integration Test Published Title';
  data.blogs = [{ title: 'Integration Test Story', slug: 'integration-test-story', date: '2027-02-01', excerpt: 'Test excerpt', image: '/uploads/test.jpg', content: 'Test blog content.' }];
  data.homestays[0].galleryCustomized = true;
  data.homestays[0].gallery = [];
  data.homestays[0].rooms[0].gallery = ['/uploads/room-gallery-test.jpg'];

  const draftResponse = await fetch(`${origin}/api/admin/content/draft`, {
    method: 'POST',
    headers: { ...adminHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ data })
  });
  assert.equal(draftResponse.status, 200);

  const publishResponse = await fetch(`${origin}/api/admin/content/publish`, {
    method: 'POST',
    headers: { ...adminHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ data, note: 'integration test' })
  });
  assert.equal(publishResponse.status, 200);

  const publicResponse = await fetch(`${origin}/api/content/published`);
  const published = await publicResponse.json();
  assert.equal(published.seo.siteTitle, 'Integration Test Published Title');
  assert.deepEqual(published.blogs, data.blogs);
  assert.equal(published.homestays[0].galleryCustomized, true);
  assert.deepEqual(published.homestays[0].gallery, []);
  assert.deepEqual(published.homestays[0].rooms[0].gallery, ['/uploads/room-gallery-test.jpg']);
});

test('public reviews are saved, shown in admin, and deletable', async () => {
  const submitted = await fetch(`${origin}/api/reviews`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ author: 'Integration Guest', rating: 5, text: 'Review from integration test' })
  });
  assert.equal(submitted.status, 201);
  const review = await submitted.json();

  const publicList = await fetch(`${origin}/api/reviews`);
  assert.ok((await publicList.json()).some((item) => item.id === review.id));

  const adminList = await fetch(`${origin}/api/admin/reviews`, { headers: adminHeaders() });
  assert.ok((await adminList.json()).some((item) => item.id === review.id));

  const deleted = await fetch(`${origin}/api/admin/reviews/${encodeURIComponent(review.id)}`, {
    method: 'DELETE',
    headers: adminHeaders()
  });
  assert.equal(deleted.status, 200);
  const afterDelete = await (await fetch(`${origin}/api/reviews`)).json();
  assert.ok(!afterDelete.some((item) => item.id === review.id));
});

test('public contact inquiries are saved and visible in the admin inbox', async () => {
  const submitted = await fetch(`${origin}/api/contact`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Inquiry Integration Guest',
      phone: '9800000000',
      dates: '2027-02-01 to 2027-02-03',
      homestay: 'Test Homestay',
      guests: 4,
      adults: 2,
      childAges: [4, 9],
      message: 'Integration test inquiry'
    })
  });
  assert.equal(submitted.status, 200);
  const inquiry = await submitted.json();

  const inbox = await fetch(`${origin}/api/admin/inquiries`, { headers: adminHeaders() });
  const inquiries = await inbox.json();
  const savedInquiry = inquiries.find((item) => item.id === inquiry.id);
  assert.ok(savedInquiry);
  assert.equal(savedInquiry.guests, 4);
  assert.equal(savedInquiry.adults, 2);
  assert.deepEqual(savedInquiry.child_ages, [4, 9]);
});

test('guest signup, profile refresh, and recent-view data survive API round trips', async () => {
  const published = await (await fetch(`${origin}/api/content/published`)).json();
  const staySlug = published.homestays[0].slug;
  const email = `integration-${Date.now()}@example.test`;
  const signup = await fetch(`${origin}/api/user/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Integration Guest', email, password: 'Test-Only-Guest-Password-2026!', phone: '9800000000' })
  });
  assert.equal(signup.status, 200);
  const { token } = await signup.json();
  const userHeaders = { Authorization: `Bearer ${token}` };

  const profile = await fetch(`${origin}/api/user/me`, { headers: userHeaders });
  assert.equal((await profile.json()).user.email, email);

  const updated = await fetch(`${origin}/api/user/profile`, {
    method: 'PUT',
    headers: { ...userHeaders, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Updated Integration Guest', phone: '9811111111' })
  });
  assert.equal((await updated.json()).user.name, 'Updated Integration Guest');

  const recorded = await fetch(`${origin}/api/user/recent-views`, {
    method: 'POST',
    headers: { ...userHeaders, 'Content-Type': 'application/json' },
    body: JSON.stringify({ staySlug })
  });
  assert.equal(recorded.status, 200);
  const recent = await fetch(`${origin}/api/user/recent-views`, { headers: userHeaders });
  assert.ok((await recent.json()).stays.some((stay) => stay.slug === staySlug));
});

test('admin can create and remove an additional admin account', async () => {
  const created = await fetch(`${origin}/api/admin/users`, {
    method: 'POST',
    headers: { ...adminHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'integration-editor', password: 'Test-Only-Editor-Password-2026!', role: 'editor' })
  });
  assert.equal(created.status, 200);
  const user = await created.json();

  const users = await (await fetch(`${origin}/api/admin/users`, { headers: adminHeaders() })).json();
  assert.ok(users.some((item) => item.id === user.id));

  const deleted = await fetch(`${origin}/api/admin/users/${encodeURIComponent(user.id)}`, {
    method: 'DELETE',
    headers: adminHeaders()
  });
  assert.equal(deleted.status, 200);
});

test('admin can create a viewer who can read admin data but cannot make changes', async () => {
  const created = await fetch(`${origin}/api/admin/users`, {
    method: 'POST',
    headers: { ...adminHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'integration-viewer', password: 'Test-Only-Viewer-Password-2026!', role: 'viewer' })
  });
  assert.equal(created.status, 200);
  const viewer = await created.json();

  const login = await fetch(`${origin}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'integration-viewer', password: 'Test-Only-Viewer-Password-2026!' })
  });
  assert.equal(login.status, 200);
  const { token } = await login.json();
  const viewerHeaders = { Authorization: `Bearer ${token}` };

  for (const endpoint of [
    '/api/admin/content/draft',
    '/api/admin/revisions',
    '/api/admin/backup',
    '/api/admin/media',
    '/api/admin/inquiries',
    '/api/admin/reviews',
    '/api/admin/bookings',
    '/api/admin/users'
  ]) {
    const response = await fetch(`${origin}${endpoint}`, { headers: viewerHeaders });
    assert.equal(response.status, 200, `${endpoint} should be visible to viewers`);
  }

  const viewerUsersResponse = await fetch(`${origin}/api/admin/users`, { headers: viewerHeaders });
  const visibleUsers = await viewerUsersResponse.json();
  assert.ok(visibleUsers.some((item) => item.id === viewer.id));
  assert.ok(visibleUsers.every((item) => !('password' in item)), 'viewer account list must not expose password fields');

  const deniedWrites = [
    { path: '/api/admin/content/draft', method: 'POST', body: { data: {} } },
    { path: '/api/admin/content/publish', method: 'POST', body: { data: {} } },
    { path: '/api/admin/account/password', method: 'POST', body: { currentPassword: 'anything', newPassword: 'Test-Only-Next-Password-2026!' } },
    { path: '/api/admin/restore-backup', method: 'POST', body: { backup: { published: {} } } },
    { path: '/api/admin/inquiries/example/note', method: 'PATCH', body: { admin_note: 'blocked' } },
    { path: '/api/admin/inquiries/example/notes', method: 'POST', body: { text: 'blocked' } },
    { path: '/api/admin/inquiries/example', method: 'DELETE' },
    { path: '/api/admin/inquiries/example/notes/example-note', method: 'DELETE' },
    { path: '/api/admin/reviews/example', method: 'DELETE' },
    { path: '/api/admin/media/example', method: 'DELETE' },
    { path: '/api/admin/users', method: 'POST', body: { username: 'viewer-created-user', password: 'Test-Only-Viewer-Password-2026!', role: 'editor' } },
    { path: `/api/admin/users/${encodeURIComponent(viewer.id)}`, method: 'DELETE' }
  ];

  for (const request of deniedWrites) {
    const response = await fetch(`${origin}${request.path}`, {
      method: request.method,
      headers: {
        ...viewerHeaders,
        ...(request.body ? { 'Content-Type': 'application/json' } : {})
      },
      ...(request.body ? { body: JSON.stringify(request.body) } : {})
    });
    assert.equal(response.status, 403, `${request.method} ${request.path} should be forbidden to viewers`);
  }

  const deniedUpload = await fetch(`${origin}/api/admin/media/upload`, {
    method: 'POST',
    headers: viewerHeaders
  });
  assert.equal(deniedUpload.status, 403);

  const deleted = await fetch(`${origin}/api/admin/users/${encodeURIComponent(viewer.id)}`, {
    method: 'DELETE',
    headers: adminHeaders()
  });
  assert.equal(deleted.status, 200);
});

test('super administrator account cannot be deleted or edited', async () => {
  const superAdmin = (await (await fetch(`${origin}/api/admin/users`, { headers: adminHeaders() })).json())
    .find((item) => item.username === 'admin');
  assert.ok(superAdmin);

  const created = await fetch(`${origin}/api/admin/users`, {
    method: 'POST',
    headers: { ...adminHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'protection-checker', password: 'Test-Only-Checker-Password-2026!', role: 'editor' })
  });
  assert.equal(created.status, 200);
  const checker = await created.json();
  const checkerLogin = await fetch(`${origin}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'protection-checker', password: 'Test-Only-Checker-Password-2026!' })
  });
  const checkerToken = (await checkerLogin.json()).token;

  const deniedList = await fetch(`${origin}/api/admin/users`, { headers: { Authorization: `Bearer ${checkerToken}` } });
  assert.equal(deniedList.status, 403);
  const deniedEscalation = await fetch(`${origin}/api/admin/users`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${checkerToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'editor-made-admin', password: 'Test-Only-Escalated-Password-2026!', role: 'admin' })
  });
  assert.equal(deniedEscalation.status, 403);
  const deniedCredentialsCheck = await fetch(`${origin}/api/admin/payments/verify-credentials`, { headers: { Authorization: `Bearer ${checkerToken}` } });
  assert.equal(deniedCredentialsCheck.status, 403);

  const deletion = await fetch(`${origin}/api/admin/users/${encodeURIComponent(superAdmin.id)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${checkerToken}` }
  });
  assert.equal(deletion.status, 403);

  const edit = await fetch(`${origin}/api/admin/account/password`, {
    method: 'POST',
    headers: { ...adminHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ currentPassword: process.env.ADMIN_PASSWORD, newPassword: 'Test-Only-Blocked-Password-2026!' })
  });
  assert.equal(edit.status, 403);
  assert.ok((await (await fetch(`${origin}/api/admin/users`, { headers: adminHeaders() })).json()).some((item) => item.id === superAdmin.id));

  const cleanup = await fetch(`${origin}/api/admin/users/${encodeURIComponent(checker.id)}`, {
    method: 'DELETE',
    headers: adminHeaders()
  });
  assert.equal(cleanup.status, 200);
});

test('admin password changes revoke prior sessions and issue a replacement', async () => {
  const created = await fetch(`${origin}/api/admin/users`, {
    method: 'POST',
    headers: { ...adminHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'password-editor', password: 'Test-Only-Editor-Password-2026!', role: 'editor' })
  });
  assert.equal(created.status, 200);

  const login = await fetch(`${origin}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'password-editor', password: 'Test-Only-Editor-Password-2026!' })
  });
  assert.equal(login.status, 200);
  const editorToken = (await login.json()).token;
  const changed = await fetch(`${origin}/api/admin/account/password`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${editorToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      currentPassword: 'Test-Only-Editor-Password-2026!',
      newPassword: 'Test-Only-New-Admin-Password-2026!'
    })
  });
  assert.equal(changed.status, 200);
  const { token: replacementToken } = await changed.json();

  const oldSession = await fetch(`${origin}/api/admin/content/draft`, { headers: { Authorization: `Bearer ${editorToken}` } });
  assert.equal(oldSession.status, 401);

  const newSession = await fetch(`${origin}/api/admin/content/draft`, { headers: { Authorization: `Bearer ${replacementToken}` } });
  assert.equal(newSession.status, 200);

  const newLogin = await fetch(`${origin}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'password-editor', password: 'Test-Only-New-Admin-Password-2026!' })
  });
  assert.equal(newLogin.status, 200);
});

test('published site discounts are applied consistently to cart and checkout totals', async () => {
  const published = await (await fetch(`${origin}/api/content/published`)).json();
  const stay = published.homestays.find((item) => item.rooms?.length);
  assert.ok(stay);
  const room = stay.rooms[0];
  published.discount = { enabled: true, percent: 20 };

  const publish = await fetch(`${origin}/api/admin/content/publish`, {
    method: 'POST',
    headers: { ...adminHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ data: published, note: 'discount checkout integration test' })
  });
  assert.equal(publish.status, 200);

  const signup = await fetch(`${origin}/api/user/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Discount Checkout Guest',
      email: `discount-checkout-${Date.now()}@example.test`,
      password: 'Test-Only-Discount-Password-2026!'
    })
  });
  assert.equal(signup.status, 200);
  const { token } = await signup.json();
  const userHeaders = { Authorization: `Bearer ${token}` };

  const checkIn = '2027-01-03';
  const checkOut = '2027-01-05';
  const childAges = [4];
  const baseTotal = room.price * 2 * (2 + 0.5);
  const expectedTotal = Math.round(baseTotal * 0.8 * 100) / 100;
  const directOrder = await fetch(`${origin}/api/bookings/create-order`, {
    method: 'POST',
    headers: { ...userHeaders, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      staySlug: stay.slug,
      roomName: room.name,
      checkIn,
      checkOut,
      guests: 3,
      adults: 2,
      childAges,
      fromCart: false
    })
  });
  assert.equal(directOrder.status, 200);
  const directOrderData = await directOrder.json();
  assert.equal(directOrderData.displayAmount, expectedTotal);
  assert.equal(directOrderData.amount, Math.round(expectedTotal * 100));

  const cartAdd = await fetch(`${origin}/api/cart`, {
    method: 'POST',
    headers: { ...userHeaders, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      staySlug: stay.slug,
      roomName: room.name,
      checkIn,
      checkOut,
      guests: 3,
      adults: 2,
      childAges
    })
  });
  assert.equal(cartAdd.status, 200);
  assert.equal((await cartAdd.json()).item.total_price, expectedTotal);

  const cartOrder = await fetch(`${origin}/api/bookings/create-order`, {
    method: 'POST',
    headers: { ...userHeaders, 'Content-Type': 'application/json' },
    body: JSON.stringify({ fromCart: true })
  });
  assert.equal(cartOrder.status, 200);
  assert.equal((await cartOrder.json()).displayAmount, expectedTotal);
});
