$ErrorActionPreference = 'Stop'
npm ci
npm run test
npm run dist:win
