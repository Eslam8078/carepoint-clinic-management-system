// Vercel serverless entry: runs the compiled Express app (npm run build -> dist/).
let ready;
async function init() {
  const { connectDatabase } = await import('../dist/config/database.js');
  const { ensureIndexes } = await import('../dist/config/indexes.js');
  await connectDatabase();
  await ensureIndexes();
  const { ensurePlatformAdmin } = await import('../dist/bootstrap.js');
  console.info('Platform admin:', await ensurePlatformAdmin());
}
export default async function handler(req, res) {
  try {
    ready ??= init();
    await ready;
  } catch (error) {
    ready = undefined;
    console.error('Startup failed', error);
    res.statusCode = 503;
    res.setHeader('Content-Type', 'application/json');
    return res.end(JSON.stringify({ error: { message: 'Service unavailable', code: String(error?.name) + ': ' + String(error?.message).replace(/mongodb(\+srv)?:\/\/[^ ]+/g, '[uri]').slice(0, 200) } }));
  }
  const { app } = await import('../dist/app.js');
  return app(req, res);
}
