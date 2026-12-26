import {DatabaseSync} from "node:sqlite";
import {setTimeout as sleep} from "node:timers/promises";
import {createBrokerGateway} from "./broker-gateway.js";

const sources = {60:"ggjjuygff",300:"TeleBinary_Q5M"};
export function parsePosts(html,seconds) {
  if(![60,300].includes(seconds))throw Error("unknown timeframe");
  const found=new Map();
  for(const block of html.split('data-post="').slice(1)){
    const id=block.match(/^([A-Za-z0-9_]+)\/(\d+)"/);
    if(!id||id[1]!==sources[seconds])continue;
    const posted=Date.parse(block.match(/datetime="([^"]+)"/)?.[1]);
    const text=block.match(/message_text js-message_text"[^>]*>(.*?)<\/div>/s)?.[1]
      ?.replace(/<[^>]+>|&nbsp;|\uFE0F/g," ").replace(/\s+/g," ").trim();
    if(!text||!Number.isFinite(posted)||/\bResult\b/i.test(text))continue;
    const minute=seconds===60;
    const match=minute?
      text.match(/Ativo *: *([A-Z]{3})\/([A-Z]{3}) *\(OTC\).{0,40}?Direction *: *(CALL|PUT)\b.{0,40}?Time *: *(\d\d:\d\d) *\(-3\).{0,100}?Timeframe *: *M1\b/u):
      text.match(/^(?:🟥|🟩)? *([A-Z]{3})([A-Z]{3})-OTC *🔥 *(\d\d:\d\d) *\[ *🇹🇷 *\] *⏳ *5 Minutes *⏩ *(Call UP|Put DOWN)\b/u);
    if(!match)continue;
    const [hour,min]=match[minute?4:3].split(":").map(Number);
    if(hour>23||min>59)continue;
    const offset=(minute?-3:3)*3600000;
    const day=Math.floor((posted+offset)/86400000)*86400000;
    let entryAt=day+(hour*60+min)*60000-offset;
    if(entryAt<posted)entryAt+=86400000;
    if(entryAt<=posted||entryAt>posted+600000)continue;
    const direction=minute?match[3]:match[4]==="Call UP"?"CALL":"PUT";
    found.set(id[2],{post:id[2],posted,entryAt,durationSeconds:seconds,direction,symbol:match[1]+"/"+match[2]+" OTC"});
  }
  return [...found.values()];
}

export async function readSource(seconds){
  if(![60,300].includes(seconds))throw Error("invalid timeframe");
  const res=await fetch("https://t.me/s/"+sources[seconds],{redirect:"error",cache:"no-store",signal:AbortSignal.timeout(8000)});
  if(!res.ok)throw Error("source HTTP "+res.status);
  const data=await res.text();
  if(data.length>2000000)throw Error("oversized response");
  return parsePosts(data,seconds);
}

export function upcoming(rows,now,selected){
  const valid=rows.filter(r=>r.posted<=now&&now<r.entryAt&&(!selected||selected.includes(r.symbol)));
  valid.sort((a,b)=>a.entryAt-b.entryAt);
  const first=valid[0];
  if(!first||valid.some(r=>r.entryAt===first.entryAt&&(r.symbol!==first.symbol||r.direction!==first.direction)))return null;
  return first;
}

// One durable reservation per demo account, even on process restart or timeout.
export function journal(path){
  const db=new DatabaseSync(path);
  db.exec("PRAGMA busy_timeout=2000; PRAGMA synchronous=FULL; CREATE TABLE IF NOT EXISTS demo_attempt(account TEXT PRIMARY KEY, ticket TEXT UNIQUE, payload TEXT, receipt TEXT)");
  return {
    reserve:o=>db.prepare("INSERT OR IGNORE INTO demo_attempt(account,ticket,payload) VALUES(?,?,?)")
      .run(o.brokerAccountId,o.clientOrderId,JSON.stringify(o)).changes===1,
    record:r=>db.prepare("UPDATE demo_attempt SET receipt=? WHERE ticket=?").run(JSON.stringify(r),r.clientOrderId),
    close:()=>db.close()
  };
}

export async function attempt({signal,plan,gateway,ledger,clock=Date.now,wait=sleep,read=readSource}){
  const now=clock();
  if(!signal||signal.entryAt<=now||signal.posted>now||!plan.selected.includes(signal.symbol))throw Error("no upcoming selection");
  await wait(Math.max(0,signal.entryAt-clock()-12000));
  const latest=upcoming(await read(signal.durationSeconds),clock(),plan.selected);
  if(!latest||!Object.keys(signal).every(k=>signal[k]===latest[k]))throw Error("signal changed or expired");
  await wait(Math.max(0,latest.entryAt-clock()));
  const dispatch=gateway.demoDispatcher(ledger.reserve);
  const receipt=await dispatch({...plan,...latest});
  ledger.record(receipt);
  return receipt;
}

async function main(env){
  const armed=process.argv[2]==="--demo-once";
  if(!armed){
    for(const seconds of [60,300]){
      const rows=await readSource(seconds);
      console.log({seconds,parsed:rows.length,upcoming:!!upcoming(rows,Date.now()),ordersSent:0});
    }
    console.log("Read-only. Executor settings present:",Boolean(env.BT5AB_EXECUTOR_URL&&env.BT5AB_EXECUTOR_TOKEN));
    return;
  }
  const {BT5AB_EXECUTOR_URL:url,BT5AB_EXECUTOR_TOKEN:token,BT5AB_DEMO_DB:path}=env;
  if(!url||!token||!path?.startsWith("/")||env.BT5AB_EXECUTOR_DEMO_BROKERS!=="Quotex")throw Error("missing demo executor or durable database");
  const plan=JSON.parse(env.BT5AB_DEMO_PLAN||"{}");
  if(!Array.isArray(plan.selected)||!plan.selected.length||![60,300].includes(plan.durationSeconds))throw Error("missing demo selection");
  const gateway=createBrokerGateway({url,token,demoBrokers:["Quotex"]});
  const account=await gateway.demoAccount(plan.memberId,"Quotex");
  if(account.brokerAccountId!==plan.brokerAccountId)throw Error("wrong account");
  const ledger=journal(path);
  try{
    for(let i=0;i<60;i++){
      const signal=upcoming(await readSource(plan.durationSeconds),Date.now(),plan.selected);
      if(signal){
        await attempt({signal,plan,gateway,ledger});
        console.log("Demo opening receipt verified. Settlement not checked.");
        return;
      }
      await sleep(10000);
    }
    console.log("No eligible upcoming signal. No order.");
  }finally{ledger.close();}
}
if(import.meta.main){
  process.umask(0o077);
  main(process.env).catch(e=>{
    console.error(e instanceof SyntaxError?"Invalid configuration or response":String(e.message).slice(0,120));
    process.exitCode=1;
  });
}
