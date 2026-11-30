import { describe, expect, it } from 'vitest'
import { createS3, S3Error } from '../src/main/sync/s3'

/**
 * Against a real S3-compatible server (MinIO, moto, R2…), only when one is named:
 * SPREIX_S3_TEST_ENDPOINT=http://127.0.0.1:9000 SPREIX_S3_TEST_BUCKET=b SPREIX_S3_TEST_KEY=… SPREIX_S3_TEST_SECRET=…
 */
const e = process.env
const live = !!(e.SPREIX_S3_TEST_ENDPOINT && e.SPREIX_S3_TEST_BUCKET && e.SPREIX_S3_TEST_KEY && e.SPREIX_S3_TEST_SECRET)

describe.skipIf(!live)('a real S3-compatible server', () => {
  const target = { endpoint: e.SPREIX_S3_TEST_ENDPOINT, region: e.SPREIX_S3_TEST_REGION ?? 'us-east-1', bucket: e.SPREIX_S3_TEST_BUCKET!, prefix: 'live test/ü',
    credentials: { accessKeyId: e.SPREIX_S3_TEST_KEY!, secretAccessKey: e.SPREIX_S3_TEST_SECRET! } }
  it('accepts the signature: check, put and head', async () => {
    const s3 = createS3(target)
    await s3.check()
    expect(await s3.put('meetings/x/notes (1).md', Buffer.from('# Notes\n'), 'text/markdown')).toBeTruthy()
    expect(await s3.head('meetings/x/notes (1).md')).toBe(true)
    expect(await s3.head('meetings/x/missing.md')).toBe(false)
  })
  it('says which bucket is missing', async () => {
    await expect(createS3({ ...target, bucket: 'no-such-bucket-spreix' }).put('a', Buffer.from('a'), 'text/plain')).rejects.toBeInstanceOf(S3Error)
  })
})
