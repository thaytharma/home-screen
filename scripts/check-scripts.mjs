// CI check: every app module the scripts import must load in plain Node, as in the calendar job.
for (const m of ['calendar', 'football', 'ics', 'photos', 'vault']) await import(`../src/lib/${m}.ts`);
await import('../src/config.ts');
console.log('Script modules load.');
