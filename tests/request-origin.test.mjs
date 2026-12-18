import assert from "node:assert/strict";
import test, { after } from "node:test";
import { loadModules } from "./playground/load.mjs";

const { modules, cleanup } = await loadModules(["app/api/request-origin.ts"]);
after(cleanup);
const { isSameOriginRequest } = modules["app/api/request-origin.ts"];

const request = (url, headers) => new Request(url, { method: "POST", headers });

test("acepta peticiones sin Origin o del mismo origen", () => {
  assert.equal(isSameOriginRequest(request("https://lab.example/api/x", {})), true);
  assert.equal(isSameOriginRequest(request("https://lab.example/api/x", { origin: "https://lab.example" })), true);
});

test("acepta el origen del Host cuando el servidor reescribe request.url (next dev en 127.0.0.1)", () => {
  assert.equal(isSameOriginRequest(request("http://localhost:4100/api/x", { origin: "http://127.0.0.1:4100", host: "127.0.0.1:4100" })), true);
});

test("rechaza orígenes ajenos aunque el Host sea el nuestro", () => {
  assert.equal(isSameOriginRequest(request("https://lab.example/api/x", { origin: "https://evil.example", host: "lab.example" })), false);
  assert.equal(isSameOriginRequest(request("http://localhost:4100/api/x", { origin: "http://127.0.0.1:4100", host: "evil.example" })), false);
  assert.equal(isSameOriginRequest(request("https://lab.example/api/x", { origin: "http://lab.example", host: "lab.example" })), false, "no rebaja el protocolo");
  assert.equal(isSameOriginRequest(request("https://lab.example/api/x", { origin: "null" })), false);
});
