import test from 'node:test';
import assert from 'node:assert/strict';
import {cleanItem,posterReference,tvmazeReference,resolvePosters,handlePosters} from '../lib/movie-posters.mjs';
const page={title:'Test Film',pageimage:'Test_Film_poster.jpg',thumbnail:{source:'https://upload.wikimedia.org/wikipedia/en/a/aa/Test_Film_poster.jpg?param=1',width:270,height:400},pageprops:{wikibase_item:'Q99999991'}};
test('reject mismatched film IDs, non-poster stills, landscape images and unrelated image hosts',()=>{
 const item={id:'Q99999991',wd:'Q99999991'};
 assert.ok(posterReference(page,'en',item));
 assert.equal(posterReference(page,'en',{...item,wd:'Q99999992'}),null);
 assert.equal(posterReference({...page,pageimage:'Actor Portrait.jpg'},'en',item),null);
 assert.equal(posterReference({...page,thumbnail:{...page.thumbnail,width:900}},'en',item),null);
 assert.equal(posterReference({...page,thumbnail:{...page.thumbnail,source:'https://example.com/poster.jpg'}},'en',item),null);
 assert.ok(posterReference({...page,pageimage:'Test Film.jpg'},'en',item,'Theatrical release poster'));
 assert.equal(cleanItem({id:'bad" onclick="x',wd:'Q99999991'}),null);
});
test('resolve the exact source article and return poster references; no unrelated fallback',async()=>{
 let calls=[];
 const mock=async (url)=>{calls.push(url);const data=url.includes('wikidata.org')?{entities:{Q99999991:{sitelinks:{enwiki:{title:'Test Film'}}}}}:{query:{pages:{1:page}}};return Response.json(data)};
 const x=await resolvePosters([{id:'Q99999991',wd:'Q99999991'}],mock);
 assert.equal(x.results.Q99999991[0],'https://upload.wikimedia.org/wikipedia/en/a/aa/Test_Film_poster.jpg');
 assert.equal(x.results.Q99999991[1],'https://en.wikipedia.org/wiki/File:Test_Film_poster.jpg');
 assert.equal(calls.length,2);
 const bad=await handlePosters(new Request('https://example.test/api/posters',{method:'POST',headers:{origin:'https://other.test'},body:'{}'}));assert.equal(bad.status,403);
});

test('TVmaze alternative poster requires the exact series IMDb identity and portrait image',async()=>{
 const item={id:'Q99999993',type:'Series',imdb:'tt1234567'};
 const show={externals:{imdb:item.imdb},name:'Test series',url:'https://www.tvmaze.com/shows/99/test-series',image:{medium:'https://static.tvmaze.com/uploads/images/medium_portrait/12/123.jpg'}};
 assert.equal(tvmazeReference(show,item)[3],'TVmaze');
 assert.equal(tvmazeReference({...show,externals:{imdb:'tt1234568'}},item),null);
 assert.equal(tvmazeReference({...show,image:{medium:'https://example.com/poster.jpg'}},item),null);
 const results=await resolvePosters([item],async()=>Response.json(show));
 assert.equal(results.results[item.id][0],show.image.medium);
});
