const http = require('http');

// #21: supertest's request(app) listens on every address (::) but sends its request to
// 127.0.0.1. On a machine where another program already holds 127.0.0.1:<port> (an editor, a
// local agent, a device helper…), the system can still give that port to the test's server on
// ::, and the request lands in the other program: a 404, 401, 501 or a hung-up socket, at
// random. Listening on 127.0.0.1 itself, the system only hands out a port that is free there.
// Use: const server = await listenOnLoopback(app); request(server)…; then await close(server).
// loopbackGuard.test.js refuses a test that goes around it.
function listenOnLoopback(app) {
  const server = http.createServer(app);
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.off('error', reject);
      resolve(server);
    });
  });
}

const close = (server) => new Promise((resolve, reject) => {
  server.close((error) => (error ? reject(error) : resolve()));
});

module.exports = { listenOnLoopback, close };
