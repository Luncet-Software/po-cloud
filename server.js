import { createServer } from "node:http";
import { handleNodeRequest } from "./node-adapter.js";

const port = Number(process.env.PORT || 3000);
const server = createServer(handleNodeRequest);

server.listen(port, "0.0.0.0", () => {
  console.log(`CloudMoon InPlay is running at http://localhost:${port}`);
});
