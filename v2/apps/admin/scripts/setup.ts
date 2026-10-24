import {
  normalizeBaseUrl,
  parseArgs,
  prompt,
  promptHidden,
  readDevVars,
  readErrorMessage,
  readFirstLine,
} from './cli.js'

/**
 * Creates the first administrator through the HTTP setup endpoint.
 *
 * The setup token comes from SETUP_TOKEN or apps/admin/.dev.vars. The
 * password is never printed and is never written to disk by this script.
 *
 * Usage:
 *   pnpm --filter @albins/admin setup
 *   pnpm --filter @albins/admin setup -- --email you@example.com --password-stdin
 *   ALBINS_ADMIN_BASE_URL=http://127.0.0.1:8788 pnpm --filter @albins/admin setup
 */

const { values, flags } = parseArgs(process.argv.slice(2))
const baseUrl = normalizeBaseUrl(
  values['base-url'] ?? process.env.ALBINS_ADMIN_BASE_URL ?? 'http://127.0.0.1:8788',
)
const devVars = await readDevVars()
const setupToken = process.env.SETUP_TOKEN ?? devVars.SETUP_TOKEN

if (!setupToken) {
  console.error(
    'No SETUP_TOKEN found. Set SETUP_TOKEN in the environment or add it to apps/admin/.dev.vars.',
  )
  process.exitCode = 1
} else {
  const email = values.email ?? process.env.ALBINS_ADMIN_EMAIL ?? (await prompt('Admin email: '))
  let password = process.env.ALBINS_ADMIN_PASSWORD
  if (flags.has('password-stdin')) {
    password = await readFirstLine()
  } else if (!password) {
    password = await promptHidden('Admin password (min 10 characters): ')
  }
  const name = values.name ?? process.env.ALBINS_ADMIN_NAME

  if (!email || !password) {
    console.error('An email and a password are required.')
    process.exitCode = 1
  } else {
    let response: Response
    try {
      response = await fetch(`${baseUrl}/api/setup`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json',
          origin: baseUrl,
        },
        body: JSON.stringify({
          email,
          password,
          ...(name !== undefined ? { name } : {}),
          setupToken,
        }),
      })
    } catch (error) {
      console.error(`Could not reach ${baseUrl}. Is the worker running?`)
      console.error(String(error))
      process.exit(1)
    }

    if (response.ok) {
      console.log(`Created administrator ${email}.`)
      console.log('')
      console.log('Next steps:')
      console.log(`  1. Open ${baseUrl} and sign in.`)
      console.log('  2. Create roles and content in the admin.')
    } else if (response.status === 409) {
      console.error('Setup has already been completed. Sign in instead of re-running setup.')
      process.exitCode = 1
    } else if (response.status === 403) {
      console.error('Setup is disabled on the worker: SETUP_TOKEN is not configured.')
      process.exitCode = 1
    } else if (response.status === 401) {
      console.error('The setup token was rejected. Check SETUP_TOKEN.')
      process.exitCode = 1
    } else if (response.status === 422) {
      console.error(`Validation failed: ${await readErrorMessage(response)}`)
      process.exitCode = 1
    } else {
      console.error(
        `Setup failed with status ${response.status}: ${await readErrorMessage(response)}`,
      )
      process.exitCode = 1
    }
  }
}
