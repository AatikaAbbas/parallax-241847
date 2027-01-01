// Small local stand-in for NGINX: round robin over two replicas, skips a dead one
const http = require("node:http");
const ports = (process.env.UPSTREAMS || "3101,3102").split(",").map(Number);
let turn = 0;
http
  .createServer((req, res) => {
    const chunks = [];
    req.on("data", (d) => chunks.push(d));
    req.on("end", () => {
      const first = turn++;
      const send = (attempt) => {
        // a retry must go to the other replica, whatever other requests are doing
        const port = ports[(first + attempt - 1) % ports.length];
        const up = http.request(
          { port, path: req.url, method: req.method, headers: req.headers },
          (r) => {
            res.writeHead(r.statusCode, {
              ...r.headers,
              "x-replica": String(port),
            });
            r.pipe(res);
          },
        );
        up.on("error", (e) => {
          // retry only when the request never reached a replica
          if (e.code === "ECONNREFUSED" && attempt < ports.length)
            return send(attempt + 1);
          res.writeHead(502, { "content-type": "application/json" });
          res.end('{"message":"upstream lost"}');
        });
        up.end(Buffer.concat(chunks));
      };
      send(1);
    });
  })
  .listen(Number(process.env.PORT || 8080));
