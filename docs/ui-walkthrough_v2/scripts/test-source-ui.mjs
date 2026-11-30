// Real React SSR + initial React-element callbacks. No native DOM/layout claim.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import * as fixtures from '../src/data/algebraFixtures.js';
import * as tokens from '../src/styles/motionTokens.js';
const require = createRequire(new URL('../../../frontend/package.json', import.meta.url));
const React = require('react'), { renderToStaticMarkup } = require('react-dom/server');
const { transformSync } = require('esbuild');
const Context = React.createContext({ instant: false, sourceArrival: false, sourceComplete: true });
const omit = new Set(['variants','initial','animate','exit','transition','layout','layoutId','whileHover','whileTap']);
const components = new Map();
const motion = new Proxy({}, { get(_target, tag) {
  if (!components.has(tag)) components.set(tag, React.forwardRef((props,ref) => {
    const html = Object.fromEntries(Object.entries(props).filter(([key]) => !omit.has(key)));
    if (props.layoutId) html['data-shared-layout'] = props.layoutId;
    if (props.variants?.center?.transition?.delay !== undefined) html['data-enter-delay'] = props.variants.center.transition.delay;
    return React.createElement(tag, { ...html, ref });
  }));
  return components.get(tag);
} });
const icons = new Proxy({}, { get(_target,name) { return props => React.createElement('svg',{...props,'data-icon':name}); } });
function load(name, elementOnly = false) {
  const file = new URL(`../src/screens/${name}.jsx`,import.meta.url);
  const code = transformSync(fs.readFileSync(file,'utf8'),{loader:'jsx',format:'cjs',jsx:'transform'}).code;
  const module = { exports: {} };
  const hooks = elementOnly ? { ...React, useState: value => [value,()=>{}], useRef: value => ({current:value}),
    useEffect:()=>{},useMemo:fn=>fn() } : React;
  const dependencies = id => {
    if(id==='react')return hooks;
    if(id==='framer-motion')return {motion,AnimatePresence:({children})=>children,useIsPresent:()=>true};
    if(id==='lucide-react')return icons;
    if(id.endsWith('motionTokens.js'))return tokens;
    if(id.endsWith('algebraFixtures.js'))return fixtures;
    if(id.endsWith('StageTransitionContext.jsx'))return {useStageTransition:()=>elementOnly
      ? {instant:false,sourceArrival:false,sourceComplete:true,arrivalComplete:true}:React.useContext(Context)};
    if(/\.(png|svg|webp)$/.test(id))return `asset:${id}`;
    throw Error(`Unexpected screen import ${id}`);
  };
  vm.runInNewContext(code,{module,exports:module.exports,require:dependencies},{filename:fileURLToPath(file)});
  return module.exports.default;
}
const Source=load('S03Source');
function markup(props={},context={}) {
  return renderToStaticMarkup(React.createElement(Context.Provider,{value:{instant:false,sourceArrival:false,sourceComplete:true,...context}},
    React.createElement(Source,props)));
}
test('S03 uploaded branch retains five algebra questions, controls and a single paperclip; old artwork is absent',()=>{
  const html=markup({initialExamTitle:'Ôn tập Đại số',initialFileName:'Nguon.docx'});
  assert.match(html,/Ôn tập Đại số/);assert.match(html,/Nguon.docx/);assert.match(html,/5 câu/);
  assert.match(html,/data-source-controls/);assert.match(html,/source-reader/);
  assert.equal((html.match(/<img /g)||[]).length,1);
  assert.doesNotMatch(html,/s03-prism-and-ribbon/);assert.match(html,/tabindex="-1"/);
});
test('S03 create-new branch stays direct and empty instead of manufacturing an uploaded source',()=>{
  const html=markup({initialMode:'direct'});
  assert.match(html,/<textarea/);assert.match(html,/0 câu/);
  assert.match(html,/Chưa có câu hỏi Đại số nào được trích xuất/);
  assert.doesNotMatch(html,/Đã trích xuất 5 câu/);
});
test('source arrival reveals columns separately and suppresses CTA flight until completion',()=>{
  const pending=markup({}, {sourceArrival:true,sourceComplete:false});
  assert.match(pending,/data-enter-delay="0.12"/);assert.match(pending,/data-enter-delay="0.18"/);
  for(const side of ['left','right']) {
    const transition=tokens.sourcePaneReveal(side).center.transition;
    assert.ok(transition.delay+transition.duration<=.5);
  }
  assert.doesNotMatch(pending,/data-shared-layout="atelier-cobalt-cta"/);
  const finished=markup({}, {sourceArrival:true,sourceComplete:true});
  assert.match(finished,/data-shared-layout="atelier-cobalt-cta"/);
  const instant=markup({}, {sourceArrival:true,instant:true});
  assert.doesNotMatch(instant,/data-enter-delay/);
});
function walk(node, all=[]) {
  if(Array.isArray(node))node.forEach(x=>walk(x,all));
  else if(node&&typeof node==='object'&&node.props){all.push(node);walk(node.props.children,all)}
  return all;
}
function text(node) {
  if(Array.isArray(node))return node.map(text).join('');
  if(node&&typeof node==='object')return text(node.props?.children);
  return typeof node==='string'?node:'';
}
test('actual S02 click callbacks preserve selected exam metadata and distinguish keyboard from pointer',()=>{
  const Library=load('S02Library',true), calls=[];
  const tree=Library({onCreateNew:opts=>calls.push(['new',opts]),onOpenExam:(exam,opts)=>calls.push(['open',exam,opts])});
  const nodes=walk(tree);
  const create=nodes.find(n=>n.props.onClick&&text(n)==='Tạo bộ đề');
  assert.ok(create);create.props.onClick({detail:0});create.props.onClick({detail:1});
  assert.equal(calls[0][1].instant,true);assert.equal(calls[1][1].instant,false);
  const exam=fixtures.LIBRARY_EXAMS[0];
  const open=nodes.find(n=>n.props.onClick&&text(n)===exam.title);
  assert.ok(open);open.props.onClick({detail:0});
  assert.equal(calls[2][1],exam);assert.equal(calls[2][2].instant,true);
});
