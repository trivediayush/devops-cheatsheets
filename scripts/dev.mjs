import { createServer } from 'vitepress'

function parseArg(args, name) {
  let value
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i]
    if (arg === `--${name}` && args[i + 1] && !args[i + 1].startsWith('-')) {
      value = args[i + 1]
      i += 1
    } else if (arg.startsWith(`--${name}=`)) {
      value = arg.slice(name.length + 3)
    }
  }
  return value
}

const rawArgs = process.argv.slice(2)
const rawPort = parseArg(rawArgs, 'port')
const parsedPort = rawPort ? Number(rawPort) : NaN
const port = Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort < 65536
  ? parsedPort
  : Number(process.env.DEFAULT_APP_PORT) || 3000

const host = parseArg(rawArgs, 'host') || '0.0.0.0'

let restartPromise
let currentServer

async function start(isRestart = false) {
  const server = await createServer(
    process.cwd(),
    {
      host,
      port,
      allowedHosts: true,
      hmr: process.env.DISABLE_HMR !== 'true',
    },
    async () => {
      if (!restartPromise) {
        restartPromise = (async () => {
          await server.close()
          await start(true)
        })().finally(() => {
          restartPromise = undefined
        })
      }
      return restartPromise
    },
  )

  currentServer = server
  await server.listen(port, isRestart)
  server.printUrls()
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    try {
      await currentServer?.close()
    } finally {
      process.exit(0)
    }
  })
}

start(false).catch((err) => {
  console.error('Failed to start VitePress dev server:', err)
  process.exit(1)
})
