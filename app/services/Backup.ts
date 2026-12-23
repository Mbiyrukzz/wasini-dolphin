import { spawn } from 'node:child_process'
import { createWriteStream, existsSync } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'
import { createGzip } from 'node:zlib'

const KEEP = 14
const NAME = /^backup-\d{4}-\d{2}-\d{2}T\d{6}\.sql\.gz$/

/**
 * Writes the MySQL database and the uploaded photos to BACKUP_DIR and keeps
 * the last 14 copies of the database. Resolves to the file, or null when
 * BACKUP_DIR is empty.
 */
export async function backup(now = new Date()): Promise<string | null> {
  const env = process.env
  const folder = env.BACKUP_DIR
  if (!folder) return null
  if (env.DATABASE_DRIVER !== 'mysql') throw new Error('Backups are written for MySQL only.')
  await fs.mkdir(folder, { recursive: true, mode: 0o700 })

  const file = path.join(folder, `backup-${now.toISOString().slice(0, 19).replaceAll(':', '')}.sql.gz`)
  const partial = `${file}.part`
  // Without server-specific ids, so it restores on any server ("loose":
  // MariaDB's mysqldump doesn't know that option and skips it).
  // The password goes through the environment, so it isn't in the process list.
  const dump = spawn('mysqldump', ['--single-transaction', '--no-tablespaces', '--loose-set-gtid-purged=OFF', '-h', env.DATABASE_HOST || '127.0.0.1', '-P', env.DATABASE_PORT || '3306', '-u', env.DATABASE_USER || 'root', env.DATABASE_NAME!], {
    env: { ...env, MYSQL_PWD: env.DATABASE_PASSWORD ?? '' },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let problem = ''
  dump.stderr.on('data', (d) => (problem += d))
  const ended = new Promise<number | null>((resolve, reject) => {
    dump.on('error', reject)
    dump.on('close', resolve)
  })
  try {
    const [code] = await Promise.all([ended, pipeline(dump.stdout, createGzip(), createWriteStream(partial, { mode: 0o600 }))])
    if (code !== 0) throw new Error(`mysqldump failed: ${problem.trim()}`)
    await fs.rename(partial, file)
  } catch (err) {
    await fs.rm(partial, { force: true })
    throw err
  }

  const photos = path.join(process.cwd(), 'public', 'uploads')
  if (existsSync(photos)) await fs.cp(photos, path.join(folder, 'uploads'), { recursive: true })

  const old = (await fs.readdir(folder)).filter((f) => NAME.test(f)).sort().slice(0, -KEEP)
  for (const name of old) await fs.rm(path.join(folder, name))
  return file
}
