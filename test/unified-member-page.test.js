import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const html=readFileSync(new URL("../public/members.html",import.meta.url),"utf8");
const server=readFileSync(new URL("../server.js",import.meta.url),"utf8");
test("the root and old member bookmarks lead to one authenticated member UI",()=>{
 assert.match(server,/app\.get\("\/",/);
 assert.match(server,/memberIndex = path\.join\(__dirname,"public","members\.html"\)/);
 assert.match(server,/app\.get\(\["\/index\.html","\/members\.html"\]/);
 assert.match(server,/req\.query\.admin==="1"\?"\/\?admin=1":"\/"/);
 assert.ok(!server.includes("market-main.js"));
});
test("one member navigation, settings form, chart and history section",()=>{
 const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
 assert.equal(ids.length,new Set(ids).size);
 assert.equal((html.match(/<nav /g)||[]).length,1);
 for(const id of ["copyCenter","chartDesk","settings","radar","tradeLog"]){
  assert.ok(ids.includes(id));assert.ok(html.includes('href="#'+id+'"'));
 }
 assert.equal((html.match(/<iframe /g)||[]).length,1);
 assert.match(html,/<section id="dashboard" hidden>/);
 assert.ok(!html.includes('href="/#copyCenter"'));
 assert.equal((html.match(/<h2>سجل صفقاتي<\/h2>/g)||[]).length,1);
});

test("the unified page includes the team's visual identity without duplicating the navigation",()=>{
 assert.equal((html.match(/class="team-emblem"/g)||[]).length,1);
 assert.match(html,/<img[^>]*src="\/bt5ab-team\.webp"[^>]*alt="شعار فريق BT5AB"/);
 const emblem=readFileSync(new URL("../public/bt5ab-team.webp",import.meta.url));
 assert.equal(emblem.toString("ascii",0,4),"RIFF");
 assert.equal(emblem.toString("ascii",8,12),"WEBP");
 assert.ok(emblem.length<100000);
});

test("gold theme keeps animated market decoration separate from real data and exposes one support link",()=>{
 const css=readFileSync(new URL("../public/bt5ab-gold.css",import.meta.url),"utf8");
 assert.match(html,/<link rel="stylesheet" href="\/bt5ab-gold\.css\?v=1"/);
 assert.match(html,/<div class="market-decoration" aria-hidden="true">/);
 assert.equal((html.match(/https:\/\/t\.me\/Abed119870/g)||[]).length,1);
 assert.match(html,/<bdi dir="ltr">@Abed119870<\/bdi>/);
 assert.match(css,/@keyframes candle-breathe/);
 assert.match(css,/@media\(prefers-reduced-motion:reduce\)/);
 assert.match(css,/button\.primary\s*\{/);
 assert.match(css,/button\.danger\s*\{/);
});
