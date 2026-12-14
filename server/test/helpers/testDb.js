import { afterAll, afterEach, beforeAll } from 'vitest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { stopMonitoringJobs } from '../../src/jobs/monitoringJob.js';

let mongoServer;

export async function clearDatabase() {
  const { collections } = mongoose.connection;
  await Promise.all(Object.values(collections).map((c) => c.deleteMany({})));
}

/** Wire in-memory Mongo + per-test collection wipe + cron cleanup. */
export function setupTestDb() {
  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri('servicepulse_test'));
  });

  afterEach(async () => {
    stopMonitoringJobs(); // cron tasks scheduled by monitor CRUD must not outlive a test
    await clearDatabase();
  });

  afterAll(async () => {
    stopMonitoringJobs();
    await mongoose.disconnect();
    if (mongoServer) await mongoServer.stop();
  });
}
