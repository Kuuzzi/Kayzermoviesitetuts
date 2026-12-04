const API_BASE = "https://api.themoviedb.org/3";
const API_KEY  = "a080860efc8d087144438676ae848c27";
const IMG_BASE = "https://image.tmdb.org/t/p/w500";
const WL_KEY   = "movie_replica_watchlist";
const CW_KEY   = "movie_replica_continue";
const THEME_KEY = "movie_replica_theme";
const FONT_KEY  = "movie_replica_font";

function esc(s){ return String(s).replace(/[&<>"']/g, c => (
  {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }

function normalize(raw){
  return { id:raw.id, title:raw.title||raw.name||"Untitled",
    year:(raw.release_date||raw.first_air_date||"").slice(0,4),
    poster:raw.poster_path?IMG_BASE+raw.poster_path:null,
    rating:raw.vote_average, overview:raw.overview||"No description.",
    type:raw.title?'movie':'tv' };
}

async function api(path, params={}){
  const url = new URL(API_BASE + path);
  url.searchParams.set("api_key", API_KEY);
  for (const k in params) url.searchParams.set(k, params[k]);
  const r = await fetch(url);
  if(!r.ok) throw new Error("API "+r.status);
  return r.json();
}

document.documentElement.setAttribute("data-theme", localStorage.getItem(THEME_KEY) || "dark");
document.documentElement.style.setProperty("--font-scale", parseFloat(localStorage.getItem(FONT_KEY)) || 1);

/* storage */
function loadWL(){ try{return JSON.parse(localStorage.getItem(WL_KEY))||[]}catch{return[]} }
function saveWL(l){ localStorage.setItem(WL_KEY, JSON.stringify(l)) }
function toggleWL(m){
  const list = loadWL();
  const idx = list.findIndex(x=>x.id===m.id);
  if(idx>=0) list.splice(idx,1); else list.push({id:m.id,title:m.title,year:m.year,poster:m.poster,type:m.type});
  saveWL(list); return idx<0;
}
function isWL(id){ return loadWL().some(x=>x.id===id) }
function loadCW(){ try{return JSON.parse(localStorage.getItem(CW_KEY))||[]}catch{return[]} }
function addCW(m){
  let list = loadCW().filter(x=>x.id!==m.id);
  list.unshift({id:m.id,title:m.title,year:m.year,poster:m.poster,type:m.type,ts:Date.now()});
  localStorage.setItem(CW_KEY, JSON.stringify(list.slice(0,10)));
}

/* multiple embed sources – switch if one fails */
const SOURCES = [
  {
    name: "VidLink",
    movie: id => `https://vidlink.pro/movie/${id}?primaryColor=ff4d5a&autoplay=false`,
    tv: (id,s,e) => `https://vidlink.pro/tv/${id}/${s}/${e}?primaryColor=ff4d5a&autoplay=false`
  },
  {
    name: "VidSrc",
    movie: id => `https://vidsrc.xyz/embed/movie/${id}`,
    tv: (id,s,e) => `https://vidsrc.xyz/embed/tv/${id}/${s}-${e}`
  },
  {
    name: "VidSrc.to",
    movie: id => `https://vidsrc.to/embed/movie/${id}`,
    tv: (id,s,e) => `https://vidsrc.to/embed/tv/${id}/${s}/${e}`
  },
  {
    name: "2Embed",
    movie: id => `https://www.2embed.cc/embed/${id}`,
    tv: (id,s,e) => `https://www.2embed.cc/embedtv/${id}&s=${s}&e=${e}`
  },
  {
    name: "MultiEmbed",
    movie: id => `https://multiembed.mov/?video_id=${id}&tmdb=1`,
    tv: (id,s,e) => `https://multiembed.mov/?video_id=${id}&tmdb=1&s=${s}&e=${e}`
  }
];
let currentSource = 0;

/* view elements */
const $viewBrowse  = document.getElementById("viewBrowse");
const $viewSearch  = document.getElementById("viewSearch");
const $viewMyList  = document.getElementById("viewMyList");
const $viewWatch   = document.getElementById("viewWatch");

const $grid       = document.getElementById("grid");
const $status     = document.getElementById("status");
const $prev       = document.getElementById("prev");
const $next       = document.getElementById("next");
const $form       = document.getElementById("searchForm");
const $q          = document.getElementById("q");
const $home       = document.getElementById("homeBtn");
const $backToTop  = document.getElementById("backToTop");
const $myListBtn  = document.getElementById("myListBtn");
const $myListGrid = document.getElementById("myListGrid");
const $myListEmpty= document.getElementById("myListEmpty");
const $ac         = document.getElementById("autocomplete");
const $continueSection = document.getElementById("continueSection");
const $continueRail    = document.getElementById("continueRail");
const $genreChips = document.getElementById("genreChips");
const $yearFilter = document.getElementById("yearFilter");
const $filterSection = document.getElementById("filterSection");
const $filterTitle   = document.getElementById("filterTitle");
const $filterGrid    = document.getElementById("filterGrid");
const $filterPrev    = document.getElementById("filterPrev");
const $filterNext    = document.getElementById("filterNext");
const $themeBtn   = document.getElementById("themeBtn");
const $fontBtn    = document.getElementById("fontBtn");
const $randomBtn  = document.getElementById("randomBtn");
const $trendToggle= document.getElementById("trendToggle");

const $watchBack    = document.getElementById("watchBack");
const $playerFrame  = document.getElementById("playerFrame");
const $tvBar        = document.getElementById("tvBar");
const $seasonSel    = document.getElementById("seasonSel");
const $episodeIn    = document.getElementById("episodeInput");
const $episodeGo    = document.getElementById("episodeGo");
const $actions      = document.getElementById("actions");
const $recRail      = document.getElementById("recRail");
const $recWrap      = document.getElementById("recRailWrap");
const $trailerModal = document.getElementById("trailerModal");
const $trailerClose = document.getElementById("trailerClose");
const $trailerWrap  = document.getElementById("trailerFrameWrap");

let page = 1, query = "", totalPages = 1;
let currentTrend = "day";
let currentSeason = 1, currentEpisode = 1;
let currentMedia = null;

const GENRES = [
  { id: 28, name: "Action" }, { id: 35, name: "Comedy" },
  { id: 27, name: "Horror" }, { id: 18, name: "Drama" },
  { id: 878, name: "Sci-Fi" }, { id: 16, name: "Animation" },
  { id: 10749, name: "Romance" }, { id: 53, name: "Thriller" },
];
let filterGenre = null, filterYear = "", filterPage = 1, filterTotal = 1;

for(let y = new Date().getFullYear(); y >= 1970; y--){
  const o = document.createElement("option");
  o.value = y; o.textContent = y;
  $yearFilter.appendChild(o);
}

GENRES.forEach(g => {
  const b = document.createElement("button");
  b.className = "chip";
  b.textContent = g.name;
  b.addEventListener("click", () => {
    if(filterGenre === g.id){ filterGenre = null; b.classList.remove("active"); }
    else {
      document.querySelectorAll(".chip").forEach(c => c.classList.remove("active"));
      b.classList.add("active");
      filterGenre = g.id;
    }
    applyFilter();
  });
  $genreChips.appendChild(b);
});
$yearFilter.addEventListener("change", () => { filterYear = $yearFilter.value; applyFilter(); });

function applyFilter(){
  if(!filterGenre && !filterYear){ $filterSection.hidden = true; return; }
  $filterSection.hidden = false;
  filterPage = 1;
  loadFiltered();
}

async function loadFiltered(){
  $filterTitle.textContent = "Results";
  $filterGrid.innerHTML = "";
  const params = { page: filterPage };
  if(filterGenre) params.with_genres = filterGenre;
  if(filterYear) params.primary_release_year = filterYear;
  try{
    const data = await api("/discover/movie", params);
    filterTotal = Math.min(data.total_pages || 1, 500);
    const items = (data.results || []).map(normalize);
    if(!items.length){ $filterGrid.innerHTML = `<div class="status">No matches.</div>`; return; }
    items.forEach(m => $filterGrid.appendChild(posterCard(m)));
    $filterPrev.disabled = filterPage <= 1;
    $filterNext.disabled = filterPage >= filterTotal;
  }catch(e){ console.error(e); }
}
$filterPrev.addEventListener("click", () => { if(filterPage>1){ filterPage--; loadFiltered(); } });
$filterNext.addEventListener("click", () => { if(filterPage<filterTotal){ filterPage++; loadFiltered(); } });

function showSkeletons(el, n=8){
  if(!el) return;
  el.innerHTML = "";
  el.classList.add("skeleton-row");
  for(let i=0;i<n;i++){
    const s = document.createElement("div");
    s.className = "skeleton-card";
    el.appendChild(s);
  }
}

function makeStripCard(m){
  const el = document.createElement("div");
  el.className = "strip-card";
  el.innerHTML = `
    ${m.poster ? `<img loading="lazy" src="${m.poster}" alt="">`
               : `<div style="width:140px;height:210px;background:var(--skeleton);border-radius:10px"></div>`}
    <div class="t">${esc(m.title)}</div>
    <div class="y">${m.year || "—"}</div>`;
  el.addEventListener("click", () => openWatch(m.id, m.type));
  return el;
}

function renderRail(id, items){
  const $rail = document.getElementById(id);
  if(!$rail) return;
  $rail.classList.remove("skeleton-row");
  $rail.innerHTML = "";
  items.forEach(m => $rail.appendChild(makeStripCard(m)));
}

function renderContinueRail(){
  const list = loadCW();
  if(!list.length){ $continueSection.hidden = true; return; }
  $continueSection.hidden = false;
  $continueRail.innerHTML = "";
  list.forEach(m => $continueRail.appendChild(makeStripCard(m)));
}

async function loadRails(){
  showSkeletons(document.getElementById("trendingMovies"));
  showSkeletons(document.getElementById("trendingTV"));
  showSkeletons(document.getElementById("upcoming"));
  showSkeletons(document.getElementById("topRated"));

  try {
    const [tM, tT, upcoming, tr] = await Promise.all([
      api(`/trending/movie/${currentTrend}`),
      api(`/trending/tv/${currentTrend}`),
      api("/movie/upcoming"),
      api("/movie/top_rated")
    ]);
    renderRail("trendingMovies", (tM.results||[]).slice(0,20).map(normalize));
    renderRail("trendingTV",     (tT.results||[]).slice(0,20).map(normalize));
    renderRail("upcoming",       (upcoming.results||[]).slice(0,20).map(normalize));
    renderRail("topRated",       (tr.results||[]).slice(0,20).map(normalize));
  } catch(e){
    console.error("loadRails error:", e);
    ["trendingMovies","trendingTV","upcoming","topRated"].forEach(id => {
        const el = document.getElementById(id);
        if(el) { el.classList.remove("skeleton-row"); el.innerHTML = `<div style="color:var(--dim);padding:10px;font-size:13px">Failed to load. Check connection.</div>`; }
    });
  }
}

if($trendToggle){
  $trendToggle.addEventListener("click", e => {
    const btn = e.target.closest("button[data-trend]");
    if(!btn) return;
    currentTrend = btn.dataset.trend;
    $trendToggle.querySelectorAll("button").forEach(b => b.classList.toggle("active", b === btn));
    showSkeletons(document.getElementById("trendingMovies"));
    showSkeletons(document.getElementById("trendingTV"));
    Promise.all([
      api(`/trending/movie/${currentTrend}`),
      api(`/trending/tv/${currentTrend}`)
    ]).then(([tM, tT]) => {
      renderRail("trendingMovies", (tM.results||[]).slice(0,20).map(normalize));
      renderRail("trendingTV",     (tT.results||[]).slice(0,20).map(normalize));
    }).catch(console.error);
  });
}

function posterCard(m){
  const card = document.createElement("div");
  card.className = "card";
  const saved = isWL(m.id);
  card.innerHTML = `
    <button class="wl-btn ${saved?'saved':''}" title="Watchlist">${saved?'✓':'+'}</button>
    <div class="poster">
      ${m.poster ? `<img loading="lazy" src="${m.poster}" alt="">`
                 : `<div class="noimg">no poster</div>`}
    </div>
    <div class="meta">
      <div class="title">${esc(m.title)}</div>
      <div class="year">${m.year || "—"}</div>
    </div>`;
  card.querySelector(".poster").addEventListener("click", () => openWatch(m.id, m.type));
  card.querySelector(".title").addEventListener("click", () => openWatch(m.id, m.type));
  card.querySelector(".wl-btn").addEventListener("click", e => {
    e.stopPropagation();
    const added = toggleWL(m);
    e.target.classList.toggle("saved", added);
    e.target.textContent = added ? "✓" : "+";
  });
  return card;
}

async function loadGrid(){
  $grid.classList.add("skeleton-grid");
  showSkeletons($grid, 12);
  $status.textContent = "";
  try{
    const data = query
      ? await api("/search/multi", {query, page})
      : await api("/movie/popular", {page});
    totalPages = Math.min(data.total_pages || 1, 500);
    const items = (data.results||[]).filter(r=>r.media_type!=='person').map(normalize);
    $grid.classList.remove("skeleton-grid");
    $grid.innerHTML = "";
    if(!items.length){ $status.textContent = "Nothing found."; return; }
    const frag = document.createDocumentFragment();
    items.forEach(m => frag.appendChild(posterCard(m)));
    $grid.appendChild(frag);
    $prev.disabled = page <= 1;
    $next.disabled = page >= totalPages;
  }catch(e){
    $grid.classList.remove("skeleton-grid");
    $grid.innerHTML = "";
    $status.textContent = "Error: " + e.message;
  }
}

/* view switching */
function switchView(which){
  $viewBrowse.hidden = which !== "browse";
  $viewSearch.hidden = which !== "search";
  $viewMyList.hidden = which !== "mylist";
  $viewWatch.hidden  = which !== "watch";
}

function showBrowseView(){
  switchView("browse");
  renderContinueRail();
}
function showSearchView(){
  switchView("search");
}
function showMyListView(){
  switchView("mylist");
  $myListGrid.innerHTML = "";
  const list = loadWL();
  if(!list.length){ $myListEmpty.hidden = false; return; }
  $myListEmpty.hidden = true;
  list.forEach(m => $myListGrid.appendChild(posterCard(m)));
}

/* inline watch */
function getSourceUrl(){
  const src = SOURCES[currentSource] || SOURCES[0];
  if(currentMedia.type === "tv"){
    return src.tv(currentMedia.id, currentSeason, currentEpisode);
  }
  return src.movie(currentMedia.id);
}

function renderSourceBar(){
  let bar = document.getElementById("sourceBar");
  if(!bar){
    bar = document.createElement("div");
    bar.id = "sourceBar";
    bar.className = "tv-bar";
    bar.style.cssText = "display:flex;gap:8px;flex-wrap:wrap;align-items:center;";
    $playerFrame.parentNode.insertBefore(bar, $playerFrame.nextSibling);
  }
  bar.innerHTML = `<span style="color:var(--dim);font-size:12px;margin-right:4px">Server:</span>` +
    SOURCES.map((s,i) =>
      `<button class="action-btn ${i===currentSource?'active':''}" data-src="${i}" style="padding:5px 10px;font-size:12px">${s.name}</button>`
    ).join("");
  bar.querySelectorAll("button[data-src]").forEach(btn => {
    btn.addEventListener("click", () => {
      currentSource = Number(btn.dataset.src);
      renderSourceBar();
      renderPlayer();
    });
  });
}

function renderPlayer(){
  if(!currentMedia) return;
  const url = getSourceUrl();
  $playerFrame.innerHTML = `
    <iframe
      src="${url}"
      allowfullscreen
      allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
      referrerpolicy="origin"
      frameborder="0"
      style="width:100%;height:100%;border:0;position:absolute;inset:0"
    ></iframe>`;
  renderSourceBar();
}

async function buildTVBar(){
  if(currentMedia.type !== "tv"){ $tvBar.hidden = true; return; }
  $tvBar.hidden = false;
  try{
    const d = await api(`/tv/${currentMedia.id}`);
    const seasons = (d.seasons || []).filter(s => s.season_number > 0);
    $seasonSel.innerHTML = seasons.map(s =>
      `<option value="${s.season_number}">Season ${s.season_number}</option>`).join("");
    currentSeason = seasons[0]?.season_number || 1;
    currentEpisode = 1;
    $episodeIn.value = 1;
    $seasonSel.value = currentSeason;
    $seasonSel.onchange = () => {
      currentSeason = Number($seasonSel.value);
      currentEpisode = 1;
      $episodeIn.value = 1;
      renderPlayer();
    };
    $episodeGo.onclick = () => {
      currentEpisode = Math.max(1, Number($episodeIn.value) || 1);
      renderPlayer();
    };
  }catch(e){ console.error(e); }
}

async function loadWatchDetails(){
  try{
    const d = await api(`/${currentMedia.type}/${currentMedia.id}`);
    const m = normalize(d);

    document.getElementById("wTitle").textContent = m.title;

    let runtimeText = "";
    if(currentMedia.type === "movie" && d.runtime){
      runtimeText = ` · ${d.runtime} min`;
    } else if(currentMedia.type === "tv" && d.episode_run_time && d.episode_run_time.length){
      runtimeText = ` · ${d.episode_run_time[0]} min/ep`;
    }

    document.getElementById("wSub").textContent =
      `${m.year || "—"}${m.rating ? " · ★ " + Number(m.rating).toFixed(1) : ""}${runtimeText}`;

    document.getElementById("wTagline").textContent = d.tagline ? `"${d.tagline}"` : "";
    document.getElementById("wOverview").textContent = d.overview || m.overview;

    document.getElementById("iGenre").textContent = (d.genres || []).map(g => g.name).join(", ") || "—";
    document.getElementById("iRelease").textContent = (d.release_date || d.first_air_date) || "—";

    if(currentMedia.type === "movie" && d.runtime){
      document.getElementById("iDuration").textContent = `${d.runtime} min`;
    } else if(currentMedia.type === "tv" && d.episode_run_time && d.episode_run_time.length){
      document.getElementById("iDuration").textContent = `${d.episode_run_time[0]} min / episode`;
    } else {
      document.getElementById("iDuration").textContent = "—";
    }

    let countries = "";
    if(d.production_countries && d.production_countries.length){
      countries = d.production_countries.map(c => c.name).join(", ");
    } else if(d.origin_country && d.origin_country.length){
      countries = d.origin_country.join(", ");
    }
    document.getElementById("iCountry").textContent = countries || "—";

    /* credits */
    const credits = await api(`/${currentMedia.type}/${currentMedia.id}/credits`).catch(() => null);
    if(credits){
      if(credits.cast && credits.cast.length){
        document.getElementById("iStars").textContent =
          credits.cast.slice(0, 5).map(c => c.name).join(", ") || "—";
      }
      if(credits.crew && credits.crew.length){
        let director = credits.crew.find(c => c.job === "Director");
        if(!director && currentMedia.type === "tv"){
          director = credits.crew.find(c => c.job === "Creator" || c.job === "Executive Producer");
        }
        if(director) document.getElementById("iDirector").textContent = director.name;
        else document.getElementById("iDirector").textContent = "—";
      } else {
        document.getElementById("iDirector").textContent = "—";
      }
    } else {
      document.getElementById("iStars").textContent = "—";
      document.getElementById("iDirector").textContent = "—";
    }

    /* trailer */
    const videos = await api(`/${currentMedia.type}/${currentMedia.id}/videos`).catch(() => null);
    window._trailerKey = null;
    if(videos && videos.results){
      const tr = videos.results.find(v => v.site === "YouTube" && (v.type === "Trailer" || v.type === "Teaser"));
      if(tr) window._trailerKey = tr.key;
    }

    /* actions */
    const saved = isWL(m.id);
    $actions.innerHTML = `
      <button class="action-btn ${saved ? 'active' : ''}" id="wlBtn">
        ${saved ? '✓ In Watchlist' : '+ Add to Watchlist'}
      </button>
      <button class="action-btn" id="shareBtn">↗ Share</button>
      <button class="action-btn" id="trailerBtn">▶ Trailer</button>`;

    document.getElementById("wlBtn").addEventListener("click", e => {
      const added = toggleWL(m);
      e.target.classList.toggle("active", added);
      e.target.textContent = added ? '✓ In Watchlist' : '+ Add to Watchlist';
    });

    document.getElementById("shareBtn").addEventListener("click", async () => {
      const url = `${location.origin}${location.pathname}?id=${m.id}&type=${m.type}`;
      try{
        await navigator.clipboard.writeText(url);
        const btn = document.getElementById("shareBtn");
        btn.textContent = "✓ Copied!";
        setTimeout(() => btn.textContent = "↗ Share", 1500);
      }catch{ prompt("Copy this link:", url); }
    });

    document.getElementById("trailerBtn").addEventListener("click", () => {
      if(!window._trailerKey) return;
      $trailerWrap.innerHTML = `<iframe src="https://www.youtube.com/embed/${window._trailerKey}?autoplay=1" allow="autoplay; encrypted-media"allowfullscreen></iframe>`;
      $trailerModal.hidden = false;
    });

    addCW(m);
  }catch(e){
    console.error("loadWatchDetails error:", e);
    document.getElementById("wTitle").textContent = "Error loading details";
    document.getElementById("wOverview").textContent = e.message;
  }
}

function skeletonRec(n = 6){
  $recRail.innerHTML = "";
  $recWrap.classList.add("skeleton-rail");
  for(let i = 0; i < n; i++){
    const s = document.createElement("div");
    s.className = "rec-skel";
    s.innerHTML = `<div class="thumb"></div><div class="lines"><div></div><div></div></div>`;
    $recRail.appendChild(s);
  }
}

async function loadRecommendations(){
  skeletonRec(6);
  try{
    const recs = await api(`/${currentMedia.type}/${currentMedia.id}/recommendations`).catch(() => ({ results: [] }));
    renderRecRail((recs.results || []).slice(0, 12).map(normalize));
  }catch(e){ console.error("loadRecommendations error:", e); }
}

function renderRecRail(items){
  $recWrap.classList.remove("skeleton-rail");
  if(!items.length){
    $recRail.innerHTML = `<div style="color:var(--dim);font-size:13px;padding:8px">No recommendations.</div>`;
    return;
  }
  $recRail.innerHTML = "";
  items.forEach(m => {
    const el = document.createElement("div");
    el.className = "rec-item";
    el.innerHTML = `
      ${m.poster
        ? `<img loading="lazy" src="${m.poster}" alt="">`
        : `<div style="width:44px;height:66px;background:var(--skeleton);border-radius:6px"></div>`}
      <div class="meta">
        <div class="t">${esc(m.title)}</div>
        <div class="y">${m.year || "—"}</div>
      </div>`;
    el.addEventListener("click", () => openWatch(m.id, m.type));
    $recRail.appendChild(el);
  });
}

async function openWatch(id, type){
  currentMedia = { id: String(id), type: type || "movie" };
  currentSeason = 1; currentEpisode = 1;
  switchView("watch");
  window.scrollTo({ top: 0, behavior: "smooth" });
  renderPlayer();
  await buildTVBar();
  await loadWatchDetails();
  await loadRecommendations();

  const newUrl = `${location.pathname}?id=${currentMedia.id}&type=${currentMedia.type}`;
  history.pushState({ view: "watch", id: currentMedia.id, type: currentMedia.type }, "", newUrl);
}

/* ---------- event wiring ---------- */

$home.addEventListener("click", () => {
  history.pushState({ view: "browse" }, "", location.pathname);
  showBrowseView();
  $q.value = "";
  $ac.classList.remove("open");
  $ac.innerHTML = "";
});

$myListBtn.addEventListener("click", () => {
  history.pushState({ view: "mylist" }, "", location.pathname + "#mylist");
  showMyListView();
});

$watchBack.addEventListener("click", () => {
  history.pushState({ view: "browse" }, "", location.pathname);
  showBrowseView();
});

$form.addEventListener("submit", e => {
  e.preventDefault();
  const q = $q.value.trim();
  if(!q) return;
  query = q;
  page = 1;
  $ac.classList.remove("open");
  showSearchView();
  loadGrid();
  history.pushState({ view: "search", query }, "", location.pathname + "?q=" + encodeURIComponent(query));
});

$prev.addEventListener("click", () => {
  if(page > 1){ page--; loadGrid(); window.scrollTo({ top: 0, behavior: "smooth" }); }
});
$next.addEventListener("click", () => {
  if(page < totalPages){ page++; loadGrid(); window.scrollTo({ top: 0, behavior: "smooth" }); }
});

/* theme */
$themeBtn.addEventListener("click", () => {
  const cur = document.documentElement.getAttribute("data-theme") || "dark";
  const next = cur === "dark" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", next);
  localStorage.setItem(THEME_KEY, next);
});

/* font size */
$fontBtn.addEventListener("click", () => {
  let scale = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--font-scale")) || 1;
  scale = scale >= 1.25 ? 0.9 : +(scale + 0.15).toFixed(2);
  document.documentElement.style.setProperty("--font-scale", scale);
  localStorage.setItem(FONT_KEY, scale);
});

/* random movie */
$randomBtn.addEventListener("click", async () => {
  try{
    const pageNum = Math.floor(Math.random() * 20) + 1;
    const data = await api("/movie/popular", { page: pageNum });
    const items = (data.results || []).filter(r => r.poster_path);
    if(!items.length) return;
    const pick = items[Math.floor(Math.random() * items.length)];
    openWatch(pick.id, "movie");
  }catch(e){ console.error(e); }
});

/* trailer modal close */
$trailerClose.addEventListener("click", () => {
  $trailerModal.hidden = true;
  $trailerWrap.innerHTML = "";
});
$trailerModal.addEventListener("click", e => {
  if(e.target === $trailerModal){
    $trailerModal.hidden = true;
    $trailerWrap.innerHTML = "";
  }
});

/* back to top */
window.addEventListener("scroll", () => {
  $backToTop.classList.toggle("visible", window.scrollY > 400);
});
    $backToTop.addEventListener("click", () => {
  window.scrollTo({ top: 0, behavior: "smooth" });
});

/* autocomplete */
let acTimer = null;
$q.addEventListener("input", () => {
  clearTimeout(acTimer);
  const val = $q.value.trim();
  if(val.length < 2){ $ac.classList.remove("open"); $ac.innerHTML = ""; return; }
  acTimer = setTimeout(async () => {
    try{
      const data = await api("/search/multi", { query: val, page: 1 });
      const items = (data.results || [])
        .filter(r => r.media_type !== "person" && (r.poster_path || r.profile_path))
        .slice(0, 8)
        .map(normalize);
      if(!items.length){ $ac.classList.remove("open"); $ac.innerHTML = ""; return; }
      $ac.innerHTML = items.map(m => `
        <div class="ac-item" data-id="${m.id}" data-type="${m.type}">
          ${m.poster ? `<img src="${m.poster}" alt="">` : `<div style="width:30px;height:45px;background:var(--skeleton);border-radius:4px"></div>`}
          <div class="ac-meta">
            <div class="ac-title">${esc(m.title)}</div>
            <div class="ac-year">${m.year || "—"} · ${m.type}</div>
          </div>
        </div>`).join("");
      $ac.classList.add("open");
      $ac.querySelectorAll(".ac-item").forEach(el => {
        el.addEventListener("click", () => {
          $ac.classList.remove("open");
          $q.value = "";
          openWatch(el.dataset.id, el.dataset.type);
        });
      });
    }catch(e){ console.error(e); }
  }, 280);
});

document.addEventListener("click", e => {
  if(!$ac.contains(e.target) && e.target !== $q){
    $ac.classList.remove("open");
  }
});

/* history / deep links */
window.addEventListener("popstate", e => {
  const st = e.state;
  if(st && st.view === "watch" && st.id){
    openWatch(st.id, st.type || "movie");
    } else if(st && st.view === "search"){
    query = st.query || "";
    $q.value = query;
    page = 1;
    showSearchView();
    loadGrid();
  } else if(st && st.view === "mylist"){
    showMyListView();
  } else {
    showBrowseView();
  }
});

/* boot */
(function init(){
  const params = new URLSearchParams(location.search);
  const id = params.get("id");
  const type = params.get("type") || "movie";
  const qParam = params.get("q");

  if(id){
    openWatch(id, type);
  } else if(qParam){
    query = qParam;
    $q.value = query;
    page = 1;
    showSearchView();
    loadGrid();
  } else if(location.hash === "#mylist"){
    showMyListView();
  } else {
    showBrowseView();
    loadRails();
  }
})();
