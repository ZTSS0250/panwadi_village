// A small local file server, and a private headless Chrome controlled over its debugging port.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const Chrome = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const Types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp' };

/** Serves folders on localhost: { '/url/': 'folder/' }. Posts to /save/<name> are written to `saveTo`. */
export async function serve(folders, saveTo) {
  const server = http.createServer((request, response) => {
    const url = decodeURIComponent(request.url.split('?')[0]);
    if (request.method === 'POST' && saveTo) {
      const parts = [];
      request.on('data', part => parts.push(part)).on('end', () => {
        fs.writeFileSync(path.join(saveTo, path.basename(url)), Buffer.concat(parts));
        response.end();
      });
      return;
    }

    const root = Object.keys(folders).find(prefix => url.startsWith(prefix));
    const file = root && path.join(folders[root], url.slice(root.length) || 'index.html');
    fs.readFile(file || '', (error, data) => {
      response.writeHead(error ? 404 : 200, { 'content-type': Types[path.extname(file || '')] || 'application/octet-stream', 'cache-control': 'no-store' });
      response.end(data);
    });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
}

/** Opens Chrome with an empty profile in `profile`. Console messages and page errors go to `log`. */
export async function openChrome(profile, log = console.log, flags = []) {
  fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  const chrome = spawn(Chrome, ['--headless=new', '--mute-audio', '--no-first-run', '--remote-debugging-port=0', '--ignore-gpu-blocklist', `--user-data-dir=${profile}`, ...flags, 'about:blank'], { stdio: 'ignore' });
  const portFile = path.join(profile, 'DevToolsActivePort');
  let port, page;
  for (let i = 0; i < 200 && !page; i++) {
    await new Promise(resolve => setTimeout(resolve, 100));
    if (!port && fs.existsSync(portFile)) port = fs.readFileSync(portFile, 'utf8').split('\n')[0];
    if (port) page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(item => item.type === 'page');
  }

  if (!page) {
    chrome.kill();
    throw new Error('Chrome did not start.');
  }

  const socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = reject;
  });

  const waiting = new Map();
  let lastId = 0;
  socket.onmessage = ({ data }) => {
    const { id, method, params, result, error } = JSON.parse(data);
    if (method === 'Runtime.consoleAPICalled') log(`${params.type}: ${params.args.map(arg => arg.value ?? arg.description).join(' ')}`);
    if (method === 'Runtime.exceptionThrown') log(`page error: ${params.exceptionDetails.exception?.description ?? params.exceptionDetails.text}`);
    const call = waiting.get(id);
    if (!call) return;
    waiting.delete(id);
    if (error) call.reject(new Error(error.message));
    else call.resolve(result);
  };

  const send = (method, params = {}) => new Promise((resolve, reject) => {
    waiting.set(++lastId, { resolve, reject });
    // A page that is reloading never answers.
    setTimeout(() => reject(new Error(`${method}: no answer`)), 60000).unref();
    socket.send(JSON.stringify({ id: lastId, method, params }));
  });
  await send('Runtime.enable');
  await send('Page.enable');

  return {
    send,
    /** Runs an expression in the page and returns its value; waits for promises. */
    async evaluate(expression) {
      const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
      return result.value;
    },
    async picture(file) {
      const { data } = await send('Page.captureScreenshot', { format: file.endsWith('.png') ? 'png' : 'jpeg', ...(file.endsWith('.png') ? {} : { quality: 85 }) });
      fs.writeFileSync(file, Buffer.from(data, 'base64'));
    },
    /** Lets Chrome shut down by itself; a killed Chrome can keep the graphics driver busy for a long time. */
    async close() {
      const gone = new Promise(resolve => chrome.once('exit', resolve));
      send('Browser.close').catch(() => {});
      await Promise.race([gone, new Promise(resolve => setTimeout(resolve, 8000))]);
      chrome.kill();
      try {
        fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      } catch {
        // Windows still holds a file. The next test with this name removes the folder.
      }
    }
  };
}
