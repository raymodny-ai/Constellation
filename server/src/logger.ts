/**
 * Constellation logger — line-prefixed, token-safe.
 * Always strips Bearer tokens before logging.
 */
const TOKEN_REGEX = /Bearer\s+[A-Za-z0-9._-]+/g

function sanitize(line: string): string {
  return line.replace(TOKEN_REGEX, 'Bearer ***')
}

const ts = () => new Date().toISOString().replace('T', ' ').slice(0, 19)

export const logger = {
  info: (msg: string) => console.log(`[${ts()}] [info ]  ${sanitize(msg)}`),
  warn: (msg: string) => console.warn(`[${ts()}] [warn ]  ${sanitize(msg)}`),
  error: (msg: string, err?: unknown) => {
    const detail = err instanceof Error ? err.stack ?? err.message : err
    console.error(`[${ts()}] [error]  ${sanitize(msg)}`, detail ?? '')
  },
  banner: (token: string, ctx: { port: number; dataDir: string; secretsFile: string; modulesDir: string }) => {
    const line = '─'.repeat(64)
    console.log(line)
    console.log('  ✦  Constellation backend ready')
    console.log(line)
    console.log(`  ▸ Port       ${ctx.port}`)
    console.log(`  ▸ Data dir   ${ctx.dataDir}`)
    console.log(`  ▸ Secrets    ${ctx.secretsFile}`)
    console.log(`  ▸ Modules    ${ctx.modulesDir}`)
    console.log(line)
    console.log(`  ▸ API token  ${token}`)
    console.log(`                ^ paste this into the UI's first-run modal`)
    console.log(line)
  },
}
