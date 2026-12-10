import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';

const port = process.env.PORT || 4173;
const root = new URL('./public/', import.meta.url);
const contentTypes = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.txt': 'text/plain',
};

createServer(async (request, response) => {
  const path = request.url?.split('?')[0] === '/' ? '/index.html' : request.url?.split('?')[0];
  const contentType = contentTypes[extname(path ?? '')];
  if (!path || !contentType || !/^\/(vendor\/)?[\w.-]+$/.test(path)) {
    response.writeHead(404).end('Not found');
    return;
  }
  try {
    const data = await readFile(new URL(path.slice(1), root));
    response.writeHead(200, { 'Content-Type': contentType + '; charset=utf-8' }).end(data);
  } catch {
    response.writeHead(404).end('Not found');
  }
}).listen(Number(port), '127.0.0.1', () => {
  console.log('SF Tennis is ready at http://127.0.0.1:' + port);
});
