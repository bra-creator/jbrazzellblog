import { isRich, normalizeRich, richHTML, richExcerpt, richCSS, richEditorMarkup, richScript } from './rich-editor.js';
import { commentsForPost, commentRoute, cleanCommentLimits } from './comments.js';
import { initMail, subscriptionBox, mailRoute, subscriberAdmin, publishJob, runMail } from './subscriptions.js';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const defaults=Object.freeze({title:'Insert title here - the blog of J B Razzell',subtitle:'Occasional musings on life, politics, travel, and military history'});
async function getSite(env){const row=await env.DB.prepare("SELECT title,subtitle FROM site_settings WHERE id=1").first();return row||defaults}
const css='*{box-sizing:border-box}body{margin:0;background:#f6f5f1;color:#232b31;font:17px/1.65 system-ui,sans-serif}header,main,footer{max-width:800px;margin:auto;padding:22px}header{display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #d9d7ce}header strong{font:700 26px Georgia,serif;overflow-wrap:anywhere}header{gap:16px;flex-wrap:wrap}.brand{flex:1;min-width:min(100%,300px)}.subtitle{font-size:15px;line-height:1.45;color:#626c74;margin-top:7px;overflow-wrap:anywhere}nav{flex-wrap:wrap}nav{display:flex;gap:15px}a{color:#245a60}h1,h2,h3{font-family:Georgia,serif;line-height:1.2}h1{font-size:42px}article,.panel{background:white;border:1px solid #deddd6;border-radius:12px;padding:22px;margin:18px 0}small,.muted{color:#626c74}label{display:block;font-weight:600;margin:14px 0 4px}input,textarea,button{font:inherit}input,textarea{width:100%;border:1px solid #bbc3c5;border-radius:6px;padding:10px}textarea{min-height:240px}button,.btn{border:0;border-radius:6px;padding:10px 15px;color:white;background:#245a60;cursor:pointer;text-decoration:none;display:inline-block}button.secondary{background:#59646b}button.danger{background:#a12626}.actions{display:flex;gap:10px;flex-wrap:wrap;margin:18px 0}img{max-width:100%;height:auto;display:block;border-radius:8px;margin:12px 0}.preview{display:block;text-decoration:none;color:inherit;border:1px solid #deddd6;border-radius:8px;overflow:hidden}.preview img{width:100%;max-height:350px;object-fit:contain;margin:0;background:#efefed}.details{padding:15px}.details h2{margin:5px 0}.body{overflow-wrap:anywhere}.body p{white-space:pre-wrap}footer{font-size:14px;border-top:1px solid #ddd}.error{color:#a12626}button:disabled{opacity:.5} @media(max-width:500px){header,main,footer{padding:14px}article,.panel{padding:15px}header strong{font-size:20px}h1{font-size:34px}}';
function renderPage(title,body,status=200,admin=false,script='',site=defaults){const nonce=crypto.randomUUID();return new Response('<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(title)+' | '+esc(site.title)+'</title><meta name="description" content="'+esc(site.subtitle)+'"><link rel="alternate" type="application/rss+xml" href="/rss.xml"><style>'+css+richCSS+'</style></head><body><header><div class="brand"><strong><a href="/">'+esc(site.title)+'</a></strong>'+(site.subtitle?'<div class="subtitle">'+esc(site.subtitle)+'</div>':'')+'</div><nav><a href="/">Updates</a><a href="/subscribe">Subscribe</a><a href="/admin">Admin</a></nav></header><main>'+body+'</main><footer>'+esc(site.title)+' · <a href="/rss.xml">RSS</a></footer>'+(script?'<script nonce="'+nonce+'">'+script+'</script>':'')+'</body></html>',{status,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':admin?'no-store':'no-cache','X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-"+nonce+"'; img-src 'self' https: blob:; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",'X-Robots-Tag':admin?'noindex, nofollow':'all'}})}
const json=(v,status=200)=>new Response(JSON.stringify(v),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const sql=(env,s,...args)=>env.DB.prepare(s).bind(...args);
async function init(env){await env.DB.batch([env.DB.prepare("CREATE TABLE IF NOT EXISTS posts(id TEXT PRIMARY KEY,kind TEXT NOT NULL,title TEXT NOT NULL,body TEXT NOT NULL,link TEXT NOT NULL,description TEXT NOT NULL,image TEXT NOT NULL,site TEXT NOT NULL,status TEXT NOT NULL,created TEXT NOT NULL,updated TEXT NOT NULL,published TEXT)"),env.DB.prepare("CREATE TABLE IF NOT EXISTS photos(id TEXT PRIMARY KEY,post_id TEXT NOT NULL,mime TEXT NOT NULL,data BLOB NOT NULL)"),env.DB.prepare("CREATE INDEX IF NOT EXISTS post_status_date ON posts(status,published DESC)"),env.DB.prepare("CREATE TABLE IF NOT EXISTS site_settings(id INTEGER PRIMARY KEY CHECK(id=1),title TEXT NOT NULL,subtitle TEXT NOT NULL)")])}
async function auth(req,env){if(!env.ADMIN_PASSWORD||env.ADMIN_PASSWORD.length<20)return false;let v='';try{const h=req.headers.get('Authorization')||'';if(h.startsWith('Basic '))v=atob(h.slice(6))}catch{}const h=async x=>new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(x)));const a=await h(v),b=await h('admin:'+env.ADMIN_PASSWORD);let d=0;for(let i=0;i<a.length;i++)d|=a[i]^b[i];return d===0}
function url(x,base){try{const u=new URL(x,base);if(u.protocol!=='https:'||u.username||u.password||u.port)return '';return u.href}catch{return ''}}
function decode(s){return s.replace(/&(#x[0-9a-f]+|#\d+|amp|quot|apos|lt|gt|nbsp);/gi,(m,x)=>{if(x[0]==='#'){const n=x[1].toLowerCase()==='x'?parseInt(x.slice(2),16):parseInt(x.slice(1),10);return n>0&&n<=0x10ffff?String.fromCodePoint(n):m}return ({amp:'&',quot:'"',apos:"'",lt:'<',gt:'>',nbsp:' '})[x.toLowerCase()]||m}).trim()}
async function preview(input,env){const link=url(input);if(!link)throw Error('Enter a public HTTPS URL.');const fallback={link,title:new URL(link).hostname,description:'',image:'',site:new URL(link).hostname};if(!env.MICROLINK_ENABLED||env.MICROLINK_ENABLED!=='true')return fallback;try{const endpoint=new URL('https://api.microlink.io/');endpoint.searchParams.set('url',link);const r=await fetch(endpoint,{signal:AbortSignal.timeout(8000),headers:env.MICROLINK_API_KEY?{'x-api-key':env.MICROLINK_API_KEY}:{}});if(!r.ok)return fallback;const j=await r.json(),d=j.data;if(j.status!=='success'||!d)return fallback;const final=url(d.url)||link;return {link:final,title:String(d.title||fallback.title).slice(0,300),description:String(d.description||'').slice(0,600),image:url(d.image?.url)||'',site:String(d.publisher||new URL(final).hostname).slice(0,150)}}catch{return fallback}}
function inline(s){let out='',i=0;for(const m of s.matchAll(/(\*\*[^*\n]+\*\*|\*[^*\n]+\*|\[[^\]\n]+\]\(https:\/\/[^\s)]+\))/g)){out+=esc(s.slice(i,m.index));const t=m[0];if(t.startsWith('**'))out+='<strong>'+esc(t.slice(2,-2))+'</strong>';else if(t.startsWith('*'))out+='<em>'+esc(t.slice(1,-1))+'</em>';else{const p=t.match(/^\[([^\]]+)\]\((.+)\)$/),u=url(p[2]);out+=u?'<a href="'+esc(u)+'" rel="noopener noreferrer">'+esc(p[1])+'</a>':esc(t)}i=m.index+t.length}return out+esc(s.slice(i))}
function render(p,admin=false){if(isRich(p.body))return richHTML(p.body,p.id,admin);return p.body.split(/\n\s*\n/).filter(Boolean).map(x=>{const m=x.trim().match(/^!\[([^\]\n]*)\]\(photo:([a-f0-9-]{36})\)$/);if(m)return '<img loading="lazy" src="'+(admin?'/admin/photo/':'/photo/')+esc(p.id)+'/'+esc(m[2])+'" alt="'+esc(m[1])+'">';if(/^#{1,3} /.test(x)&&!x.includes('\n'))return '<h2>'+inline(x.replace(/^#{1,3} /,''))+'</h2>';return '<p>'+inline(x)+'</p>'}).join('')}
function card(p,admin=false){const date=p.published?new Date(p.published).toLocaleDateString('en-GB',{dateStyle:'long',timeZone:'UTC'}):'Draft';return '<article><small>'+esc(date)+' · '+(p.kind==='link'?'Repost':'Blog post')+'</small>'+(p.kind==='link'?'<a class="preview" href="'+esc(url(p.link)||'#')+'" target="_blank" rel="noopener noreferrer">'+(url(p.image)?'<img loading="lazy" src="'+esc(p.image)+'" alt="">':'')+'<div class="details"><small>'+esc(p.site)+'</small><h2>'+esc(p.title)+'</h2><p class="body">'+esc(p.description||p.link)+'</p><small>Read original article ↗</small></div></a>':'<h2><a href="/post/'+esc(p.id)+'">'+esc(p.title)+'</a></h2><div class="body">'+render(p,admin)+'</div>')+'<p><a href="'+(admin?'/admin/edit/':'/post/')+esc(p.id)+'">'+(admin?'Edit':'Permalink')+'</a>'+(admin?'':' · <a href="/post/'+esc(p.id)+'#comments">Comments</a>')+'</p></article>'}
const maxPhotoBytes = 1_500_000;
const editorScript = String.raw`
const form = document.querySelector('#editor');
const body = document.querySelector('#body');
const notice = document.querySelector('#notice');
const upload = document.querySelector('#upload');
const maxPhotoBytes = ${maxPhotoBytes};

async function postForm(path, fields) {
  const response = await fetch(path, { method: 'POST', body: fields });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'The request failed.');
  return data;
}

async function preparePhoto(file) {
  if (file.size <= maxPhotoBytes) return file;
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('This file must be 1.5 MB or smaller.');
  }

  const image = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    const drawing = canvas.getContext('2d');
    if (!drawing) throw new Error('Your browser could not resize this image.');
    const type = file.type === 'image/jpeg' ? 'image/jpeg' : 'image/webp';
    const scale = Math.min(1, 2048 / Math.max(image.width, image.height));
    for (const reduction of [1, 0.75, 0.5]) {
      canvas.width = Math.max(1, Math.round(image.width * scale * reduction));
      canvas.height = Math.max(1, Math.round(image.height * scale * reduction));
      drawing.drawImage(image, 0, 0, canvas.width, canvas.height);
      const resized = await new Promise(resolve => canvas.toBlob(resolve, type, 0.85));
      if (resized?.size && resized.size <= maxPhotoBytes) return resized;
    }
    throw new Error('The resized image still exceeds 1.5 MB.');
  } finally {
    image.close();
  }
}

if (upload) {
  form.addEventListener('submit', event => {
    if (upload.disabled) event.preventDefault();
  });
  upload.addEventListener('change', async () => {
    const files = [...upload.files];
    if (!files.length) return;

    const cursor = body.selectionStart;
    const buttons = [...form.querySelectorAll('button')];
    const markers = [];
    const errors = [];
    upload.disabled = body.readOnly = true;
    buttons.forEach(button => { button.disabled = true; });

    try {
      for (const file of files) {
        notice.textContent = 'Preparing and uploading ' + file.name + '…';
        try {
          const fields = new FormData();
          fields.append('image', await preparePhoto(file), file.name);
          fields.append('id', form.elements.id.value);
          const photo = await postForm('/admin/upload', fields);
          markers.push('![](photo:' + photo.id + ')');
        } catch (error) {
          errors.push(file.name + ' — ' + error.message);
        }
      }
      if (markers.length) {
        body.setRangeText('\n\n' + markers.join('\n\n') + '\n\n', cursor, cursor, 'end');
      }
      notice.textContent = [
        markers.length ? 'Images inserted. Save draft or publish to keep your changes.' : '',
        ...errors
      ].filter(Boolean).join(' ');
    } finally {
      upload.value = '';
      upload.disabled = body.readOnly = false;
      buttons.forEach(button => { button.disabled = false; });
    }
  });
}

const previewButton = document.querySelector('#preview');
if (previewButton) previewButton.addEventListener('click', async () => {
  notice.textContent = 'Retrieving preview…';
  previewButton.disabled = true;
  try {
    const data = await postForm('/admin/preview-link', new URLSearchParams({ link: form.elements.link.value }));
    const preview = document.querySelector('#linkcard');
    preview.replaceChildren();
    preview.hidden = false;
    if (data.image) {
      const image = document.createElement('img');
      image.src = data.image;
      image.alt = '';
      preview.append(image);
    }
    for (const [tag, text] of [['h2', data.title], ['p', data.description || data.link]]) {
      const element = document.createElement(tag);
      element.textContent = text;
      preview.append(element);
    }
    notice.textContent = 'Preview ready.';
  } catch (error) {
    notice.textContent = error.message;
  } finally {
    previewButton.disabled = false;
  }
});

document.querySelectorAll('[data-format]').forEach(button => button.addEventListener('click', () => {
  const start = body.selectionStart;
  const end = body.selectionEnd;
  const marker = button.dataset.format;
  body.setRangeText(marker + body.value.slice(start, end) + marker, start, end, 'end');
  body.focus();
}));`;
function editor(p){const link=p.kind==='link';if(!link)return richEditorMarkup(p,render(p,true));return '<h1>'+(link?'Repost article':'Blog post')+'</h1><form id="editor" method="post" action="/admin/save"><input type="hidden" name="id" value="'+esc(p.id)+'">'+(link?'<label for="link">Article URL</label><input id="link" name="link" type="url" required value="'+esc(p.link)+'"><div class="actions"><button type="button" id="preview" class="secondary">Preview link</button></div><div id="linkcard" class="panel body" hidden></div>':'<label for="title">Title</label><input id="title" name="title" maxlength="200" required value="'+esc(p.title)+'"><label for="body">Article text</label><div class="actions"><button type="button" class="secondary" data-format="**">Bold</button><button type="button" class="secondary" data-format="*">Italic</button></div><textarea id="body" name="body" maxlength="50000">'+esc(p.body)+'</textarea><label for="upload">Insert image at cursor</label><input id="upload" type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple><p class="muted">Large JPEG, PNG and WebP images are resized when needed. GIFs must be 1.5 MB or less. Add alt text inside the image marker brackets.</p>')+'<p id="notice" aria-live="polite"></p><div class="actions"><button name="action" value="draft" class="secondary"'+(link?'':' formnovalidate')+'>Save draft</button><button name="action" value="publish">Publish</button></div></form><p><a href="/admin">Back to posts</a></p>'}
const redirect=p=>new Response(null,{status:303,headers:{Location:p,'Cache-Control':'no-store'}});
export default {async scheduled(event,env,ctx){await Promise.all([runMail(env),event.scheduledTime%(60*60*1000)<60000?cleanCommentLimits(env):Promise.resolve()])},async fetch(req,env){const u=new URL(req.url),p=u.pathname,admin=p==='/admin'||p.startsWith('/admin/');let site=defaults;const page=(title,body,status=200,privatePage=false,script='')=>renderPage(title,body,status,privatePage,script,site);try{
if(admin){if(!env.ADMIN_PASSWORD||env.ADMIN_PASSWORD.length<20)return page('Setup','<h1>Configure ADMIN_PASSWORD secret first.</h1>',503,true);if(!await auth(req,env))return new Response('Authentication required',{status:401,headers:{'WWW-Authenticate':'Basic realm="Blog administration", charset="UTF-8"','Cache-Control':'no-store'}});if(req.method==='POST'&&req.headers.get('Origin')!==u.origin)return new Response('Forbidden',{status:403})}
if(!env.DB)return page('Setup','<h1>Connect the D1 database binding DB.</h1>',503);await init(env);site=await getSite(env);
const subscriptionResponse=await mailRoute(req,env,page,site.title);if(subscriptionResponse)return subscriptionResponse;
const commentsResponse=await commentRoute(req,env,page);if(commentsResponse)return commentsResponse;
if(p==='/admin/subscribers'&&req.method==='GET')return subscriberAdmin(env,page);
if(p==='/admin/settings'&&req.method==='GET'){return page('Site settings','<h1>Site settings</h1>'+(u.searchParams.get('saved')==='1'?'<p role="status">Settings saved.</p>':'')+'<form class="panel" action="/admin/settings" method="post"><label for="site-title">Blog title</label><input id="site-title" name="title" required maxlength="150" value="'+esc(site.title)+'"><label for="site-subtitle">Subtitle</label><input id="site-subtitle" name="subtitle" maxlength="250" value="'+esc(site.subtitle)+'"><p class="muted">Changes apply to the website header, browser title and RSS feed. Leave the subtitle blank to hide it.</p><button>Save settings</button></form><p><a href="/admin">Back to administration</a></p>',200,true)}
if(p==='/admin/settings'&&req.method==='POST'){if(Number(req.headers.get('Content-Length')||0)>4096)return new Response('Too large',{status:413});const raw=await req.text();if(raw.length>4096)return new Response('Too large',{status:413});const f=new URLSearchParams(raw),title=(f.get('title')||'').trim(),subtitle=(f.get('subtitle')||'').trim();if(!title||title.length>150||subtitle.length>250||/[\x00-\x1f\x7f]/.test(title+subtitle))return page('Invalid settings','<p>Enter a title up to 150 characters and a subtitle up to 250 characters without line breaks.</p><p><a href="/admin/settings">Back to settings</a></p>',400,true);await sql(env,"INSERT INTO site_settings(id,title,subtitle) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET title=excluded.title,subtitle=excluded.subtitle",title,subtitle).run();return redirect('/admin/settings?saved=1')}
if((p.startsWith('/photo/')||p.startsWith('/admin/photo/'))&&req.method==='GET'){const [pid,id]=p.split('/').slice(-2);const row=await sql(env,"SELECT photos.mime,photos.data FROM photos JOIN posts ON posts.id=photos.post_id WHERE photos.id=? AND posts.id=? AND (?=1 OR posts.status='published')",id,pid,admin?1:0).first();return row?new Response(new Uint8Array(row.data),{headers:{'Content-Type':row.mime,'X-Content-Type-Options':'nosniff','Cache-Control':'no-store'}}):new Response('Not found',{status:404})}
if(p==='/admin'&&req.method==='GET'){const {results}=await env.DB.prepare("SELECT * FROM posts ORDER BY updated DESC LIMIT 100").all();return page('Admin','<h1>Manage updates</h1><div class="actions"><a class="btn" href="/admin/new?kind=blog">New blog post</a><a class="btn" href="/admin/share">New repost</a><a class="btn" href="/admin/subscribers">Subscribers</a><a class="btn" href="/admin/settings">Site settings</a><a class="btn" href="/admin/comments">Comments</a></div>'+results.map(x=>'<article><small>'+esc(x.status)+'</small><h2><a href="/admin/edit/'+esc(x.id)+'">'+esc(x.title||'Untitled draft')+'</a></h2><a href="/admin/view/'+esc(x.id)+'">Preview</a></article>').join(''),200,true)}
if(p==='/admin/share'&&req.method==='GET'){const shared=(u.searchParams.get('url')||'').trim();const link=shared.length<=2000?url(shared):'';if(!link)return page('Repost','<h1>Share an article</h1><p>No valid HTTPS article URL was received.</p><form method="get" action="/admin/share"><label for="shared-url">Article URL</label><input id="shared-url" name="url" type="url" required><p><button>Continue</button></p></form><p><a href="/admin">Back to admin</a></p>',200,true);return page('Repost','<h1>Repost shared article</h1><form id="editor" action="/admin/share" method="post"><label for="link">Article URL</label><input id="link" name="link" type="url" required value="'+esc(link)+'"><div class="actions"><button id="preview" type="button" class="secondary">Preview link</button></div><div id="linkcard" class="panel body" hidden></div><p id="notice" aria-live="polite"></p><div class="actions"><button name="action" value="publish">Publish repost</button><button name="action" value="draft" class="secondary">Save draft</button></div></form><p><a href="/admin">Cancel</a></p>',200,true,editorScript)}
if(p==='/admin/share'&&req.method==='POST'){if(Number(req.headers.get('Content-Length')||0)>12000)return new Response('Too large',{status:413});const raw=await req.text();if(raw.length>12000)return new Response('Too large',{status:413});const f=new URLSearchParams(raw),shared=(f.get('link')||'').trim(),link=shared.length<=2000?url(shared):'',action=f.get('action');if(!link||!['draft','publish'].includes(action))return page('Invalid repost','<p>Enter a valid HTTPS article URL.</p><p><a href="/admin/share">Try again</a></p>',400,true);const d=await preview(link,env),id=crypto.randomUUID(),now=new Date().toISOString(),publish=action==='publish';const insert=sql(env,"INSERT INTO posts VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",id,'link',d.title,'',d.link,d.description,d.image,d.site,publish?'published':'draft',now,now,publish?now:null);if(publish){await initMail(env);await env.DB.batch([insert,publishJob(env,id,d.title,'link',Date.parse(now))])}else await insert.run();return redirect(publish?'/admin':'/admin/edit/'+id)}
if(p==='/admin/new'&&req.method==='GET'){return page('New post','<h1>Start a new post</h1><form method="post" action="/admin/new"><input type="hidden" name="kind" value="'+(u.searchParams.get('kind')==='link'?'link':'blog')+'"><button>Create draft</button></form>',200,true)}
if(p==='/admin/new'&&req.method==='POST'){const f=await req.formData(),id=crypto.randomUUID(),now=new Date().toISOString(),kind=f.get('kind')==='link'?'link':'blog';await sql(env,"INSERT INTO posts VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",id,kind,'','','','','','','draft',now,now,null).run();return redirect('/admin/edit/'+id)}
if((p.startsWith('/admin/edit/')||p.startsWith('/admin/view/'))&&req.method==='GET'){const x=await sql(env,'SELECT * FROM posts WHERE id=?',p.split('/').pop()).first();return x?page(x.title||'Edit post',p.startsWith('/admin/view/')?card(x,true):editor(x),200,true,p.startsWith('/admin/view/')?'':x.kind==='blog'?richScript:editorScript):page('Not found','<h1>Not found</h1>',404,true)}
if(p==='/admin/upload'&&req.method==='POST'){if(Number(req.headers.get('Content-Length')||0)>1600000)return json({error:'Image too large'},413);const f=await req.formData(),file=f.get('image'),pid=String(f.get('id')||'');if(!file||typeof file==='string'||file.size>maxPhotoBytes)return json({error:'Invalid image or image exceeds 1.5 MB'},400);const a=new Uint8Array(await file.arrayBuffer()),head=String.fromCharCode(...a.slice(0,12));let mime='';if(a[0]===255&&a[1]===216&&a[2]===255)mime='image/jpeg';else if(a[0]===137&&head.slice(1,4)==='PNG')mime='image/png';else if(head.startsWith('GIF87a')||head.startsWith('GIF89a'))mime='image/gif';else if(head.startsWith('RIFF')&&head.slice(8,12)==='WEBP')mime='image/webp';if(!mime)return json({error:'Unsupported image format'},400);const row=await sql(env,"SELECT id FROM posts WHERE id=? AND kind='blog'",pid).first();if(!row)return json({error:'Draft not found'},404);const id=crypto.randomUUID();await sql(env,'INSERT INTO photos VALUES (?,?,?,?)',id,pid,mime,a.buffer).run();return json({id})}
if(p==='/admin/preview-link'&&req.method==='POST'){const f=await req.formData();try{return json(await preview(String(f.get('link')||''),env))}catch(e){return json({error:e.message},400)}}
if(p==='/admin/save'&&req.method==='POST'){const f=await req.formData(),id=String(f.get('id')||''),x=await sql(env,'SELECT * FROM posts WHERE id=?',id).first();if(!x)return page('Not found','<h1>Draft not found</h1>',404,true);const publish=f.get('action')==='publish',now=new Date().toISOString();let d={title:String(f.get('title')||'').trim(),body:String(f.get('body')||''),link:'',description:'',image:'',site:''};if(x.kind==='link'){try{d={...await preview(String(f.get('link')||''),env),body:''}}catch(e){return page('Invalid link','<p>'+esc(e.message)+'</p>',400,true)}}else {if(d.title.length>200||(publish&&!d.title))return page('Invalid post','<p>Check title length.</p>',400,true);try{if(isRich(d.body))d.body=normalizeRich(d.body);else if(d.body.length>50000)throw Error('Article exceeds 50,000 characters.')}catch(e){return page('Invalid post','<p>'+esc(e.message)+'</p><p>Use the back button to recover your writing.</p>',400,true)}}const update=sql(env,'UPDATE posts SET title=?,body=?,link=?,description=?,image=?,site=?,status=?,updated=?,published=? WHERE id=?',d.title,d.body,d.link,d.description,d.image,d.site,publish?'published':'draft',now,publish?(x.published||now):null,id);if(publish&&x.status!=='published'){await initMail(env);await env.DB.batch([update,publishJob(env,id,d.title,x.kind,Date.parse(now))])}else await update.run();return redirect('/admin')}
if(admin)return page('Not found','<h1>Not found</h1>',404,true);if(req.method!=='GET')return new Response('Method not allowed',{status:405});
if(p.startsWith('/post/')){const x=await sql(env,"SELECT * FROM posts WHERE id=? AND status='published'",p.split('/').pop()).first();return x?page(x.title,card(x)+await commentsForPost(env,x.id,u)):page('Not found','<h1>Not found</h1>',404)}
if(p==='/rss.xml'){const {results}=await env.DB.prepare("SELECT * FROM posts WHERE status='published' ORDER BY published DESC LIMIT 30").all();return new Response('<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>'+esc(site.title)+'</title><link>'+esc(u.origin)+'</link><description>'+esc(site.subtitle||'Latest updates')+'</description>'+results.map(x=>'<item><title>'+esc(x.title)+'</title><link>'+esc(u.origin+'/post/'+x.id)+'</link><guid>'+esc(u.origin+'/post/'+x.id)+'</guid><pubDate>'+new Date(x.published).toUTCString()+'</pubDate><description>'+esc(x.description||richExcerpt(x.body))+'</description></item>').join('')+'</channel></rss>',{headers:{'Content-Type':'application/rss+xml; charset=utf-8','X-Content-Type-Options':'nosniff'}})}
if(p!=='/')return page('Not found','<h1>Not found</h1>',404);const n=Math.max(1,Math.min(10000,parseInt(u.searchParams.get('page'))||1)),q=(u.searchParams.get('q')||'').slice(0,200);const {results}=await sql(env,"SELECT * FROM posts WHERE status='published' AND (?='' OR instr(lower(title||' '||body||' '||description),lower(?))>0) ORDER BY published DESC LIMIT 11 OFFSET ?",q,q,(n-1)*10).all();const next=i=>'/?'+new URLSearchParams({q,page:String(i)});return page('Latest updates','<h1>Latest updates</h1>'+subscriptionBox(env)+'<form method="get"><label for="q">Search updates</label><input id="q" name="q" value="'+esc(q)+'"><button>Search</button></form>'+ (results.length?results.slice(0,10).map(x=>card(x)).join(''):'<p>No published updates yet.</p>')+'<div class="actions">'+(n>1?'<a href="'+esc(next(n-1))+'">Newer posts</a>':'')+(results.length>10?'<a href="'+esc(next(n+1))+'">Older posts</a>':'')+'</div>');
}catch(err){console.error('Request failed',err?.message);return page('Unavailable','<h1>Temporarily unavailable</h1>',503,admin)}}};
