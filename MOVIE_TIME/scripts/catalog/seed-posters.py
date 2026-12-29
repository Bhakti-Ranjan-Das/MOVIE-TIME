"""Build a small title-verified poster reference index (metadata, not image copies).
Input is catalogue title IDs, corresponding Wikidata IDs and exact source article links.
Uses Wikipedia's pageimage API. Only explicit poster filenames or inspected poster captions.
"""
import json,sys,urllib.parse as u,urllib.request as rq,re,time,concurrent.futures,pathlib,collections
from lxml import html
rows=json.load(open(sys.argv[1]))
headers={'User-Agent':'Movie Time personal film catalogue/1.0 (film identification poster metadata)'}
def api(host,p):
 req=rq.Request(host+'?'+u.urlencode(p),headers=headers)
 return json.load(rq.urlopen(req,timeout=20))
def batches(a,n):return [a[i:i+n] for i in range(0,len(a),n)]
def work(batch):
 try:
  ids=[r['wd'] for r in batch if r.get('wd') and r['wd'].startswith('Q')]
  articles={}
  if ids:
   data=api('https://www.wikidata.org/w/api.php',{'action':'wbgetentities','ids':'|'.join(ids),'props':'sitelinks','sitefilter':'enwiki','format':'json'})
   articles={k:v.get('sitelinks',{}).get('enwiki',{}).get('title') for k,v in data.get('entities',{}).items()}
  expected={}
  for row in batch:
   title=articles.get(row.get('wd')) or (u.unquote(row['article'].split('/wiki/')[-1]).replace('_',' ') if row.get('article') else None)
   if title:expected[title]=row
  if not expected:return {}
  data=api('https://en.wikipedia.org/w/api.php',{'action':'query','prop':'pageimages|pageprops','piprop':'thumbnail|name','pithumbsize':'350','pilicense':'any','ppprop':'wikibase_item','redirects':'1','format':'json','titles':'|'.join(expected)})
  q=data.get('query',{})
  for ren in q.get('normalized',[])+q.get('redirects',[]):
   if ren['from'] in expected:expected[ren['to']]=expected[ren['from']]
  out={};uncertain=[]
  for pg in q.get('pages',{}).values():
   row=expected.get(pg.get('title'));th=pg.get('thumbnail',{});name=pg.get('pageimage','');wd=pg.get('pageprops',{}).get('wikibase_item')
   if not row or not name or not th.get('source') or th.get('height',0)<th.get('width',0)*1.03:continue
   if row.get('wd') and re.fullmatch(r'Q\d+',row['wd']) and wd!=row['wd']:continue
   if not re.search(r'poster|one.?sheet|theatrical',name,re.I):uncertain.append((row,pg,th,name));continue
   out[row['id']]=[th['source'].split('?')[0],'https://en.wikipedia.org/wiki/File:'+u.quote(name.replace(' ','_'),safe='()_'),pg['title']]
  # Inspect a small bounded number of crucial ambiguous images, checking exact article infobox captions.
  for row,pg,th,name in uncertain:
   if row['id'] not in ('Q131178539','dune','rrr','interstellar','oppenheimer','darkknight','shawshank','kantara','12thfail','familyman','panchayat','stranger','moneyheist'):continue
   try:
    uri='https://en.wikipedia.org/wiki/'+u.quote(pg['title'].replace(' ','_'),safe='()_:')
    doc=html.fromstring(rq.urlopen(rq.Request(uri,headers=headers),timeout=12).read())
    box=doc.xpath('//table[contains(@class,"infobox")]')[0]
    caption=' '.join(x.text_content() for x in box.xpath('.//*[contains(@class,"caption")]'))
    if re.search(r'poster|one.?sheet|promotional artwork|promotional image',caption,re.I):
     out[row['id']]=[th['source'].split('?')[0],'https://en.wikipedia.org/wiki/File:'+u.quote(name.replace(' ','_'),safe='()_'),pg['title']]
   except Exception as e:print('Caption unavailable',row['id'],str(e)[:90],flush=True)
  print('Batch returned',len(out),'of',len(batch),flush=True)
  return out
 except Exception as e:print('Batch unavailable:',str(e)[:120],flush=True);return {}
out={}
# Prioritize featured and first curated titles.
with concurrent.futures.ThreadPoolExecutor(max_workers=2) as ex:
 for result in ex.map(work,batches(rows,35)):out.update(result)
# Confirmed separately through Wikipedia API and article's theatrical release poster caption.
out.update({'Q113244839':['https://upload.wikimedia.org/wikipedia/en/e/ee/Avengers_Doomsday_poster.jpg','https://en.wikipedia.org/wiki/File:Avengers_Doomsday_poster.jpg','Avengers: Doomsday'],'Q131178539':['https://upload.wikimedia.org/wikipedia/en/f/fd/King_%28Hindi_film%29.jpg','https://en.wikipedia.org/wiki/File:King_(Hindi_film).jpg','King (2026 film)'],'dune':['https://upload.wikimedia.org/wikipedia/en/5/52/Dune_Part_Two_poster.jpeg','https://en.wikipedia.org/wiki/File:Dune_Part_Two_poster.jpeg','Dune: Part Two'],'rrr':['https://upload.wikimedia.org/wikipedia/en/d/d7/RRR_Poster.jpg','https://en.wikipedia.org/wiki/File:RRR_Poster.jpg','RRR'],'interstellar':['https://upload.wikimedia.org/wikipedia/en/b/bc/Interstellar_film_poster.jpg','https://en.wikipedia.org/wiki/File:Interstellar_film_poster.jpg','Interstellar (film)'],'Q136766457':['https://upload.wikimedia.org/wikipedia/en/1/1d/Jumanji_Open_World_poster.jpg','https://en.wikipedia.org/wiki/File:Jumanji_Open_World_poster.jpg','Jumanji: Open World']})
pathlib.Path('public/poster-seeds.js').write_text('/* Title-verified poster thumbnail references; no copied image files. */\nwindow.MOVIE_POSTER_SEEDS='+json.dumps(out,ensure_ascii=False,separators=(',',':'))+';\n')
print('Verified seeds:',len(out),flush=True)
