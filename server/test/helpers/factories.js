import bcrypt from 'bcryptjs';
import User from '../../src/models/User.js';
import Monitor from '../../src/models/Monitor.js';
import Incident from '../../src/models/Incident.js';
import CheckResult from '../../src/models/CheckResult.js';
import { signToken } from '../../src/middleware/auth.js';

export const TEST_PASSWORD = 'password123';
export const UNKNOWN_ID = '507f1f77bcf86cd799439011'; // valid ObjectId shape, never seeded

const FIXED_USERS = {
  admin: { name: 'Ada Admin', email: 'admin@servicepulse.test' },
  admin2: { name: 'Second Admin', email: 'admin2@servicepulse.test' },
  tech: { name: 'Tess Tech', email: 'tech@servicepulse.test' },
  tech2: { name: 'Theo Tech', email: 'tech2@servicepulse.test' },
};

// Cache one low-cost hash: insertMany bypasses the model's cost-12 pre-save
// hook, keeping seeding fast while comparePassword still runs for real.
let hashPromise;
const testPasswordHash = () => (hashPromise ??= bcrypt.hash(TEST_PASSWORD, 4));

let userSeq = 0;
export async function makeUser(overrides = {}) {
  userSeq += 1;
  const [user] = await User.insertMany([{
    name: overrides.name ?? `User ${userSeq}`,
    email: overrides.email ?? `user${userSeq}@servicepulse.test`,
    role: overrides.role ?? 'technical',
    isActive: overrides.isActive ?? true,
    password: await testPasswordHash(),
  }]);
  return user;
}

export async function seedKnownUsers() {
  const password = await testPasswordHash();
  const [admin, admin2, tech, tech2] = await User.insertMany([
    { ...FIXED_USERS.admin, role: 'admin', isActive: true, password },
    { ...FIXED_USERS.admin2, role: 'admin', isActive: true, password },
    { ...FIXED_USERS.tech, role: 'technical', isActive: true, password },
    { ...FIXED_USERS.tech2, role: 'technical', isActive: true, password },
  ]);
  return { admin, admin2, tech, tech2 };
}

export async function makeMonitor(overrides = {}) {
  if (!overrides.createdBy) throw new Error('makeMonitor requires createdBy (a user _id)');
  return Monitor.create({
    name: overrides.name ?? 'API Service',
    url: overrides.url ?? 'https://example.com',
    intervalMs: overrides.intervalMs ?? 60000,
    active: overrides.active ?? true,
    status: overrides.status ?? 'UNKNOWN',
    createdBy: overrides.createdBy,
  });
}

export async function makeIncident(overrides = {}) {
  if (!overrides.monitor) throw new Error('makeIncident requires monitor (a monitor _id)');
  return Incident.create({
    monitor: overrides.monitor,
    title: overrides.title ?? 'Service is down',
    description: overrides.description ?? '',
    severity: overrides.severity ?? 'High',
    status: overrides.status ?? 'Open',
    source: overrides.source ?? 'auto',
    assignedTo: overrides.assignedTo ?? null,
    openedAt: overrides.openedAt ?? new Date(),
    notes: overrides.notes ?? [],
  });
}

export async function makeCheckResult(overrides = {}) {
  if (!overrides.monitor) throw new Error('makeCheckResult requires monitor (a monitor _id)');
  return CheckResult.create({
    monitor: overrides.monitor,
    status: overrides.status ?? 'UP',
    httpStatus: overrides.httpStatus ?? 200,
    // Explicit-undefined aware: DOWN checks keep responseTimeMs null unless overridden.
    responseTimeMs:
      overrides.responseTimeMs !== undefined ? overrides.responseTimeMs : overrides.status === 'DOWN' ? null : 120,
    error: overrides.error ?? null,
    checkedAt: overrides.checkedAt ?? new Date(),
  });
}

/** Authorization header value for a user document. */
export const authHeader = (user) => ({ Authorization: `Bearer ${signToken(user._id)}` });
