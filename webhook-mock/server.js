// Test webhook: prints what it receives and answers with RESPONSE_STATUS (0 = never).
const { createServer } = require('node:http');

const status = Number(process.env.RESPONSE_STATUS ?? 200);

createServer(async (req, res) => {
  let body = '';
  for await (const chunk of req) body += chunk;

  console.log(
    JSON.stringify({
      attempt: req.headers['x-attempt'],
      signature: req.headers['x-signature'],
      timestamp: req.headers['x-timestamp'],
      body,
      answered: status || 'nothing',
    }),
  );
  if (status) res.writeHead(status).end();
}).listen(4000, () => console.log('Webhook mock listening on port 4000'));
