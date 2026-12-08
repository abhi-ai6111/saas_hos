import 'dotenv/config';
import { createStandaloneBackendApp, ensureBackendReady } from './app.js';

const PORT = Number(process.env.PORT || 5000);

async function bootstrap() {
  await ensureBackendReady();
  const app = createStandaloneBackendApp();

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[MedOS Backend] Modular Monolith listening on http://localhost:${PORT}/api/v1`);
  });
}

bootstrap().catch((err) => {
  console.error('[MedOS Backend] Failed to boot server:', err);
  process.exit(1);
});
