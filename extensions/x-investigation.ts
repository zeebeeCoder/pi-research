import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';
import { Type } from 'typebox';
import { investigateX } from '../src/providers/grok/investigation.mjs';

export function registerXInvestigation(pi: ExtensionAPI) {
  pi.registerTool({
    name: 'research_investigate_x', label: 'Investigate firsthand X reports', exposure: 'direct',
    namespace: { name: 'research', description: 'Source discovery, qualification and evidence routing.' },
    description: 'Only for explicitly approved X investigation, never routine discovery. One Grok invocation, 1–3 audited native semantic X searches, no threads, retries or local tools. Request firsthand concrete observations and counterexamples. Fixed evidence output, never send to research_reduce. Check status, recorded counts, trace and nullable cost even on failure.',
    parameters: Type.Object({ approved: Type.Literal(true), maxActions: Type.Integer({ minimum: 1, maximum: 3 }),
      question: Type.String({ minLength: 1, maxLength: 1800 }), since: Type.String({description:'Inclusive UTC date YYYY-MM-DD'}), until: Type.String({description:'Exclusive UTC date YYYY-MM-DD'}) }, { additionalProperties: false }),
    outputSchema: Type.Object({ kind: Type.Literal('evidence'), status: Type.String(), findings: Type.Array(Type.Object({ type: Type.String(), observation: Type.String(), url: Type.String() }),{ maxItems: 6 }),
      artifactDir: Type.String(), resultPath: Type.String(), tracePath: Type.Union([Type.Null(),Type.String()]), launched: Type.Boolean(), recordedStarts: Type.Integer(), recordedCompletions: Type.Integer(), reportedCostUsd: Type.Union([Type.Null(),Type.Number()]), elapsedMs: Type.Integer(), error: Type.Union([Type.Null(),Type.String()]), limitation: Type.String() }),
    async execute(_id, params, signal) {
      const r = await investigateX(params, { signal });
      return { content: [{type:'text', text:JSON.stringify(r)}], details:r, structuredContent:r, isError:r.status === 'failed' };
    },
  });
}
