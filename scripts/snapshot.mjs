import { readFileSync } from 'node:fs';
import { statSync } from 'node:fs';
import assert from 'node:assert/strict';

// Lex complete strings before numbers so an ID inside a quoted title is never rewritten.
function lossless(text) {
  return JSON.parse(text.replace(/"(?:[^"\\]|\\[\s\S])*"|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/g, token => {
    if (!/^-?\d+$/.test(token) || Number.isSafeInteger(Number(token))) return token;
    return JSON.stringify(token);
  }));
}
const metricKeys = {
  点赞:['DiggCountI64','DiggCount'], 收藏:['CollectCount','CollectCountI64'],
  评论:['CommentCountI64','CommentCount'], 分享:['ShareCountI64','ShareCount'],
};
const metricNames = Object.keys(metricKeys);
const digit = value => (typeof value === 'string' && /^[1-9]\d{0,19}$/.test(value)) || (Number.isSafeInteger(value) && value > 0) ? String(value) : null;
const count = value => { if (typeof value === 'string' && /^\d+$/.test(value)) value = Number(value); return Number.isSafeInteger(value) && value >= 0 ? value : null; };
const clean = value => typeof value === 'string' ? value.trim() : '';

function unpack(p) {
  if (p?.ok !== true) throw new Error('CLI 请求失败或格式未识别，拒绝输出部分数据');
  const payload = p.data;
  if (!payload || (Object.hasOwn(payload,'err_no') && ![0,'0'].includes(payload.err_no))) throw new Error('抖音业务请求失败');
  const body = payload.data ?? payload;
  if (typeof body.HasMore !== 'boolean' || !Array.isArray(body.AwemeList) || (body.ItemIds != null && !Array.isArray(body.ItemIds))) throw new Error('作品列表形态不符，先核对该版本真实响应');
  return body;
}
function normalize(pages) {
  if (!Array.isArray(pages) || !pages.length || pages.length > 300) throw new Error('需要 1–300 个完整分页结果');
  const works = new Map(), listed = new Set();
  let cursor = null;
  for (const [i,response] of pages.entries()) {
    const p = unpack(response);
    if (p.HasMore !== (i < pages.length - 1)) throw new Error('分页终止状态不符；没有读完或有额外页');
    if (p.HasMore) {
      const raw = digit(p.Cursor);
      if (!raw || (cursor !== null && BigInt(raw) >= cursor)) throw new Error('分页游标未下降或缺失');
      cursor = BigInt(raw);
      if (!p.AwemeList.length && !p.ItemIds?.length) throw new Error('空页却声称有下一页，请检查返回');
    }
    for (const id of p.ItemIds ?? []) { const key = digit(id); if (key) listed.add(key); }
    for (const item of p.AwemeList) {
      const info = item?.ItemInfo ?? {};
      const base = info.BaseInfo ?? {};
      const id = digit(base.Id);
      if (!id) throw new Error('可见作品没有合法 ID，拒绝猜测或写入');
      if (works.has(id)) continue;
      const src = info.StatisticsInfo ?? {};
      const metrics = Object.fromEntries(metricNames.map(m => [m, metricKeys[m].map(k => count(src[k])).find(v => v !== null) ?? null]));
      const values = Object.values(metrics);
      const sum = values.reduce((n,v) => n+(v ?? 0),0);
      const total = values.every(v=>v!==null) && Number.isSafeInteger(sum) ? sum : null;
      const time = count(base.CreateTime);
      const ms = time === null ? null : time > 99999999999 ? time : time*1000;
      works.set(id, {'作品ID':id,'作品标题':(clean(base.ItemTitle) || clean(base.Desc) || `作品 ${id}`).slice(0,180),
         '发布时间': Number.isSafeInteger(ms) && ms>0 && ms<=8640000000000000 ? ms:null,'发布文案':clean(base.Desc)||null,'短说明':clean(base.Caption)||null,
         ...metrics,'互动合计': total,...Object.fromEntries(metricNames.map(m=>[m+'占互动比',total>0?metrics[m]/total:null]))});
    }
  }
  const rows = [...works.values()];
  const totalCounts = Object.fromEntries(metricNames.map(m => {
    const vals=rows.map(r=>r[m]); const sum=vals.reduce((a,b)=>a+(b??0),0);
    return ['累计'+m,rows.length && vals.every(v=>v!==null) && Number.isSafeInteger(sum)?sum:null];
  }));
  return {source_pages:pages.length,missing_details:[...listed].filter(id=>!works.has(id)).length,work_rows:rows,
          snapshot_input:{'作品数':rows.length,...totalCounts}};
}
function selfTest() {
  const a = lossless('{"ok":true,"data":{"data":{"HasMore":true,"Cursor":1734000000000,"ItemIds":[9007199254740993123,9223372036854775807],"AwemeList":[{"ItemInfo":{"BaseInfo":{"Id":9007199254740993123,"Desc":"标题 9007199254740993123","CreateTime":1734000000},"StatisticsInfo":{"DiggCountI64":8,"CollectCount":0,"CommentCountI64":1,"ShareCountI64":1}}}]}}}');
  const b = lossless('{"ok":true,"data":{"HasMore":false,"ItemIds":["9007199254740993124"],"AwemeList":[{"ItemInfo":{"BaseInfo":{"Id":"9007199254740993124"},"StatisticsInfo":{"DiggCount":2,"CollectCount":0,"ShareCount":0}}}]}}');
  const out = normalize([a,b]);
  assert.equal(out.work_rows[0]['作品ID'],'9007199254740993123');
  assert.equal(out.work_rows[0]['作品标题'],'标题 9007199254740993123');
  assert.equal(out.work_rows[0]['发布时间'],1734000000000);
  assert.equal(out.work_rows[0]['点赞占互动比'],0.8);
  assert.equal(out.snapshot_input['累计收藏'],0);
  assert.equal(out.snapshot_input['累计评论'],null);
  assert.equal(out.snapshot_input['累计点赞'],10);
  assert.equal(out.missing_details,1);
  assert.throws(()=>normalize([a]));
  assert.throws(()=>normalize([a,a,b]));
  assert.throws(()=>normalize([{...b,ok:false}]));
  assert.throws(()=>normalize([{...b,data:{...b.data,err_no:8}}]));
  assert.equal(normalize([{ok:true,data:{HasMore:false,AwemeList:[]}}]).snapshot_input['累计点赞'],null);
  console.log('自测通过：精确ID、翻页校验、口径、缺值与真实零值');
}
try {
  const [arg,...more] = process.argv.slice(2);
  if (!arg || more.length) throw new Error('用法：node snapshot.mjs --self-test 或 node snapshot.mjs <JSON/NDJSON 文件>');
  if (arg === '--self-test') selfTest();
  else {
    const stat=statSync(arg);
    if (!stat.isFile() || stat.size > 32*1024*1024) throw new Error('只接受小于等于 32 MiB 的本地文件');
    const raw=readFileSync(arg,'utf8').replace(/^\uFEFF/,'').trim();
    let parsed;
    try { parsed=lossless(raw); }
    catch { parsed=raw.split(/\r?\n/).filter(Boolean).map(line=>{try{return lossless(line);}catch{throw new Error('分页文件包含无效 JSON，未输出数据');}}); }
    console.log(JSON.stringify(normalize(Array.isArray(parsed)?parsed:[parsed]),null,2));
  }
} catch (e) { console.error(e.message); process.exitCode=1; }
