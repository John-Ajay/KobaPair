import test from "node:test";
import assert from "node:assert/strict";
import {finish} from "./netlify/functions/pilot.mjs";
for(const location of ["/#account","/#google-error"])test(location,async()=>{
 const r=finish("/oauth",302,new Headers({location,"Set-Cookie":"session=fixture; HttpOnly"}));
 assert.equal(r.status,200);assert(!r.headers.has("location"));assert.equal(r.headers.get("cache-control"),"no-store");
 assert.equal(r.headers.get("referrer-policy"),"no-referrer");
 assert.match(r.headers.get("set-cookie"),/HttpOnly/);
 assert.ok((await r.text()).includes("0;url="+location+'"'));
});
test("reject unexpected destination",()=>assert.throws(()=>finish("/oauth",302,new Headers({location:"https://example.com"}))));
test("preserve provider redirect",()=>assert.equal(finish("/google",302,new Headers({location:"https://accounts.google.com"})).status,302));
