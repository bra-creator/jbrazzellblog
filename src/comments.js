// Public plain-text comments and owner-only moderation.
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const q=(env,s,...args)=>env.DB.prepare(s).bind(...args);
const validId=s=>/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(s);
const pageNum=s=>Math.min(10000,Math.max(1,parseInt(s,10)||1));
const redirect=path=>new Response(null,{status:303,headers:{Location:path,'Cache-Control':'no-store'}});
const forbidden=()=>new Response('Forbidden',{status:403});
const methodError=()=>new Response('Method not allowed',{status:405});
const date=t=>new Date(t).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/London'});
async function init(env){
 await env.DB.batch([
 env.DB.prepare("CREATE TABLE IF NOT EXISTS comments(id TEXT PRIMARY KEY,post_id TEXT NOT NULL,display_name TEXT NOT NULL,body TEXT NOT NULL,created INTEGER NOT NULL)"),
 env.DB.prepare("CREATE INDEX IF NOT EXISTS comments_post_date ON comments(post_id,created,id)"),
 env.DB.prepare("CREATE INDEX IF NOT EXISTS comments_recent ON comments(created DESC,id)"),
 env.DB.prepare("CREATE TABLE IF NOT EXISTS comment_limits(bucket TEXT PRIMARY KEY,count INTEGER NOT NULL,expires INTEGER NOT NULL)")]);
}
function form(postId){return '<form class="panel" method="post" action="/post/'+esc(postId)+'/comment"><h3>Leave a comment</h3><label for="comment-name">Display name</label><input id="comment-name" name="name" maxlength="80" autocomplete="nickname" required><label for="comment-body">Comment</label><textarea id="comment-body" name="body" maxlength="2000" rows="5" style="min-height:110px" required></textarea><div style="position:absolute;left:-10000px" aria-hidden="true"><label>Leave empty<input name="website" tabindex="-1" autocomplete="off"></label></div><p class="muted">Your display name and comment will be public. No email address is required. Please keep comments relevant and respectful. The blog owner may remove comments. A temporary, pseudonymous rate-limit record is used to prevent spam and is removed after expiry.</p><button>Post comment</button></form>'}
export async function commentsForPost(env,postId,u){
 await init(env);
 const n=pageNum(u.searchParams.get('commentsPage')),size=30;
 const {results}=await q(env,"SELECT id,display_name,body,created FROM comments WHERE post_id=? ORDER BY created DESC,id DESC LIMIT ? OFFSET ?",postId,size+1,(n-1)*size).all();
 const count=await q(env,"SELECT count(*) AS n FROM comments WHERE post_id=?",postId).first();
 const nav=i=>'/post/'+encodeURIComponent(postId)+'?commentsPage='+i+'#comments';
 return '<section id="comments"><h2>Comments ('+(count?.n||0)+')</h2>'+(u.searchParams.get('comment')==='posted'?'<p role="status">Thank you. Your comment has been posted.</p>':'')+(results.length?results.slice(0,size).map(x=>'<article id="comment-'+esc(x.id)+'"><strong>'+esc(x.display_name)+'</strong><br><small>'+esc(date(x.created))+'</small><div class="body"><p>'+esc(x.body)+'</p></div></article>').join(''):'<p class="muted">No comments yet. Be the first to comment.</p>')+'<div class="actions">'+(n>1?'<a href="'+nav(n-1)+'">Newer comments</a>':'')+(results.length>size?'<a href="'+nav(n+1)+'">Older comments</a>':'')+'</div>'+form(postId)+'</section>';
}
async function rate(env,bucket,max,expires){
 const r=await q(env,"INSERT INTO comment_limits(bucket,count,expires) VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET count=count+1 WHERE count<?",bucket,expires,max).run();
 return r.meta.changes>0;
}
// This route must be called after the parent Worker's administrator authentication.
export async function commentRoute(req,env,page){
 const u=new URL(req.url),p=u.pathname,m=req.method;
 if(p==='/admin/comments'){
 if(m!=='GET')return methodError();
 await init(env);
 const n=pageNum(u.searchParams.get('page')),size=30;
 const {results}=await q(env,"SELECT c.id,c.post_id,c.display_name,c.body,c.created,p.title,p.status FROM comments c JOIN posts p ON p.id=c.post_id ORDER BY c.created DESC,c.id DESC LIMIT ? OFFSET ?",size+1,(n-1)*size).all();
 const count=await env.DB.prepare("SELECT count(*) AS n FROM comments").first();
 return page('Comments','<h1>Manage comments</h1><p>'+esc(count?.n||0)+' comments in total.</p>'+(u.searchParams.get('deleted')==='1'?'<p role="status">Comment deleted.</p>':'')+(results.length?results.slice(0,size).map(x=>'<article><small>On '+(x.status==='published'?'<a href="/post/'+esc(x.post_id)+'#comment-'+esc(x.id)+'">'+esc(x.title)+'</a>':esc(x.title)+' (draft)')+'</small><h3>'+esc(x.display_name)+'</h3><small>'+esc(date(x.created))+'</small><div class="body"><p>'+esc(x.body)+'</p></div><form method="post" action="/admin/comments/delete"><input type="hidden" name="id" value="'+esc(x.id)+'"><input type="hidden" name="page" value="'+n+'"><button class="danger">Delete comment permanently</button></form></article>').join(''):'<p>No comments to moderate.</p>')+'<div class="actions">'+(n>1?'<a href="/admin/comments?page='+(n-1)+'">Newer comments</a>':'')+(results.length>size?'<a href="/admin/comments?page='+(n+1)+'">Older comments</a>':'')+'</div><p><a href="/admin">Back to administration</a></p>',200,true);
 }
 if(p==='/admin/comments/delete'){
 if(m!=='POST')return methodError();
 if(req.headers.get('Origin')!==u.origin)return forbidden();
 if(Number(req.headers.get('Content-Length')||0)>1024)return new Response('Too large',{status:413});
 const raw=await req.text();if(raw.length>1024)return new Response('Too large',{status:413});
 const f=new URLSearchParams(raw),id=f.get('id')||'';
 if(!validId(id))return page('Invalid comment','<p>Invalid comment.</p>',400,true);
 await init(env);await q(env,"DELETE FROM comments WHERE id=?",id).run();
 return redirect('/admin/comments?page='+pageNum(f.get('page'))+'&deleted=1');
 }
 const match=p.match(/^\/post\/([^/]+)\/comment$/);if(!match)return null;
 if(m!=='POST')return methodError();
 if(req.headers.get('Origin')!==u.origin)return forbidden();
 const postId=match[1];if(!validId(postId))return page('Not found','<h1>Post not found</h1>',404);
 if(Number(req.headers.get('Content-Length')||0)>30000)return new Response('Too large',{status:413});
 const raw=await req.text();if(raw.length>30000)return new Response('Too large',{status:413});
 const f=new URLSearchParams(raw),name=(f.get('name')||'').trim(),body=(f.get('body')||'').trim();
 const back='/post/'+encodeURIComponent(postId)+'#comments';
 const error=(message,status)=>page('Comment','<p>'+esc(message)+'</p><p><a href="'+back+'">Return to the post</a></p>',status,true);
 const post=await q(env,"SELECT id FROM posts WHERE id=? AND status='published'",postId).first();if(!post)return page('Not found','<h1>Post not found</h1>',404);
 if(f.get('website'))return redirect(back);
 if(!name||name.length>80||!body||body.length>2000||/[\x00-\x1f\x7f]/.test(name)||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(body))return error('Enter a display name (up to 80 characters) and a comment (up to 2,000 characters).',400);
 if(!env.ADMIN_PASSWORD)return error('Comments are temporarily unavailable.',503);
 await init(env);
 const now=Date.now(),hour=3600000,bucket=Math.floor(now/hour);
 // The keyed digest changes every hour; no raw IP address is stored.
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('comment|'+env.ADMIN_PASSWORD+'|'+(req.headers.get('CF-Connecting-IP')||'unknown')+'|'+bucket))),b=>b.toString(16).padStart(2,'0')).join('');
 await q(env,"DELETE FROM comment_limits WHERE expires<?",now).run();
 if(!await rate(env,'ip:'+digest,5,(bucket+2)*hour)||!await rate(env,'all:'+bucket,100,(bucket+2)*hour))return error('Too many comments have been submitted recently. Please try again later.',429);
 const result=await q(env,"INSERT INTO comments(id,post_id,display_name,body,created) SELECT ?,id,?,?,? FROM posts WHERE id=? AND status='published'",crypto.randomUUID(),name,body,now,postId).run();
 if(!result.meta.changes)return error('This post is no longer available.',404);
 return redirect('/post/'+encodeURIComponent(postId)+'?comment=posted#comments');
}
export async function cleanCommentLimits(env){if(!env.DB)return;await init(env);await q(env,"DELETE FROM comment_limits WHERE expires<?",Date.now()).run()}
