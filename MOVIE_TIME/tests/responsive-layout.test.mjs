import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import postcss from 'postcss';

const html=readFileSync('app/site.html','utf8');
const js=readFileSync('public/app.js','utf8');
const css=postcss.parse(readFileSync('public/responsive.css','utf8'));
test('responsive layer covers wide desktop, laptop, tablet, phones, landscape and touch',()=>{
  assert.match(html,/viewport-fit=cover/);
  assert.match(html,/href="responsive.css"/);
  assert.match(html,/id="mobileMenu"[^>]*aria-expanded="false"[^>]*aria-controls="sidebar"/);
  assert.match(html,/id="drawerClose"[^>]*aria-label="Close navigation"/);
  assert.match(html,/class="dialog-toolbar"[\s\S]*data-modal-close/);
  const rules=new Map();
  css.walkAtRules('media',rule=>rules.set(rule.params,(rules.get(rule.params)||'')+'\n'+rule.toString()));
  for(const width of ['(min-width:1500px)','(min-width:1101px) and (max-width:1300px)','(max-width:1100px)','(max-width:850px)','(max-width:700px)','(max-width:390px)','(max-height:520px) and (orientation:landscape) and (max-width:1100px)','(pointer:coarse)']) assert.ok(rules.has(width),width);
  assert.match(rules.get('(max-width:1100px)').toString(),/\.sidebar\.open\{display:flex\}/);
  assert.match(rules.get('(max-width:700px)').toString(),/dialog#modal\{width:100%;max-width:100%;height:100dvh/);
  assert.match(rules.get('(max-width:700px)').toString(),/\.featured-tabs\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(rules.get('(max-width:700px)').toString(),/\.catalog-grid\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
});
test('drawer opens, hides background scrolling, closes on navigation or resize, and returns focus',()=>{
  let focused=null;
  function element(name){
    const classes=new Set(),attrs={};
    return {attrs,hidden:false,focus(){focused=name},classList:{add:x=>classes.add(x),remove:x=>classes.delete(x),contains:x=>classes.has(x)},setAttribute(k,v){attrs[k]=v},removeAttribute(k){delete attrs[k]}};
  }
  const side=element('sidebar'),shade=element('shade'),menu=element('menu'),close=element('close'),body=element('body');
  const media={matches:true,addEventListener(){}};
  const elems={'#sidebar':side,'#shade':shade,'#mobileMenu':menu,'#drawerClose':close};
  const ctx=vm.createContext({$:k=>elems[k],window:{matchMedia:()=>media},document:{body,addEventListener(){}},console});
  vm.runInContext(js.slice(js.indexOf('const drawerMedia='),js.indexOf("document.addEventListener('keydown',e=>{\n if((e.ctrlKey")),ctx);
  assert.ok('inert' in side.attrs);
  vm.runInContext('openMenu()',ctx);
  assert.equal(menu.attrs['aria-expanded'],'true');
  assert.equal(shade.hidden,false);
  assert.ok(body.classList.contains('drawer-open'));
  assert.equal('inert' in side.attrs,false);
  assert.equal(focused,'close');
  vm.runInContext('closeMenu(true)',ctx);
  assert.equal(menu.attrs['aria-expanded'],'false');
  assert.equal(shade.hidden,true);
  assert.equal(focused,'menu');
  assert.ok('inert' in side.attrs);
  media.matches=false;
  vm.runInContext('closeMenu()',ctx);
  assert.equal('inert' in side.attrs,false);
});
