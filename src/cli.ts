import {parseArgs} from 'node:util';
import {createInterface} from 'node:readline/promises';
import {inputSchema} from './pipeline/lesson';
import {run} from './pipeline/run';

async function main() {
  const [command, ...args] = process.argv.slice(2);
  const string = {type: 'string'} as const;
  const boolean = {type: 'boolean'} as const;

  if (command === 'generate') {
    const {values} = parseArgs({
      args,
      options: {
        topic: string,
        idea: string,
        duration: string,
        voice: string,
        theme: string,
        quality: string,
        'no-skit': boolean,
        'no-research': boolean,
        'plan-only': boolean,
      },
    });
    const {'plan-only': planOnly, 'no-research': noResearch, 'no-skit': noSkit, idea, ...rest} = values;
    const raw: Record<string, unknown> = {
      ...rest,
      topic: rest.topic ?? idea,
      ...(noSkit ? {skit: false} : {}),
      ...(noResearch ? {research: false} : {}),
    };
    if (raw.topic === undefined && process.stdin.isTTY) {
      const reader = createInterface({input: process.stdin, output: process.stdout});
      try {
        raw.topic = await reader.question('Explainer topic: ');
      } finally {
        reader.close();
      }
    }
    if (raw.topic === undefined) {
      throw Error('Usage: npm run generate -- --topic "How Costco makes most of its profit from memberships"');
    }
    await run(inputSchema.parse(raw), undefined, command, !!planOnly);
  } else if (command === 'render' || command === 'resume') {
    const {values} = parseArgs({
      args,
      options: command === 'render' ? {run: string, quality: string} : {run: string},
    });
    if (typeof values.run !== 'string' || !values.run) throw Error('Specify --run run-...');
    if (values.quality && values.quality !== 'draft' && values.quality !== 'final') throw Error('Invalid quality.');
    await run(undefined, values.run, command, false, values.quality as 'draft' | 'final' | undefined);
  } else {
    throw Error('Use generate, resume or render.');
  }
}

main().catch(e => {
  console.error(e.message);
  process.exitCode = 1;
});
