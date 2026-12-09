import assert from 'node:assert/strict';
import { register } from 'node:module';
import { beforeEach, test } from 'node:test';
import { useAuthStore } from '../features/auth/authStore.js';
import { auth } from './test-support/supabase.stub.js';

register('./test-support/auth-loader.js', import.meta.url);
const { updateSourceQuestion, reconcileSourceWrite } = await import('./sourceQuestions.js');
const { api } = await import('./api.js');
const sid = '10000000-0000-4000-8000-000000000001';
const qid = '20000000-0000-4000-8000-000000000001';
const r1 = '30000000-0000-4000-8000-000000000001';
const r2 = '30000000-0000-4000-8000-000000000002';
const payload = { source_revision: r1, raw_content: 'Câu hỏi', options: { A:'1',B:'2',C:'3',D:'4' }, correct_key:'B' };
const row = { id:qid,session_id:sid,question_no:1,...payload,solution_md:'Historical',
  has_missing_answer:false,has_security_warning:false };
beforeEach(() => {
  useAuthStore.getState().setSession({ user:{id:'owner'},access_token:'fixture-token' });
  useAuthStore.getState().setProfile({id:'owner',email:'fixture@example.invalid'},useAuthStore.getState().sessionVersion);
  auth.getSession = async () => ({data:{session:useAuthStore.getState().session},error:null});
});
const reply = (config,data) => ({status:200,data,headers:{},config});
test('PATCH preserves LaTeX, uses guarded auth behavior and accepts authoritative legacy row options', async () => {
  api.defaults.adapter = async config => {
    assert.equal(config.method,'patch'); assert.equal(config.url,`/sessions/${sid}/source-questions/${qid}`);
    assert.equal(config.authReplay,false); assert.deepEqual(JSON.parse(config.data),payload);
    return reply(config,{session_id:sid,source_revision:r2,question:{...row,options:['1','2','3','4']}});
  };
  const response = await updateSourceQuestion(sid,qid,payload);
  assert.equal(response.question.solution_md,'Historical');
});
for (const mutate of [data=>({...data,session_id:qid}), data=>({...data,source_revision:'bad'}),
  data=>({...data,question:{...row,id:sid}}),data=>({...data,question:{...row,options:{A:1}}})]) {
  test('malformed PATCH success is uncertain, not a definitive rollback', async () => {
    api.defaults.adapter = async config => reply(config,mutate({session_id:sid,source_revision:r2,question:row}));
    await assert.rejects(updateSourceQuestion(sid,qid,payload),error=>error.outcomeUncertain===true);
  });
}
test('fence snapshot must bind identity, revision, outcome and persisted rows', async () => {
  api.defaults.adapter = async config => {
    assert.equal(config.authReplay,false); assert.deepEqual(JSON.parse(config.data),{source_revision:r1});
    return reply(config,{session_id:sid,source_revision:r2,status:'draft',outcome:'fenced',source_questions:[row]});
  };
  assert.equal((await reconcileSourceWrite(sid,r1)).outcome,'fenced');
  api.defaults.adapter = async config => reply(config,{session_id:sid,source_revision:r1,status:'draft',outcome:'fenced',source_questions:[row]});
  await assert.rejects(reconcileSourceWrite(sid,r1),error=>error.outcomeUncertain===true);
});
