"""Build release supplements from factual Wikipedia release lists and pageprops.
Run with Python 3 + lxml, providing downloaded list HTML files in the input directory.
Preserves Wikidata IDs where available; unresolved new titles get deterministic local IDs.
"""
import sys, json, re, hashlib, unicodedata, urllib.request, urllib.parse, datetime, pathlib, collections, concurrent.futures
from lxml import html
root=pathlib.Path(sys.argv[1] if len(sys.argv)>1 else '/tmp')
public=pathlib.Path('public')
base='https://en.wikipedia.org/wiki/'
pages={f'List_of_{k}_films_of_2026':lang for k,lang in [('American','English'),('British','English'),('Hindi','Hindi'),('Tamil','Tamil'),('Telugu','Telugu'),('Kannada','Kannada'),('Malayalam','Malayalam'),('Odia','Odia'),('Bengali','Bengali'),('Marathi','Marathi')]}
marvel='List_of_Marvel_Cinematic_Universe_films'
other='List_of_films_based_on_Marvel_Comics_publications'
def norm(s):
 return re.sub(r'[^\w]+',' ',unicodedata.normalize('NFKC',s).casefold()).strip()
def txt(c):
 if c is None:return ''
 return ' '.join(c.text_content().split()).strip()
def title_info(c):
 name=txt(c).strip(' †‡#*+')
 a=c.xpath('.//a[(starts-with(@href,"./") or starts-with(@href,"https://en.wikipedia.org/wiki/") or starts-with(@href,"/wiki/")) and not(contains(@href,"redlink"))]')
 article=''
 if a:
  h=a[0].get('href').split('/wiki/')[-1].removeprefix('./')
  if not h.startswith(('File:','Help:','Template:','Wikipedia:','Category:')):
   article=urllib.parse.unquote(h.split('#')[0]).replace('_',' ')
 return name,article
def grid(t):
 active={}
 for row in t.xpath('./tbody/tr|./tr'):
  cells={i:c for i,(c,n) in active.items()}
  active={i:(c,n-1) for i,(c,n) in active.items() if n>1}
  col=0
  for c in row.xpath('./th|./td'):
   while col in cells:col+=1
   span=int(c.get('colspan') or '1'); rowspan=int(c.get('rowspan') or '1')
   for i in range(col,col+span):
    cells[i]=c
    if rowspan>1:active[i]=(c,rowspan-1)
   col+=span
  yield [cells.get(i) for i in range(max(cells,default=-1)+1)]
def clean_people(c):
 if c is None:return ''
 # Read factual names, preserve separations for stacked list items.
 li=c.xpath('.//li')
 if li:return ', '.join(txt(x) for x in li if txt(x))[:500]
 s=txt(c)
 return '' if s in ('TBA','—','–','N/A') else s[:500]
def parse_date(month,day,year=2026):
 m=re.sub('[^a-z]','',month.lower())[:3]
 try:return datetime.date(year,['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'].index(m)+1,int(day)).isoformat()
 except (ValueError,TypeError):return ''
def readpage(page):
 r=html.parse(str(root/(page+'.html')))
 for e in r.xpath('//style|//sup|//span[contains(@class,"sortkey")]|//span[contains(@class,"flagicon")]'):e.drop_tree()
 return r.xpath('//table[contains(@class,"wikitable")]')
records=[]
def record(c,year,language,date,page,franchise='',director='',cast=''):
 name,article=title_info(c)
 if not name or len(name)>200 or name.lower() in ('tba','title','untitled','—','–','unknown','film') or name.startswith(('To be announced','Untitled ')):return
 records.append(dict(name=name,article=article,year=year,language=language,date=date,source=page,franchise=franchise,director=director,cast=cast))
for page,language in pages.items():
 for table in readpage(page):
  rows=list(grid(table))
  if not rows:continue
  head=[txt(c).lower() for c in rows[0]]
  if 'title' not in head or not ('opening' in head or ('director' in head and 'cast' in head)):continue
  ti=head.index('title')
  for row in rows[1:]:
   if len(row)<=ti or row[ti] is None:continue
   date=parse_date(txt(row[0]),txt(row[1])) if 'opening' in head and len(row)>2 else ''
   def get_col(label):return row[head.index(label)] if label in head and head.index(label)<len(row) else None
   record(row[ti],2026,language,date,page,director=clean_people(get_col('director')),cast=clean_people(get_col('cast')))
for table in readpage(marvel)[:6]:
 rows=list(grid(table))
 for row in rows[1:]:
  if len(row)<3:continue
  m=re.search(r'\d{4}-\d{2}-\d{2}',txt(row[1]))
  if not m:continue
  date=m.group()
  record(row[0],int(date[:4]),'English',date,marvel,'MCU',clean_people(row[2]))
for table in readpage(other)[:1]:
 rows=list(grid(table))
 for row in rows[1:]:
  if len(row)<2:continue
  m=re.match(r'\d{4}',txt(row[0]))
  if m:record(row[1],int(m.group()),'English','',other,'Marvel')
print('Parsed:',len(records),collections.Counter(r['source'] for r in records),flush=True)
# Resolve page titles through Wikipedia's pageprops API, batches <= 50; redirects included.
titles=sorted(set(r['article'] for r in records if r['article']))
def lookup(batch):
 params={'action':'query','prop':'pageprops','ppprop':'wikibase_item','redirects':'1','format':'json','titles':'|'.join(batch)}
 try:
  req=urllib.request.Request('https://en.wikipedia.org/w/api.php?'+urllib.parse.urlencode(params),headers={'User-Agent':'Movie Time personal movie catalogue/1.0 (metadata lookup)'})
  q=json.load(urllib.request.urlopen(req,timeout=18)).get('query',{})
  result={p['title']:p.get('pageprops',{}).get('wikibase_item') for p in q.get('pages',{}).values()}
  for x in reversed(q.get('normalized',[])+q.get('redirects',[])):result[x['from']]=result.get(x['to'])
  return {k:v for k,v in result.items() if v}
 except Exception as e:
  print('Lookup unavailable for batch:',str(e)[:150],flush=True);return {}
cached=pathlib.Path('/tmp/movie-time-pageprops.json')
if cached.exists() and cached.stat().st_size>2:mapping=json.loads(cached.read_text())
else:
 mapping={}
 with concurrent.futures.ThreadPoolExecutor(max_workers=6) as ex:
  for result in ex.map(lookup,[titles[i:i+45] for i in range(0,len(titles),45)]):mapping.update(result)
 cached.write_text(json.dumps(mapping))
print('QID resolution:',len(mapping),'of',len(titles),flush=True)
raw=(public/'catalog-data.js').read_text()
existing=json.JSONDecoder().raw_decode(raw[raw.index('window.MOVIE_CATALOG=')+len('window.MOVIE_CATALOG='):])[0]
by_id={r[0]:r for r in existing};by_name=collections.defaultdict(list)
for r in existing:
 if r[3]!='Movie':continue
 for a in [r[1],*(r[7] if len(r)>7 and isinstance(r[7],list) else [])]:by_name[(norm(a),r[2])].append(r)
out={}
for r in records:
 name,year,lang,article=r['name'],r['year'],r['language'],r['article']
 q=mapping.get(article)
 # Prefer article's canonical Wikidata ID; only use matching name + year + language if no canonical ID.
 if not q:
  matches={x[0]:x for x in by_name.get((norm(name),year),[]) if lang in x[4]}
  if len(matches)==1:q=next(iter(matches))
 if not q:
  q='M'+hashlib.sha256((('article:'+article) if article else f'{lang}|{year}|{norm(name)}').encode()).hexdigest()[:16]
 if q in by_id and by_id[q][3]!='Movie':continue
 if q not in out:out[q]=[q,name,year,[lang],r['date'],r['source'],article,r['franchise'],[],r['director'],r['cast']]
 else:
  x=out[q]
  if lang not in x[3]:x[3].append(lang)
  if name!=x[1] and name not in x[8]:x[8].append(name)
  if r['franchise']=='MCU' or r['franchise'] and not x[7]:x[7]=r['franchise']
  if r['date'] and (not x[4] or r['source']==marvel):x[4]=r['date']
  if not x[9]:x[9]=r['director']
  if not x[10]:x[10]=r['cast']
# Prefer prior fixed release dates for marquee films only where the current sources supply none.
aliases={'Q136766457':['Jumangi','Jumanji 2026','Jumanji 4','Jumanji Open World'],'Q113244839':['Doomsdays','Avengers Doomsdays','Doomsday','Avengers 5'],'Q131178539':['King SRK','King Shah Rukh Khan','King 2026'],'Q113244935':['Spiderman Brand New Day','Spider Man Brand New Day']}
for id,a in aliases.items():
 if id not in out and id in by_id:
  r=by_id[id];out[id]=[id,r[1],r[2],r[4],'',marvel if id in ('Q113244839','Q113244935') else ('List_of_Hindi_films_of_2026' if id=='Q131178539' else 'List_of_American_films_of_2026'),'', 'MCU' if id in ('Q113244839','Q113244935') else '',[], '', '']
 if id in out:out[id][8]=list(dict.fromkeys(out[id][8]+a))
# Do not inject malformed rows from table separators.
rows=[x for x in out.values() if not re.match(r'^(?:january|february|march|april|may|june|july|august|september|october|november|december)$',x[1],re.I)]
(public/'release-catalog.js').write_text('/* Factual film titles, dates and credits from the indicated Wikipedia release lists; Wikidata identifiers from Wikipedia pageprops. */\nwindow.MOVIE_RELEASE_EXPANSION='+json.dumps(rows,ensure_ascii=False,separators=(',',':'))+';\n')
print('Final:',len(rows),'new IDs:',sum(x[0] not in by_id for x in rows),'2026:',sum(x[2]==2026 for x in rows),'dated',sum(bool(x[4]) for x in rows),'franchise',collections.Counter(x[7] for x in rows),'local IDs',sum(x[0][0]=='M' for x in rows),flush=True)
for x in rows:
 if re.search('Jumanji|Doomsday|^King$|Super Mario Galaxy|Raja Saab|Jana Nayagan|Vrushakarma|^Iron Man$',x[1],re.I):print(x[:8],flush=True)
