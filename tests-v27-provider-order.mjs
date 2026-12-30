import assert from 'node:assert/strict';
import { resolveProviderCandidates, providerConfig, providerTimeoutMs } from './src/index.js';
const env = {
  GEMINI_API_KEY:'gemini-test',
  NVIDIA_API_KEY:'nvidia-test',
  SAMBANOVA_API_KEY:'samba-test',
  OPENROUTER_API_KEY:'router-test',
  GROQ_API_KEY:'groq-test', ENABLE_GROQ_PAID:'true',
  CEREBRAS_API_KEY:'cerebras-test', ENABLE_CEREBRAS:'true',
  AI:{async run(){return 'fallback';}},
};
const route = await resolveProviderCandidates(env,'general',false,false);
assert.deepEqual(route.ranked,['nvidia','sambanova','openrouter','cloudflare']);
const vision = await resolveProviderCandidates(env,'vision',false,true);
assert.equal(vision.ranked.at(-1),'cloudflare');
assert.equal(providerConfig(env,'gemini').model,'gemini-3.8-flash');
assert.equal(providerConfig(env,'gemini',{multimodal:true}).model,'gemini-3.8-flash');
console.log('Current NVIDIA-primary provider order and Cloudflare-last fallback passed.');

// NVIDIA remains the primary even when task-specific settings and adaptive telemetry prefer other providers.
const customPriorityEnv = {
  ...env,
  AI_PROVIDER_ORDER:'nvidia,openrouter,sambanova,gemini,cloudflare',
  AI_ROUTE_CODE_ORDER:'openrouter,nvidia,sambanova,gemini,cloudflare',
  DB:{
    prepare(sql){
      return {
        async all(){
          if (sql.includes('owner_provider_controls')) return {results:[]};
          if (sql.includes('SELECT p.provider')) return {results:[
            {provider:'nvidia',requests:20,successes:20,avg_duration:500},
            {provider:'openrouter',requests:20,successes:20,avg_duration:600},
            {provider:'gemini',requests:20,successes:1,avg_duration:9000},
          ]};
          return {results:[]};
        }
      };
    }
  }
};
const customRoute = await resolveProviderCandidates(customPriorityEnv,'code',false,false);
assert.equal(customRoute.ranked[0],'nvidia','NVIDIA stays first despite custom route order and adaptive metrics');
const masterAllowlistOmittingGemini = await resolveProviderCandidates({ GEMINI_API_KEY:'gemini-test', NVIDIA_API_KEY:'nvidia-test', AI_PROVIDER_ORDER:'nvidia' },'general',false,false);
assert.deepEqual(masterAllowlistOmittingGemini.ranked,['nvidia'],'Gemini is not auto-added to conversational routing when it is omitted from the provider order');
const ownerDisabledGemini = await resolveProviderCandidates({
  GEMINI_API_KEY:'gemini-test', NVIDIA_API_KEY:'nvidia-test', AI_PROVIDER_ORDER:'nvidia',
  DB:{prepare(sql){return {async all(){return {results:sql.includes('owner_provider_controls')?[{provider:'gemini',enabled:0,priority:1},{provider:'nvidia',enabled:1,priority:20}]:[]}}}}}
},'general',false,false);
assert.deepEqual(ownerDisabledGemini.ranked,['nvidia'],'An explicit OWNER disable remains respected');
assert.equal(customRoute.ranked.at(-1),'cloudflare','Cloudflare remains the last-resort fallback');

const noGeminiEnv = { ...customPriorityEnv, GEMINI_API_KEY:'' };
const fallbackRoute = await resolveProviderCandidates(noGeminiEnv,'code',false,false);
assert.equal(fallbackRoute.ranked[0],'nvidia','NVIDIA remains primary when Gemini credentials are absent');

assert.equal(providerTimeoutMs('gemini',{}),120_000,'Gemini receives a two-minute request timeout by default');
assert.equal(providerTimeoutMs('gemini',{geminiTimeoutMs:150_000}),150_000,'Gemini timeout can be explicitly tuned');
assert.equal(providerTimeoutMs('nvidia',{timeoutMs:45_000}),45_000,'Other providers keep their existing timeout');
assert.equal(providerTimeoutMs('nvidia',{stream:true}),90_000,'Other providers keep the existing streaming timeout');
console.log('NVIDIA-primary routing, adaptive fallback ordering, automatic failover, and timeout policy passed.');
