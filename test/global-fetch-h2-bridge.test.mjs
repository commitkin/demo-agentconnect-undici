// Offline reproduction of the undici #5811 HTTP/2 legacy dispatcher bridge
// regression reported in agentconnect-md/agentconnect#2514 and
// nodejs/undici#5858.
//
// agentconnect PR #2514 notes it had no pre-existing HTTP/2 regression test
// because its unit tests use mocks/HTTP/1.1. This test is modeled on
// undici's test/fixtures/global-fetch-redirect.js (added in revert PR #5860)
// and agentconnect's GithubReviewClient response handling (JSON.parse on
// Node's globalThis.fetch after importing undici).
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createSecureServer } from 'node:http2'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { gzipSync } from 'node:zlib'
import 'undici'

function makeSelfSignedCert() {
  const dir = mkdtempSync(join(tmpdir(), 'h2-cert-'))
  try {
    execFileSync('openssl', [
      'req', '-x509', '-newkey', 'rsa:2048', '-nodes',
      '-keyout', join(dir, 'key.pem'),
      '-out', join(dir, 'cert.pem'),
      '-days', '1',
      '-subj', '/CN=127.0.0.1',
      '-addext', 'subjectAltName=IP:127.0.0.1'
    ], { stdio: 'ignore' })
    return {
      key: readFileSync(join(dir, 'key.pem')),
      cert: readFileSync(join(dir, 'cert.pem'))
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const creds = makeSelfSignedCert()

test('importing undici preserves gzip decoding for Node global fetch over HTTP/2', async (t) => {
  process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0'
  const payload = JSON.stringify({ id: 1234567890123456, state: 'COMMENTED' })
  const compressed = gzipSync(payload)
  const server = createSecureServer({ ...creds, allowHTTP1: true }, (req, res) => {
    res.writeHead(200, {
      'content-type': 'application/json; charset=utf-8',
      'content-encoding': 'gzip'
    })
    res.end(compressed)
  })
  t.after(() => new Promise((resolve) => server.close(resolve)))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')

  const response = await globalThis.fetch(`https://127.0.0.1:${server.address().port}/repos/org/repo/pulls/1/reviews`)
  const text = await response.text()
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch (err) {
    // Escape raw control bytes (including NUL from undecoded gzip headers) and replacement chars for readable reporting.
    const safeMessage = err.message
      .replace(/[\u0000-\u001f]/g, (ch) => `\\x${ch.charCodeAt(0).toString(16).padStart(2, '0')}`)
      .replace(/\ufffd/g, '\\ufffd')
    throw new SyntaxError(`${safeMessage} (content-encoding=${response.headers.get('content-encoding')})`)
  }
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('content-encoding'), 'gzip')
  assert.deepEqual(parsed, { id: 1234567890123456, state: 'COMMENTED' })
})

test('importing undici preserves redirects for Node global fetch over HTTP/2', async (t) => {
  process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0'
  const server = createSecureServer({ ...creds, allowHTTP1: true }, (req, res) => {
    if (req.url === '/redirect') {
      res.writeHead(302, { location: '/final' })
      res.end('redirect')
      return
    }
    res.writeHead(200, { 'x-final': 'true' })
    res.end('ok')
  })
  t.after(() => new Promise((resolve) => server.close(resolve)))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')

  const response = await globalThis.fetch(`https://127.0.0.1:${server.address().port}/redirect`)
  const body = await response.text()
  assert.equal(response.status, 200)
  assert.equal(response.redirected, true)
  assert.equal(new URL(response.url).pathname, '/final')
  assert.equal(response.headers.get('x-final'), 'true')
  assert.equal(body, 'ok')
})
