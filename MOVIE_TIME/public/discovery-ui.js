'use strict';
const searchDialog=document.querySelector('#globalSearchDialog'),globalInput=document.querySelector('#globalSearchInput'),globalResults=document.querySelector('#globalSearchResults');
let searchCategory='content',searchTimer,searchGeneration=0;
let historyItems=[];try{historyItems=JSON.parse(localStorage.getItem('movie-time-search-history')||'[]').filter(x=>typeof x==='string').slice(0,8)}catch{}
function rememberSearch(q){q=q.trim().slice(0,100);if(!q)return;historyItems=[q,...historyItems.filter(x=>x!==q)].slice(0,8);try{localStorage.setItem('movie-time-search-history',JSON.stringify(historyItems))}catch{}}
function searchMessage(title,description=''){return '<div class="search-empty"><strong>'+escapeHTML(title)+'</strong>'+(description?'<p>'+escapeHTML(description)+'</p>':'')+'</div>'}
function searchEntry(t){return '<button class="search-result" type="button" data-search-title="'+escapeHTML(t.id)+'"><span class="search-result-icon">▣</span><span><b>'+escapeHTML(t.name)+'</b><small>'+escapeHTML(t.type+(t.year?' · '+t.year:''))+'</small></span><span class="result-chevron">›</span></button>'}
function openGlobalSearch(){searchDialog.showModal();document.body.classList.add('dialog-open');globalInput.focus();runGlobalSearch()}
async function runGlobalSearch(){
 const q=globalInput.value.trim(),term=searchNormalize(q),generation=++searchGeneration;
 if(!q){globalResults.innerHTML=historyItems.length?'<div class="search-history-head"><b>Recent searches</b><button data-clear-history type="button">Clear</button></div>'+historyItems.map(x=>'<button type="button" class="history-item" data-history="'+escapeHTML(x)+'">◷ '+escapeHTML(x)+'</button>').join(''):searchMessage('No recent searches','Your search history will appear here.');return}
 if(searchCategory==='content'){
  const result=[];const words=term.split(' ').filter(Boolean);for(const t of titles){const name=searchNormalize(t.name);if(!words.every(w=>name.includes(w)||t.searchText?.includes(w)))continue;const score=name===term?0:name.startsWith(term)?1:name.includes(term)?2:3;result.push([score,t]);if(result.length>5000)break}
  result.sort((a,b)=>a[0]-b[0]||((imdbInfo(b[1]).votes||0)-(imdbInfo(a[1]).votes||0)));
  globalResults.innerHTML=result.length?result.slice(0,18).map(x=>searchEntry(x[1])).join('')+'<button class="auth-primary" type="button" data-search-all-results>View all content results</button>':searchMessage('No matching titles','Try another title or use Explore to search online.')+'<button class="auth-primary" type="button" data-search-all-results>Search the catalogue</button>';return;
 }
 if(searchCategory==='collections'){
  const matches=state.collections.filter(c=>searchNormalize(c.name).includes(term));globalResults.innerHTML=matches.length?matches.map(c=>'<button type="button" class="search-result" data-search-collection><span class="search-result-icon">▤</span><span><b>'+escapeHTML(c.name)+'</b><small>'+c.items.length+' saved titles</small></span></button>').join(''):searchMessage('No matching personal collections','Create a collection from your library.');return;
 }
 if(searchCategory==='users'){
  const name=accountView.signedIn?accountView.name:state.profile;
  globalResults.innerHTML=searchNormalize(name).includes(term)?'<button class="search-result" data-search-profile><span class="search-result-icon">◉</span><span><b>'+escapeHTML(name)+'</b><small>Your private profile</small></span></button>':searchMessage('No matching private profile','Public user discovery is not enabled in this local project.');return;
 }
 if(q.length<2){globalResults.innerHTML=searchMessage('Enter at least 2 characters');return}
 globalResults.innerHTML=searchMessage('Searching cast and crew…');
 try{
  const response=await fetch('/api/people?q='+encodeURIComponent(q),{cache:'no-store'});const data=await response.json();if(generation!==searchGeneration)return;if(!response.ok)throw Error(data.error);
  globalResults.innerHTML=data.results.length?data.results.map(person=>'<div class="person-result"><div><strong>'+escapeHTML(person.name)+'</strong><small>'+escapeHTML(person.roles.join(' · ').replaceAll('_',' '))+'</small></div><div class="person-titles">'+person.titles.map(id=>sourceMap.get(id)||get(id)).filter(Boolean).slice(0,4).map(t=>'<button data-search-title="'+escapeHTML(t.id)+'">'+escapeHTML(t.name)+'</button>').join('')+'</div></div>').join(''):searchMessage('No matching credited names','Try another spelling. Credits are based on available IMDb data.');
 }catch(e){if(generation===searchGeneration)globalResults.innerHTML=searchMessage('Cast search unavailable','Check that the local server is running.')}
}
globalInput.addEventListener('input',()=>{clearTimeout(searchTimer);searchTimer=setTimeout(runGlobalSearch,180)});
globalInput.addEventListener('keydown',e=>{if(e.key==='Enter'){rememberSearch(globalInput.value);void runGlobalSearch()}});
searchDialog.addEventListener('close',()=>{document.body.classList.remove('dialog-open');searchGeneration++});
document.addEventListener('click',e=>{
 const x=e.target.closest('button');if(!x)return;
 if(x.matches('[data-global-search]'))openGlobalSearch();
 if(x.matches('[data-search-close]'))searchDialog.close();
 if(x.dataset.searchTab){searchCategory=x.dataset.searchTab;searchDialog.querySelectorAll('[data-search-tab]').forEach(b=>{b.classList.toggle('active',b===x);b.setAttribute('aria-pressed',String(b===x))});void runGlobalSearch()}
 if(x.hasAttribute('data-clear-history')){historyItems=[];try{localStorage.removeItem('movie-time-search-history')}catch{};void runGlobalSearch()}
 if(x.dataset.history){globalInput.value=x.dataset.history;void runGlobalSearch()}
 if(x.dataset.searchTitle){rememberSearch(globalInput.value);searchDialog.close();openDetail(x.dataset.searchTitle)}
 if(x.hasAttribute('data-search-all-results')){rememberSearch(globalInput.value);const q=globalInput.value;searchDialog.close();document.querySelector('#search').value=q;updateSearchChrome();syncSearch()}
 if(x.hasAttribute('data-search-collection')){rememberSearch(globalInput.value);searchDialog.close();navigate('collections')}
 if(x.hasAttribute('data-search-profile')){rememberSearch(globalInput.value);searchDialog.close();navigate('profile')}
 if(x.hasAttribute('data-email-inquiry')){const output=document.querySelector('#inquiryDraft');if(output){location.href='mailto:movietimexenjoymovies@gmail.com?subject='+encodeURIComponent('MOVIE TIME inquiry')+'&body='+encodeURIComponent(output.value)}}
});
document.querySelector('#search').addEventListener('keydown',e=>{if(e.key==='Enter')rememberSearch(e.target.value)});
document.querySelector('.auth-terms')?.addEventListener('click',e=>{if(e.target.closest('a'))authDialog().close()});
initAccount();
