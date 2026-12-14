import { describe, expect, it } from 'vitest';
import request from 'supertest';
import app from '../src/app.js';
import User from '../src/models/User.js';
import { setupTestDb } from './helpers/testDb.js';
import { TEST_PASSWORD, authHeader, seedKnownUsers } from './helpers/factories.js';

setupTestDb();

describe('POST /api/auth/register', () => {
  it('first registered user becomes admin (bootstrap), whatever role was sent', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ name: 'First User', email: 'first@example.com', password: TEST_PASSWORD, role: 'technical' })
      .expect(201);

    expect(res.body.success).toBe(true);
    expect(res.body.user.role).toBe('admin');
    expect(res.body.token).toBeTruthy();

    const me = await request(app).get('/api/auth/me').set(authHeader({ _id: res.body.user.id })).expect(200);
    expect(me.body.user.email).toBe('first@example.com');
  });

  it('second unauthenticated registration is refused with 403', async () => {
    await request(app)
      .post('/api/auth/register')
      .send({ name: 'First User', email: 'first@example.com', password: TEST_PASSWORD })
      .expect(201);

    const res = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Second User', email: 'second@example.com', password: TEST_PASSWORD })
      .expect(403);
    expect(res.body.success).toBe(false);
  });

  it('an authenticated admin can register another user after bootstrap', async () => {
    const { admin } = await seedKnownUsers();
    const res = await request(app)
      .post('/api/auth/register')
      .set(authHeader(admin))
      .send({ name: 'New Tech', email: 'newtech@example.com', password: TEST_PASSWORD, role: 'technical' })
      .expect(201);
    expect(res.body.user.role).toBe('technical');
  });

  it('rejects duplicate emails and short passwords', async () => {
    await request(app)
      .post('/api/auth/register')
      .send({ name: 'First User', email: 'dup@example.com', password: TEST_PASSWORD })
      .expect(201);

    // Duplicate (admin token lets the request past the bootstrap gate)
    const first = await User.findOne({ email: 'dup@example.com' });
    await request(app)
      .post('/api/auth/register')
      .set(authHeader(first))
      .send({ name: 'Copy Cat', email: 'dup@example.com', password: TEST_PASSWORD })
      .expect(400);

    await request(app)
      .post('/api/auth/register')
      .set(authHeader(first))
      .send({ name: 'Short Pass', email: 'short@example.com', password: '123' })
      .expect(400);
  });
});

describe('POST /api/auth/login', () => {
  it('logs in with correct credentials and never leaks the password hash', async () => {
    await seedKnownUsers();
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@servicepulse.test', password: TEST_PASSWORD })
      .expect(200);

    expect(res.body.token).toBeTruthy();
    expect(res.body.user.role).toBe('admin');
    const serialized = JSON.stringify(res.body);
    expect(serialized).not.toContain('password');
    expect(serialized).not.toContain('$2a$');
  });

  it('rejects a wrong password with the same message as an unknown email', async () => {
    await seedKnownUsers();
    const wrongPass = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@servicepulse.test', password: 'wrong-password' })
      .expect(401);
    const unknown = await request(app)
      .post('/api/auth/login')
      .send({ email: 'nobody@example.com', password: TEST_PASSWORD })
      .expect(401);
    expect(wrongPass.body.message).toBe(unknown.body.message);
  });

  it('rejects deactivated accounts and missing fields', async () => {
    await seedKnownUsers();
    await User.updateOne({ email: 'tech@servicepulse.test' }, { isActive: false });

    await request(app)
      .post('/api/auth/login')
      .send({ email: 'tech@servicepulse.test', password: TEST_PASSWORD })
      .expect(401);
    await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@servicepulse.test' })
      .expect(400);
  });
});

describe('PATCH /api/users/:id password handling', () => {
  it('stores a bcrypt hash (never plaintext) when an admin resets a password', async () => {
    const { admin, tech } = await seedKnownUsers();

    await request(app)
      .patch(`/api/users/${tech._id}`)
      .set(authHeader(admin))
      .send({ password: 'brand-new-password' })
      .expect(200);

    const stored = await User.findById(tech._id).select('+password');
    expect(stored.password).toMatch(/^\$2[aby]\$/);
    expect(stored.password).not.toBe('brand-new-password');

    // And the new password actually works
    await request(app)
      .post('/api/auth/login')
      .send({ email: 'tech@servicepulse.test', password: 'brand-new-password' })
      .expect(200);
  });
});
