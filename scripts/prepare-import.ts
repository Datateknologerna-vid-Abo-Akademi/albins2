import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { songbookSchema } from '../src/shared/schemas'
import { buildImportSql } from './import-sql'

const [source = '.migration/songbook-reference.json', destination = '.migration/albins-import.sql'] = process.argv.slice(2)
const book = songbookSchema.parse(JSON.parse(readFileSync(source, 'utf8')))
const { sql, categories, songs } = buildImportSql(book)
mkdirSync(dirname(destination), { recursive: true })
writeFileSync(destination, sql, { flag: 'wx', mode: 0o600 })
console.log(`Prepared SQL for ${categories} categories and ${songs} songs. No database was changed.`)
