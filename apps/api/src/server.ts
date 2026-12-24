import { createApp } from './app';
import { config } from './lib/config';
import { prisma } from './lib/prisma';

const app = createApp();

const server = app.listen(config.PORT, () => {
  console.log(`Stop-loss API listening on http://localhost:${config.PORT}`);
});

async function shutdown() {
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
