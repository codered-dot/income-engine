/**
 * Static page templates for the Cloudflare-free stack.
 *
 * House style is copied from the existing tools site (dark panel UI,
 * #5b83ff accent) so the new pages match what buyers already see.
 * No external CSS, no external JS, no fonts, no analytics.
 */

export const CSS = `
:root{--bg:#080b12;--panel:#111826;--panel2:#0d1421;--line:#1e2a3d;--text:#e9effb;--muted:#93a4c2;--accent:#5b83ff;--pass:#3ddc84;--warn:#ffb020;--fail:#ff5d5d;--radius:14px}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--text);font:16px/1.65 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}
a{color:#9db4ff;text-decoration:none}
a:hover{text-decoration:underline}
.wrap{width:100%;max-width:1000px;margin:0 auto;padding:0 20px}
header.site{border-bottom:1px solid var(--line);background:rgba(8,11,18,.9);position:sticky;top:0;z-index:10}
header.site .wrap{display:flex;align-items:center;gap:18px;min-height:60px;flex-wrap:wrap}
.brand{font-weight:700;letter-spacing:-.01em;color:var(--text);font-size:15px}
.brand span{color:var(--accent)}
header.site nav{display:flex;gap:16px;margin-left:auto;flex-wrap:wrap;font-size:14px}
header.site nav a{color:var(--muted)}
header.site nav a:hover{color:var(--text)}
main{padding:34px 0 60px;min-height:60vh}
h1{font-size:clamp(26px,4.4vw,40px);line-height:1.15;letter-spacing:-.02em;margin:6px 0 14px}
h2{font-size:clamp(20px,2.6vw,26px);line-height:1.25;margin:34px 0 10px;letter-spacing:-.01em}
h3{font-size:17px;margin:0}
p{margin:0 0 14px}
.lead{font-size:18px;color:#cfd9ec}
.crumbs{font-size:13px;color:var(--muted);margin-bottom:8px}
.card{background:var(--panel);border:1px solid var(--line);border-radius:var(--radius);padding:20px;margin:16px 0}
.muted{color:var(--muted)}
.checkform{display:flex;gap:10px;flex-wrap:wrap;margin:18px 0}
.checkform input[type=url],.checkform input[type=text]{flex:1 1 320px;min-width:0;background:var(--panel2);border:1px solid var(--line);border-radius:10px;color:var(--text);padding:12px 14px;font:inherit}
.checkform button{background:var(--accent);color:#fff;border:0;border-radius:10px;padding:12px 20px;font:inherit;font-weight:600;cursor:pointer}
.checkform button[disabled]{opacity:.6;cursor:progress}
table{width:100%;border-collapse:collapse;font-size:14px;margin:12px 0}
th,td{text-align:left;padding:9px 10px;border-bottom:1px solid var(--line);vertical-align:top}
th{color:var(--muted);font-weight:600}
.pass{color:var(--pass)}.warn{color:var(--warn)}.fail{color:var(--fail)}
.score{font-size:44px;font-weight:700;letter-spacing:-.03em}
.notice{border:1px solid var(--line);border-left:3px solid var(--accent);background:var(--panel2);border-radius:10px;padding:14px 16px;margin:16px 0;color:#cfd9ec}
.notice.error{border-left-color:var(--fail)}
footer.site{border-top:1px solid var(--line);padding:24px 0;color:var(--muted);font-size:13px}
code{background:var(--panel2);border:1px solid var(--line);border-radius:6px;padding:1px 6px;font-size:13px}
`;

function esc(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

const NAV = [
  ["Blog", "/"],
  ["Tools", "/tools/"],
  ["Hire", "/hire/"],
];

function layout({ title, description, canonical, rel, body, noindex = false, nav }) {
  const navHtml = (nav || NAV)
    .map(([label, href]) => `<a href="${rel(href)}">${esc(label)}</a>`)
    .join("");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(canonical)}">
<meta name="robots" content="${noindex ? "noindex,nofollow" : "index,follow,max-image-preview:large"}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="CodeRed Engine">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(canonical)}">
<meta name="twitter:card" content="summary">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="theme-color" content="#080b12">
<style>${CSS}</style>
</head>
<body>
<header class="site"><div class="wrap">
<a class="brand" href="${rel("/")}">CodeRed <span>Engine</span></a>
<nav>${navHtml}</nav>
</div></header>
<main><div class="wrap">
${body}
</div></main>
<footer class="site"><div class="wrap">CodeRed Engine — free checks, open data, no tracking, no cookies.</div></footer>
</body>
</html>
`;
}

/** Compute a relative link from one site path to another. */
export function relLink(fromPath, toPath) {
  const fromDir = fromPath.endsWith("/") ? fromPath : fromPath.replace(/[^/]*$/, "");
  const fromSegs = fromDir.split("/").filter(Boolean);
  const toIsDir = toPath.endsWith("/");
  const toSegs = (toIsDir ? toPath.slice(0, -1) : toPath).split("/").filter(Boolean);
  let i = 0;
  while (i < fromSegs.length && i < toSegs.length && fromSegs[i] === toSegs[i]) i++;
  let out = "../".repeat(fromSegs.length - i) + toSegs.slice(i).join("/");
  if (out === "") return toIsDir ? "./" : toSegs[toSegs.length - 1] || "./";
  if (toIsDir && !out.endsWith("/")) out += "/";
  return out;
}

/** A redirect stub: meta refresh, canonical link, and a real link as a fallback. */
export function stubPage({ fromPath, toPath, toAbsolute }) {
  const relTo = relLink(fromPath, toPath);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Moved — CodeRed Engine</title>
<meta name="robots" content="noindex,follow">
<link rel="canonical" href="${esc(toAbsolute)}">
<meta http-equiv="refresh" content="0; url=${esc(relTo)}">
<style>body{font:16px/1.6 ui-sans-serif,system-ui,sans-serif;margin:3rem auto;max-width:40rem;padding:0 1rem;color:#111}a{color:#0b4bd0}</style>
</head>
<body>
<p>This page has moved to <a href="${esc(relTo)}">${esc(toPath)}</a>.</p>
<script>location.replace(${JSON.stringify(relTo)});</script>
</body>
</html>
`;
}

export function notFoundPage({ nested = 0 } = {}) {
  const up = "../".repeat(nested);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Page not found — CodeRed Engine</title>
<meta name="robots" content="noindex,follow">
<style>${CSS}</style>
</head>
<body>
<header class="site"><div class="wrap"><a class="brand" href="${up}">CodeRed <span>Engine</span></a></div></header>
<main><div class="wrap">
<h1>Page not found</h1>
<p class="lead">This URL does not exist on the new site. It may have moved during the migration from the old host.</p>
<p><a href="${up}">Blog home</a> · <a href="${up}tools/">Free tools</a> · <a href="${up}hire/">Services and pricing</a></p>
<p class="muted">If an indexed link broke, tell us the old URL and it gets a redirect.</p>
</div></main>
</body>
</html>
`;
}

/** The client-side check page. It reads the daily precomputed JSON first and
 *  falls back to a direct read that only works when the target allows CORS. */
export function checkPage({ canonical, siteOrigin }) {
  const rel = (p) => relLink("/tools/check/", p);
  const body = `
<div class="crumbs"><a href="${rel("/")}">Home</a> / <a href="${rel("/tools/")}">Tools</a> / Check a site</div>
<h1>Check a site</h1>
<p class="lead">Five checks: <code>llms.txt</code>, robots rules for AI crawlers, security headers, JSON-LD, and the sitemap. Free, no account, no key.</p>
<form class="checkform" id="f" method="get" action="">
  <label for="url" class="muted" style="align-self:center">Site URL</label>
  <input id="url" name="url" type="text" inputmode="url" placeholder="example.com" autocomplete="off" required>
  <button type="submit" id="go">Run the checks</button>
</form>
<div id="out" aria-live="polite"></div>
<div class="notice" id="limit" hidden></div>

<h2>How this works without a server</h2>
<p>This page is a static file on GitHub Pages. There is no server to fetch your URL for you, so the checks run in your browser.</p>
<p>Two things make that work:</p>
<ul>
<li><strong>Precomputed results.</strong> A GitHub Actions job checks a fixed list of sites every day and commits the result as JSON. Those load instantly and are always available.</li>
<li><strong>Direct read.</strong> Your browser fetches <code>robots.txt</code>, <code>llms.txt</code> and the sitemap itself. That only works when the site sends <code>access-control-allow-origin</code> for those files. Most sites do not.</li>
</ul>
<p>If both routes fail, the page says so instead of guessing. You can run the identical check on your own machine, free, with no key:</p>
<p><code>node scripts/check.mjs https://your-site.example</code></p>
<p>Or add the domain to <code>data/check-targets.json</code> and the daily job refreshes it for you.</p>

<script>
(function(){
  var form=document.getElementById("f"),out=document.getElementById("out"),limit=document.getElementById("limit"),go=document.getElementById("go");
  var INDEX=${JSON.stringify(rel("/data/check/index.json"))};
  function el(tag,cls,text){var n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;}
  function norm(v){v=String(v||"").trim();if(!v)return"";if(!/^https?:/i.test(v))v="https://"+v;try{var u=new URL(v);return u.origin+(u.pathname==="/"?"/":u.pathname.replace(/\\/$/,""))+u.search;}catch(e){return"";}}
  function row(tb,label,status,detail){
    var tr=el("tr");tr.appendChild(el("th",null,label));
    var td=el("td");td.appendChild(el("span",status==="pass"?"pass":status==="warn"?"warn":"fail",String(status||"").toUpperCase()));
    if(detail){td.appendChild(document.createTextNode(" "));td.appendChild(el("span","muted",detail));}
    tr.appendChild(td);tb.appendChild(tr);
  }
  function show(result,source){
    out.textContent="";
    var card=el("div","card");
    card.appendChild(el("div","score",result.score+" / 100"));
    card.appendChild(el("div","muted","Grade "+result.grade+" · "+(source==="index"?"precomputed by the daily job, "+result.checkedAt:"checked in your browser")));
    var t=el("table"),tb=el("tbody");t.appendChild(tb);
    (result.checks||[]).forEach(function(c){row(tb,c.name||c.label||c.id,c.status,c.detail);});
    card.appendChild(t);
    if(result.error)card.appendChild(el("p","warn",result.error));
    out.appendChild(card);
  }
  function notice(html){limit.hidden=false;limit.innerHTML=html;}
  function error(text){out.textContent="";out.appendChild(el("div","notice error",text));}
  function readJson(url){return fetch(url,{cache:"no-store"}).then(function(r){return r.ok?r.json():null;}).catch(function(){return null;});}

  function browserChecks(target){
    var files=["/robots.txt","/llms.txt","/sitemap.xml","/"];
    var got={};var checks=[];
    function get(path){
      return fetch(target.replace(/\\/$/,"")+path,{redirect:"follow",mode:"cors"}).then(function(r){
        return r.ok?r.text().then(function(t){got[path]={ok:true,status:r.status,text:t,headers:r.headers};}):(got[path]={ok:false,status:r.status,headers:r.headers},null);
      }).catch(function(){got[path]={ok:false,status:0,error:"blocked"};return null;});
    }
    return Promise.all(files.map(get)).then(function(){
      var blocked=files.filter(function(p){return got[p]&&got[p].error;}).length;
      var llms=got["/llms.txt"];
      checks.push({id:"llms",name:"llms.txt",status:llms&&llms.ok?"pass":"fail",detail:llms&&llms.ok?("found, "+llms.text.trim().length+" characters"):(llms&&llms.error?"not readable from the browser":"missing")});
      var rb=got["/robots.txt"];
      var bots=["GPTBot","ClaudeBot","PerplexityBot","CCBot","Google-Extended"];
      var named=rb&&rb.ok?bots.filter(function(b){return new RegExp("user-agent:[ \\t]*"+b,"i").test(rb.text);}):[];
      checks.push({id:"robots",name:"robots.txt for AI crawlers",status:named.length?"pass":"warn",detail:rb&&rb.ok?(named.length+" of "+bots.length+" AI crawlers named"):(rb&&rb.error?"not readable from the browser":"missing")});
      var hd=got["/"];var need=["strict-transport-security","content-security-policy","x-content-type-options","referrer-policy","permissions-policy","x-frame-options"];
      var have=hd&&hd.ok?need.filter(function(h){return hd.headers.get(h);}):[];
      checks.push({id:"headers",name:"security headers",status:have.length>=5?"pass":have.length>=3?"warn":"fail",detail:have.length+" of "+need.length+" present"});
      var page=hd&&hd.ok?hd.text:"";
      var ld=(page.match(/<script[^>]+application\\/ld\\+json[^>]*>/gi)||[]).length;
      checks.push({id:"jsonld",name:"structured data (JSON-LD)",status:ld?"pass":"warn",detail:ld?(ld+" block(s) in the HTML"):"no block in the HTML fetched"});
      var sm=got["/sitemap.xml"];
      var locs=sm&&sm.ok?(sm.text.match(/<loc>/g)||[]).length:0;
      checks.push({id:"sitemap",name:"sitemap",status:locs?"pass":"warn",detail:locs?(locs+" URLs"):"not readable from the browser"});
      var pts={pass:20,warn:10,fail:0},score=0;
      checks.forEach(function(c){score+=pts[c.status];});
      score=Math.round(score);
      var grade=score>=85?"A":score>=70?"B":score>=55?"C":score>=40?"D":"F";
      return {url:target,score:score,grade:grade,checks:checks,checkedAt:new Date().toISOString(),
        error:blocked===files.length?"Your browser was blocked from reading this site (CORS). No result is invented: use the precomputed list or run the check locally.":null};
    });
  }

  function run(input){
    var target=norm(input);
    if(!target){error("That does not look like a URL.");return;}
    history.replaceState(null,"","?url="+encodeURIComponent(target));
    go.disabled=true;out.textContent="";limit.hidden=true;
    out.appendChild(el("p","muted","Checking "+target+" …"));
    readJson(INDEX).then(function(index){
      var hit=index&&index.results?index.results.filter(function(r){return norm(r.url)===target.replace(/\\/$/,"");})[0]:null;
      if(hit){return {result:hit,source:"index"};}
      return browserChecks(target).then(function(r){return {result:r,source:"browser"};});
    }).then(function(r){
      show(r.result,r.source);
      if(r.source==="browser"&&r.result.error){
        notice("<strong>No server, no silent failure.</strong> "+r.result.error+"<br>Run <code>node scripts/check.mjs "+target.replace(/[<>&]/g,"")+"</code>, or ask for the domain to be added to the daily list.");
      }
      if(r.source==="index"&&r.result.error){notice(r.result.error);}
    }).catch(function(e){
      error("The check could not run: "+(e&&e.message?e.message:"unknown error"));
    }).then(function(){go.disabled=false;});
  }
  var params=new URLSearchParams(location.search);
  var initial=params.get("url");
  if(initial){document.getElementById("url").value=initial;run(initial);}
  form.addEventListener("submit",function(e){e.preventDefault();run(document.getElementById("url").value);});
})();
</script>
`;
  return layout({
    title: "Check a site — free AI readiness checks",
    description: "Run five free checks on any domain: llms.txt, robots rules for AI crawlers, security headers, JSON-LD and sitemaps. No account, no key.",
    canonical,
    rel,
    body,
  });
}

/** The stats page. Reads committed JSON only. */
export function statsPage({ canonical }) {
  const rel = (p) => relLink("/tools/stats/", p);
  const body = `
<div class="crumbs"><a href="${rel("/")}">Home</a> / <a href="${rel("/tools/")}">Tools</a> / Stats</div>
<h1>Stats</h1>
<p class="lead">Numbers from the daily job. One JSON file per day, committed to the repository. No counter service, no cookies, no IP addresses.</p>
<div id="summary" class="card"><p class="muted">Loading…</p></div>
<h2>Daily counters</h2>
<div id="counters"></div>
<h2>How these numbers are made</h2>
<p>A scheduled GitHub Actions workflow counts the pages in this repository, folds the day's events into one aggregated file, and reads the free GitHub traffic API for the repository. It writes the result as JSON and commits it once. This page only reads those files.</p>
<p><code>public/data/stats.json</code> · <code>public/data/counters/latest.json</code> · <code>public/data/check/index.json</code></p>
<script>
(function(){
  var S=${JSON.stringify(rel("/data/stats.json"))},C=${JSON.stringify(rel("/data/counters/latest.json"))};
  var sum=document.getElementById("summary"),cnt=document.getElementById("counters");
  function el(t,c,x){var n=document.createElement(t);if(c)n.className=c;if(x!=null)n.textContent=x;return n;}
  function fmt(n){return typeof n==="number"?n.toLocaleString("en-US"):"—";}
  function big(k,v){var d=el("div","",k+" ");d.appendChild(el("strong",null,fmt(v)));return d;}
  Promise.all([fetch(S,{cache:"no-store"}).then(function(r){return r.ok?r.json():null;}).catch(function(){return null;}),
               fetch(C,{cache:"no-store"}).then(function(r){return r.ok?r.json():null;}).catch(function(){return null;})])
  .then(function(res){
    var s=res[0],c=res[1];
    sum.textContent="";
    if(!s){sum.appendChild(el("p","warn","stats.json is missing. The daily job has not run yet."));return;}
    var grid=el("div","");grid.style.display="grid";grid.style.gap="8px";grid.style.gridTemplateColumns="repeat(auto-fit,minmax(160px,1fr))";
    grid.appendChild(big("Sitemap URLs (EN)",s.counts.articles.en));
    grid.appendChild(big("Sitemap URLs (DE)",s.counts.articles.de));
    grid.appendChild(big("HTML pages",s.counts.pages));
    grid.appendChild(big("Checks precomputed",s.checks?s.checks.count:0));
    grid.appendChild(big("Repository views, 14 days",s.traffic?s.traffic.views:0));
    grid.appendChild(big("Unique visitors, 14 days",s.traffic?s.traffic.uniques:0));
    sum.appendChild(grid);
    sum.appendChild(el("p","muted","Generated "+s.generatedAt+" · traffic source: "+(s.traffic?s.traffic.source:"unavailable")));
    var t=el("table"),th=el("thead"),tr=el("tr");
    ["Path","Visits","Checks","Clicks"].forEach(function(h){tr.appendChild(el("th",null,h));});
    th.appendChild(tr);t.appendChild(th);
    var tb=el("tbody");
    if(c&&c.byPage&&c.byPage.length){c.byPage.forEach(function(r){var row=el("tr");row.appendChild(el("td",null,r.path));["visits","checks","clicks"].forEach(function(k){row.appendChild(el("td",null,fmt(r[k]||0)));});tb.appendChild(row);});}
    else{var r2=el("tr"),td=el("td","muted","No events recorded yet.");td.colSpan=4;r2.appendChild(td);tb.appendChild(r2);}
    t.appendChild(tb);
    cnt.appendChild(el("p","muted",c?("Day "+c.date+" · source: "+c.source):"No counter file yet."));
    cnt.appendChild(t);
  });
})();
</script>
`;
  return layout({
    title: "Stats — CodeRed Engine",
    description: "Daily page and check counters for the free tools. One committed JSON file per day, no counter service.",
    canonical,
    rel,
    body,
  });
}
