// Read the current DSH v4 session without exporting its transcript.
'use strict'

const fs = require('node:fs')
const path = require('node:path')
const { spawn } = require('node:child_process')
const { pipeline } = require('node:stream/promises')
const { StringDecoder } = require('node:string_decoder')

const auditTypes = new Set([
  'user/message', 'assistant/message', 'tool/call', 'tool/result', 'turn/start', 'turn/end',
])

function number(value) {
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value))) {
    throw new Error('Expected a nonnegative integer sequence or offset.')
  }
  return Number(value)
}

function evidenceFor(event, textOffset) {
  const { seq, type, time, data } = event
  const message = data.message ?? data
  const row = { seq, type, time, turn: data.turn, step: data.step }
  if (type === 'tool/call') Object.assign(row, { tool: data.name, callId: data.callId })
  if (type === 'tool/result') Object.assign(row, { callId: message.toolCallId, isError: message.isError })
  if (textOffset !== undefined) {
    const content = typeof message.content === 'string' ? message.content :
      (Array.isArray(message.content) ? message.content : [])
        .filter(block => block?.type === 'text' && typeof block.text === 'string')
        .map(block => block.text).join('\n')
    row.text = content.slice(textOffset, textOffset + 800)
    if (content.length > textOffset + 800) row.nextOffset = textOffset + 800
  }
  return row
}

async function main(args) {
  const preview = args[0] === '--text'
  if (args.length > (preview ? 3 : 2)) throw new Error('Usage: [fromSeq [toSeq]] or --text seq [offset]')
  const from = preview ? number(args[1]) : number(args[0] ?? '0')
  const to = preview ? from : number(args[1] ?? String(from + 39))
  const textOffset = preview ? number(args[2] ?? '0') : undefined
  if (to < from || to - from >= 40) throw new Error('Choose an inclusive range of up to 40 sequences.')

  const { DSH_HOME: home, DSH_SESSION_ID: id } = process.env
  const cwd = process.cwd()
  if (!home || !path.isAbsolute(home) || !id || !/^[A-Za-z0-9._-]+$/.test(id) || id === '.' || id === '..') {
    throw new Error('Need an absolute DSH_HOME and the current DSH_SESSION_ID with a safe literal directory name.')
  }
  // DSH project keys are lossy. The header check below is the authority for cwd.
  const slug = cwd.replace(/[/\\:]+/g, '-').replace(/[^A-Za-z0-9._-]/g, char =>
    `~${char.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}`,
  ).replace(/^-+/, '') || 'root'
  const project = path.join(home, 'sessions', `--${slug.slice(0, 251)}--`)
  const directory = path.join(project, id)
  if (!fs.lstatSync(project).isDirectory() || !fs.lstatSync(directory).isDirectory()) {
    throw new Error('Expected a current workspace and session directory.')
  }
  const candidates = fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const match = /^session(?:\.v([1-9]\d*))?\.jsonl(\.zstd)?$/.exec(entry.name)
    return match ? [{ entry, version: Number(match[1] ?? 0), compressed: Boolean(match[2]) }] : []
  }).sort((left, right) => right.version - left.version)
  const chosen = candidates[0]
  if (!chosen || chosen.version !== 4 || !chosen.entry.isFile() || candidates[1]?.version === chosen.version) {
    throw new Error('No unambiguous v4 session log. Use current-run evidence and mark unsupported history INCONCLUSIVE.')
  }
  const file = path.join(directory, chosen.entry.name)
  const handle = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0))
  // DSH appends concatenated checksummed frames. Use the local multi-frame CLI.
  const zstd = chosen.compressed ? spawn('zstd', ['-dcq'], { stdio: [handle, 'pipe', 'ignore'] }) : null
  const decoded = zstd && new Promise(resolve => {
    zstd.once('error', () => resolve('A local zstd executable is required for compressed logs.'))
    zstd.once('close', code => resolve(code === 0 ? null : 'Zstandard read failed. Retry after the current write settles.'))
  })
  if (zstd) fs.closeSync(handle)
  const stream = zstd?.stdout ?? fs.createReadStream(file, { fd: handle })
  let header
  let lastSequence = -1
  let seedBoundary = -1
  const rows = []
  await pipeline(stream, async chunks => {
    const decoder = new StringDecoder('utf8')
    let pending = ''
    for await (const chunk of chunks) {
      pending += decoder.write(chunk)
      const lines = pending.split('\n')
      pending = lines.pop()
      for (const line of lines) {
        let record
        try { record = JSON.parse(line) } catch { throw new Error('Invalid JSONL record in the current session.') }
        if (!header) {
          if (record?.type !== 'session' || record.version !== 4 || record.id !== id || record.cwd !== cwd || typeof record.isSeeded !== 'boolean') {
            throw new Error('Session header does not match the current ID, workspace, or format.')
          }
          header = record
          continue
        }
        if (record?.seq !== lastSequence + 1) throw new Error('Noncontiguous event sequence in the current session.')
        lastSequence = record.seq
        if (record.type === 'session/end-seed' && record.data?.inherited === true) seedBoundary = record.seq
        if (record.seq >= from && record.seq <= to && auditTypes.has(record.type)) {
          rows.push(evidenceFor(record, textOffset))
        }
      }
    }
    if (pending || decoder.end()) throw new Error('Incomplete session snapshot. Retry the read after the current write settles.')
  })
  const decodeError = await decoded
  if (decodeError) throw new Error(decodeError)
  if (!header || (header.isSeeded && seedBoundary < 0)) throw new Error('Missing session header or inherited-history boundary.')
  console.log(JSON.stringify({ sessionId: id, file, lastSequence, seedBoundary }))
  for (const row of rows) if (row.seq > seedBoundary) console.log(JSON.stringify(row))
}

main(process.argv.slice(2)).catch(error => {
  console.error(`DSH session evidence: ${error.message}`)
  process.exitCode = 1
})
