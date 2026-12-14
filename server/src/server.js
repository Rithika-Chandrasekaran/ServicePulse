import { createServer } from 'http';
import { config, validateEnv } from './config/env.js';
import { connectDB } from './config/db.js';
import app from './app.js';
import { startMonitoringJobs, stopMonitoringJobs } from './jobs/monitoringJob.js';
import dns from 'node:dns';

dns.setServers(['8.8.8.8', '8.8.4.4']);

const startServer = async () => {
  try {
    validateEnv();
    await connectDB(process.env.MONGODB_URI || config.mongoURI);
    console.log('Database connection established');

    const server = createServer(app);

    server.listen(config.port, () => {
      console.log(
        `ServicePulse API running on port ${config.port} (env: ${config.env})`
      );

      // Start monitoring jobs after DB is connected
      startMonitoringJobs().catch((err) => {
        console.error('Failed to start monitoring jobs:', err);
      });
    });

    server.on('error', (error) => {
      console.error('Server error:', error);
      if (error.code === 'EADDRINUSE') {
        console.error(`Port ${config.port} is already in use.`);
      }
    });

    // Graceful shutdown
    const shutdown = (signal) => {
      console.log(`${signal} received. Shutting down gracefully...`);
      stopMonitoringJobs();
      server.close(() => {
        console.log('HTTP server closed.');
        process.exit(0);
      });
      setTimeout(() => process.exit(1), 10000);
    };

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));

    return server;
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
};

startServer().catch((err) => {
  console.error('Unhandled error during startup:', err);
  process.exit(1);
});
