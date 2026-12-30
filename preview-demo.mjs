import { createServer } from "node:http";
import {readdirSync,readFileSync} from "node:fs";
const root = new URL("./dist-demo/",import.meta.url)
const headers = Object.fromEntries(readFileSync(new URL("_headers",root),"utf8").trim().split(/\r?\n/).slice(1).map(l=>{const i=l.indexOf(":");return [l.slice(0,i).trim(),l.slice(i+1).trim()]}))
const mime={html:"text/html",js:"text/javascript",css:"text/css",svg:"image/svg+xml",woff2:"font/woff2",txt:"text/plain"}
const files=new Map(["index.html","credits.txt",...readdirSync(new URL("assets/",root)).map(n=>"assets/"+n)].map(n=>["/"+n,{data:readFileSync(new URL(n,root)),type:mime[n.split(".").pop()]}]))
createServer((req,res)=>{
const path=req.url.split("?")[0]
const file=files.get(path==="/"?"/index.html":path)
if(!file){res.writeHead(404);res.end();return}
res.writeHead(200,{...headers,"Content-Type":file.type,"Cache-Control":"no-store"});res.end(file.data)
}).listen(4195,"127.0.0.1")
