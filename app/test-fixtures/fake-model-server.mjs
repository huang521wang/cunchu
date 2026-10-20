// 测试用假模型服务：按端口回不同答案，用来验证"模型管家"自动切换到底把请求交给了谁
// 用法：node fake-model-server.mjs <port>
// - /v1/models → 在线
// - /v1/chat/completions：按请求体里的 stream 字段回 SSE 或普通 JSON（兼容流式/一次性两种入口）
import http from 'node:http';

const port = Number(process.argv[2] || '8080');
// 按端口末位认身份（测试里模型端口可能整体偏移，如 9080-9083）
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
