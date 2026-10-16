const PING_MS = 25000;
const format = (event, payload) => `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;

/** Conexões "ao vivo" (Server-Sent Events) abertas pelo painel. */
export function createSseHub() {
  const clients = new Set();

  function connect(req, res, firstEvent) {
    res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
    res.flushHeaders();
    res.write(format(...firstEvent));
    clients.add(res);
    const ping = setInterval(() => res.write(': ping\n\n'), PING_MS);
    req.on('close', () => {
      clearInterval(ping);
      clients.delete(res);
    });
  }

  function publish(event, payload) {
    const msg = format(event, payload);
    for (const res of clients) res.write(msg);
  }

  return { connect, publish, size: () => clients.size };
}
