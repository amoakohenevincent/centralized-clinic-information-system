import 'dotenv/config';
import path from 'path';
import fs from 'fs';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { env } from './server/src/config/env';
import { prisma } from './server/src/config/prisma';
import { createApp } from './server/src/app';
import { seedDatabase } from './prisma/seed';

async function ensureDatabaseSchema() {
  const existing = await prisma.$queryRawUnsafe<Array<{ name: string }>>(
    `SELECT name FROM sqlite_master WHERE type='table' AND name='User'`
  );
  if (existing.length > 0) {
    return;
  }

  const migrationsDir = path.resolve(process.cwd(), 'prisma/migrations');
  if (!fs.existsSync(migrationsDir)) {
    throw new Error('Missing prisma/migrations directory; cannot initialize database schema.');
  }

  const migrationFolders = fs
    .readdirSync(migrationsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

  for (const folder of migrationFolders) {
    const sqlPath = path.join(migrationsDir, folder, 'migration.sql');
    if (!fs.existsSync(sqlPath)) continue;
    const rawSql = fs.readFileSync(sqlPath, 'utf8');
    const statements = rawSql
      .split(/;\s*(?:\r?\n|$)/)
      .map((stmt) =>
        stmt
          .split('\n')
          .filter((line) => !line.trim().startsWith('--'))
          .join('\n')
          .trim()
      )
      .filter(Boolean);

    for (const stmt of statements) {
      const idempotentStmt = stmt
        .replace(/^CREATE TABLE "/i, 'CREATE TABLE IF NOT EXISTS "')
        .replace(/^CREATE UNIQUE INDEX "/i, 'CREATE UNIQUE INDEX IF NOT EXISTS "')
        .replace(/^CREATE INDEX "/i, 'CREATE INDEX IF NOT EXISTS "');
      await prisma.$executeRawUnsafe(idempotentStmt);
    }
  }
}

async function tuneSqlitePerformance() {
  try {
    await prisma.$queryRawUnsafe('PRAGMA journal_mode = WAL;');
    await prisma.$executeRawUnsafe('PRAGMA synchronous = NORMAL;');
    await prisma.$executeRawUnsafe('PRAGMA temp_store = MEMORY;');
    await prisma.$queryRawUnsafe('PRAGMA busy_timeout = 5000;');
    await prisma.$executeRawUnsafe('PRAGMA cache_size = -16000;');
  } catch (err) {
    console.warn('SQLite performance pragma tuning skipped:', err);
  }
}

async function startServer() {
  // Ensure SQLite schema tables exist on fresh container boot before seeding
  await ensureDatabaseSchema();
  await tuneSqlitePerformance();

  // Ensure SQLite database is populated with initial demonstration records on fresh boot
  await seedDatabase(prisma);

  const app = createApp();

  if (env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distPath)) {
      app.use(
        '/assets',
        express.static(path.join(distPath, 'assets'), {
          maxAge: '1y',
          immutable: true,
        })
      );
      app.use(
        '/src/assets',
        express.static(path.join(distPath, 'src/assets'), {
          maxAge: '1d',
        })
      );
      app.use(
        express.static(distPath, {
          maxAge: '1h',
          index: false,
        })
      );
      app.get('*', (_req, res) => {
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(env.PORT, '0.0.0.0', () => {
    console.log(`CCIS server running on http://0.0.0.0:${env.PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start CCIS server:', err);
  process.exit(1);
});
