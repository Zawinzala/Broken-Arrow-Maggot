import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { handleRequest } from './worker.mjs';

const port = Number(process.env.MAGGOT_PORT ?? 8788);
const origin = `http://127.0.0.1:${port}`;
const contentTypes = new Map([
    ['index.html', 'text/html; charset=utf-8'], ['batch.html', 'text/html; charset=utf-8'],
    ['api-config.js', 'application/javascript; charset=utf-8'], ['maggot.mjs', 'application/javascript; charset=utf-8'],
    ['messages.mjs', 'application/javascript; charset=utf-8'], ['units.json', 'application/json; charset=utf-8']
]);

createServer(async (req, res) => {
    try {
        const url = new URL(req.url, origin);
        if (url.pathname.startsWith('/api/')) {
            const response = await handleRequest(new Request(url, { method: req.method, headers: req.headers }));
            res.writeHead(response.status, Object.fromEntries(response.headers));
            if (response.body) Readable.fromWeb(response.body).pipe(res);
            else res.end();
            return;
        }
        const filename = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
        if (!contentTypes.has(filename)) {
            res.writeHead(404).end('Not found');
            return;
        }
        const body = filename === 'api-config.js' ? "globalThis.MAGGOT_API_BASE = '';" :
            await readFile(new URL(filename, import.meta.url));
        res.writeHead(200, { 'Content-Type': contentTypes.get(filename) }).end(body);
    } catch {
        res.writeHead(500).end('Local preview failed');
    }
}).listen(port, '127.0.0.1', () => console.log(`Broken Arrow Maggot · ${origin}/`));
