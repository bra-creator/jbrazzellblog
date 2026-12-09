// Email subscriptions; independent of existing post and photo tables.
const name='Insert title here - the blog of J B Razzell';
const e=s=>String(s??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const q=(env,s,...args)=>env.DB.prepare(s).bind(...args);
const now=()=>Date.now();
const token=()=>crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','');
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),b=>b.toString(16).padStart(2,'0')).join('');
const base=env=>{try{const u=new URL(env.BLOG_URL);return u.protocol==='https:'&&!u.username&&!u.password?u.origin:''}catch{return ''}};
const ready=env=>Boolean(env.RESEND_API_KEY&&env.EMAIL_FROM&&env.EMAIL_CONTACT&&base(env));
const link=(env,path,t)=>base(env)+path+'?token='+encodeURIComponent(t);
const validToken=s=>/^[a-f0-9]{64}$/.test(s);
const day=24*60*60*1000;
export async function initMail(env){await env.DB.batch([
env.DB.prepare("CREATE TABLE IF NOT EXISTS subscribers (id TEXT PRIMARY KEY,email TEXT UNIQUE NOT NULL,status TEXT NOT NULL,requested INTEGER NOT NULL,confirmed INTEGER,confirm_hash TEXT,unsub_token TEXT UNIQUE NOT NULL,consent_version TEXT NOT NULL)"),
env.DB.prepare("CREATE TABLE IF NOT EXISTS email_jobs (post_id TEXT PRIMARY KEY,title TEXT NOT NULL,kind TEXT NOT NULL,queued INTEGER NOT NULL)"),
env.DB.prepare("CREATE TABLE IF NOT EXISTS email_deliveries (post_id TEXT NOT NULL,subscriber_id TEXT NOT NULL,state TEXT NOT NULL,attempts INTEGER NOT NULL DEFAULT 0,next_try INTEGER NOT NULL DEFAULT 0,first_try INTEGER NOT NULL,provider_id TEXT,PRIMARY KEY(post_id,subscriber_id))"),
env.DB.prepare("CREATE TABLE IF NOT EXISTS email_signup_limits (bucket TEXT PRIMARY KEY,count INTEGER NOT NULL,expires INTEGER NOT NULL)"),
env.DB.prepare("CREATE INDEX IF NOT EXISTS subscribers_status_confirmed ON subscribers(status,confirmed)"),
env.DB.prepare("CREATE INDEX IF NOT EXISTS email_jobs_queued ON email_jobs(queued)")]);}
export function subscriptionBox(env){return ready(env)?'<section class="panel"><h2>Subscribe for free</h2><p>Receive an email for every new blog post or repost, around 30 minutes after publication.</p><form action="/subscribe" method="post"><label for="subscriber-email">Email address</label><input id="subscriber-email" name="email" type="email" autocomplete="email" maxlength="254" required><div style="position:absolute;left:-10000px" aria-hidden="true"><label>Leave empty<input name="website" tabindex="-1" autocomplete="off"></label></div><p><button>Subscribe</button></p><small>Confirm by email. Unsubscribe whenever you like. <a href="/privacy">Subscription privacy notice</a>.</small></form></section>':'<section class="panel"><h2>Follow the blog</h2><p>Email subscriptions are not yet enabled. You can already subscribe using the <a href="/rss.xml">RSS feed</a>.</p></section>'}
export function publishJob(env,id,title,kind,at){return q(env,"INSERT OR IGNORE INTO email_jobs(post_id,title,kind,queued) VALUES(?,?,?,?)",id,title,kind,at)}
async function send(env,to,subject,text,key,unsubscribe){const body={from:env.EMAIL_FROM,to:[to],subject,text,reply_to:env.EMAIL_CONTACT};if(unsubscribe)body.headers={'List-Unsubscribe':'<'+unsubscribe+'>','List-Unsubscribe-Post':'List-Unsubscribe=One-Click'};try{const r=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':key},body:JSON.stringify(body),signal:AbortSignal.timeout(12000)});if(r.ok){const j=await r.json();return {ok:true,id:j.id||''}}return {ok:false,retry:r.status===429||r.status>=500||r.status===409,code:r.status}}catch{return {ok:false,retry:true,code:0}}}
async function rate(env,bucket,max,expires){const r=await q(env,"INSERT INTO email_signup_limits(bucket,count,expires) VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET count=count+1 WHERE count<?",bucket,expires,max).run();return r.meta.changes>0}
function privacy(env){return '<h1>Subscription privacy notice</h1><p>J B Razzell uses your email address, subscription status, consent timestamp and randomly generated subscription identifiers solely to manage your requested blog notifications. The lawful basis for sending these emails is your consent. Cloudflare stores the subscription records and Resend delivers the emails; they process the necessary information on behalf of the blog. These services may process data outside the UK. No tracking pixels are added by this application.</p><p>Unconfirmed requests expire after 48 hours and are removed. Active subscriptions are kept until you unsubscribe; unsubscribe records are retained for up to 30 days to prevent accidental resending, and short-lived pseudonymous rate-limit records for up to two days. Delivery records linked to a subscriber are removed when their record is removed.</p><p>You may withdraw consent at any time using the unsubscribe link, and request access, correction or deletion of your information. Contact '+(env.EMAIL_CONTACT?'<a href="mailto:'+e(env.EMAIL_CONTACT)+'">'+e(env.EMAIL_CONTACT)+'</a>':'the blog owner')+'. You can also complain to the <a href="https://ico.org.uk/">Information Commissioner’s Office</a>.</p>'}
export async function mailRoute(req,env,page,siteTitle=name){const u=new URL(req.url),p=u.pathname,m=req.method;if(!['/subscribe','/confirm','/unsubscribe','/privacy'].includes(p))return null;
if(p==='/privacy')return m==='GET'?page('Privacy',privacy(env),200,true):new Response('Method not allowed',{status:405});
await initMail(env);
const t=u.searchParams.get('token')||'';
if(p==='/subscribe'){
if(m==='GET')return page('Subscribe',subscriptionBox(env),200,true);
if(m!=='POST')return new Response('Method not allowed',{status:405});
if(req.headers.get('Origin')!==u.origin)return new Response('Forbidden',{status:403});
if(!ready(env))return page('Subscribe','<p>Email subscriptions are not enabled yet.</p>',503,true);
if(Number(req.headers.get('Content-Length')||0)>4096)return new Response('Too large',{status:413});
const raw=await req.text();if(raw.length>4096)return new Response('Too large',{status:413});
const f=new URLSearchParams(raw),email=(f.get('email')||'').trim().toLowerCase();
const success=()=>page('Check your inbox','<h1>Check your inbox</h1><p>If this address can be subscribed, a confirmation link will be emailed to it. Check your spam folder if needed.</p><p><a href="/">Return to the blog</a></p>',200,true);
if(f.get('website'))return success();
if(email.length>254||!/^[^\s@<>]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email))return page('Subscribe','<p>Enter a valid email address.</p>'+subscriptionBox(env),400,true);
const at=now(),existing=await q(env,'SELECT * FROM subscribers WHERE email=?',email).first();
if(existing&&(existing.status==='active'||at-existing.requested<30*60*1000))return success();
const bucket=Math.floor(at/day),ip=await hash(env.RESEND_API_KEY+'|'+(req.headers.get('CF-Connecting-IP')||'unknown')+'|'+bucket);
if(!await rate(env,'ip:'+ip,3,(bucket+2)*day)||!await rate(env,'all:'+bucket,20,(bucket+2)*day))return page('Subscribe','<p>Too many subscription requests at the moment. Please try again tomorrow.</p>',429,true);
const confirm=token(),digest=await hash(confirm),id=existing?.id||crypto.randomUUID(),unsub=token();
const r=await q(env,"INSERT INTO subscribers(id,email,status,requested,confirmed,confirm_hash,unsub_token,consent_version) VALUES(?,?,'pending',?,NULL,?,?,'v1') ON CONFLICT(email) DO UPDATE SET status='pending',requested=excluded.requested,confirmed=NULL,confirm_hash=excluded.confirm_hash,unsub_token=excluded.unsub_token,consent_version='v1' WHERE subscribers.status<>'active' AND subscribers.requested<=?",id,email,at,digest,unsub,at-30*60*1000).run();
if(!r.meta.changes)return success();
const result=await send(env,email,'Confirm your blog subscription','Please confirm that you want email updates from '+siteTitle+':\n\n'+link(env,'/confirm',confirm)+'\n\nThis link expires after 48 hours. If you did not request this, ignore this message. No subscription will be activated.','confirm/'+id+'/'+digest);
if(!result.ok){console.warn('Confirmation delivery failed',result.code);await q(env,"UPDATE subscribers SET requested=? WHERE id=? AND confirm_hash=? AND status='pending'",at-29*60*1000,id,digest).run();return page('Subscribe','<p>Confirmation email could not be sent right now. Please try again in a few minutes.</p>',503,true)}
return success();
}
if(!validToken(t))return page('Invalid link','<h1>Invalid or expired link</h1><p><a href="/subscribe">Subscribe again</a></p>',400,true);
if(p==='/confirm'){
if(m==='GET')return page('Confirm subscription','<h1>Confirm subscription</h1><p>Confirm that you want to receive emails for every new update.</p><form method="post" action="/confirm?token='+e(t)+'"><button>Confirm subscription</button></form>',200,true);
if(m!=='POST')return new Response('Method not allowed',{status:405});
if(req.headers.get('Origin')!==u.origin)return new Response('Forbidden',{status:403});
const at=now(),r=await q(env,"UPDATE subscribers SET status='active',confirmed=?,confirm_hash=NULL WHERE confirm_hash=? AND status='pending' AND requested>=?",at,await hash(t),at-2*day).run();
return page('Subscription',r.meta.changes?'<h1>You’re subscribed</h1><p>New updates will arrive by email roughly 30 minutes after publication.</p>':'<h1>Link expired or already used</h1><p><a href="/subscribe">Request a new link</a> if needed.</p>',200,true);
}
if(p==='/unsubscribe'){
if(m==='GET')return page('Unsubscribe','<h1>Unsubscribe from blog updates</h1><form method="post" action="/unsubscribe?token='+e(t)+'"><button>Unsubscribe</button></form>',200,true);
if(m!=='POST')return new Response('Method not allowed',{status:405});
// The high-entropy link authorises this action; POST also supports RFC 8058 mail clients.
await q(env,"UPDATE subscribers SET status='unsubscribed',requested=?,confirm_hash=NULL WHERE unsub_token=? AND status<>'unsubscribed'",now(),t).run();
return page('Unsubscribed','<h1>You’re unsubscribed</h1><p>You will not receive further blog updates.</p><p><a href="/">Return to the blog</a></p>',200,true);
}return null}
export async function subscriberAdmin(env,page){await initMail(env);const {results}=await env.DB.prepare("SELECT status,count(*) AS n FROM subscribers GROUP BY status").all();const counts=Object.fromEntries(results.map(x=>[x.status,x.n]));const delivery=await env.DB.prepare("SELECT state,count(*) AS n FROM email_deliveries GROUP BY state").all();const recent=await env.DB.prepare("SELECT email,status,confirmed FROM subscribers ORDER BY requested DESC LIMIT 100").all();return page('Subscribers','<h1>Subscribers</h1><p>'+ (ready(env)?'Email delivery configured.':'Email delivery not configured.')+'</p><p>Active: '+(counts.active||0)+' · Awaiting confirmation: '+(counts.pending||0)+' · Unsubscribed: '+(counts.unsubscribed||0)+'</p><p>'+delivery.results.map(x=>e(x.state)+': '+x.n).join(' · ')+'</p><h2>Recent subscriptions (up to 100)</h2>'+recent.results.map(x=>'<p>'+e(x.email)+' — '+e(x.status)+'</p>').join('')+'<p><a href="/admin">Back to administration</a></p>',200,true)}
export async function runMail(env){
if(!env.DB||!ready(env))return;
await initMail(env);const at=now();let siteTitle=name;try{const settings=await env.DB.prepare('SELECT title FROM site_settings WHERE id=1').first();siteTitle=settings?.title||name}catch{}
await env.DB.batch([q(env,"DELETE FROM email_signup_limits WHERE expires<?",at),q(env,"DELETE FROM email_deliveries WHERE subscriber_id IN (SELECT id FROM subscribers WHERE (status='pending' AND requested<?) OR (status='unsubscribed' AND requested<?))",at-2*day,at-30*day),q(env,"DELETE FROM subscribers WHERE (status='pending' AND requested<?) OR (status='unsubscribed' AND requested<?)",at-2*day,at-30*day)]);
// Only newly queued posts, still public, and subscribers confirmed before publication.
// The 20-hour retry window stays inside Resend's 24-hour idempotency window.
const {results}=await q(env,"SELECT j.post_id,j.title,j.kind,s.id AS sid,s.email,s.unsub_token,coalesce(d.attempts,0) AS attempts FROM email_jobs j JOIN posts p ON p.id=j.post_id JOIN subscribers s ON s.status='active' AND s.confirmed<=j.queued LEFT JOIN email_deliveries d ON d.post_id=j.post_id AND d.subscriber_id=s.id WHERE p.status='published' AND j.queued<=? AND j.queued>=? AND p.published<=? AND (d.state IS NULL OR (d.state='retry' AND d.next_try<=?)) ORDER BY j.queued,s.id LIMIT 8",at-30*60*1000,at-20*60*60*1000,new Date(at-30*60*1000).toISOString(),at).all();
for(const x of results){
const current=await q(env,"SELECT s.status,p.status AS post_status,s.unsub_token FROM subscribers s JOIN posts p ON p.id=? WHERE s.id=?",x.post_id,x.sid).first();if(!current||current.status!=='active'||current.post_status!=='published'||current.unsub_token!==x.unsub_token)continue;
const claim=await q(env,"INSERT INTO email_deliveries(post_id,subscriber_id,state,attempts,next_try,first_try) VALUES(?,?,'retry',1,?,?) ON CONFLICT(post_id,subscriber_id) DO UPDATE SET attempts=attempts+1,next_try=excluded.next_try WHERE email_deliveries.state='retry' AND email_deliveries.next_try<=?",x.post_id,x.sid,at+10*60*1000,at,at).run();if(!claim.meta.changes)continue;
const unsub=link(env,'/unsubscribe',x.unsub_token),permalink=base(env)+'/post/'+encodeURIComponent(x.post_id),type=x.kind==='link'?'New repost':'New blog post';
const result=await send(env,x.email,type+': '+x.title,type+' from '+siteTitle+'\n\n'+x.title+'\n\nRead the update: '+permalink+'\n\nYou subscribed to receive new updates. Unsubscribe: '+unsub+'\nContact: '+env.EMAIL_CONTACT,'post/'+x.post_id+'/'+x.sid,unsub);
await q(env,"UPDATE email_deliveries SET state=?,next_try=?,provider_id=? WHERE post_id=? AND subscriber_id=?",result.ok?'sent':result.retry&&x.attempts<7?'retry':'failed',at+15*60*1000,result.id||null,x.post_id,x.sid).run();
if(!result.ok&&result.code===429)break;
}
}
