// LORD narrow-stack demo API — tiny HTTP service with /health and /metrics.
import { createServer } from 'node:http';

const PORT = Number(process.env.PORT ?? 8080);
const VERSION = process.env.APP_VERSION ?? 'dev';
let requests = 0;

const server = createServer((req, res) => {
  requests += 1;
  if (req.url === '/health') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok', version: VERSION, uptime: process.uptime() }));
    return;
  }
  if (req.url === '/metrics') {
    res.writeHead(200, { 'content-type': 'text/plain; version=0.0.4' });
    res.end(`# HELP lord_api_requests_total Total HTTP requests\n# TYPE lord_api_requests_total counter\nlord_api_requests_total ${requests}\n`);
    return;
  }
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ service: 'lord-api', version: VERSION, requests }));
});

server.listen(PORT, () => {
  console.log(`lord-api listening on :${PORT} (version ${VERSION})`);
});
