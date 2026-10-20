// 带启动计数的假模型服务：每被拉起一次就在 FAKE_MODEL_LOG 记一行
// 用途：验证"并发启动同一个模型只 spawn 一个进程"
import fs from 'node:fs';
import http from 'node:http';

const port = Number(process.argv[2] || '8080');
if (process.env.FAKE_MODEL_LOG) {
  fs.appendFileSync(process.env.FAKE_MODEL_LOG, 'spawn\n');
}
const NAME = { 0: 'ANSWER-R1', 1: 'ANSWER-QWEN', 2: 'ANSWER-CODER', 3: 'ANSWER-VISION' }[port % 10] || 'ANSWER';

const server = http.createServer((req, res) => {
  if (req.url === '/v1/models' || req.url === '/models') {
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ data: [{ id: NAME }] }));
    return;
  }
  if (req.url === '/v1/chat/completions' || req.url === '/chat/completions') {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      let stream = false;
      try {
        stream = JSON.parse(body || '{}').stream === true;
      } catch {
        // 没 body 就当非流式
      }
      if (stream) {
        res.setHeader('Content-Type', 'text/event-stream');
        res.write(`data: {"choices":[{"delta":{"content":"${NAME}"}}]}\n\n`);
        res.write('data: [DONE]\n\n');
      } else {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: NAME } }] }));
      }
      res.end();
    });
    return;
  }
  res.statusCode = 404;
  res.end();
});
server.listen(port, '127.0.0.1');
