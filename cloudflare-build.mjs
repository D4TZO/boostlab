import './build.mjs';
import {writeFile} from 'node:fs/promises';
await writeFile('public/_headers',`/*
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: strict-origin-when-cross-origin
`);
